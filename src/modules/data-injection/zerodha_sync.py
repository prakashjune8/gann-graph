#!/usr/bin/env python3
r"""
W.D. Gann Drafting Desk — Dedicated Market Vault & Data Ingestion Pipeline
Module: src/modules/data-injection/zerodha_sync.py

Provides high-performance market data ingestion into a centralized DuckDB vault:
  - Dedicated Vault Root: D:\GannMarketVault
  - Master Vault DB: D:\GannMarketVault\04_VAULT_DB\gann_market_data.duckdb
  - Backups: D:\GannMarketVault\05_BACKUPS
  - Staging Inbox: D:\GannMarketVault\01_DROP_INBOX\ (nifty_index, nse_bhavcopy, mcx_bhavcopy, zerodha_exports_or_api)
  - Processed Archive: D:\GannMarketVault\02_PROCESSED_ARCHIVE\
  - Failed / Skipped: D:\GannMarketVault\03_FAILED_OR_SKIPPED\

Institutional Filtering:
  - Permitted: NSE Nifty 50 Index, NFO Derivatives, MCX Energy (Crude, Natural Gas), MCX Base Metals.
  - HARD EXCLUSION: Permanent rejection of any instrument containing GOLD, SILVER, or BULLION.
"""

import os
import re
import sys
import time
import random
import shutil
import hashlib
import argparse
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple, Any

import numpy as np
import pandas as pd
import duckdb
from dotenv import load_dotenv

try:
    from kiteconnect import KiteConnect
    from kiteconnect import exceptions as kite_exceptions
except ImportError:
    KiteConnect = None  # Handled with graceful error message
    kite_exceptions = None

IST_TZ = timezone(timedelta(hours=5, minutes=30))

# Setup structured logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)]
)
logger = logging.getLogger("zerodha_sync")

# ---------------------------------------------------------------------------
# DEDICATED VAULT DIRECTORY LAYOUT & CONSTANTS
# ---------------------------------------------------------------------------
DEFAULT_VAULT_ROOT = Path("D:/GannMarketVault")
DEFAULT_VAULT_DB_DIR = DEFAULT_VAULT_ROOT / "04_VAULT_DB"
DEFAULT_DUCKDB_PATH = DEFAULT_VAULT_DB_DIR / "gann_market_data.duckdb"
DEFAULT_DROP_INBOX = DEFAULT_VAULT_ROOT / "01_DROP_INBOX"
DEFAULT_ARCHIVE_DIR = DEFAULT_VAULT_ROOT / "02_PROCESSED_ARCHIVE"
DEFAULT_FAILED_DIR = DEFAULT_VAULT_ROOT / "03_FAILED_OR_SKIPPED"
DEFAULT_BACKUP_DIR = DEFAULT_VAULT_ROOT / "05_BACKUPS"

# Strict Bullion Blacklist — aligned with vault_manager.py & indianInstrumentFilter.ts (P0-4)
BULLION_BLACKLIST = (
    "GOLD", "SILVER", "BULLION", "GOLDPETAL", "GOLDM", "SILVERM", "SILVERMIC",
    "BULLDEX", "MCXBULLDEX", "XAU", "XAG", "XPT", "XPD", "PLATINUM", "PALLADIUM",
)

_BULLION_FORBIDDEN_RE = re.compile(
    r"(GOLD(?:M|MINI|GUINEA|PETAL|TEN|BEES)?|SILVER(?:M|MIC|MINI|BEES)?|"
    r"BULLION|BULLDEX|MCXBULLDEX|XAU(?:USD|INR|FUT|[0-9])?|XAG(?:USD|INR|FUT|[0-9])?|"
    r"XPT(?:USD|INR|FUT|[0-9])?|XPD(?:USD|INR|FUT|[0-9])?|PLATINUM|PALLADIUM)",
    re.IGNORECASE,
)

# Permitted MCX Energy & Base Metal Underlyings — aligned with vault_manager.py (P1-9)
PERMITTED_MCX_UNDERLYINGS = (
    "CRUDEOIL",
    "CRUDEOILM",
    "NATURALGAS",
    "NATGASMINI",
    "COPPER",
    "ZINC",
    "ZINCMINI",
    "ALUMINIUM",
    "ALUMINUM",
    "ALUMINI",
    "LEAD",
    "LEADMINI",
    "NICKEL",
)

KITE_INTERVAL_TO_TF = {
    "minute": "1m",
    "2minute": "2m",
    "3minute": "3m",
    "4minute": "4m",
    "5minute": "5m",
    "6minute": "6m",
    "8minute": "8m",
    "10minute": "10m",
    "15minute": "15m",
    "30minute": "30m",
    "60minute": "60m",
    "day": "1D",
    "week": "1W",
    "month": "1M",
}


def is_bullion_symbol(symbol: str, segment: str = "", name: str = "") -> bool:
    """Canonical bullion exclusion guard across all write paths (P0-4)."""
    combined = f"{symbol or ''} {segment or ''} {name or ''}".strip()
    if not combined:
        return True
    return bool(_BULLION_FORBIDDEN_RE.search(combined))


def _deterministic_token(prefix: str, sym: str) -> int:
    raw = f"{prefix}_{str(sym).strip().upper()}".encode("utf-8")
    return int(hashlib.blake2b(raw, digest_size=4).hexdigest(), 16) % 2147483647


def _resolve_or_generate_token(
    conn: Optional[duckdb.DuckDBPyConnection],
    prefix: str,
    symbol: str,
    exchange: str,
    cache: Optional[Dict[Tuple[str, str], int]] = None,
) -> int:
    """Reuses existing instrument_token for (symbol, exchange) to prevent cross-source duplicates (P1-2)."""
    key = (str(symbol).strip().upper(), str(exchange).strip().upper())
    if cache is not None and key in cache:
        return cache[key]
    if conn is not None:
        try:
            row = conn.execute(
                "SELECT instrument_token FROM instruments_meta WHERE UPPER(tradingsymbol) = ? AND UPPER(exchange) = ? LIMIT 1",
                [key[0], key[1]],
            ).fetchone()
            if not row:
                row = conn.execute(
                    "SELECT instrument_token FROM market_data WHERE UPPER(symbol) = ? AND UPPER(exchange) = ? LIMIT 1",
                    [key[0], key[1]],
                ).fetchone()
            if row and row[0] is not None:
                tok = int(row[0])
                if cache is not None:
                    cache[key] = tok
                return tok
        except Exception:
            pass
    tok = _deterministic_token(prefix, key[0])
    if cache is not None:
        cache[key] = tok
    return tok


def _read_csv_resilient(file_path: Path) -> pd.DataFrame:
    """Reads CSV with UTF-8-SIG / CP1252 / Latin-1 encoding fallback & bad-line resilience (P1-8)."""
    last_err = None
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return pd.read_csv(file_path, encoding=enc, on_bad_lines="skip", low_memory=False)
        except UnicodeDecodeError as e:
            last_err = e
            continue
    if last_err:
        raise last_err
    return pd.read_csv(file_path, encoding="latin-1", on_bad_lines="skip", low_memory=False)


def _clean_numeric_series(df: pd.DataFrame, col_name: Optional[str], default: float = 0.0) -> pd.Series:
    """Always returns a finite float64 Series, stripping commas and never crashing on None column (P1-8, P1-9)."""
    if not col_name or col_name not in df.columns:
        return pd.Series(default, index=df.index, dtype="float64")
    cleaned = df[col_name].astype(str).str.replace(",", "", regex=False).str.replace(r"[^0-9.eE+-]+", "", regex=True)
    nums = pd.to_numeric(cleaned, errors="coerce").astype("float64")
    nums = nums.replace([np.inf, -np.inf], np.nan).fillna(default)
    return nums


def _build_contract_symbol(
    base_sym: str,
    expiry_val: Any = None,
    strike_val: Any = None,
    opt_type_val: Any = None,
) -> Tuple[str, bool]:
    """Constructs canonical contract tradingsymbol including expiry/strike/option-type to prevent PK collisions (P0-3)."""
    base = re.sub(r"\s+", "", str(base_sym or "").strip().upper())
    exp_str = ""
    if expiry_val is not None and str(expiry_val).strip() not in ("", "nan", "NaT", "None"):
        try:
            dt = pd.to_datetime(str(expiry_val).strip(), dayfirst=True, errors="coerce")
            if pd.notna(dt):
                exp_str = dt.strftime("%y%b%d").upper()
            else:
                exp_str = re.sub(r"[^0-9A-Z]", "", str(expiry_val).strip().upper())[:9]
        except Exception:
            exp_str = re.sub(r"[^0-9A-Z]", "", str(expiry_val).strip().upper())[:9]

    opt = str(opt_type_val or "").strip().upper()
    is_opt = opt in ("CE", "PE", "CA", "PA")
    if opt == "CA":
        opt = "CE"
    elif opt == "PA":
        opt = "PE"

    strike_str = ""
    if is_opt and strike_val is not None:
        try:
            sf = float(str(strike_val).replace(",", "").strip())
            if np.isfinite(sf) and sf > 0:
                strike_str = str(int(sf)) if sf == int(sf) else f"{sf:.2f}".rstrip("0").rstrip(".")
        except (TypeError, ValueError):
            pass

    if is_opt and strike_str:
        return f"{base}{exp_str}{strike_str}{opt}", True
    if exp_str:
        return f"{base}{exp_str}FUT", False
    return base, False


