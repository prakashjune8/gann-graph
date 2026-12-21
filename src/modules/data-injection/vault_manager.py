#!/usr/bin/env python3
"""
W.D. Gann Drafting Desk — Vault Backup, Mail Bundle & Guided Recovery Engine
Module: src/modules/data-injection/vault_manager.py

Provides institutional vault management routines:
1. Status Check: Detects missing, formatted, or corrupted vault storage.
2. Full Vault Export: Copies entire directory layout to USB pendrives or external HDDs.
3. Compressed Mail Bundle: Compresses database & manifest with 25MB attachment limit telemetry.
4. Guided Recovery: Restores from folder, .zip bundle, or .duckdb file with integrity verification.
5. Fresh Initialization: Bootstraps clean vault layout and empty DuckDB schema.
"""

import os
import sys
import re
import shutil
import zipfile
import json
import math
import time
import threading
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any, Optional, List, Tuple

try:
    import duckdb
except ImportError:
    duckdb = None

logger = logging.getLogger("vault_manager")
if not logger.handlers:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("%(asctime)s [%(levelname)s] %(message)s"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)

# Process-wide DuckDB single-writer / multi-reader synchronization lock
_DUCKDB_LOCK = threading.RLock()

# Default Local Vault Directory Paths
DEFAULT_VAULT_ROOT = Path("D:/GannMarketVault")
DEFAULT_VAULT_DB_DIR = DEFAULT_VAULT_ROOT / "04_VAULT_DB"
DEFAULT_DUCKDB_PATH = DEFAULT_VAULT_DB_DIR / "gann_market_data.duckdb"
DEFAULT_DROP_INBOX = DEFAULT_VAULT_ROOT / "01_DROP_INBOX"
DEFAULT_ARCHIVE_DIR = DEFAULT_VAULT_ROOT / "02_PROCESSED_ARCHIVE"
DEFAULT_FAILED_DIR = DEFAULT_VAULT_ROOT / "03_FAILED_OR_SKIPPED"
DEFAULT_BACKUP_DIR = DEFAULT_VAULT_ROOT / "05_BACKUPS"


def resolve_vault_db_path(vault_root: Optional[Path] = None) -> Optional[Path]:
    """
    Resolves the active DuckDB database file across primary external vault
    and bundled project fallback paths with zero configuration.
    """
    candidates = []
    if vault_root:
        candidates.append(Path(vault_root) / "04_VAULT_DB" / "gann_market_data.duckdb")
        candidates.append(Path(vault_root) / "gann_market_data.duckdb")
    candidates.append(DEFAULT_DUCKDB_PATH)
    try:
        candidates.append(Path(__file__).resolve().parent / "gann_market_data.duckdb")
    except Exception:
        pass
    candidates.append(Path.cwd() / "src" / "modules" / "data-injection" / "gann_market_data.duckdb")
    candidates.append(Path.cwd() / "gann_market_data.duckdb")

    for c in candidates:
        try:
            if c and c.exists() and c.is_file():
                return c
        except (OSError, PermissionError):
            pass
    return None

REQUIRED_SUBFOLDERS = [
    "01_DROP_INBOX/nifty_index",
    "01_DROP_INBOX/nse_bhavcopy",
    "01_DROP_INBOX/mcx_bhavcopy",
    "01_DROP_INBOX/zerodha_exports_or_api",
    "02_PROCESSED_ARCHIVE/nifty_index",
    "02_PROCESSED_ARCHIVE/nse_bhavcopy",
    "02_PROCESSED_ARCHIVE/mcx_bhavcopy",
    "03_FAILED_OR_SKIPPED",
    "04_VAULT_DB",
    "05_BACKUPS",
]

EMAIL_ATTACHMENT_LIMIT_BYTES = 25 * 1024 * 1024  # 25 Megabytes standard limit

# Strict Per-Script Timeframe Lane Separation
HTF_TIMEFRAMES = ("1M", "1W", "1D")
INTRADAY_TIMEFRAMES = ("60m", "30m", "15m", "10m", "8m", "6m", "5m", "4m", "2m", "1m")

_TF_HOUR_RE = re.compile(r"^(\d+)\s*(?:h|hr|hrs|hour|hours)$", re.IGNORECASE)
# Case-sensitive 'm' so uppercase '2M'/'3M' months are never misclassified as minutes (P2-3)
_TF_MIN_RE = re.compile(r"^(\d+)\s*(?:m|[mM][iI][nN](?:[sS]|[uU][tT][eE][sS]?)?)$")
_INBOX_SYNC_LOCK = threading.Lock()


def _connect_duckdb_with_retry(db_file: Path, read_only: bool = False, attempts: int = 5):
    """Connects to DuckDB with transient Windows file-lock retry (P1-4)."""
    last_err = None
    for attempt in range(1, max(1, attempts) + 1):
        try:
            return duckdb.connect(str(db_file), read_only=read_only)
        except Exception as lock_err:
            last_err = lock_err
            err_low = str(lock_err).lower()
            if attempt < attempts and any(k in err_low for k in ("used by another process", "different configuration", "lock")):
                time.sleep(0.35 * attempt)
            else:
                raise
    raise last_err


def _checkpoint_duckdb(db_file: Path) -> None:
    """Flushes WAL to main .duckdb file cleanly before backup/export (P0-5)."""
    if duckdb is None or not db_file.exists():
        return
    conn = None
    try:
        conn = _connect_duckdb_with_retry(db_file, read_only=False, attempts=3)
        conn.execute("CHECKPOINT")
    except Exception as e:
        logger.debug(f"Non-fatal CHECKPOINT skip on {db_file}: {e}")
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass


def _safe_extract_inbox_zips(inbox: Path, archive_root: Path) -> int:
    """Safely extracts .zip Bhavcopy archives in 01_DROP_INBOX with zip-slip validation (P0-2)."""
    extracted_count = 0
    zips = sorted({p.resolve() for p in list(inbox.rglob("*.zip")) + list(inbox.rglob("*.ZIP")) if p.is_file()})
    for zp in zips:
        target_dir = zp.parent.resolve()
        try:
            with zipfile.ZipFile(zp, "r") as zf:
                for info in zf.infolist():
                    if info.is_dir():
                        continue
                    fname = Path(info.filename).name
                    if not fname or not fname.lower().endswith((".csv", ".txt")):
                        continue
                    dest_path = (target_dir / fname).resolve()
                    # Zip-slip guard: must stay strictly inside target_dir
                    if target_dir not in dest_path.parents:
                        continue
                    with zf.open(info, "r") as src_f, open(dest_path, "wb") as dst_f:
                        shutil.copyfileobj(src_f, dst_f)
                    extracted_count += 1
            arch_dir = archive_root / "zips"
            arch_dir.mkdir(parents=True, exist_ok=True)
            shutil.move(str(zp), str(arch_dir / zp.name))
        except Exception as e:
            logger.error(f"[DROP_INBOX] Failed to extract zip archive {zp.name}: {e}")
    return extracted_count


def parse_timeframe_spec(timeframe: str) -> Tuple[str, str, int]:
    """
    Canonicalizes any timeframe string while strictly preserving '1m' (1-minute) vs '1M' (1-Month).
    Returns (canonical_tf, lane, minutes).
    All < 1440m intervals (1m, 2m, 4m, 5m, 6m, 8m, 10m, 15m, 60m/1H, custom Nm) route strictly to INTRADAY.
    """
    raw = (timeframe or "1D").strip()
    if raw == "1M" or re.match(r"^(?:1\s*(?:mo|mon|month|months)|monthly)$", raw, re.IGNORECASE):
        return ("1M", "HTF", 43200)
    if re.match(r"^(?:1\s*(?:w|wk|week|weeks)|weekly)$", raw, re.IGNORECASE):
        return ("1W", "HTF", 10080)
    if re.match(r"^(?:1\s*(?:d|day|days)|daily)$", raw, re.IGNORECASE):
        return ("1D", "HTF", 1440)
    hm = _TF_HOUR_RE.match(raw)
    if hm:
        mins = int(hm.group(1)) * 60
        if 1 <= mins < 1440:
            return (f"{mins}m", "INTRADAY", mins)
    mm = _TF_MIN_RE.match(raw)
    if mm:
        mins = int(mm.group(1))
        if 1 <= mins < 1440:
            return (f"{mins}m", "INTRADAY", mins)
    return ("1D", "HTF", 1440)


def _resolve_lane_table(conn: Any, is_intraday: bool) -> str:
    tables = [t[0].lower() for t in conn.execute("SHOW TABLES").fetchall()]
    dedicated = "market_data_intraday" if is_intraday else "market_data_htf"
    return dedicated if dedicated in tables else "market_data"