def _normalize_zero_ohl_df(df: pd.DataFrame) -> pd.DataFrame:
    """Enforces finite positive Close, repairs Zero/NaN/Inf OHL from Close, and clamps High >= max(O,C) / Low <= min(O,C) (P1-9)."""
    df = df.copy()
    for col in ("open", "high", "low", "close"):
        df[col] = pd.to_numeric(df[col], errors="coerce").astype("float64").replace([np.inf, -np.inf], np.nan)
    df = df[df["close"].notna() & (df["close"] > 0)].copy()
    if df.empty:
        return df
    c = df["close"]
    for col in ("open", "high", "low"):
        bad = df[col].isna() | (df[col] <= 0)
        if bad.any():
            df.loc[bad, col] = c[bad]
    df["high"] = df[["high", "open", "close"]].max(axis=1)
    df["low"] = df[["low", "open", "close"]].min(axis=1)
    return df


def _normalize_ist_timestamps(ts_series: pd.Series) -> pd.Series:
    """Converts tz-aware timestamps cleanly to Asia/Kolkata before stripping tz; preserves naive IST (P1-6)."""
    if ts_series.empty:
        return ts_series
    if isinstance(ts_series.dtype, pd.DatetimeTZDtype):
        return ts_series.dt.tz_convert("Asia/Kolkata").dt.tz_localize(None)
    # Handle object series containing mixed tz-aware Python datetime objects
    first_valid = ts_series.dropna().iloc[0] if not ts_series.dropna().empty else None
    if hasattr(first_valid, "tzinfo") and first_valid.tzinfo is not None:
        return pd.to_datetime(ts_series, utc=True, errors="coerce").dt.tz_convert("Asia/Kolkata").dt.tz_localize(None)
    return pd.to_datetime(ts_series, errors="coerce")


def _filter_ist_session(df: pd.DataFrame, exchange: str, timeframe: str) -> pd.DataFrame:
    """Enforces exchange IST session bounds on intraday bars: 09:15-15:30 NSE/NFO/BSE, 09:00-23:55 MCX (P1-6)."""
    if df.empty or timeframe in ("1D", "1W", "1M"):
        return df
    ex = (exchange or "").upper()
    mins = df["timestamp"].dt.hour * 60 + df["timestamp"].dt.minute
    if "MCX" in ex:
        mask = (mins >= 9 * 60) & (mins <= 23 * 60 + 55)
    else:
        mask = (mins >= 9 * 60 + 15) & (mins <= 15 * 60 + 30)
    return df[mask].copy()


def _upsert_market_data_atomic(
    conn: duckdb.DuckDBPyConnection,
    df: pd.DataFrame,
    stage_name: str,
) -> int:
    """Deduplicates on (instrument_token, timestamp, timeframe) and upserts atomically with ROLLBACK & unregister in finally (P0-3, P1-1)."""
    if df is None or df.empty:
        return 0
    clean_df = df.drop_duplicates(subset=["instrument_token", "timestamp", "timeframe"], keep="last").copy()
    if clean_df.empty:
        return 0
    registered = False
    try:
        conn.register(stage_name, clean_df)
        registered = True
        conn.execute("BEGIN TRANSACTION")
        conn.execute(f"""
            INSERT OR REPLACE INTO market_data (
                symbol, exchange, instrument_token, timestamp,
                open, high, low, close, volume, oi, asset_class, segment, timeframe
            )
            SELECT
                symbol, exchange, instrument_token, timestamp,
                open, high, low, close, volume, oi, asset_class, segment, timeframe
            FROM {stage_name}
        """)
        conn.execute("COMMIT")
        return len(clean_df)
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except Exception:
            pass
        raise
    finally:
        if registered:
            try:
                conn.unregister(stage_name)
            except Exception:
                pass


def ensure_duckdb_schema(conn: duckdb.DuckDBPyConnection) -> None:
    """Bootstraps market_data and instruments_meta tables idempotently (P0-1, P1-5)."""
    conn.execute("""
        CREATE TABLE IF NOT EXISTS market_data (
            symbol VARCHAR,
            exchange VARCHAR,
            instrument_token BIGINT,
            timestamp TIMESTAMP,
            open DOUBLE CHECK (open > 0),
            high DOUBLE CHECK (high > 0),
            low DOUBLE CHECK (low > 0),
            close DOUBLE CHECK (close > 0),
            volume BIGINT,
            oi BIGINT DEFAULT 0,
            asset_class VARCHAR DEFAULT 'INDEX',
            segment VARCHAR DEFAULT 'INDICES',
            timeframe VARCHAR DEFAULT '1D',
            CHECK (high >= low),
            PRIMARY KEY (instrument_token, timestamp, timeframe)
        );
    """)
    conn.execute("""
        CREATE INDEX IF NOT EXISTS idx_market_symbol_time
        ON market_data(symbol, timestamp);
    """)
    try:
        cols = [r[0].lower() for r in conn.execute("DESCRIBE market_data").fetchall()]
        if "asset_class" not in cols:
            conn.execute("ALTER TABLE market_data ADD COLUMN asset_class VARCHAR DEFAULT 'INDEX'")
        if "segment" not in cols:
            conn.execute("ALTER TABLE market_data ADD COLUMN segment VARCHAR DEFAULT 'INDICES'")
        if "timeframe" not in cols:
            conn.execute("ALTER TABLE market_data ADD COLUMN timeframe VARCHAR DEFAULT '1D'")
            # Classify pre-existing rows accurately by timestamp time-of-day instead of blindly stamping '1D' (P1-5)
            conn.execute("""
                UPDATE market_data
                SET timeframe = CASE
                    WHEN EXTRACT(HOUR FROM timestamp) != 0 OR EXTRACT(MINUTE FROM timestamp) != 0 THEN '1m'
                    ELSE '1D'
                END
                WHERE timeframe IS NULL
            """)
    except Exception:
        pass

    conn.execute("""
        CREATE TABLE IF NOT EXISTS instruments_meta (
            instrument_token BIGINT PRIMARY KEY,
            exchange_token VARCHAR,
            tradingsymbol VARCHAR,
            name VARCHAR,
            exchange VARCHAR,
            segment VARCHAR,
            instrument_type VARCHAR,
            expiry DATE,
            strike DOUBLE,
            tick_size DOUBLE,
            lot_size INTEGER,
            last_synced_at TIMESTAMP
        );
    """)

KITE_HISTORICAL_CHUNK_DAYS = 30  # Kite allows max 60 days for 1-minute historical data


def locate_env_file() -> Optional[Path]:
    """Searches for .env file in the current directory, module directory, and workspace root."""
    current_dir = Path(__file__).resolve().parent
    workspace_root = current_dir.parent.parent.parent

    candidates = [
        current_dir / ".env",
        workspace_root / ".env",
        DEFAULT_VAULT_ROOT / ".env",
        Path.cwd() / ".env",
    ]

    for p in candidates:
        if p.exists() and p.is_file():
            return p
    return None


def init_duckdb(db_path: Optional[str] = None, max_retries: int = 5) -> duckdb.DuckDBPyConnection:
    """
    Initializes local DuckDB storage vault and ensures required schema exists.
    Defaults to D:\\GannMarketVault\\04_VAULT_DB\\gann_market_data.duckdb (configurable via env/CLI).
    Stores high-resolution candles with primary key indexing and asset_class metadata.
    Includes Windows file-lock recovery against background sync scanners.
    """
    if db_path is None or db_path == "gann_market_data.duckdb":
        env_db = os.getenv("DUCKDB_PATH")
        if env_db:
            db_file = Path(env_db)
        else:
            db_file = DEFAULT_DUCKDB_PATH
    else:
        db_file = Path(db_path)

    if not db_file.is_absolute():
        db_file = DEFAULT_VAULT_DB_DIR / db_file

    db_file.parent.mkdir(parents=True, exist_ok=True)
    logger.info(f"Connecting to DuckDB vault at: {db_file}")

    conn = None
    for attempt in range(1, max_retries + 1):
        try:
            conn = duckdb.connect(str(db_file))
            break
        except Exception as e:
            err_low = str(e).lower()
            if attempt < max_retries and any(k in err_low for k in ("used by another process", "different configuration", "lock")):
                backoff = 0.5 * attempt
                logger.warning(f"File locked by scanner/process; retrying in {backoff:.1f}s (Attempt {attempt}/{max_retries})...")
                time.sleep(backoff)
            else:
                raise e

    ensure_duckdb_schema(conn)
    return conn