def _select_source_timeframe(req_tf: str, lane: str, req_minutes: int, stored_tfs: set) -> Optional[str]:
    """Selects the best stored timeframe strictly inside the requested lane (never cross-lane)."""
    if lane == "HTF":
        htf_candidates = {"1M": ["1M", "1D"], "1W": ["1W", "1D"], "1D": ["1D"]}.get(req_tf, ["1D"])
        for cand in htf_candidates:
            for st in stored_tfs:
                if parse_timeframe_spec(st)[0] == cand:
                    return st
        return None

    # INTRADAY: pick the coarsest stored intraday TF whose minute duration divides req_minutes (descending to 1m)
    scored: List[Tuple[int, str]] = []
    for st in stored_tfs:
        _, st_lane, st_mins = parse_timeframe_spec(st)
        if st_lane != "INTRADAY":
            continue
        if st_mins == req_minutes or (st_mins < req_minutes and req_minutes % st_mins == 0):
            scored.append((st_mins, st))
    if not scored:
        return None
    scored.sort(key=lambda x: x[0], reverse=True)
    return scored[0][1]

_BULLION_FORBIDDEN_RE = re.compile(
    r"(GOLD(?:M|MINI|GUINEA|PETAL|TEN|BEES)?|SILVER(?:M|MIC|MINI|BEES)?|"
    r"BULLION|BULLDEX|MCXBULLDEX|XAU(?:USD|INR|FUT|[0-9])?|XAG(?:USD|INR|FUT|[0-9])?|"
    r"XPT(?:USD|INR|FUT|[0-9])?|XPD(?:USD|INR|FUT|[0-9])?|PLATINUM|PALLADIUM)",
    re.IGNORECASE,
)

_PERMITTED_INDIAN_PATTERNS = [
    re.compile(r"^NIFTY(\s*50)?$", re.IGNORECASE),
    re.compile(r"^NIFTY50$", re.IGNORECASE),
    re.compile(r"^\^NSEI$", re.IGNORECASE),
    re.compile(r"^BANK\s*NIFTY$", re.IGNORECASE),
    re.compile(r"^NIFTY\s*BANK$", re.IGNORECASE),
    re.compile(r"^\^NSEBANK$", re.IGNORECASE),
    re.compile(r"^FIN\s*NIFTY$", re.IGNORECASE),
    re.compile(r"^NIFTY\s*FIN", re.IGNORECASE),
    re.compile(r"^MIDCP\s*NIFTY$", re.IGNORECASE),
    re.compile(r"^NIFTY\s*MIDCAP", re.IGNORECASE),
    re.compile(r"^NIFTY\s*(NEXT\s*50|100|200|500|IT|AUTO|FMCG|PHARMA|METAL|ENERGY|INFRA|PSU)", re.IGNORECASE),
    re.compile(r"^INDIA\s*VIX$", re.IGNORECASE),
    re.compile(r"^(BSE\s*)?SENSEX(\s*50)?$", re.IGNORECASE),
    re.compile(r"^\^BSESN$", re.IGNORECASE),
    re.compile(r"^BANKEX$", re.IGNORECASE),
    # NIFTY 50 Options & Index Derivatives
    re.compile(r"^NIFTY[0-9A-Z\s_-]*(CE|PE|FUT)$", re.IGNORECASE),
    # MCX Energy Futures
    re.compile(r"^(CRUDEOIL|CRUDEOILM|CRUDE\s*OIL|NATURALGAS|NATURAL\s*GAS|NATGASMINI)([0-9A-Z_-]*)$", re.IGNORECASE),
    # MCX Base Metals Futures
    re.compile(r"^(COPPER|ZINC|ZINCMINI|ALUMINIUM|ALUMINUM|ALUMINI|LEAD|LEADMINI|NICKEL)([0-9A-Z_-]*)$", re.IGNORECASE),
]


def get_timeframe_lane(timeframe: str) -> str:
    """Classifies a timeframe into its isolated lane: 'HTF' (1M/1W/1D) or 'INTRADAY' (<1440m)."""
    _, lane, _ = parse_timeframe_spec(timeframe)
    return lane


def is_bullion_or_excluded(symbol: str, segment: Optional[str] = None, asset_class: Optional[str] = None) -> bool:
    """Absolute hard exclusion for Gold, Silver, Bullion, and precious metals."""
    combined = f"{symbol or ''} {segment or ''} {asset_class or ''}".strip()
    if not combined:
        return True
    return bool(_BULLION_FORBIDDEN_RE.search(combined))


def is_permitted_indian_instrument(
    symbol: str,
    exchange: Optional[str] = None,
    asset_class: Optional[str] = None,
    segment: Optional[str] = None,
) -> bool:
    """
    Permits ONLY NSE/BSE indices, NIFTY 50 options/derivatives, MCX energy,
    and MCX base metals — strictly excluding gold, silver, and bullion.
    """
    clean_sym = (symbol or "").strip()
    if not clean_sym:
        return False
    if is_bullion_or_excluded(clean_sym, segment, asset_class):
        return False
    for rx in _PERMITTED_INDIAN_PATTERNS:
        if rx.search(clean_sym):
            return True
    exch = (exchange or "").strip().upper()
    cls = (asset_class or "").strip().upper()
    if exch in ("NSE", "BSE") and cls == "INDEX":
        return True
    return False


def format_bytes(num_bytes: int) -> str:
    """Formats raw byte count into human-readable string (KB, MB, GB)."""
    if num_bytes < 1024:
        return f"{num_bytes} B"
    elif num_bytes < 1024 * 1024:
        return f"{num_bytes / 1024:.1f} KB"
    elif num_bytes < 1024 * 1024 * 1024:
        return f"{num_bytes / (1024 * 1024):.2f} MB"
    else:
        return f"{num_bytes / (1024 * 1024 * 1024):.2f} GB"


def get_dir_size_and_count(dir_path: Path) -> Tuple[int, int]:
    """Calculates total bytes and file count within a directory tree."""
    total_bytes = 0
    file_count = 0
    if not dir_path.exists():
        return 0, 0
    for root, _, files in os.walk(dir_path):
        for f in files:
            fp = Path(root) / f
            try:
                total_bytes += fp.stat().st_size
                file_count += 1
            except (OSError, PermissionError):
                pass
    return total_bytes, file_count


def check_vault_status(vault_root: Path = DEFAULT_VAULT_ROOT, fast: bool = False) -> Dict[str, Any]:
    """
    Evaluates whether the primary market vault exists, whether the DuckDB
    database is healthy and readable, and collects telemetry.
    """
    root = Path(vault_root)
    db_file = root / "04_VAULT_DB" / "gann_market_data.duckdb"

    if not root.exists():
        return {
            "status": "MISSING_VAULT",
            "isHealthy": False,
            "vaultExists": False,
            "dbExists": False,
            "vaultPath": str(root),
            "dbPath": str(db_file),
            "recordCount": 0,
            "dateSpan": "N/A",
            "fileSizeFormatted": "0 B",
            "vaultSizeFormatted": "0 B",
            "lastBackupTime": "Never",
            "message": f"Market Data Vault folder not found at {root}. Drive may be unmounted or formatted.",
        }

    if not db_file.exists():
        return {
            "status": "MISSING_DB",
            "isHealthy": False,
            "vaultExists": True,
            "dbExists": False,
            "vaultPath": str(root),
            "dbPath": str(db_file),
            "recordCount": 0,
            "dateSpan": "N/A",
            "fileSizeFormatted": "0 B",
            "vaultSizeFormatted": format_bytes(get_dir_size_and_count(root)[0]),
            "lastBackupTime": "Never",
            "message": f"Vault directory exists, but master DuckDB database not found at {db_file}.",
        }

    # Inspect database integrity and record count
    record_count = 0
    date_span = "N/A"
    db_size = db_file.stat().st_size
    # Skip recursive directory tree walk during startup health check (Phase C)
    if fast:
        vault_size, file_count = db_size, 0
    else:
        vault_size, file_count = get_dir_size_and_count(root)

    # Check latest backup
    backup_dir = root / "05_BACKUPS"
    last_backup_time = "Never"
    if backup_dir.exists():
        backups = sorted(backup_dir.glob("*.duckdb"), key=lambda p: p.stat().st_mtime, reverse=True)
        if backups:
            mtime = datetime.fromtimestamp(backups[0].stat().st_mtime, tz=timezone.utc)
            last_backup_time = mtime.strftime("%Y-%m-%d %H:%M:%S UTC")

    if duckdb is None:
        return {
            "status": "ERROR",
            "isHealthy": False,
            "vaultExists": True,
            "dbExists": True,
            "vaultPath": str(root),
            "dbPath": str(db_file),
            "recordCount": 0,
            "dateSpan": "DuckDB driver not loaded",
            "fileSizeFormatted": format_bytes(db_size),
            "vaultSizeFormatted": format_bytes(vault_size),
            "lastBackupTime": last_backup_time,
            "message": "Vault and database detected, but the DuckDB driver is unavailable in this Python environment.",
        }

    conn = None
    _DUCKDB_LOCK.acquire()
    try:
        conn = _connect_duckdb_with_retry(db_file, read_only=True)
        # Query active lane tables consistently with _resolve_lane_table so migrated rows are never double-counted (Beta P2)
        tables = conn.execute("SHOW TABLES").fetchall()
        table_names = [t[0].lower() for t in tables]
        query_tables: List[str] = []
        for is_intra in (False, True):
            tbl = _resolve_lane_table(conn, is_intra)
            if tbl in table_names and tbl not in query_tables:
                query_tables.append(tbl)
        if query_tables:
            total_rec = 0
            min_ts = None
            max_ts = None
            for tbl in query_tables:
                row = conn.execute(f"SELECT count(*), min(timestamp), max(timestamp) FROM {tbl}").fetchone()
                if row and row[0]:
                    total_rec += int(row[0])
                    if row[1] and (min_ts is None or row[1] < min_ts):
                        min_ts = row[1]
                    if row[2] and (max_ts is None or row[2] > max_ts):
                        max_ts = row[2]
            record_count = total_rec
            if total_rec > 0:
                earliest = str(min_ts)[:10] if min_ts else "?"
                latest = str(max_ts)[:10] if max_ts else "?"
                date_span = f"{earliest} to {latest}"
    except Exception as e:
        logger.warning(f"Error querying DuckDB at {db_file}: {e}")
        return {
            "status": "CORRUPTED_OR_LOCKED",
            "isHealthy": False,
            "vaultExists": True,
            "dbExists": True,
            "vaultPath": str(root),
            "dbPath": str(db_file),
            "recordCount": 0,
            "dateSpan": "Error",
            "fileSizeFormatted": format_bytes(db_size),
            "vaultSizeFormatted": format_bytes(vault_size),
            "lastBackupTime": last_backup_time,
            "message": f"Database file exists but could not be read: {e}",
        }
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass
        _DUCKDB_LOCK.release()

    status_str = "HEALTHY" if record_count > 0 else "EMPTY_DB"
    return {
        "status": status_str,
        "isHealthy": True,
        "vaultExists": True,
        "dbExists": True,
        "vaultPath": str(root),
        "dbPath": str(db_file),
        "recordCount": record_count,
        "dateSpan": date_span,
        "fileSizeFormatted": format_bytes(db_size),
        "fileSizeBytes": db_size,
        "vaultSizeFormatted": format_bytes(vault_size),
        "totalFiles": file_count,
        "lastBackupTime": last_backup_time,
        "message": f"Vault verified with {record_count:,} market records ({date_span}).",
    }


def create_vault_structure(vault_root: Path = DEFAULT_VAULT_ROOT) -> None:
    """Ensures all standard subdirectories and README.txt exist in the vault."""
    root = Path(vault_root)
    root.mkdir(parents=True, exist_ok=True)
    for sub in REQUIRED_SUBFOLDERS:
        (root / sub).mkdir(parents=True, exist_ok=True)

    readme_path = root / "README.txt"
    if not readme_path.exists():
        readme_content = (
            "===============================================================================\n"
            "                 W.D. GANN DRAFTING DESK — DEDICATED MARKET VAULT\n"
            "===============================================================================\n\n"
            "DIRECTORY STRUCTURE:\n"
            "  - 01_DROP_INBOX/           Drop new files here for automated batch ingestion:\n"
            "      ├── nifty_index/       Place Nifty 50 historical CSV or TXT files here.\n"
            "      ├── nse_bhavcopy/      Place full NSE Bhavcopy CSV files here.\n"
            "      ├── mcx_bhavcopy/      Place MCX Bhavcopy CSV files here (Bullion filtered).\n"
            "      └── zerodha_exports/   Place manual Kite CSV exports here.\n"
            "  - 02_PROCESSED_ARCHIVE/    Files moved here automatically after clean ingestion.\n"
            "  - 03_FAILED_OR_SKIPPED/    Corrupted or non-conforming files isolated here.\n"
            "  - 04_VAULT_DB/             Master DuckDB database (gann_market_data.duckdb).\n"
            "  - 05_BACKUPS/              Automated timestamped snapshots.\n\n"
            "BACKUP & RECOVERY:\n"
            "  Use the 'Vault Backup & Recovery' menu in the Graph App to export to USB\n"
            "  or create an email zip bundle at any time.\n"
            "===============================================================================\n"
        )
        readme_path.write_text(readme_content, encoding="utf-8")


def export_full_vault(
    target_parent_dir: str,
    vault_root: Path = DEFAULT_VAULT_ROOT
) -> Dict[str, Any]:
    """
    Copies the complete vault directory structure to an external drive (pendrive/HDD)
    under a timestamped backup directory: GannMarketVault_Backup_YYYYMMDD_HHMMSS.
    """
    root = Path(vault_root)
    if not root.exists():
        return {
            "success": False,
            "message": f"Cannot export vault: Source vault root {root} does not exist."
        }

    dest_parent = Path(target_parent_dir)
    # Self-containment guard: never export vault into itself or a subdirectory of itself (Beta P2)
    try:
        root_resolved = root.resolve()
        dest_resolved = dest_parent.resolve()
        if dest_resolved == root_resolved or root_resolved in dest_resolved.parents:
            return {
                "success": False,
                "message": "Destination folder cannot be inside the Market Vault directory. Please choose an external drive or separate folder.",
            }
    except Exception:
        pass
    if not dest_parent.exists():
        try:
            dest_parent.mkdir(parents=True, exist_ok=True)
        except Exception as e:
            return {
                "success": False,
                "message": f"Target drive/directory {target_parent_dir} is not accessible: {e}"
            }

    timestamp_str = datetime.now().strftime("%Y%m%d_%H%M%S")
    dest_vault = dest_parent / f"GannMarketVault_Backup_{timestamp_str}"

    try:
        dest_vault.mkdir(parents=True, exist_ok=True)
    except Exception as e:
        return {
            "success": False,
            "message": f"Failed to create target folder {dest_vault}: {e}"
        }

    logger.info(f"Exporting complete vault from {root} to {dest_vault}...")

    files_copied = 0
    total_bytes = 0

    # Lock DuckDB & checkpoint WAL before copying vault files to prevent WinError 32 / torn copies (P0-5)
    with _DUCKDB_LOCK:
        _checkpoint_duckdb(root / "04_VAULT_DB" / "gann_market_data.duckdb")
        for item in root.iterdir():
            dest_item = dest_vault / item.name
            try:
                if item.is_dir():
                    shutil.copytree(item, dest_item, dirs_exist_ok=True)
                    bytes_sub, count_sub = get_dir_size_and_count(dest_item)
                    files_copied += count_sub
                    total_bytes += bytes_sub
                elif item.is_file():
                    shutil.copy2(item, dest_item)
                    files_copied += 1
                    total_bytes += item.stat().st_size
            except Exception as e:
                logger.error(f"Error copying {item} to {dest_item}: {e}")

    # Write export manifest
    manifest = {
        "exportType": "FULL_VAULT_EXTERNAL_BACKUP",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "sourceVault": str(root),
        "destinationPath": str(dest_vault),
        "filesCopied": files_copied,
        "totalBytes": total_bytes,
        "formattedSize": format_bytes(total_bytes),
    }
    try:
        manifest_path = dest_vault / "BACKUP_MANIFEST.json"
        manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    except Exception:
        pass

    return {
        "success": True,
        "targetPath": str(dest_vault),
        "filesCopied": files_copied,
        "totalBytes": total_bytes,
        "formattedSize": format_bytes(total_bytes),
        "message": (
            f"Successfully exported entire vault ({files_copied} files, "
            f"{format_bytes(total_bytes)}) to: {dest_vault}"
        ),
    }