def create_backup(db_path: Path, backup_dir: Path = DEFAULT_BACKUP_DIR) -> Optional[Path]:
    """
    Creates a timestamped snapshot copy of the DuckDB database in D:\\GannMarketVault\\05_BACKUPS\\.
    """
    if not db_path.exists():
        logger.info(f"No existing database file found at {db_path} to back up.")
        return None

    backup_dir.mkdir(parents=True, exist_ok=True)
    timestamp_str = datetime.now().strftime("%Y%m%d_%H%M%S")
    dest_file = backup_dir / f"{db_path.stem}_backup_{timestamp_str}{db_path.suffix}"

    try:
        shutil.copy2(db_path, dest_file)
        wal_path = Path(str(db_path) + ".wal")
        if wal_path.exists():
            shutil.copy2(wal_path, backup_dir / f"{wal_path.stem}_backup_{timestamp_str}{wal_path.suffix}")

        logger.info(f"[BACKUP SUCCESS] Database snapshotted to: {dest_file}")
        return dest_file
    except Exception as e:
        logger.error(f"[BACKUP FAILED] Could not create snapshot backup: {e}")
        return None


def init_kite_client(require_token: bool = False) -> KiteConnect:
    """
    Loads Zerodha Kite Connect credentials from environment, rejects placeholders,
    sets explicit network timeout (15s), and authenticates client (P0-6, P1-7).
    """
    if KiteConnect is None:
        raise RuntimeError("kiteconnect package is not installed. Run: pip install kiteconnect")

    env_path = locate_env_file()
    if env_path:
        load_dotenv(dotenv_path=env_path)
        logger.info(f"Loaded credentials from: {env_path}")
    else:
        load_dotenv()
        logger.warning("No specific .env file found; utilizing process environment variables.")

    api_key = (os.getenv("KITE_API_KEY") or os.getenv("ZERODHA_API_KEY") or os.getenv("API_KEY") or "").strip()
    access_token = (os.getenv("KITE_ACCESS_TOKEN") or os.getenv("ZERODHA_ACCESS_TOKEN") or os.getenv("ACCESS_TOKEN") or "").strip()

    if not api_key or "your_api_key" in api_key.lower() or "placeholder" in api_key.lower():
        raise ValueError(
            "Missing or placeholder KITE_API_KEY. Please configure a valid key in .env."
        )

    kite = KiteConnect(api_key=api_key, timeout=15)

    if access_token and "your_access_token" not in access_token.lower() and "placeholder" not in access_token.lower():
        kite.set_access_token(access_token)
        logger.info("Zerodha Kite client initialized with access_token.")
    elif require_token:
        raise ValueError(
            "Missing or placeholder KITE_ACCESS_TOKEN. Historical sync requires an active Kite session token."
        )
    else:
        logger.warning(
            "No KITE_ACCESS_TOKEN supplied. Historical data requests require an authenticated access_token."
        )

    return kite


def is_instrument_eligible(inst: Dict[str, Any]) -> Tuple[bool, str]:
    """
    Evaluates whether an instrument passes institutional eligibility rules:
      - Strictly includes: Nifty 50 (NSE), Nifty Derivatives (NFO), MCX Energy, MCX Base Metals.
      - Strictly excludes: Any instrument containing 'GOLD', 'SILVER', or 'BULLION'.
    """
    exchange = (inst.get("exchange") or "").upper()
    tradingsymbol = (inst.get("tradingsymbol") or "").upper()
    name = (inst.get("name") or "").upper()
    inst_type = (inst.get("instrument_type") or "").upper()
    segment = (inst.get("segment") or "").upper()

    # CRITICAL HARD EXCLUSION: Canonical Bullion Reject Sentinel (P0-4)
    if is_bullion_symbol(tradingsymbol, segment, name):
        return False, f"Hard Bullion Exclusion: {tradingsymbol or name}"

    # 1. NSE Broad Index: Nifty 50
    if exchange == "NSE":
        if tradingsymbol in ("NIFTY 50", "NIFTY50", "NIFTY") or name == "NIFTY 50":
            return True, "NSE Nifty 50 Index"
        return False, "Non-Nifty NSE Equity/Index"

    # 2. NFO: Nifty 50 Options & Futures
    if exchange == "NFO":
        if name == "NIFTY" or tradingsymbol.startswith("NIFTY"):
            if inst_type in ("FUT", "CE", "PE"):
                return True, f"NFO Nifty Derivative ({inst_type})"
        return False, "Non-Nifty NFO Derivative"

    # 3. MCX: Energy & Base Metals Futures
    if exchange == "MCX":
        if inst_type == "FUT" or segment == "MCX-FUT":
            for underlying in PERMITTED_MCX_UNDERLYINGS:
                if tradingsymbol.startswith(underlying) or name.startswith(underlying):
                    return True, f"MCX Permitted Asset ({underlying})"
            return False, "Excluded MCX Commodity (Not Energy or Base Metal)"
        return False, "Non-Futures MCX Instrument"

    return False, f"Excluded Exchange: {exchange}"


def fetch_and_filter_instruments(kite: KiteConnect) -> List[Dict[str, Any]]:
    """Fetches master instrument list from Kite Connect and applies strict Gann filters."""
    logger.info("Fetching complete master instrument list from Zerodha Kite Connect...")
    all_instruments = kite.instruments()
    logger.info(f"Total raw instruments returned by Zerodha: {len(all_instruments)}")

    filtered_instruments: List[Dict[str, Any]] = []
    category_counts: Dict[str, int] = {}

    for inst in all_instruments:
        eligible, reason = is_instrument_eligible(inst)
        if eligible:
            filtered_instruments.append(inst)
            category = reason.split("(")[0].strip()
            category_counts[category] = category_counts.get(category, 0) + 1

    logger.info("--- Filtered Instrument Breakdown ---")
    for cat, count in category_counts.items():
        logger.info(f"  * {cat}: {count} contracts")
    logger.info(f"Total Eligible Instruments: {len(filtered_instruments)}")

    return filtered_instruments


def store_instruments_metadata(conn: duckdb.DuckDBPyConnection, instruments: List[Dict[str, Any]]) -> None:
    """Stores the filtered instrument list into the instruments_meta DuckDB table."""
    if not instruments:
        return

    records = []
    now = datetime.now()
    for inst in instruments:
        tsym = inst.get("tradingsymbol") or ""
        iname = inst.get("name") or ""
        iseg = inst.get("segment") or ""
        # Write-boundary bullion guard (P0-4)
        if is_bullion_symbol(tsym, iseg, iname):
            continue
        expiry = inst.get("expiry")
        if isinstance(expiry, datetime):
            expiry_date = expiry.date()
        elif isinstance(expiry, str) and expiry:
            try:
                expiry_date = datetime.strptime(expiry, "%Y-%m-%d").date()
            except ValueError:
                expiry_date = None
        else:
            expiry_date = None

        records.append({
            "instrument_token": inst.get("instrument_token"),
            "exchange_token": str(inst.get("exchange_token") or ""),
            "tradingsymbol": tsym,
            "name": iname,
            "exchange": inst.get("exchange") or "",
            "segment": iseg,
            "instrument_type": inst.get("instrument_type") or "",
            "expiry": expiry_date,
            "strike": float(inst.get("strike") or 0.0),
            "tick_size": float(inst.get("tick_size") or 0.05),
            "lot_size": int(inst.get("lot_size") or 1),
            "last_synced_at": now,
        })

    if not records:
        return

    df_meta = pd.DataFrame(records).drop_duplicates(subset=["instrument_token"], keep="last")
    registered = False
    try:
        conn.register("df_meta_stage", df_meta)
        registered = True
        conn.execute("BEGIN TRANSACTION")
        conn.execute("""
            INSERT OR REPLACE INTO instruments_meta (
                instrument_token, exchange_token, tradingsymbol, name, exchange,
                segment, instrument_type, expiry, strike, tick_size, lot_size, last_synced_at
            )
            SELECT
                instrument_token, exchange_token, tradingsymbol, name, exchange,
                segment, instrument_type, expiry, strike, tick_size, lot_size, last_synced_at
            FROM df_meta_stage
        """)
        conn.execute("COMMIT")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except Exception:
            pass
        raise
    finally:
        if registered:
            try:
                conn.unregister("df_meta_stage")
            except Exception:
                pass
    logger.info(f"Updated {len(df_meta)} metadata records in DuckDB instruments_meta.")