def export_mail_bundle(
    target_dir: str,
    vault_root: Path = DEFAULT_VAULT_ROOT
) -> Dict[str, Any]:
    """
    Creates a compressed ZIP archive containing the DuckDB database,
    README.txt, and a telemetry manifest suitable for emailing.
    Includes a file-size warning if it exceeds typical 25 MB email limits.
    """
    root = Path(vault_root)
    db_file = root / "04_VAULT_DB" / "gann_market_data.duckdb"

    if not db_file.exists():
        return {
            "success": False,
            "message": f"Database file not found at {db_file}. Cannot create mail bundle."
        }

    dest_folder = Path(target_dir)
    if not dest_folder.exists():
        try:
            dest_folder.mkdir(parents=True, exist_ok=True)
        except Exception as e:
            return {
                "success": False,
                "message": f"Target folder {dest_folder} cannot be accessed: {e}"
            }

    timestamp_str = datetime.now().strftime("%Y%m%d_%H%M%S")
    zip_path = dest_folder / f"GannVault_MailBundle_{timestamp_str}.zip"

    # Query record count for manifest
    status = check_vault_status(vault_root)
    manifest = {
        "bundleType": "GANN_VAULT_EMAIL_BUNDLE",
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "recordCount": status.get("recordCount", 0),
        "dateSpan": status.get("dateSpan", "N/A"),
        "rawDbSizeBytes": status.get("fileSizeBytes", db_file.stat().st_size),
        "instructions": (
            "To restore this bundle, launch the W.D. Gann Digital Drafting Desk, "
            "open 'Vault Backup & Recovery', and choose 'Restore from External Backup', "
            "selecting this .zip file."
        )
    }

    try:
        with _DUCKDB_LOCK:
            _checkpoint_duckdb(db_file)
            with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
                # Add DuckDB database
                zf.write(db_file, arcname="04_VAULT_DB/gann_market_data.duckdb")

                # Check if WAL file exists and add it
                wal_file = root / "04_VAULT_DB" / "gann_market_data.duckdb.wal"
                if wal_file.exists() and wal_file.stat().st_size > 0:
                    zf.write(wal_file, arcname="04_VAULT_DB/gann_market_data.duckdb.wal")

                # Add README if present
                readme_file = root / "README.txt"
                if readme_file.exists():
                    zf.write(readme_file, arcname="README.txt")

                # Include user workspace, drawings, seeds, custom sheets, menu labels, timeframes & TBD configs (Phase B)
                user_json_files = [
                    "script_workspaces.json",
                    "line_drawings.json",
                    "tiered_seeds.json",
                    "custom_overlay_sheets.json",
                    "menu_labels.json",
                    "custom_timeframes.json",
                    "ephemeris_cache/tbd_configs.json",
                ]
                for rel_json in user_json_files:
                    json_path = root / rel_json
                    if json_path.exists() and json_path.is_file():
                        zf.write(json_path, arcname=rel_json)

                # Add manifest
                zf.writestr("VAULT_MANIFEST.json", json.dumps(manifest, indent=2))
    except Exception as e:
        return {
            "success": False,
            "message": f"Failed while writing compressed zip archive: {e}"
        }

    zip_size = zip_path.stat().st_size
    formatted_size = format_bytes(zip_size)
    exceeds_email_limit = zip_size > EMAIL_ATTACHMENT_LIMIT_BYTES

    if exceeds_email_limit:
        size_mb = zip_size / (1024 * 1024)
        warning_msg = (
            f"Created bundle ({formatted_size}), but it exceeds standard 25 MB email "
            f"attachment limits ({size_mb:.1f} MB). We recommend uploading to Google Drive/Dropbox "
            f"or using 'Export Full Vault' directly to a USB drive."
        )
    else:
        warning_msg = (
            f"Mail bundle created successfully ({formatted_size})! "
            f"It is well within the 25 MB email attachment limit and ready to attach."
        )

    return {
        "success": True,
        "zipPath": str(zip_path),
        "sizeBytes": zip_size,
        "formattedSize": formatted_size,
        "exceedsEmailLimit": exceeds_email_limit,
        "recordCount": status.get("recordCount", 0),
        "dateSpan": status.get("dateSpan", "N/A"),
        "message": warning_msg,
    }


def restore_vault(
    source_path: str,
    vault_root: Path = DEFAULT_VAULT_ROOT
) -> Dict[str, Any]:
    """
    Restores the vault from an external backup.
    Supports:
      1. A directory (mirrored vault or backup folder containing 04_VAULT_DB or .duckdb).
      2. A .zip archive (such as a mail bundle or zipped vault).
      3. A single .duckdb file directly.
    Verifies database integrity after extraction.
    """
    src = Path(source_path)
    root = Path(vault_root)

    if not src.exists():
        return {
            "success": False,
            "message": f"Selected backup source does not exist: {src}"
        }

    create_vault_structure(root)
    db_dest = root / "04_VAULT_DB" / "gann_market_data.duckdb"
    wal_dest = root / "04_VAULT_DB" / "gann_market_data.duckdb.wal"

    with _DUCKDB_LOCK:
        # Temporary backup of existing DB if present
        existing_db = db_dest if db_dest.exists() else None
        temp_safety_backup = None
        if existing_db:
            _checkpoint_duckdb(existing_db)
            temp_safety_backup = root / "05_BACKUPS" / f"safety_pre_restore_{int(time.time())}.duckdb"
            try:
                shutil.copy2(existing_db, temp_safety_backup)
            except Exception:
                pass

        # Remove any stale .wal file before restoring so DuckDB never replays old WAL onto restored DB (P0-5)
        if wal_dest.exists():
            try:
                wal_dest.unlink()
            except Exception:
                pass

        restored_db_found = False
        whitelisted_json_files = {
            "script_workspaces.json",
            "line_drawings.json",
            "tiered_seeds.json",
            "custom_overlay_sheets.json",
            "menu_labels.json",
            "custom_timeframes.json",
            "ephemeris_cache/tbd_configs.json",
        }
        staged_dir: Optional[Path] = None
        staged_json_copies: List[tuple] = []

        try:
            # Case A: Source is a .zip file (Mail Bundle or compressed archive)
            # Stage extraction BEFORE touching live JSON files so failed DB verification never corrupts live configs (Beta P1-7)
            if src.is_file() and src.suffix.lower() == ".zip":
                logger.info(f"Restoring vault from zip bundle: {src}")
                stage_ts = datetime.now().strftime("%Y%m%d_%H%M%S")
                staged_dir = (root / "05_BACKUPS") / f"_restore_stage_{stage_ts}"
                staged_dir.mkdir(parents=True, exist_ok=True)
                stage_resolved = staged_dir.resolve()
                with zipfile.ZipFile(src, "r") as zf:
                    for member in zf.namelist():
                        norm_member = member.replace("\\", "/")
                        if norm_member.endswith("/"):
                            continue
                        # Zip-Slip path-traversal guard (Phase A Security Hardening)
                        target_resolved = (staged_dir / norm_member).resolve()
                        if target_resolved != stage_resolved and stage_resolved not in target_resolved.parents:
                            logger.warning(f"Skipping unsafe zip entry outside vault root: {member}")
                            continue
                        if norm_member.endswith("gann_market_data.duckdb"):
                            zf.extract(member, staged_dir)
                            shutil.move(str(staged_dir / member), str(db_dest))
                            restored_db_found = True
                        elif norm_member.endswith("gann_market_data.duckdb.wal"):
                            zf.extract(member, staged_dir)
                            shutil.move(str(staged_dir / member), str(wal_dest))
                        else:
                            # Match canonical whitelisted JSONs even if nested inside a top-level backup folder
                            matched_rel = None
                            for wl in whitelisted_json_files:
                                if norm_member == wl or norm_member.endswith("/" + wl):
                                    matched_rel = wl
                                    break
                            if matched_rel:
                                zf.extract(member, staged_dir)
                                staged_json_copies.append((staged_dir / member, root / matched_rel))
                            elif norm_member == "README.txt" or norm_member.endswith("/README.txt"):
                                zf.extract(member, staged_dir)
                                staged_json_copies.append((staged_dir / member, root / "README.txt"))

            # Case B: Source is a single .duckdb file
            elif src.is_file() and (src.suffix.lower() == ".duckdb" or src.name.endswith(".db")):
                logger.info(f"Restoring master vault directly from database file: {src}")
                shutil.copy2(src, db_dest)
                restored_db_found = True

            # Case C: Source is a directory (Folder backup from Pendrive/HDD)
            elif src.is_dir():
                logger.info(f"Restoring vault from directory tree: {src}")
                nested_db = src / "04_VAULT_DB" / "gann_market_data.duckdb"
                direct_db = src / "gann_market_data.duckdb"
                any_duckdbs = list(src.rglob("*.duckdb"))

                target_db_source = None
                if nested_db.exists():
                    target_db_source = nested_db
                elif direct_db.exists():
                    target_db_source = direct_db
                elif any_duckdbs:
                    target_db_source = any_duckdbs[0]

                if target_db_source and target_db_source.exists():
                    shutil.copy2(target_db_source, db_dest)
                    restored_db_found = True

                # Queue whitelisted user JSONs & README for copy AFTER DB verification succeeds (Beta P1-2)
                for wl in whitelisted_json_files:
                    src_json = src / wl
                    if src_json.exists() and src_json.is_file():
                        staged_json_copies.append((src_json, root / wl))
                if (src / "README.txt").exists():
                    staged_json_copies.append((src / "README.txt", root / "README.txt"))

            if not restored_db_found or not db_dest.exists():
                if temp_safety_backup and temp_safety_backup.exists():
                    shutil.copy2(temp_safety_backup, db_dest)
                return {
                    "success": False,
                    "message": (
                        f"Could not locate a valid 'gann_market_data.duckdb' file inside "
                        f"the selected source ({src.name})."
                    )
                }

            # Verify restored database BEFORE applying user JSONs / folders (Beta P1-7)
            verification = check_vault_status(vault_root)
            if not verification.get("isHealthy", False):
                if temp_safety_backup and temp_safety_backup.exists():
                    shutil.copy2(temp_safety_backup, db_dest)
                return {
                    "success": False,
                    "message": f"Restored database could not be verified: {verification.get('message')}"
                }

            # DB verified healthy — now safely restore whitelisted JSON configs, ephemeris_cache & folders
            for src_f, dst_f in staged_json_copies:
                try:
                    dst_f.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(src_f, dst_f)
                except Exception as copy_err:
                    logger.warning(f"Could not restore config {dst_f.name}: {copy_err}")

            if src.is_dir():
                for sub in ["01_DROP_INBOX", "02_PROCESSED_ARCHIVE", "03_FAILED_OR_SKIPPED", "ephemeris_cache"]:
                    sub_src = src / sub
                    if sub_src.exists():
                        shutil.copytree(sub_src, root / sub, dirs_exist_ok=True)

            return {
                "success": True,
                "vaultPath": str(root),
                "recordCount": verification.get("recordCount", 0),
                "dateSpan": verification.get("dateSpan", "N/A"),
                "fileSizeFormatted": verification.get("fileSizeFormatted", "0 B"),
                "message": (
                    f"Vault restored and verified successfully! Loaded {verification.get('recordCount', 0):,} "
                    f"market records spanning {verification.get('dateSpan', 'N/A')}."
                )
            }
        except Exception as e:
            logger.error(f"Failed to restore vault from {src}: {e}")
            if temp_safety_backup and temp_safety_backup.exists():
                try:
                    shutil.copy2(temp_safety_backup, db_dest)
                except Exception:
                    pass
            return {
                "success": False,
                "message": f"Unexpected error while restoring vault: {e}"
            }
        finally:
            if staged_dir and staged_dir.exists():
                try:
                    shutil.rmtree(staged_dir, ignore_errors=True)
                except Exception:
                    pass


def initialize_fresh_vault(vault_root: Path = DEFAULT_VAULT_ROOT) -> Dict[str, Any]:
    """
    Initializes a clean, standard vault directory layout and bootstraps
    an empty DuckDB database with the market_data schema.
    """
    root = Path(vault_root)
    try:
        create_vault_structure(root)
        db_file = root / "04_VAULT_DB" / "gann_market_data.duckdb"

        if duckdb:
            with _DUCKDB_LOCK:
                conn = None
                try:
                    conn = _connect_duckdb_with_retry(db_file, read_only=False)
                    conn.execute("""
                        CREATE TABLE IF NOT EXISTS market_data (
                            symbol VARCHAR NOT NULL,
                            exchange VARCHAR NOT NULL,
                            instrument_token BIGINT NOT NULL,
                            timestamp TIMESTAMP NOT NULL,
                            open DOUBLE NOT NULL CHECK (open > 0),
                            high DOUBLE NOT NULL CHECK (high > 0),
                            low DOUBLE NOT NULL CHECK (low > 0),
                            close DOUBLE NOT NULL CHECK (close > 0),
                            volume BIGINT DEFAULT 0,
                            oi BIGINT DEFAULT 0,
                            asset_class VARCHAR DEFAULT 'INDEX',
                            segment VARCHAR DEFAULT 'INDICES',
                            timeframe VARCHAR DEFAULT '1D',
                            CHECK (high >= low),
                            PRIMARY KEY (instrument_token, timestamp, timeframe)
                        )
                    """)
                    conn.execute("""
                        CREATE TABLE IF NOT EXISTS instruments_meta (
                            instrument_token BIGINT PRIMARY KEY,
                            exchange_token VARCHAR,
                            tradingsymbol VARCHAR NOT NULL,
                            name VARCHAR,
                            exchange VARCHAR NOT NULL,
                            segment VARCHAR,
                            instrument_type VARCHAR,
                            expiry DATE,
                            strike DOUBLE DEFAULT 0.0,
                            lot_size INTEGER DEFAULT 1,
                            tick_size DOUBLE DEFAULT 0.05,
                            last_synced_at TIMESTAMP,
                            is_active BOOLEAN DEFAULT TRUE
                        )
                    """)
                finally:
                    if conn is not None:
                        try:
                            conn.close()
                        except Exception:
                            pass

        status = check_vault_status(root)
        return {
            "success": True,
            "vaultPath": str(root),
            "dbPath": str(db_file),
            "message": f"Fresh Market Data Vault initialized successfully at {root}."
        }
    except Exception as e:
        return {
            "success": False,
            "message": f"Failed to initialize fresh vault: {e}"
        }


def query_vault_candles(
    symbol: str = "NIFTY 50",
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    limit: Optional[int] = None,
    timeframe: str = "1D",
    vault_root: Path = DEFAULT_VAULT_ROOT
) -> Dict[str, Any]:
    """
    Queries historical candlestick rows from the DuckDB master vault
    strictly isolated by requested timeframe so daily (1D) data NEVER leaks
    into intraday timeframes (60m, 15m, 5m, 1m).
    """
    db_file = resolve_vault_db_path(vault_root)

    if not db_file or not db_file.exists():
        return {
            "success": False,
            "candles": [],
            "totalCount": 0,
            "timeframe": timeframe,
            "message": f"Vault database not found at {db_file or vault_root}"
        }

    if duckdb is None:
        return {
            "success": False,
            "candles": [],
            "totalCount": 0,
            "timeframe": timeframe,
            "message": "DuckDB driver not loaded in Python environment"
        }

    # Hard Indian market whitelist & bullion exclusion guard on direct candle queries
    if is_bullion_or_excluded(symbol):
        return {
            "success": False,
            "symbol": symbol,
            "timeframe": timeframe,
            "lane": get_timeframe_lane(timeframe),
            "candles": [],
            "totalCount": 0,
            "message": f"Instrument '{symbol}' is excluded under strict gold/silver/bullion exclusion policy.",
        }
    if not is_permitted_indian_instrument(symbol):
        return {
            "success": False,
            "symbol": symbol,
            "timeframe": timeframe,
            "lane": get_timeframe_lane(timeframe),
            "candles": [],
            "totalCount": 0,
            "message": f"Instrument '{symbol}' is outside the permitted Indian market universe (NSE/BSE indices, NIFTY 50 options, MCX energy & base metals).",
        }

    req_tf, lane, req_minutes = parse_timeframe_spec(timeframe or "1D")
    is_intraday_req = lane == "INTRADAY"

    conn = None
    _DUCKDB_LOCK.acquire()
    try:
        conn = _connect_duckdb_with_retry(db_file, read_only=True)
        target_table = _resolve_lane_table(conn, is_intraday_req)

        cols = [r[0].lower() for r in conn.execute(f"DESCRIBE {target_table}").fetchall()]
        has_tf_col = "timeframe" in cols

        selected_source_tf = None
        if has_tf_col:
            # Scan stored timeframes and strictly isolate HTF vs INTRADAY lane
            stored_tfs_rows = conn.execute(
                f"SELECT DISTINCT COALESCE(timeframe, '1D') FROM {target_table} WHERE symbol = ?",
                [symbol],
            ).fetchall()
            stored_tfs = {str(r[0]) for r in stored_tfs_rows if r[0]}
            selected_source_tf = _select_source_timeframe(req_tf, lane, req_minutes, stored_tfs)

            if selected_source_tf is None:
                lane_stored = sorted(st for st in stored_tfs if parse_timeframe_spec(st)[1] == lane)
                avail_str = ", ".join(lane_stored) if lane_stored else "none"
                return {
                    "success": True,
                    "symbol": symbol,
                    "timeframe": req_tf,
                    "lane": lane,
                    "sourceTimeframe": None,
                    "candles": [],
                    "totalCount": 0,
                    "startDate": "N/A",
                    "endDate": "N/A",
                    "message": f"No {req_tf} ({lane}) data stored in vault for {symbol} (lane stored: {avail_str})."
                }

        query = [f"SELECT timestamp, open, high, low, close, volume, exchange, symbol FROM {target_table} WHERE symbol = ?"]
        params: List[Any] = [symbol]

        if has_tf_col and selected_source_tf:
            query.append("AND COALESCE(timeframe, '1D') = ?")
            params.append(selected_source_tf)
        elif is_intraday_req:
            # Legacy table without timeframe column: reject midnight-only daily bars for intraday queries
            query.append("AND (EXTRACT(HOUR FROM timestamp) != 0 OR EXTRACT(MINUTE FROM timestamp) != 0)")
        else:
            # Legacy HTF safeguard: keep daily EOD bars separate from intraday minute bars
            query.append("AND EXTRACT(HOUR FROM timestamp) = 0 AND EXTRACT(MINUTE FROM timestamp) = 0")

        if start_date:
            query.append("AND timestamp >= ?")
            params.append(start_date)
        if end_date:
            query.append("AND timestamp <= ?")
            params.append(end_date)

        try:
            limit_int = int(limit) if limit is not None else 0
        except (TypeError, ValueError):
            limit_int = 0

        if limit_int > 0:
            # Fetch the LATEST N bars (DESC LIMIT) then re-sort ascending for chart rendering
            inner_sql = " ".join(query) + " ORDER BY timestamp DESC LIMIT ?"
            sql = f"SELECT * FROM ({inner_sql}) sub ORDER BY timestamp ASC"
            params.append(limit_int)
        else:
            query.append("ORDER BY timestamp ASC")
            sql = " ".join(query)
        rows = conn.execute(sql, params).fetchall()

        if len(rows) == 0:
            return {
                "success": True,
                "symbol": symbol,
                "timeframe": req_tf,
                "sourceTimeframe": selected_source_tf,
                "candles": [],
                "totalCount": 0,
                "startDate": "N/A",
                "endDate": "N/A",
                "message": f"No {req_tf} data stored in vault for {symbol}."
            }

        candles = []
        for r in rows:
            if r[4] is None:
                continue
            c = float(r[4])
            if not math.isfinite(c) or c <= 0:
                continue
            o = float(r[1]) if r[1] is not None else 0.0
            h = float(r[2]) if r[2] is not None else 0.0
            l = float(r[3]) if r[3] is not None else 0.0
            v = int(r[5]) if r[5] is not None and math.isfinite(float(r[5])) else 0

            # Complete Zero-OHL & NaN/Infinity normalization
            if not math.isfinite(o) or o <= 0:
                o = c
            if not math.isfinite(h) or h <= 0:
                h = max(o, c)
            if not math.isfinite(l) or l <= 0:
                l = min(o, c)
            h = max(h, o, c)
            l = min(l, o, c)

            ts_dt = r[0]
            if is_intraday_req:
                ts_str = ts_dt.strftime("%Y-%m-%d %H:%M:%S") if hasattr(ts_dt, "strftime") else str(ts_dt)[:19]
            else:
                ts_str = ts_dt.strftime("%Y-%m-%d") if hasattr(ts_dt, "strftime") else str(ts_dt)[:10]

            candles.append({
                "timestamp": ts_str,
                "open": o,
                "high": h,
                "low": l,
                "close": c,
                "volume": v,
                "exchange": str(r[6]) if len(r) > 6 and r[6] else "",
                "symbol": str(r[7]) if len(r) > 7 and r[7] else symbol,
            })

        return {
            "success": True,
            "symbol": symbol,
            "timeframe": req_tf,
            "sourceTimeframe": selected_source_tf or ("1D" if not is_intraday_req else req_tf),
            "candles": candles,
            "totalCount": len(candles),
            "startDate": candles[0]["timestamp"] if candles else "N/A",
            "endDate": candles[-1]["timestamp"] if candles else "N/A",
            "message": f"Retrieved {len(candles)} {req_tf} bars for {symbol}."
        }
    except Exception as e:
        logger.error(f"Error querying vault candles: {e}")
        return {
            "success": False,
            "symbol": symbol,
            "timeframe": req_tf,
            "candles": [],
            "totalCount": 0,
            "message": f"Query failed: {e}"
        }
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass
        _DUCKDB_LOCK.release()