def fetch_historical_chunk(
    kite: KiteConnect,
    instrument_token: int,
    from_date: datetime,
    to_date: datetime,
    interval: str = "minute",
    max_retries: int = 4,
) -> List[Dict[str, Any]]:
    """Executes a single historical_data API call with rate-limit pacing, TokenException abort, and bounded retry/backoff (P0-6)."""
    auth_exc_types = tuple(
        t for t in (
            getattr(kite_exceptions, "TokenException", None),
            getattr(kite_exceptions, "PermissionException", None),
        ) if t is not None
    )

    for attempt in range(1, max_retries + 1):
        try:
            time.sleep(0.35)
            candles = kite.historical_data(
                instrument_token=instrument_token,
                from_date=from_date,
                to_date=to_date,
                interval=interval,
                continuous=False,
                oi=True
            )
            return candles or []
        except Exception as e:
            err_msg = str(e)
            err_low = err_msg.lower()
            # Abort immediately on expired/invalid session token (never hammer Kite) (P0-6)
            if (auth_exc_types and isinstance(e, auth_exc_types)) or any(
                k in err_low for k in ("invalid `api_key`", "access_token", "tokenexception", "incorrect `api_key`", "session expired")
            ):
                logger.error(f"Kite authentication/permission error — aborting sync: {err_msg}")
                raise

            is_retryable = any(
                k in err_low for k in ("429", "too many", "rate", "timeout", "timed out", "connection", "500", "502", "503", "504", "network")
            )
            if attempt < max_retries and is_retryable:
                backoff = min(15.0, (0.8 * (2 ** (attempt - 1))) + random.uniform(0.05, 0.35))
                logger.warning(
                    f"Transient Kite API error on token {instrument_token} (attempt {attempt}/{max_retries}); "
                    f"retrying in {backoff:.2f}s: {err_msg}"
                )
                time.sleep(backoff)
                continue

            logger.error(
                f"Kite API historical_data failed for token {instrument_token} "
                f"({from_date.strftime('%Y-%m-%d %H:%M')} to {to_date.strftime('%Y-%m-%d %H:%M')}): {err_msg}"
            )
            raise
    return []


def sync_instrument_data(
    kite: KiteConnect,
    conn: duckdb.DuckDBPyConnection,
    instrument: Dict[str, Any],
    from_date: datetime,
    to_date: datetime,
    interval: str = "minute"
) -> int:
    """Iteratively fetches historical OHLCV data in chunks, applies IST & Zero-OHL hygiene, and upserts atomically (P0-4, P0-6, P1-5, P1-6)."""
    token = instrument["instrument_token"]
    symbol = instrument["tradingsymbol"]
    exchange = instrument["exchange"]
    segment = instrument.get("segment", "INDICES")
    name = instrument.get("name", "")

    # Write-boundary bullion guard (P0-4)
    if is_bullion_symbol(symbol, segment, name):
        logger.warning(f"[BLOCKED] Bullion symbol '{symbol}' rejected at sync_instrument_data boundary.")
        return 0

    if interval not in KITE_INTERVAL_TO_TF:
        raise ValueError(f"Unsupported Kite interval '{interval}'. Allowed: {sorted(KITE_INTERVAL_TO_TF.keys())}")
    canonical_tf = KITE_INTERVAL_TO_TF[interval]
    asset_class = "INDEX" if exchange == "NSE" else "COMMODITY" if exchange == "MCX" else "DERIVATIVE"

    # Align boundaries to :00 seconds to prevent off-by-one 1-minute gaps at chunk seams (P1-6)
    aligned_from = from_date.replace(second=0, microsecond=0)
    aligned_to = to_date.replace(second=0, microsecond=0)

    total_inserted = 0
    curr_from = aligned_from

    while curr_from < aligned_to:
        curr_to = min(aligned_to, curr_from + timedelta(days=KITE_HISTORICAL_CHUNK_DAYS))
        logger.info(
            f"  --> Fetching {symbol} ({exchange}:{token}) [{canonical_tf}] "
            f"from {curr_from.strftime('%Y-%m-%d %H:%M')} to {curr_to.strftime('%Y-%m-%d %H:%M')}..."
        )

        raw_candles = fetch_historical_chunk(kite, token, curr_from, curr_to, interval)
        if raw_candles:
            df = pd.DataFrame(raw_candles)

            if "date" in df.columns:
                df.rename(columns={"date": "timestamp"}, inplace=True)

            df["timestamp"] = _normalize_ist_timestamps(df["timestamp"])
            df = df[df["timestamp"].notna()].copy()
            df = _normalize_zero_ohl_df(df)
            df = _filter_ist_session(df, exchange, canonical_tf)

            if not df.empty:
                df["symbol"] = symbol
                df["exchange"] = exchange
                df["instrument_token"] = int(token)
                df["asset_class"] = asset_class
                df["segment"] = segment
                df["timeframe"] = canonical_tf
                if "volume" not in df.columns:
                    df["volume"] = 0
                df["volume"] = _clean_numeric_series(df, "volume", 0.0).clip(lower=0).astype("int64")
                if "oi" not in df.columns:
                    df["oi"] = 0
                df["oi"] = _clean_numeric_series(df, "oi", 0.0).clip(lower=0).astype("int64")

                inserted = _upsert_market_data_atomic(conn, df, "df_stage")
                total_inserted += inserted
                logger.info(f"      [✓] Inserted/Updated {inserted} {canonical_tf} candles for {symbol}.")

        if curr_to >= aligned_to:
            break
        curr_from = curr_to

    return total_inserted