def list_vault_series(vault_root: Path = DEFAULT_VAULT_ROOT) -> Dict[str, Any]:
    """
    Scans the master DuckDB vault and returns distinct instruments/series
    available for charting, strictly filtering out GOLD, SILVER, and BULLION.
    """
    db_file = resolve_vault_db_path(vault_root)

    if not db_file or not db_file.exists():
        return {
            "success": False,
            "series": [],
            "totalCount": 0,
            "message": f"Vault database not found at {db_file or vault_root}"
        }

    if duckdb is None:
        return {
            "success": False,
            "series": [],
            "totalCount": 0,
            "message": "DuckDB driver not loaded in Python environment"
        }

    conn = None
    _DUCKDB_LOCK.acquire()
    try:
        conn = _connect_duckdb_with_retry(db_file, read_only=True)
        tables = [t[0].lower() for t in conn.execute("SHOW TABLES").fetchall()]
        candidate_tables: List[str] = []
        for is_intra in (False, True):
            tbl = _resolve_lane_table(conn, is_intra)
            if tbl in tables and tbl not in candidate_tables:
                candidate_tables.append(tbl)
        if not candidate_tables:
            return {
                "success": False,
                "series": [],
                "totalCount": 0,
                "message": "market_data table not found in vault database."
            }

        # Check if instruments_meta exists for optional metadata enrichment
        has_meta = "instruments_meta" in tables

        # Build metadata map if instruments_meta exists
        meta_map = {}
        if has_meta:
            try:
                m_rows = conn.execute("SELECT instrument_token, expiry, strike FROM instruments_meta").fetchall()
                for mr in m_rows:
                    tok, exp, strk = mr[0], mr[1], mr[2]
                    meta_map[int(tok)] = {
                        "expiry": exp.strftime("%Y-%m-%d") if hasattr(exp, "strftime") else (str(exp)[:10] if exp else None),
                        "strike": float(strk) if strk is not None else None
                    }
            except Exception:
                pass

        # Query across all present lane tables and merge by (symbol, exchange) (Phase B)
        merged_series: Dict[str, Dict[str, Any]] = {}
        for tbl in candidate_tables:
            cols = [r[0].lower() for r in conn.execute(f"DESCRIBE {tbl}").fetchall()]
            has_tf_col = "timeframe" in cols
            default_tf = "1m" if tbl == "market_data_intraday" else "1D"
            tf_select = f"LIST(DISTINCT COALESCE(timeframe, '{default_tf}')) as timeframes" if has_tf_col else f"['{default_tf}'] as timeframes"

            sql = f"""
                SELECT 
                    symbol, 
                    exchange, 
                    instrument_token, 
                    asset_class, 
                    segment, 
                    count(*) as row_count,
                    min(timestamp) as earliest, 
                    max(timestamp) as latest,
                    {tf_select}
                FROM {tbl}
                WHERE UPPER(symbol) NOT LIKE '%GOLD%'
                  AND UPPER(symbol) NOT LIKE '%SILVER%'
                  AND UPPER(symbol) NOT LIKE '%BULLION%'
                  AND UPPER(symbol) NOT LIKE '%BULLDEX%'
                  AND UPPER(symbol) NOT LIKE '%XAU%'
                  AND UPPER(symbol) NOT LIKE '%XAG%'
                  AND UPPER(symbol) NOT LIKE '%XPT%'
                  AND UPPER(symbol) NOT LIKE '%XPD%'
                  AND UPPER(symbol) NOT LIKE '%PLATINUM%'
                  AND UPPER(symbol) NOT LIKE '%PALLADIUM%'
                GROUP BY symbol, exchange, instrument_token, asset_class, segment
                ORDER BY symbol ASC
            """
            rows = conn.execute(sql).fetchall()

            for r in rows:
                sym, exch, token, asset_cls, seg, count, earliest, latest, tfs = r
                # Strict Indian market whitelist + hard bullion exclusion before UI listing
                if not is_permitted_indian_instrument(sym, exch, asset_cls, seg):
                    continue
                exch_clean = exch or "NSE"
                key = f"{exch_clean}:{sym}"
                token_int = int(token) if token is not None else 0
                earliest_str = earliest.strftime("%Y-%m-%d") if hasattr(earliest, "strftime") else str(earliest)[:10]
                latest_str = latest.strftime("%Y-%m-%d") if hasattr(latest, "strftime") else str(latest)[:10]
                extra_meta = meta_map.get(token_int, {})
                tf_list = [str(tf) for tf in (list(tfs) if isinstance(tfs, (list, tuple)) else [default_tf]) if tf]

                existing = merged_series.get(key)
                if existing is None:
                    merged_series[key] = {
                        "seriesId": key,
                        "symbol": sym,
                        "exchange": exch_clean,
                        "instrumentToken": token_int,
                        "assetClass": asset_cls or "INDEX",
                        "segment": seg or "INDICES",
                        "rowCount": int(count),
                        "earliestDate": earliest_str,
                        "latestDate": latest_str,
                        "timeframes": sorted(set(tf_list)),
                        "expiry": extra_meta.get("expiry"),
                        "strike": extra_meta.get("strike"),
                    }
                else:
                    existing["rowCount"] += int(count)
                    if earliest_str and (not existing["earliestDate"] or earliest_str < existing["earliestDate"]):
                        existing["earliestDate"] = earliest_str
                    if latest_str and (not existing["latestDate"] or latest_str > existing["latestDate"]):
                        existing["latestDate"] = latest_str
                    existing["timeframes"] = sorted(set(existing["timeframes"]) | set(tf_list))
                    if not existing["expiry"] and extra_meta.get("expiry"):
                        existing["expiry"] = extra_meta.get("expiry")
                    if existing["strike"] is None and extra_meta.get("strike") is not None:
                        existing["strike"] = extra_meta.get("strike")

        series_list = []
        for item in sorted(merged_series.values(), key=lambda x: str(x["symbol"])):
            tf_list = item["timeframes"]
            item["htfTimeframes"] = [tf for tf in tf_list if get_timeframe_lane(tf) == "HTF"]
            item["intradayTimeframes"] = [tf for tf in tf_list if get_timeframe_lane(tf) == "INTRADAY"]
            series_list.append(item)

        return {
            "success": True,
            "series": series_list,
            "totalCount": len(series_list),
            "message": f"Found {len(series_list)} available series in vault."
        }
    except Exception as e:
        logger.error(f"Error listing vault series: {e}")
        return {
            "success": False,
            "series": [],
            "totalCount": 0,
            "message": f"Query failed: {e}"
        }
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass
        _DUCKDB_LOCK.release()


def process_drop_inbox(vault_root: Path = DEFAULT_VAULT_ROOT) -> Dict[str, Any]:
    """
    Scans 01_DROP_INBOX and its subdirectories for pending market data files:
      - NIFTY Historical CSVs/TXTs (01_DROP_INBOX/nifty_index)
      - NSE Bhavcopy CSVs (01_DROP_INBOX/nse_bhavcopy)
      - MCX Bhavcopy CSVs (01_DROP_INBOX/mcx_bhavcopy)
      - Loose CSV/TXT files dropped directly into 01_DROP_INBOX root
    Normalizes zero-OHL anomalies, strictly enforces Bullion exclusions (rejection of GOLD/SILVER),
    inserts records into DuckDB with deduplication, and moves ingested files to 02_PROCESSED_ARCHIVE.
    """
    root = Path(vault_root)
    inbox = root / "01_DROP_INBOX"
    archive_root = root / "02_PROCESSED_ARCHIVE"
    db_file = root / "04_VAULT_DB" / "gann_market_data.duckdb"

    if duckdb is None:
        return {"success": False, "processed": 0, "skipped": 0, "rows": 0, "message": "DuckDB driver not loaded in Python environment."}
    if not inbox.exists():
        return {"success": False, "processed": 0, "skipped": 0, "rows": 0, "message": f"Inbox not found at {inbox}"}
    if not db_file.exists():
        return {"success": False, "processed": 0, "skipped": 0, "rows": 0, "message": f"Database file not found at {db_file}"}

    # Prevent overlapping inbox scans / moves across startup, 3-hour, close, and manual triggers (P1-3)
    if not _INBOX_SYNC_LOCK.acquire(blocking=False):
        return {"success": True, "processed": 0, "skipped": 0, "rows": 0, "message": "Vault sync already in progress."}

    total_processed = 0
    total_skipped = 0
    total_rows = 0
    conn = None
    try:
        # Extract any .zip Bhavcopy archives safely before scanning CSV/TXT files (P0-2)
        _safe_extract_inbox_zips(inbox, archive_root)

        # Find pending files
        raw_files = list(inbox.rglob("*.csv")) + list(inbox.rglob("*.CSV")) + \
                    list(inbox.rglob("*.txt")) + list(inbox.rglob("*.TXT"))
        pending_files = sorted(list({p.resolve() for p in raw_files if p.is_file()}))

        if not pending_files:
            return {"success": True, "processed": 0, "skipped": 0, "rows": 0, "message": "No pending files found in inbox."}

        logger.info(f"[DROP_INBOX] Found {len(pending_files)} files in inbox. Commencing automated ingestion...")

        # Route loose files placed directly in 01_DROP_INBOX root to appropriate subfolders
        for pf in list(pending_files):
            if pf.parent.resolve() == inbox.resolve():
                dest_subfolder = "nifty_index"
                try:
                    with open(pf, "r", encoding="utf-8-sig", errors="ignore") as f:
                        first_line = (f.readline() or "").upper()
                    if (
                        "TRADGS" in first_line
                        or "TRADDT" in first_line
                        or "TCKRSYMB" in first_line
                        or "INSTRUMENT" in first_line
                        or ("SYMBOL" in first_line and "SERIES" in first_line)
                    ):
                        dest_subfolder = "nse_bhavcopy"
                    elif "MCX" in first_line or any(u in first_line for u in ["CRUDEOIL", "NATURALGAS", "COPPER", "ZINC", "LEAD", "ALUMINIUM"]):
                        dest_subfolder = "mcx_bhavcopy"
                    elif "DATE" in first_line and ("CLOSE" in first_line or "SHARES" in first_line or "TURNOVER" in first_line):
                        dest_subfolder = "nifty_index"
                except Exception:
                    pass
                target_sub = inbox / dest_subfolder
                target_sub.mkdir(parents=True, exist_ok=True)
                new_path = target_sub / pf.name
                try:
                    shutil.move(str(pf), str(new_path))
                    logger.info(f"[DROP_INBOX] Routed loose file {pf.name} -> {dest_subfolder}/")
                except Exception as e:
                    logger.error(f"[DROP_INBOX] Could not route loose file {pf.name}: {e}")

        # Import zerodha_sync engine
        try:
            import zerodha_sync
        except ImportError:
            try:
                from . import zerodha_sync
            except ImportError:
                sys.path.insert(0, str(Path(__file__).resolve().parent))
                import zerodha_sync

        # Connect to DuckDB with process-wide RLock + retry and guarantee conn.close() INSIDE _DUCKDB_LOCK (Phase A)
        with _DUCKDB_LOCK:
            try:
                try:
                    conn = _connect_duckdb_with_retry(db_file, read_only=False, attempts=5)
                except Exception as lock_err:
                    return {
                        "success": False,
                        "processed": 0,
                        "skipped": 0,
                        "rows": 0,
                        "message": f"Could not acquire write connection to DuckDB: {lock_err}"
                    }

                # Ensure instruments_meta & market_data schema exist even on freshly initialized vaults (P0-1)
                if hasattr(zerodha_sync, "ensure_duckdb_schema"):
                    zerodha_sync.ensure_duckdb_schema(conn)

                failed_root = root / "03_FAILED_OR_SKIPPED"
                failed_root.mkdir(parents=True, exist_ok=True)

                # Ingest Nifty Index subfolder
                nifty_sub = inbox / "nifty_index"
                if nifty_sub.exists() and any(nifty_sub.iterdir()):
                    res = zerodha_sync.import_nifty_dir(
                        conn,
                        dir_path=str(nifty_sub),
                        archive_dir=str(archive_root / "nifty_index"),
                        failed_dir=str(failed_root),
                    )
                    total_processed += res.get("processed", 0)
                    total_skipped += res.get("skipped", 0)
                    total_rows += res.get("rows", 0)

                # Ingest NSE Bhavcopy subfolder
                nse_sub = inbox / "nse_bhavcopy"
                if nse_sub.exists() and any(nse_sub.iterdir()):
                    res = zerodha_sync.import_nse_bhavcopy(
                        conn,
                        dir_path=str(nse_sub),
                        archive_dir=str(archive_root / "nse_bhavcopy"),
                        failed_dir=str(failed_root),
                    )
                    total_processed += res.get("processed", 0)
                    total_skipped += res.get("skipped", 0)
                    total_rows += res.get("rows", 0)

                # Ingest MCX Bhavcopy subfolder
                mcx_sub = inbox / "mcx_bhavcopy"
                if mcx_sub.exists() and any(mcx_sub.iterdir()):
                    res = zerodha_sync.import_mcx_bhavcopy(
                        conn,
                        dir_path=str(mcx_sub),
                        archive_dir=str(archive_root / "mcx_bhavcopy"),
                        failed_dir=str(failed_root),
                    )
                    total_processed += res.get("processed", 0)
                    total_skipped += res.get("skipped", 0)
                    total_rows += res.get("rows", 0)

                # Route Zerodha Exports / API subfolder safely with strict bullion & symbol validation (Beta P0)
                zerodha_sub = inbox / "zerodha_exports_or_api"
                if zerodha_sub.exists() and any(zerodha_sub.iterdir()):
                    for zf_path in sorted(zerodha_sub.iterdir()):
                        if not zf_path.is_file():
                            continue
                        fname_upper = zf_path.name.upper()
                        # Hard bullion quarantine before any importer runs
                        if is_bullion_or_excluded(fname_upper):
                            logger.warning(f"[DROP_INBOX] Quarantining excluded bullion export: {zf_path.name}")
                            shutil.move(str(zf_path), str(failed_root / zf_path.name))
                            total_skipped += 1
                            continue
                        try:
                            with open(zf_path, "r", encoding="utf-8-sig", errors="ignore") as f:
                                head = (f.readline() or "").upper() + " " + (f.readline() or "").upper()
                        except Exception:
                            head = ""
                        if is_bullion_or_excluded(head):
                            logger.warning(f"[DROP_INBOX] Quarantining bullion CSV content: {zf_path.name}")
                            shutil.move(str(zf_path), str(failed_root / zf_path.name))
                            total_skipped += 1
                            continue
                        # Only route explicitly NIFTY 50 index CSVs to import_nifty_dir; route bhavcopy formats to their importers
                        if "TRADDT" in head or "TCKRSYMB" in head or ("SYMBOL" in head and "SERIES" in head):
                            dest_sub = inbox / "nse_bhavcopy"
                            dest_sub.mkdir(parents=True, exist_ok=True)
                            shutil.move(str(zf_path), str(dest_sub / zf_path.name))
                            res = zerodha_sync.import_nse_bhavcopy(
                                conn,
                                dir_path=str(dest_sub),
                                archive_dir=str(archive_root / "nse_bhavcopy"),
                                failed_dir=str(failed_root),
                            )
                            total_processed += res.get("processed", 0)
                            total_skipped += res.get("skipped", 0)
                            total_rows += res.get("rows", 0)
                        elif "MCX" in head or any(u in head for u in ("CRUDEOIL", "NATURALGAS", "COPPER", "ZINC", "LEAD", "ALUMINIUM")):
                            dest_sub = inbox / "mcx_bhavcopy"
                            dest_sub.mkdir(parents=True, exist_ok=True)
                            shutil.move(str(zf_path), str(dest_sub / zf_path.name))
                            res = zerodha_sync.import_mcx_bhavcopy(
                                conn,
                                dir_path=str(dest_sub),
                                archive_dir=str(archive_root / "mcx_bhavcopy"),
                                failed_dir=str(failed_root),
                            )
                            total_processed += res.get("processed", 0)
                            total_skipped += res.get("skipped", 0)
                            total_rows += res.get("rows", 0)
                        elif "NIFTY 50" in fname_upper or "NIFTY50" in fname_upper or "NIFTY_50" in fname_upper:
                            dest_sub = inbox / "nifty_index"
                            dest_sub.mkdir(parents=True, exist_ok=True)
                            shutil.move(str(zf_path), str(dest_sub / zf_path.name))
                            res = zerodha_sync.import_nifty_dir(
                                conn,
                                dir_path=str(dest_sub),
                                archive_dir=str(archive_root / "nifty_index"),
                                failed_dir=str(failed_root),
                            )
                            total_processed += res.get("processed", 0)
                            total_skipped += res.get("skipped", 0)
                            total_rows += res.get("rows", 0)
                        else:
                            logger.warning(f"[DROP_INBOX] Quarantining unrecognized Zerodha export (prevents NIFTY 50 overwrite): {zf_path.name}")
                            shutil.move(str(zf_path), str(failed_root / zf_path.name))
                            total_skipped += 1
            finally:
                if conn:
                    try:
                        conn.close()
                    except Exception:
                        pass
                    conn = None

    except Exception as e:
        logger.error(f"[DROP_INBOX] Error during batch ingestion: {e}")
        return {
            "success": False,
            "processed": total_processed,
            "skipped": total_skipped,
            "rows": total_rows,
            "message": f"Error during ingestion: {e}"
        }
    finally:
        _INBOX_SYNC_LOCK.release()

    logger.info(
        f"[DROP_INBOX] Ingestion Complete! Processed: {total_processed} files, "
        f"Rows: {total_rows:,}, Skipped: {total_skipped}."
    )
    return {
        "success": True,
        "processed": total_processed,
        "skipped": total_skipped,
        "rows": total_rows,
        "message": f"Successfully ingested {total_processed} files ({total_rows:,} records) into vault."
    }