# ---------------------------------------------------------------------------
# BATCH FILE IMPORTER: NIFTY 50 HISTORICAL FILES
# ---------------------------------------------------------------------------
def import_nifty_dir(
    conn: duckdb.DuckDBPyConnection,
    dir_path: Optional[str] = None,
    archive_dir: Optional[Path] = None,
    failed_dir: Optional[Path] = None,
    symbol: str = "NIFTY 50",
    exchange: str = "NSE",
    instrument_token: int = 256265,
    asset_class: str = "INDEX",
    segment: str = "INDICES",
) -> Dict[str, Any]:
    """
    Batch imports and normalizes historical Nifty 50 CSV and TXT files into DuckDB:
      1. Header Trimming: Cleans leading/trailing whitespace, strips UTF-8 BOM.
      2. Zero-OHL Close-Only Handling: Normalizes 1990-1995 zero-OHL rows (synthesizing from Close).
      3. Ascending Date Sorting: Parses Indian dates (%d-%b-%Y, %d-%m-%Y, %Y-%m-%d), sorts ascending.
      4. Deduplication & Persistence: Deduplicates on (instrument_token, timestamp) with native INSERT OR REPLACE.
      5. File Archival: Moves processed files to 02_PROCESSED_ARCHIVE\\nifty_index\\ (and failed to 03_FAILED_OR_SKIPPED\\).
    """
    if is_bullion_symbol(symbol, segment):
        logger.warning(f"[BLOCKED] Bullion symbol '{symbol}' rejected in import_nifty_dir.")
        return {"processed": 0, "skipped": 0, "rows": 0}

    target_dir = Path(dir_path) if (dir_path and str(dir_path).strip()) else (DEFAULT_DROP_INBOX / "nifty_index")
    target_archive = Path(archive_dir) if archive_dir else (DEFAULT_ARCHIVE_DIR / "nifty_index")
    target_failed = Path(failed_dir) if failed_dir else DEFAULT_FAILED_DIR

    target_archive.mkdir(parents=True, exist_ok=True)
    target_failed.mkdir(parents=True, exist_ok=True)

    if not target_dir.exists() or not target_dir.is_dir():
        logger.error(f"Drop directory not found: {target_dir}")
        return {"processed": 0, "skipped": 0, "rows": 0}

    raw_files = list(target_dir.glob("*.csv")) + list(target_dir.glob("*.CSV")) + \
                list(target_dir.glob("*.txt")) + list(target_dir.glob("*.TXT"))
    csv_files = sorted(list({p.resolve() for p in raw_files}))

    if not csv_files:
        logger.info(f"No pending files found in drop inbox: {target_dir}")
        return {"processed": 0, "skipped": 0, "rows": 0}

    logger.info(f"Found {len(csv_files)} files in {target_dir}. Commencing per-file normalization...")

    successful_count = 0
    failed_count = 0
    total_rows_inserted = 0
    total_zero_ohl_fixed = 0
    min_date_overall = None
    max_date_overall = None
    meta_registered = False

    for file_path in csv_files:
        try:
            df = _read_csv_resilient(file_path)
            if df.empty:
                raise ValueError("File is empty")

            df.columns = [str(c).strip() for c in df.columns]
            cols_lower = {c.lower(): c for c in df.columns}

            date_col = next((cols_lower[k] for k in cols_lower if "date" in k or "time" in k), None)
            open_col = next((cols_lower[k] for k in cols_lower if k == "open"), None)
            high_col = next((cols_lower[k] for k in cols_lower if k == "high"), None)
            low_col = next((cols_lower[k] for k in cols_lower if k == "low"), None)
            close_col = next((cols_lower[k] for k in cols_lower if k == "close"), None)
            vol_col = next((cols_lower[k] for k in cols_lower if "shares" in k or "vol" in k or "qty" in k), None)

            if not date_col or not close_col:
                raise ValueError(f"Missing essential Date or Close columns (Columns: {list(df.columns)})")

            parsed_dates = pd.to_datetime(df[date_col].astype(str).str.strip(), format="%d-%b-%Y", errors="coerce")
            unparsed = parsed_dates.isna()
            if unparsed.any():
                parsed_dates[unparsed] = pd.to_datetime(
                    df.loc[unparsed, date_col].astype(str).str.strip(),
                    dayfirst=True,
                    errors="coerce"
                )
            parsed_dates = _normalize_ist_timestamps(parsed_dates)

            close_vals = _clean_numeric_series(df, close_col, 0.0)
            open_vals = _clean_numeric_series(df, open_col, 0.0)
            high_vals = _clean_numeric_series(df, high_col, 0.0)
            low_vals = _clean_numeric_series(df, low_col, 0.0)
            vol_vals = _clean_numeric_series(df, vol_col, 0.0).clip(lower=0).astype("int64")

            valid_mask = parsed_dates.notna() & (close_vals > 0)
            if not valid_mask.any():
                raise ValueError("No valid records with positive Close found")

            parsed_dates = parsed_dates[valid_mask]
            close_vals = close_vals[valid_mask]
            open_vals = open_vals[valid_mask]
            high_vals = high_vals[valid_mask]
            low_vals = low_vals[valid_mask]
            vol_vals = vol_vals[valid_mask]

            # Detect intraday vs daily granularity to prevent HTF/INTRADAY lane contamination (P1-5)
            has_nonzero_time = bool(((parsed_dates.dt.hour != 0) | (parsed_dates.dt.minute != 0)).any())
            detected_tf = "1D"
            if has_nonzero_time:
                sorted_ts = parsed_dates.sort_values().drop_duplicates()
                diffs_min = sorted_ts.diff().dropna().dt.total_seconds() / 60.0
                pos_diffs = diffs_min[(diffs_min >= 1) & (diffs_min < 1440)]
                if not pos_diffs.empty:
                    med_min = int(round(float(pos_diffs.median())))
                    detected_tf = f"{max(1, min(60, med_min))}m"
                else:
                    detected_tf = "1m"

            zero_ohl_mask = (open_vals <= 0) | (high_vals <= 0) | (low_vals <= 0)
            total_zero_ohl_fixed += int(zero_ohl_mask.sum())

            norm_df = pd.DataFrame({
                "symbol": symbol,
                "exchange": exchange,
                "instrument_token": int(instrument_token),
                "timestamp": parsed_dates,
                "open": open_vals,
                "high": high_vals,
                "low": low_vals,
                "close": close_vals,
                "volume": vol_vals,
                "oi": 0,
                "asset_class": asset_class,
                "segment": segment,
                "timeframe": detected_tf,
            })
            norm_df = _normalize_zero_ohl_df(norm_df)
            norm_df = _filter_ist_session(norm_df, exchange, detected_tf)
            if norm_df.empty:
                raise ValueError("No valid rows remained after normalization/session filtering")

            norm_df.sort_values(by="timestamp", ascending=True, inplace=True)

            if not meta_registered:
                now = datetime.now()
                conn.execute("""
                    INSERT OR REPLACE INTO instruments_meta (
                        instrument_token, exchange_token, tradingsymbol, name, exchange,
                        segment, instrument_type, tick_size, lot_size, last_synced_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, [
                    instrument_token, str(instrument_token), symbol, symbol,
                    exchange, segment, "INDEX", 0.05, 50, now
                ])
                meta_registered = True

            inserted = _upsert_market_data_atomic(conn, norm_df, "df_nifty_stage")
            total_rows_inserted += inserted
            successful_count += 1

            f_min = norm_df["timestamp"].min()
            f_max = norm_df["timestamp"].max()
            if min_date_overall is None or f_min < min_date_overall:
                min_date_overall = f_min
            if max_date_overall is None or f_max > max_date_overall:
                max_date_overall = f_max

            dest = target_archive / file_path.name
            if dest.exists():
                dest.unlink()
            shutil.move(str(file_path), str(dest))

        except Exception as err:
            failed_count += 1
            dest = target_failed / file_path.name
            log_dest = target_failed / f"{file_path.stem}_error.log"
            logger.warning(f"[SKIPPED] {file_path.name}: {err} -> Moved to 03_FAILED_OR_SKIPPED")
            try:
                shutil.move(str(file_path), str(dest))
                with open(log_dest, "w", encoding="utf-8") as lfp:
                    lfp.write(f"Timestamp: {datetime.now().isoformat()}\nFile: {file_path.name}\nError: {err}\n")
            except Exception as move_err:
                logger.error(f"Could not move failed file {file_path.name}: {move_err}")

    if successful_count > 0:
        logger.info(
            f"[SUCCESS] Ingested {total_rows_inserted:,} distinct records across {successful_count} files "
            f"({total_zero_ohl_fixed:,} zero-OHL rows normalized)."
        )

    return {
        "processed": successful_count,
        "skipped": failed_count,
        "rows": total_rows_inserted,
        "min_date": min_date_overall,
        "max_date": max_date_overall,
    }


# ---------------------------------------------------------------------------
# BATCH FILE IMPORTER: NSE BHAVCOPY (EQUITIES & DERIVATIVES)
# ---------------------------------------------------------------------------
def import_nse_bhavcopy(
    conn: duckdb.DuckDBPyConnection,
    dir_path: Optional[str] = None,
    archive_dir: Optional[Path] = None,
    failed_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """
    Imports and normalizes NSE Bhavcopy files (Cash Market Equities & Derivatives):
      - Handles classic Equity Bhavcopy (CM): SYMBOL, SERIES, OPEN, HIGH, LOW, CLOSE, etc.
      - Handles modern UDiFF format: TradgS symb, SctySrs, OpnPric, HghPric, etc.
      - Handles F&O Bhavcopy: INSTRUMENT, SYMBOL, EXPIRY_DT, STRIKE_PR, OPTION_TYP, etc.
      - Moves successfully ingested files to 02_PROCESSED_ARCHIVE\\nse_bhavcopy\\
      - Unmapped or corrupt files are safely moved to 03_FAILED_OR_SKIPPED\\ with error logs.
    """
    target_dir = Path(dir_path) if (dir_path and str(dir_path).strip()) else (DEFAULT_DROP_INBOX / "nse_bhavcopy")
    target_archive = Path(archive_dir) if archive_dir else (DEFAULT_ARCHIVE_DIR / "nse_bhavcopy")
    target_failed = Path(failed_dir) if failed_dir else DEFAULT_FAILED_DIR

    target_archive.mkdir(parents=True, exist_ok=True)
    target_failed.mkdir(parents=True, exist_ok=True)

    if not target_dir.exists() or not target_dir.is_dir():
        logger.error(f"Drop directory not found: {target_dir}")
        return {"processed": 0, "skipped": 0, "rows": 0}

    raw_files = list(target_dir.glob("*.csv")) + list(target_dir.glob("*.CSV")) + \
                list(target_dir.glob("*.txt")) + list(target_dir.glob("*.TXT"))
    files = sorted(list({p.resolve() for p in raw_files}))

    if not files:
        logger.info(f"No pending files found in NSE Bhavcopy inbox: {target_dir}")
        return {"processed": 0, "skipped": 0, "rows": 0}

    logger.info(f"Found {len(files)} files in {target_dir}. Processing NSE Bhavcopy batch...")

    successful_count = 0
    failed_count = 0
    total_rows_inserted = 0

    token_cache: Dict[Tuple[str, str], int] = {}
    for file_path in files:
        try:
            df = _read_csv_resilient(file_path)
            if df.empty:
                raise ValueError("Bhavcopy file is empty")

            df.columns = [str(c).strip() for c in df.columns]
            cols_map = {c.upper(): c for c in df.columns}

            # Layout 3: Modern Post-2024 NSE UDiFF Bhavcopy (CM & F&O) (P0-2)
            if "TRADDT" in cols_map and "TCKRSYMB" in cols_map and "CLSPRIC" in cols_map:
                sym_col = cols_map["TCKRSYMB"]
                time_col = cols_map["TRADDT"]
                open_col = cols_map.get("OPNPRIC")
                high_col = cols_map.get("HGHPRIC")
                low_col = cols_map.get("LWPRIC")
                close_col = cols_map["CLSPRIC"]
                vol_col = cols_map.get("TTLTRADGVOL")
                oi_col = cols_map.get("OPNINTRST")
                exp_col = cols_map.get("XPRYDT")
                strk_col = cols_map.get("STRKPRIC")
                opt_col = cols_map.get("OPTNTP")
                inst_col = cols_map.get("FININSTRMTP")
                srs_col = cols_map.get("SCTYSRS")

                is_fo = bool(exp_col and df[exp_col].dropna().astype(str).str.strip().ne("").any())
                work_df = df.copy()
                if not is_fo and srs_col:
                    eq_mask = work_df[srs_col].astype(str).str.strip().str.upper().isin(["EQ", "BE", "SM"])
                    if eq_mask.any():
                        work_df = work_df[eq_mask].copy()

                parsed_dates = pd.to_datetime(work_df[time_col].astype(str).str.strip(), errors="coerce")
                parsed_dates = _normalize_ist_timestamps(parsed_dates)

                if is_fo:
                    canon_syms = []
                    segs = []
                    for _, row in work_df.iterrows():
                        csym, is_opt = _build_contract_symbol(
                            row[sym_col],
                            row[exp_col] if exp_col else None,
                            row[strk_col] if strk_col else None,
                            row[opt_col] if opt_col else None,
                        )
                        canon_syms.append(csym)
                        segs.append("NFO-OPT" if is_opt else "NFO-FUT")
                    exch_val = "NFO"
                    ac_val = "DERIVATIVE"
                else:
                    canon_syms = work_df[sym_col].astype(str).str.strip().str.upper().tolist()
                    segs = ["NSE-EQ"] * len(work_df)
                    exch_val = "NSE"
                    ac_val = "EQUITY"

                tokens = [_resolve_or_generate_token(conn, exch_val, s, exch_val, token_cache) for s in canon_syms]

                norm_df = pd.DataFrame({
                    "symbol": canon_syms,
                    "exchange": exch_val,
                    "instrument_token": tokens,
                    "timestamp": parsed_dates.values,
                    "open": _clean_numeric_series(work_df, open_col, 0.0).values,
                    "high": _clean_numeric_series(work_df, high_col, 0.0).values,
                    "low": _clean_numeric_series(work_df, low_col, 0.0).values,
                    "close": _clean_numeric_series(work_df, close_col, 0.0).values,
                    "volume": _clean_numeric_series(work_df, vol_col, 0.0).clip(lower=0).astype("int64").values,
                    "oi": _clean_numeric_series(work_df, oi_col, 0.0).clip(lower=0).astype("int64").values,
                    "asset_class": ac_val,
                    "segment": segs,
                })

            # Layout 1: Classic NSE CM Equity Bhavcopy
            elif "SYMBOL" in cols_map and "SERIES" in cols_map and "CLOSE" in cols_map and "TIMESTAMP" in cols_map:
                series_col = cols_map["SERIES"]
                df_eq = df[df[series_col].astype(str).str.strip().isin(["EQ", "BE", "SM"])].copy()
                if df_eq.empty:
                    df_eq = df.copy()

                sym_col = cols_map["SYMBOL"]
                time_col = cols_map["TIMESTAMP"]
                open_col = cols_map.get("OPEN")
                high_col = cols_map.get("HIGH")
                low_col = cols_map.get("LOW")
                close_col = cols_map["CLOSE"]
                vol_col = cols_map.get("TOTTRDQTY", cols_map.get("VOLUME"))

                parsed_dates = pd.to_datetime(df_eq[time_col].astype(str).str.strip(), dayfirst=True, errors="coerce")
                canon_syms = df_eq[sym_col].astype(str).str.strip().str.upper().tolist()
                tokens = [_resolve_or_generate_token(conn, "NSE", s, "NSE", token_cache) for s in canon_syms]

                norm_df = pd.DataFrame({
                    "symbol": canon_syms,
                    "exchange": "NSE",
                    "instrument_token": tokens,
                    "timestamp": parsed_dates.values,
                    "open": _clean_numeric_series(df_eq, open_col, 0.0).values,
                    "high": _clean_numeric_series(df_eq, high_col, 0.0).values,
                    "low": _clean_numeric_series(df_eq, low_col, 0.0).values,
                    "close": _clean_numeric_series(df_eq, close_col, 0.0).values,
                    "volume": _clean_numeric_series(df_eq, vol_col, 0.0).clip(lower=0).astype("int64").values,
                    "oi": 0,
                    "asset_class": "EQUITY",
                    "segment": "NSE-EQ"
                })

            # Layout 2: Classic NSE F&O Bhavcopy (Canonical contract PKs — P0-3)
            elif "INSTRUMENT" in cols_map and "SYMBOL" in cols_map and "EXPIRY_DT" in cols_map and "CLOSE" in cols_map:
                sym_col = cols_map["SYMBOL"]
                time_col = cols_map.get("TIMESTAMP", cols_map.get("DATE"))
                if not time_col:
                    raise ValueError("Missing TIMESTAMP/DATE column in NSE F&O Bhavcopy")
                open_col = cols_map.get("OPEN")
                high_col = cols_map.get("HIGH")
                low_col = cols_map.get("LOW")
                close_col = cols_map["CLOSE"]
                exp_col = cols_map["EXPIRY_DT"]
                strk_col = cols_map.get("STRIKE_PR")
                opt_col = cols_map.get("OPTION_TYP")
                vol_col = cols_map.get("CONTRACTS", cols_map.get("TOTTRDQTY"))
                oi_col = cols_map.get("OPEN_INT")

                parsed_dates = pd.to_datetime(df[time_col].astype(str).str.strip(), dayfirst=True, errors="coerce")
                canon_syms = []
                segs = []
                for _, row in df.iterrows():
                    csym, is_opt = _build_contract_symbol(
                        row[sym_col],
                        row[exp_col],
                        row[strk_col] if strk_col else None,
                        row[opt_col] if opt_col else None,
                    )
                    canon_syms.append(csym)
                    segs.append("NFO-OPT" if is_opt else "NFO-FUT")
                tokens = [_resolve_or_generate_token(conn, "NFO", s, "NFO", token_cache) for s in canon_syms]

                norm_df = pd.DataFrame({
                    "symbol": canon_syms,
                    "exchange": "NFO",
                    "instrument_token": tokens,
                    "timestamp": parsed_dates.values,
                    "open": _clean_numeric_series(df, open_col, 0.0).values,
                    "high": _clean_numeric_series(df, high_col, 0.0).values,
                    "low": _clean_numeric_series(df, low_col, 0.0).values,
                    "close": _clean_numeric_series(df, close_col, 0.0).values,
                    "volume": _clean_numeric_series(df, vol_col, 0.0).clip(lower=0).astype("int64").values,
                    "oi": _clean_numeric_series(df, oi_col, 0.0).clip(lower=0).astype("int64").values,
                    "asset_class": "DERIVATIVE",
                    "segment": segs
                })

            else:
                raise ValueError(f"Unrecognized NSE Bhavcopy layout headers: {list(df.columns[:6])}")

            # Strict Canonical Bullion Exclusion (GOLD*, SILVER*, BULLION, BULLDEX, MCXBULLDEX, XAU*, XAG*, PLATINUM, PALLADIUM) (P0-4)
            bullion_mask = norm_df["symbol"].astype(str).apply(lambda s: is_bullion_symbol(s))
            norm_df = norm_df[~bullion_mask].copy()
            norm_df = norm_df[norm_df["timestamp"].notna()].copy()
            norm_df = _normalize_zero_ohl_df(norm_df)
            if norm_df.empty:
                raise ValueError("No valid rows after normalization")
            norm_df["timeframe"] = "1D"

            inserted = _upsert_market_data_atomic(conn, norm_df, "df_nse_stage")

            dest = target_archive / file_path.name
            if dest.exists():
                dest.unlink()
            shutil.move(str(file_path), str(dest))
            successful_count += 1
            total_rows_inserted += inserted
            logger.info(f"[SUCCESS] Ingested {inserted:,} rows from {file_path.name} -> Archived.")

        except Exception as err:
            failed_count += 1
            dest = target_failed / file_path.name
            log_dest = target_failed / f"{file_path.stem}_error.log"
            logger.warning(f"[SKIPPED] {file_path.name}: {err} -> Moved to 03_FAILED_OR_SKIPPED")
            try:
                shutil.move(str(file_path), str(dest))
                with open(log_dest, "w", encoding="utf-8") as lfp:
                    lfp.write(f"Timestamp: {datetime.now().isoformat()}\nFile: {file_path.name}\nError: {err}\n")
            except Exception as move_err:
                logger.error(f"Could not move failed file {file_path.name}: {move_err}")

    logger.info(
        f"[NSE BHAVCOPY BATCH COMPLETE] Processed: {successful_count}, "
        f"Skipped/Failed: {failed_count}, Rows Inserted: {total_rows_inserted:,}."
    )
    return {"processed": successful_count, "skipped": failed_count, "rows": total_rows_inserted}


# ---------------------------------------------------------------------------
# BATCH FILE IMPORTER: MCX BHAVCOPY (ENERGY & BASE METALS)
# ---------------------------------------------------------------------------
def import_mcx_bhavcopy(
    conn: duckdb.DuckDBPyConnection,
    dir_path: Optional[str] = None,
    archive_dir: Optional[Path] = None,
    failed_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """
    Imports and normalizes MCX Bhavcopy files with strict institutional filtering:
      - STRICT BULLION EXCLUSION: Drops any record containing GOLD, SILVER, or BULLION.
      - Strictly includes Energy (Crude Oil, Natural Gas) and Base Metals (Copper, Zinc, Aluminium, Lead).
      - Moves successfully ingested files to 02_PROCESSED_ARCHIVE\\mcx_bhavcopy\\
      - Unmapped or corrupt files are safely moved to 03_FAILED_OR_SKIPPED\\ with error logs.
    """
    target_dir = Path(dir_path) if (dir_path and str(dir_path).strip()) else (DEFAULT_DROP_INBOX / "mcx_bhavcopy")
    target_archive = Path(archive_dir) if archive_dir else (DEFAULT_ARCHIVE_DIR / "mcx_bhavcopy")
    target_failed = Path(failed_dir) if failed_dir else DEFAULT_FAILED_DIR

    target_archive.mkdir(parents=True, exist_ok=True)
    target_failed.mkdir(parents=True, exist_ok=True)

    if not target_dir.exists() or not target_dir.is_dir():
        logger.error(f"Drop directory not found: {target_dir}")
        return {"processed": 0, "skipped": 0, "rows": 0}

    raw_files = list(target_dir.glob("*.csv")) + list(target_dir.glob("*.CSV")) + \
                list(target_dir.glob("*.txt")) + list(target_dir.glob("*.TXT"))
    files = sorted(list({p.resolve() for p in raw_files}))

    if not files:
        logger.info(f"No pending files found in MCX Bhavcopy inbox: {target_dir}")
        return {"processed": 0, "skipped": 0, "rows": 0}

    logger.info(f"Found {len(files)} files in {target_dir}. Processing MCX Bhavcopy batch...")

    successful_count = 0
    failed_count = 0
    total_rows_inserted = 0

    token_cache: Dict[Tuple[str, str], int] = {}
    for file_path in files:
        try:
            df = _read_csv_resilient(file_path)
            if df.empty:
                raise ValueError("MCX Bhavcopy file is empty")

            df.columns = [str(c).strip() for c in df.columns]
            cols_map = {c.upper(): c for c in df.columns}

            sym_col = cols_map.get("COMMODITY", cols_map.get("SYMBOL", cols_map.get("COMMODITY NAME")))
            date_col = cols_map.get("DATE", cols_map.get("TRADE DATE", cols_map.get("TIMESTAMP")))
            open_col = cols_map.get("OPEN", cols_map.get("OPEN PRICE"))
            high_col = cols_map.get("HIGH", cols_map.get("HIGH PRICE"))
            low_col = cols_map.get("LOW", cols_map.get("LOW PRICE"))
            close_col = cols_map.get("CLOSE", cols_map.get("CLOSE PRICE"))
            exp_col = cols_map.get("EXPIRY DATE", cols_map.get("EXPIRY_DT", cols_map.get("EXPIRY")))
            strk_col = cols_map.get("STRIKE PRICE", cols_map.get("STRIKE_PR", cols_map.get("STRIKE")))
            opt_col = cols_map.get("OPTION TYPE", cols_map.get("OPTION_TYP", cols_map.get("OPT_TYPE")))
            vol_col = cols_map.get("VOLUME (LOTS)", cols_map.get("VOLUME", cols_map.get("VOLUME (IN LOTS)")))
            oi_col = cols_map.get("OPEN INTEREST", cols_map.get("OPEN INTEREST (LOTS)", cols_map.get("OI")))

            if not sym_col or not date_col or not close_col:
                raise ValueError(f"Unrecognized MCX Bhavcopy layout headers: {list(df.columns[:6])}")

            # INSTITUTIONAL BULLION EXCLUSION FILTER (Canonical — P0-4, P1-9)
            def is_mcx_eligible(symbol_str: str) -> bool:
                s = str(symbol_str).strip().upper()
                if is_bullion_symbol(s):
                    return False
                for u in PERMITTED_MCX_UNDERLYINGS:
                    if s.startswith(u) or u in s:
                        return True
                return False

            eligible_mask = df[sym_col].apply(is_mcx_eligible)
            filtered_df = df[eligible_mask].copy()

            if filtered_df.empty:
                logger.info(f"File {file_path.name} contained 0 eligible Energy/Base Metal contracts (Bullion filtered).")
                dest = target_archive / file_path.name
                if dest.exists():
                    dest.unlink()
                shutil.move(str(file_path), str(dest))
                successful_count += 1
                continue

            parsed_dates = pd.to_datetime(filtered_df[date_col].astype(str).str.strip(), dayfirst=True, errors="coerce")
            canon_syms = []
            segs = []
            for _, row in filtered_df.iterrows():
                csym, is_opt = _build_contract_symbol(
                    row[sym_col],
                    row[exp_col] if exp_col else None,
                    row[strk_col] if strk_col else None,
                    row[opt_col] if opt_col else None,
                )
                canon_syms.append(csym)
                segs.append("MCX-OPT" if is_opt else "MCX-FUT")
            tokens = [_resolve_or_generate_token(conn, "MCX", s, "MCX", token_cache) for s in canon_syms]

            norm_df = pd.DataFrame({
                "symbol": canon_syms,
                "exchange": "MCX",
                "instrument_token": tokens,
                "timestamp": parsed_dates.values,
                "open": _clean_numeric_series(filtered_df, open_col, 0.0).values,
                "high": _clean_numeric_series(filtered_df, high_col, 0.0).values,
                "low": _clean_numeric_series(filtered_df, low_col, 0.0).values,
                "close": _clean_numeric_series(filtered_df, close_col, 0.0).values,
                "volume": _clean_numeric_series(filtered_df, vol_col, 0.0).clip(lower=0).astype("int64").values,
                "oi": _clean_numeric_series(filtered_df, oi_col, 0.0).clip(lower=0).astype("int64").values,
                "asset_class": "COMMODITY",
                "segment": segs
            })

            norm_df = norm_df[norm_df["timestamp"].notna()].copy()
            norm_df = _normalize_zero_ohl_df(norm_df)

            inserted = 0
            if not norm_df.empty:
                norm_df["timeframe"] = "1D"
                inserted = _upsert_market_data_atomic(conn, norm_df, "df_mcx_stage")
                total_rows_inserted += inserted

            dest = target_archive / file_path.name
            if dest.exists():
                dest.unlink()
            shutil.move(str(file_path), str(dest))
            successful_count += 1
            logger.info(f"[SUCCESS] Ingested {inserted:,} rows from {file_path.name} -> Archived.")

        except Exception as err:
            failed_count += 1
            dest = target_failed / file_path.name
            log_dest = target_failed / f"{file_path.stem}_error.log"
            logger.warning(f"[SKIPPED] {file_path.name}: {err} -> Moved to 03_FAILED_OR_SKIPPED")
            try:
                shutil.move(str(file_path), str(dest))
                with open(log_dest, "w", encoding="utf-8") as lfp:
                    lfp.write(f"Timestamp: {datetime.now().isoformat()}\nFile: {file_path.name}\nError: {err}\n")
            except Exception as move_err:
                logger.error(f"Could not move failed file {file_path.name}: {move_err}")

    logger.info(
        f"[MCX BHAVCOPY BATCH COMPLETE] Processed: {successful_count}, "
        f"Skipped/Failed: {failed_count}, Rows Inserted: {total_rows_inserted:,}."
    )
    return {"processed": successful_count, "skipped": failed_count, "rows": total_rows_inserted}


def print_database_summary(conn: duckdb.DuckDBPyConnection) -> None:
    """Prints a structured summary of data currently stored in DuckDB."""
    logger.info("================ DUCKDB VAULT SUMMARY ================")
    try:
        total_rows = conn.execute("SELECT COUNT(*) FROM market_data").fetchone()[0]
        meta_count = conn.execute("SELECT COUNT(*) FROM instruments_meta").fetchone()[0]
        logger.info(f"Total Market Data Records:     {total_rows:,}")
        logger.info(f"Total Filtered Instruments:    {meta_count:,}")

        if total_rows > 0:
            summary = conn.execute("""
                SELECT 
                    symbol, 
                    exchange, 
                    asset_class,
                    COALESCE(timeframe, '1D') AS timeframe,
                    MIN(timestamp) AS earliest, 
                    MAX(timestamp) AS latest, 
                    COUNT(*) AS count 
                FROM market_data 
                GROUP BY symbol, exchange, asset_class, COALESCE(timeframe, '1D')
                ORDER BY count DESC 
                LIMIT 15
            """).fetchdf()
            logger.info(f"\nStored Instruments Summary:\n{summary.to_string(index=False)}")
    except Exception as e:
        logger.error(f"Error querying DuckDB summary: {e}")
    logger.info("======================================================")


# ---------------------------------------------------------------------------
# CLI INTERFACE & DISPATCH CONTROLLER
# ---------------------------------------------------------------------------
def main():
    parser = argparse.ArgumentParser(
        description="W.D. Gann Drafting Desk — Dedicated Market Vault & Ingestion Engine"
    )
    parser.add_argument(
        "--db-path",
        type=str,
        default=None,
        help=f"Path to DuckDB database file (defaults to {DEFAULT_DUCKDB_PATH})."
    )
    parser.add_argument(
        "--backup",
        action="store_true",
        help="Create a timestamped backup snapshot in 05_BACKUPS before executing operations."
    )
    parser.add_argument(
        "--import-nifty-dir",
        nargs="?",
        const="",
        default=None,
        help="Batch import and normalize Nifty 50 historical files into DuckDB (defaults to 01_DROP_INBOX/nifty_index)."
    )
    parser.add_argument(
        "--import-nse-bhavcopy",
        nargs="?",
        const="",
        default=None,
        help="Batch import and normalize NSE Bhavcopy files into DuckDB (defaults to 01_DROP_INBOX/nse_bhavcopy)."
    )
    parser.add_argument(
        "--import-mcx-bhavcopy",
        nargs="?",
        const="",
        default=None,
        help="Batch import and normalize MCX Bhavcopy files into DuckDB (defaults to 01_DROP_INBOX/mcx_bhavcopy, excluding Bullion)."
    )
    parser.add_argument(
        "--db-info",
        action="store_true",
        help="Display summary statistics from the master DuckDB vault."
    )
    parser.add_argument(
        "--check-auth",
        action="store_true",
        help="Validate Kite Connect API credentials and verify active session."
    )
    parser.add_argument(
        "--list-instruments",
        action="store_true",
        help="Fetch and display eligible instruments under institutional filtering rules."
    )
    parser.add_argument(
        "--sync",
        action="store_true",
        help="Execute historical data fetch loop and append to master DuckDB vault."
    )
    parser.add_argument(
        "--days",
        type=int,
        default=5,
        help="Number of historical days to fetch (defaults to 5)."
    )
    parser.add_argument(
        "--symbol",
        type=str,
        default=None,
        help="Target specific tradingsymbol or prefix (e.g., 'CRUDEOIL', 'NIFTY')."
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Maximum number of instruments to sync (for testing)."
    )

    args = parser.parse_args()

    # Determine database path
    target_db_path = Path(args.db_path) if args.db_path else DEFAULT_DUCKDB_PATH

    # Execute snapshot backup if requested
    if args.backup:
        create_backup(target_db_path)

    # Initialize DuckDB connection with guaranteed cleanup in finally (P1-1)
    conn = init_duckdb(str(target_db_path))
    try:
        if args.db_info:
            print_database_summary(conn)
            return

        # 1. Batch Nifty 50 import
        if args.import_nifty_dir is not None:
            import_nifty_dir(conn, args.import_nifty_dir)
            print_database_summary(conn)
            return

        # 2. Batch NSE Bhavcopy import
        if args.import_nse_bhavcopy is not None:
            import_nse_bhavcopy(conn, args.import_nse_bhavcopy)
            print_database_summary(conn)
            return

        # 3. Batch MCX Bhavcopy import
        if args.import_mcx_bhavcopy is not None:
            import_mcx_bhavcopy(conn, args.import_mcx_bhavcopy)
            print_database_summary(conn)
            return

        # 4. Kite Connect authentication check
        if args.check_auth:
            try:
                kite = init_kite_client(require_token=True)
                profile = kite.profile()
                user_name = profile.get("user_name", "Unknown")
                user_id = profile.get("user_id", "Unknown")
                logger.info(f"[SUCCESS] Kite Connect Authenticated as: {user_name} ({user_id})")
            except Exception as e:
                logger.error(f"[FAILED] Kite Connect authentication failed: {e}")
                logger.info("Ensure KITE_API_KEY and KITE_ACCESS_TOKEN are properly configured in .env")
                sys.exit(1)
            return

        # 5. Kite Connect instrument listing
        if args.list_instruments:
            try:
                kite = init_kite_client(require_token=False)
                filtered = fetch_and_filter_instruments(kite)
                store_instruments_metadata(conn, filtered)
                logger.info(f"Displaying first 15 eligible instruments:")
                for inst in filtered[:15]:
                    logger.info(f"  * {inst['exchange']}: {inst['tradingsymbol']} (Token: {inst['instrument_token']})")
            except Exception as e:
                logger.error(f"[FAILED] Instrument listing error: {e}")
                sys.exit(1)
            return

        # 6. Kite Connect API sync (Upfront profile validation + IST clock — P1-6, P1-7)
        if args.sync:
            try:
                kite = init_kite_client(require_token=True)
                profile = kite.profile()
                logger.info(f"Authenticated Kite session: {profile.get('user_name', 'OK')}")
                filtered = fetch_and_filter_instruments(kite)
                store_instruments_metadata(conn, filtered)

                if args.symbol:
                    filtered = [
                        inst for inst in filtered
                        if args.symbol.upper() in inst["tradingsymbol"].upper()
                    ]
                    logger.info(f"Filtered for symbol matching '{args.symbol}': {len(filtered)} instruments")

                if args.limit:
                    filtered = filtered[:args.limit]
                    logger.info(f"Applied limit: syncing top {len(filtered)} instruments only.")

                to_date = datetime.now(IST_TZ).replace(tzinfo=None, second=0, microsecond=0)
                from_date = to_date - timedelta(days=args.days)
                logger.info(
                    f"Commencing historical data sync for {len(filtered)} instruments "
                    f"over past {args.days} days ({from_date.strftime('%Y-%m-%d %H:%M')} to {to_date.strftime('%Y-%m-%d %H:%M')} IST)..."
                )

                grand_total = 0
                for i, inst in enumerate(filtered, start=1):
                    logger.info(f"[{i}/{len(filtered)}] Processing {inst['tradingsymbol']}...")
                    inserted = sync_instrument_data(kite, conn, inst, from_date, to_date, interval="minute")
                    grand_total += inserted

                logger.info(f"[COMPLETED] Historical sync complete. Grand Total Inserted: {grand_total:,} rows.")
                print_database_summary(conn)
            except Exception as e:
                logger.error(f"[SYNC ABORTED] {e}")
                sys.exit(1)
            return

        # Default action if no flags provided: Print status
        logger.info("No specific action flag supplied. Displaying DuckDB vault status.")
        print_database_summary(conn)
        logger.info("Run with --help to see all available CLI execution options.")
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass


if __name__ == "__main__":
    main()