def get_series_version(
    symbol: str = "NIFTY 50",
    timeframe: str = "1D",
    vault_root: Path = DEFAULT_VAULT_ROOT
) -> Dict[str, Any]:
    """
    Returns the latest row count and timestamp for a specific symbol & timeframe in read-only mode.
    Enforces strict bullion exclusion and DuckDB RLock synchronization.
    """
    if not is_permitted_indian_instrument(symbol):
        return {
            "success": False,
            "symbol": symbol,
            "timeframe": timeframe,
            "rowCount": 0,
            "latestTimestamp": None,
            "message": f"Instrument '{symbol}' is excluded under strict Indian market & bullion exclusion policy."
        }

    db_file = resolve_vault_db_path(vault_root)
    if not db_file or not db_file.exists() or duckdb is None:
        return {
            "success": False,
            "symbol": symbol,
            "timeframe": timeframe,
            "rowCount": 0,
            "latestTimestamp": None,
            "message": "Vault database offline."
        }

    req_tf, lane, req_minutes = parse_timeframe_spec(timeframe or "1D")
    is_intraday = lane == "INTRADAY"

    conn = None
    _DUCKDB_LOCK.acquire()
    try:
        conn = _connect_duckdb_with_retry(db_file, read_only=True)
        target_table = _resolve_lane_table(conn, is_intraday)
        cols = [r[0].lower() for r in conn.execute(f"DESCRIBE {target_table}").fetchall()]
        has_tf_col = "timeframe" in cols

        if has_tf_col:
            stored_rows = conn.execute(
                f"SELECT DISTINCT COALESCE(timeframe, '1D') FROM {target_table} WHERE symbol = ?",
                [symbol]
            ).fetchall()
            stored_tfs = {str(r[0]) for r in stored_rows if r[0]}
            sel_tf = _select_source_timeframe(req_tf, lane, req_minutes, stored_tfs)
            if sel_tf is None:
                return {
                    "success": True,
                    "symbol": symbol,
                    "timeframe": req_tf,
                    "rowCount": 0,
                    "latestTimestamp": None,
                    "earliestTimestamp": None,
                }
            row = conn.execute(
                f"SELECT count(*), max(timestamp), min(timestamp) FROM {target_table} WHERE symbol = ? AND COALESCE(timeframe, '1D') = ?",
                [symbol, sel_tf]
            ).fetchone()
        else:
            lane_clause = (
                "AND (EXTRACT(HOUR FROM timestamp) != 0 OR EXTRACT(MINUTE FROM timestamp) != 0)"
                if is_intraday
                else "AND EXTRACT(HOUR FROM timestamp) = 0 AND EXTRACT(MINUTE FROM timestamp) = 0"
            )
            row = conn.execute(
                f"SELECT count(*), max(timestamp), min(timestamp) FROM {target_table} WHERE symbol = ? {lane_clause}",
                [symbol]
            ).fetchone()

        count = int(row[0]) if row and row[0] is not None else 0
        latest = row[1] if row else None
        earliest = row[2] if row else None

        fmt = "%Y-%m-%d %H:%M:%S" if is_intraday else "%Y-%m-%d"
        slice_len = 19 if is_intraday else 10
        latest_str = latest.strftime(fmt) if hasattr(latest, "strftime") else (str(latest)[:slice_len] if latest else None)
        earliest_str = earliest.strftime(fmt) if hasattr(earliest, "strftime") else (str(earliest)[:slice_len] if earliest else None)

        return {
            "success": True,
            "symbol": symbol,
            "timeframe": req_tf,
            "rowCount": count,
            "latestTimestamp": latest_str,
            "earliestTimestamp": earliest_str,
        }
    except Exception as e:
        logger.error(f"Error checking series version for {symbol}: {e}")
        return {
            "success": False,
            "symbol": symbol,
            "timeframe": req_tf,
            "rowCount": 0,
            "latestTimestamp": None,
            "error": str(e)
        }
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass
        _DUCKDB_LOCK.release()


def check_vault_update(
    symbol: str = "NIFTY 50",
    current_count: int = 0,
    current_latest_ts: Optional[str] = None,
    timeframe: str = "1D",
    vault_root: Path = DEFAULT_VAULT_ROOT
) -> Dict[str, Any]:
    """
    Checks if new market data files exist in 01_DROP_INBOX (processing them immediately),
    and determines whether DuckDB has newer rows/bars for the requested timeframe.
    """
    if not is_permitted_indian_instrument(symbol):
        return {
            "success": False,
            "hasUpdate": False,
            "symbol": symbol,
            "currentCount": current_count,
            "newCount": 0,
            "newBarsCount": 0,
            "latestTimestamp": None,
            "message": f"Instrument '{symbol}' is excluded under strict Indian market & bullion exclusion policy."
        }

    root = Path(vault_root)
    inbox = root / "01_DROP_INBOX"
    has_pending = False
    if inbox.exists():
        raw_files = (
            list(inbox.rglob("*.csv")) + list(inbox.rglob("*.CSV")) +
            list(inbox.rglob("*.txt")) + list(inbox.rglob("*.TXT")) +
            list(inbox.rglob("*.zip")) + list(inbox.rglob("*.ZIP"))
        )
        if len(raw_files) > 0:
            has_pending = True

    ingested_info = None
    if has_pending:
        ingested_info = process_drop_inbox(vault_root)

    ver = get_series_version(symbol, timeframe=timeframe, vault_root=vault_root)
    new_count = ver.get("rowCount", 0)
    latest_ts = ver.get("latestTimestamp")

    has_update = False
    if new_count > current_count and new_count > 0:
        has_update = True
    elif latest_ts and current_latest_ts and latest_ts != current_latest_ts:
        has_update = True

    return {
        "success": True,
        "hasUpdate": has_update,
        "symbol": symbol,
        "currentCount": current_count,
        "newCount": new_count,
        "newBarsCount": max(0, new_count - current_count),
        "latestTimestamp": latest_ts,
        "ingestedInfo": ingested_info,
        "message": (
            f"Vault checked: {new_count} total bars available."
            if not has_update
            else f"New data detected: {new_count} bars (latest: {latest_ts})."
        )
    }


if __name__ == "__main__":
    status = check_vault_status()
    print(json.dumps(status, indent=2))
