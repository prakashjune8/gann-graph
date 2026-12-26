import os
import re
import sys
import csv
import json
import math
import time
import atexit
import ctypes
import logging
import traceback
import datetime
import hashlib
import shutil
import tempfile
import threading
from logging.handlers import RotatingFileHandler
import webview
from webview import settings as webview_settings


def _setup_crash_logger():
    """Plain-English rotating crash logger for --noconsole Windows .exe diagnostics (Phase A)."""
    logger = logging.getLogger("gann_desktop")
    if logger.handlers:
        return logger, getattr(logger, "_crash_log_path", "")
    logger.setLevel(logging.INFO)
    app_dir = (
        os.path.dirname(os.path.abspath(sys.executable))
        if getattr(sys, "frozen", False)
        else os.path.dirname(os.path.abspath(__file__))
    )
    candidates = [
        os.path.join(app_dir, "logs"),
        os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "GannDraftingDesk", "logs"),
    ]
    log_path = ""
    for log_dir in candidates:
        try:
            os.makedirs(log_dir, exist_ok=True)
            log_path = os.path.join(log_dir, "gann_crash.log")
            handler = RotatingFileHandler(log_path, maxBytes=2 * 1024 * 1024, backupCount=3, encoding="utf-8")
            handler.setFormatter(logging.Formatter("%(asctime)s [%(levelname)s] %(message)s"))
            logger.addHandler(handler)
            break
        except Exception:
            continue
    logger._crash_log_path = log_path
    return logger, log_path


_CRASH_LOGGER, _CRASH_LOG_PATH = _setup_crash_logger()


def _install_exception_hooks():
    def _sys_hook(exc_type, exc_value, exc_tb):
        details = "".join(traceback.format_exception(exc_type, exc_value, exc_tb))
        _CRASH_LOGGER.error("Unhandled main-thread exception:\n%s", details)

    def _thread_hook(args):
        details = "".join(traceback.format_exception(args.exc_type, args.exc_value, args.exc_traceback))
        _CRASH_LOGGER.error("Unhandled background-thread (%s) exception:\n%s", getattr(args.thread, "name", "?"), details)

    sys.excepthook = _sys_hook
    if hasattr(threading, "excepthook"):
        threading.excepthook = _thread_hook


def _show_crash_dialog(title: str, body: str):
    try:
        ctypes.windll.user32.MessageBoxW(0, body, title, 0x10)
    except Exception:
        pass

_BULLION_RE = re.compile(
    r"(?:GOLD(?:M|MINI|GUINEA|PETAL|TEN|BEES)?|SILVER(?:M|MIC|MINI|BEES)?|BULLION|BULLDEX|MCXBULLDEX|XAU(?:USD|INR|FUT|[0-9])?|XAG(?:USD|INR|FUT|[0-9])?|XPT(?:USD|INR|FUT|[0-9])?|XPD(?:USD|INR|FUT|[0-9])?|PLATINUM|PALLADIUM)",
    re.IGNORECASE,
)

# Ensure src/modules/data-injection is on Python sys.path
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_INJECTION_DIR = os.path.join(BASE_DIR, "src", "modules", "data-injection")
if DATA_INJECTION_DIR not in sys.path:
    sys.path.insert(0, DATA_INJECTION_DIR)

try:
    import vault_manager
except Exception as e:
    vault_manager = None
    print(f"[DESKTOP-APP] Warning: vault_manager could not be loaded: {e}", flush=True)

# PRE-FLIGHT PATCH 3: CHROMIUM GPU HARDWARE ACCELERATION
# Eradicate PyWebView2 software rendering fallback across all Windows environments
webview_settings["ALLOW_FILE_URLS"] = True

# Chromium command-line switches to force hardware GPU rasterization
CHROMIUM_GPU_FLAGS = [
    "--enable-gpu-rasterization",
    "--ignore-gpu-blocklist",
    "--disable-software-rasterizer",
    "--enable-zero-copy",
]

# 1. Native Windows WebView2 Runtime Environment Variable Injection
existing_wv2_args = os.environ.get("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "")
gpu_args_str = " ".join(CHROMIUM_GPU_FLAGS)
if existing_wv2_args:
    os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = f"{existing_wv2_args} {gpu_args_str}"
else:
    os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = gpu_args_str

# 2. PyWebView EdgeChromium CreationProperties Hook
try:
    import webview.platforms.edgechromium as edgechromium
    _orig_edgechrome_init = edgechromium.EdgeChrome.__init__

    def _gpu_accelerated_edgechrome_init(self, form, window, cache_dir):
        _orig_edgechrome_init(self, form, window, cache_dir)
        if hasattr(self, "webview") and hasattr(self.webview, "CreationProperties") and self.webview.CreationProperties:
            props = self.webview.CreationProperties
            existing = getattr(props, "AdditionalBrowserArguments", "") or ""
            props.AdditionalBrowserArguments = f"{existing} {gpu_args_str}".strip()

    edgechromium.EdgeChrome.__init__ = _gpu_accelerated_edgechrome_init
except Exception:
    pass


class VaultJsApi:
    """
    Bridge API exposed to the React/TypeScript frontend via window.pywebview.api.
    Provides native Windows directory/file dialogs and executes vault management commands.
    """
    def __init__(self):
        self._window = None
        self._seeds_lock = threading.Lock()
        self._lines_lock = threading.Lock()
        self._workspaces_lock = threading.Lock()
        self._sheets_lock = threading.Lock()
        self._tbd_lock = threading.Lock()
        self._menu_labels_lock = threading.Lock()
        self._timeframes_lock = threading.Lock()

    def set_window(self, window):
        self._window = window

    def log_frontend_error(self, payload=None):
        try:
            if isinstance(payload, dict):
                msg = str(payload.get("message", ""))[:1000]
                stack = str(payload.get("stack", ""))[:4000]
                comp = str(payload.get("componentStack", ""))[:4000]
                _CRASH_LOGGER.error("Frontend UI Error: %s\nStack:\n%s\nComponent:\n%s", msg, stack, comp)
            return {"success": True, "logPath": _CRASH_LOG_PATH}
        except Exception as e:
            return {"success": False, "message": str(e)}

    def check_vault_status(self, fast=False):
        if vault_manager:
            return vault_manager.check_vault_status(fast=bool(fast))
        return {
            "status": "ERROR",
            "isHealthy": False,
            "vaultPath": r"D:\GannMarketVault",
            "dbPath": r"D:\GannMarketVault\04_VAULT_DB\gann_market_data.duckdb",
            "recordCount": 0,
            "dateSpan": "N/A",
            "fileSizeFormatted": "0 MB",
            "message": "Vault management engine is not available.",
        }

    def select_folder(self, prompt="Select Folder"):
        if not self._window:
            return None
        res = self._window.create_file_dialog(webview.FOLDER_DIALOG)
        if res and len(res) > 0:
            return res[0]
        return None

    def select_file(self, prompt="Select File"):
        if not self._window:
            return None
        file_types = (
            'Backup Files (*.zip;*.duckdb;*.db)',
            'ZIP Archives (*.zip)',
            'DuckDB Databases (*.duckdb;*.db)',
            'All Files (*.*)'
        )
        res = self._window.create_file_dialog(
            webview.OPEN_FILENAME_DIALOG,
            allow_multiple=False,
            file_types=file_types
        )
        if res and len(res) > 0:
            return res[0]
        return None

    def export_full_vault(self, target_dir=None):
        if not vault_manager:
            return {"success": False, "message": "Vault manager backend is offline."}
        if not target_dir:
            target_dir = self.select_folder("Select Destination Drive or Folder for Full Vault Backup")
            if not target_dir:
                return {"success": False, "cancelled": True, "message": "Export cancelled: No destination folder selected."}
        return vault_manager.export_full_vault(target_dir)

    def export_mail_bundle(self, target_dir=None):
        if not vault_manager:
            return {"success": False, "message": "Vault manager backend is offline."}
        if not target_dir:
            target_dir = self.select_folder("Select Destination Folder for Compressed Mail Bundle")
            if not target_dir:
                return {"success": False, "cancelled": True, "message": "Export cancelled: No destination folder selected."}
        return vault_manager.export_mail_bundle(target_dir)

    def restore_vault(self, source_path=None):
        if not vault_manager:
            return {"success": False, "message": "Vault manager backend is offline."}
        if not source_path:
            source_path = self.select_file("Select Backup ZIP Bundle or Database File")
            if not source_path:
                return {"success": False, "cancelled": True, "message": "Restore cancelled: No backup file selected."}
        return vault_manager.restore_vault(source_path)

    def restore_vault_from_folder(self, folder_path=None):
        if not vault_manager:
            return {"success": False, "message": "Vault manager backend is offline."}
        if not folder_path:
            folder_path = self.select_folder("Select Backup Folder (e.g. from Pendrive / External HDD)")
            if not folder_path:
                return {"success": False, "cancelled": True, "message": "Restore cancelled: No backup folder selected."}
        return vault_manager.restore_vault(folder_path)

    def initialize_fresh_vault(self):
        if not vault_manager:
            return {"success": False, "message": "Vault manager backend is offline."}
        return vault_manager.initialize_fresh_vault()

    def query_vault_candles(self, symbol="NIFTY 50", start_date=None, end_date=None, limit=None, timeframe="1D"):
        if not vault_manager:
            return {"success": False, "candles": [], "totalCount": 0, "timeframe": timeframe, "message": "Vault manager backend is offline."}
        return vault_manager.query_vault_candles(symbol, start_date, end_date, limit, timeframe)

    def list_vault_series(self):
        if not vault_manager:
            return {"success": False, "series": [], "totalCount": 0, "message": "Vault manager backend is offline."}
        return vault_manager.list_vault_series()

    def check_vault_update(self, symbol="NIFTY 50", current_count=0, current_latest_ts=None, timeframe="1D"):
        if not vault_manager:
            return {
                "success": False,
                "hasUpdate": False,
                "symbol": symbol,
                "currentCount": current_count,
                "newCount": current_count,
                "message": "Vault manager backend is offline."
            }
        return vault_manager.check_vault_update(symbol, int(current_count or 0), current_latest_ts, timeframe)

    def process_drop_inbox(self):
        if not vault_manager:
            return {"success": False, "processed": 0, "rows": 0, "message": "Vault manager backend is offline."}
        return vault_manager.process_drop_inbox()

    def get_series_version(self, symbol="NIFTY 50", timeframe="1D"):
        if not vault_manager:
            return {"success": False, "symbol": symbol, "rowCount": 0, "latestTimestamp": None}
        return vault_manager.get_series_version(symbol, timeframe)

    def _get_menu_labels_path(self):
        vault_root = r"D:\GannMarketVault"
        if os.path.isdir(vault_root):
            target_dir = vault_root
        else:
            local_app = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
            target_dir = os.path.join(local_app, "GannDraftingDesk")
            os.makedirs(target_dir, exist_ok=True)
        return os.path.join(target_dir, "menu_labels.json")

    def _sanitize_menu_labels(self, raw_map):
        clean = {}
        if not isinstance(raw_map, dict):
            return clean
        ctrl_re = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\ufeff]+")
        ws_re = re.compile(r"\s+")
        for k, v in raw_map.items():
            if not isinstance(k, str) or not isinstance(v, str):
                continue
            key = k.strip()
            if not key or len(key) > 96:
                continue
            val = ws_re.sub(" ", ctrl_re.sub("", v)).strip()
            if not val:
                continue
            max_len = 24 if key.startswith("frontline.") else 48
            clean[key] = val[:max_len]
        return clean

    def load_menu_labels(self):
        path = self._get_menu_labels_path()
        bak_path = f"{path}.bak"
        with self._menu_labels_lock:
            for candidate in (path, bak_path):
                if not os.path.isfile(candidate):
                    continue
                try:
                    with open(candidate, "r", encoding="utf-8") as f:
                        data = json.load(f)
                    if not isinstance(data, dict):
                        raise ValueError("Invalid menu_labels schema")
                    clean = self._sanitize_menu_labels(data)
                    return {
                        "success": True,
                        "labels": clean,
                        "path": candidate,
                        "recoveredFromBackup": candidate == bak_path,
                    }
                except (json.JSONDecodeError, ValueError) as e:
                    _CRASH_LOGGER.warning("Corrupt menu labels at %s: %s", candidate, e)
                    if candidate == path:
                        try:
                            quarantine = f"{path}.corrupt.{int(time.time())}"
                            os.replace(path, quarantine)
                        except Exception:
                            pass
                except Exception as e:
                    _CRASH_LOGGER.warning("Failed to load menu labels from %s: %s", candidate, e)
                    if candidate == bak_path or not os.path.isfile(bak_path):
                        return {"success": False, "labels": {}, "path": path, "message": str(e)}
            return {"success": True, "labels": {}, "path": path}

    def save_menu_labels(self, labels=None):
        path = self._get_menu_labels_path()
        with self._menu_labels_lock:
            try:
                if isinstance(labels, str):
                    labels = json.loads(labels)
                clean = self._sanitize_menu_labels(labels)
                self._atomic_write_verified_json(path, clean)
                return {"success": True, "count": len(clean), "path": path}
            except Exception as e:
                print(f"[DESKTOP-APP] Failed to save menu labels to {path}: {e}", flush=True)
                return {"success": False, "path": path, "message": str(e)}

    def _get_custom_timeframes_path(self):
        vault_root = r"D:\GannMarketVault"
        if os.path.isdir(vault_root):
            target_dir = vault_root
        else:
            local_app = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
            target_dir = os.path.join(local_app, "GannDraftingDesk")
            os.makedirs(target_dir, exist_ok=True)
        return os.path.join(target_dir, "custom_timeframes.json")

    def load_custom_timeframes(self):
        path = self._get_custom_timeframes_path()
        bak_path = f"{path}.bak"
        with self._timeframes_lock:
            for candidate in (path, bak_path):
                if not os.path.isfile(candidate):
                    continue
                try:
                    with open(candidate, "r", encoding="utf-8") as f:
                        data = json.load(f)
                    if not isinstance(data, dict):
                        raise ValueError("Invalid custom_timeframes schema")
                    raw_custom = data.get("customIntervals")
                    raw_hidden = data.get("hiddenPresets")
                    if raw_custom is not None and not isinstance(raw_custom, list):
                        raise ValueError("customIntervals must be a list")
                    if raw_hidden is not None and not isinstance(raw_hidden, list):
                        raise ValueError("hiddenPresets must be a list")
                    custom = [str(x).strip() for x in (raw_custom or []) if isinstance(x, str) and x.strip()]
                    hidden = [str(x).strip() for x in (raw_hidden or []) if isinstance(x, str) and x.strip()]
                    return {
                        "success": True,
                        "hasSaved": True,
                        "customIntervals": custom,
                        "hiddenPresets": hidden,
                        "path": candidate,
                        "recoveredFromBackup": candidate == bak_path,
                    }
                except (json.JSONDecodeError, ValueError) as e:
                    _CRASH_LOGGER.warning("Corrupt custom_timeframes at %s: %s", candidate, e)
                    if candidate == path:
                        try:
                            os.replace(path, f"{path}.corrupt.{int(time.time())}")
                        except Exception:
                            pass
                except Exception as e:
                    _CRASH_LOGGER.warning("Failed to load custom timeframes from %s: %s", candidate, e)
                    if candidate == bak_path or not os.path.isfile(bak_path):
                        return {"success": False, "hasSaved": False, "customIntervals": [], "hiddenPresets": [], "path": path, "message": str(e)}
            return {"success": True, "hasSaved": False, "customIntervals": [], "hiddenPresets": [], "path": path}

    def save_custom_timeframes(self, payload=None):
        path = self._get_custom_timeframes_path()
        with self._timeframes_lock:
            try:
                custom = []
                hidden = []
                if isinstance(payload, dict):
                    custom = [str(x).strip() for x in (payload.get("customIntervals") or []) if isinstance(x, str) and x.strip()]
                    hidden = [str(x).strip() for x in (payload.get("hiddenPresets") or []) if isinstance(x, str) and x.strip()]
                digest = self._atomic_write_verified_json(
                    path,
                    {"customIntervals": custom, "hiddenPresets": hidden},
                )
                return {
                    "success": True,
                    "customCount": len(custom),
                    "hiddenCount": len(hidden),
                    "sha256": digest,
                    "path": path,
                }
            except Exception as e:
                _CRASH_LOGGER.warning("Failed to save custom timeframes to %s: %s", path, e)
                return {"success": False, "path": path, "message": str(e)}

    def _get_line_drawings_path(self):
        vault_root = r"D:\GannMarketVault"
        if os.path.isdir(vault_root):
            target_dir = vault_root
        else:
            local_app = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
            target_dir = os.path.join(local_app, "GannDraftingDesk")
            os.makedirs(target_dir, exist_ok=True)
        return os.path.join(target_dir, "line_drawings.json")

    def _sanitize_line_drawings_map(self, raw_map):
        clean_map = {}
        if not isinstance(raw_map, dict):
            return clean_map
        valid_types = {"TRENDLINE", "HORIZONTAL", "VERTICAL", "RAY", "EXTENDED"}
        for sym, items in raw_map.items():
            if not self._is_allowed_indian_symbol(sym) or not isinstance(items, list):
                continue
            sym_key = sym.strip().upper()
            clean_list = []
            seen_ids = set()
            for idx, item in enumerate(items):
                if not isinstance(item, dict):
                    continue
                ltype = item.get("type")
                if ltype not in valid_types:
                    continue
                raw_sc = item.get("startCol", 0)
                raw_sp = item.get("startPrice", 0)
                raw_ec = item.get("endCol", raw_sc)
                raw_ep = item.get("endPrice", raw_sp)
                raw_lw = item.get("lineWidth", 1.75)
                # Reject Python bools which are subclasses of int (P1-5)
                if any(isinstance(v, bool) for v in (raw_sc, raw_sp, raw_ec, raw_ep, raw_lw)):
                    continue
                try:
                    sc = float(raw_sc)
                    sp = float(raw_sp)
                    ec = float(raw_ec)
                    ep = float(raw_ep)
                    lw = float(raw_lw)
                except (TypeError, ValueError):
                    continue
                if not (math.isfinite(sc) and math.isfinite(sp) and math.isfinite(ec) and math.isfinite(ep)):
                    continue
                # Reject negative startCol / startPrice to match TS sanitizeLineDrawing (P2-2)
                if sc < 0.0 or sp < 0.0:
                    continue
                ec = ec if ec >= 0.0 else sc
                ep = ep if ep >= 0.0 else sp
                lw = 1.75 if not math.isfinite(lw) else max(0.5, min(8.0, lw))
                raw_id = item.get("id")
                lid = raw_id.strip() if isinstance(raw_id, str) and raw_id.strip() else f"line-{int(time.time() * 1000)}-{idx}"
                if lid in seen_ids:
                    lid = f"{lid}-{idx}"
                seen_ids.add(lid)
                s_date = item.get("startDate")
                e_date = item.get("endDate")
                color = item.get("color")
                created_at = item.get("createdAt")
                raw_lane = item.get("lane")
                raw_tf = item.get("sourceTimeframe")
                s_date_clean = s_date.strip() if isinstance(s_date, str) and s_date.strip() else None
                e_date_clean = e_date.strip() if isinstance(e_date, str) and e_date.strip() else None
                tf_clean = raw_tf.strip() if isinstance(raw_tf, str) and raw_tf.strip() else None
                if raw_lane in ("HTF", "INTRADAY"):
                    lane_val = raw_lane
                elif tf_clean and tf_clean not in ("1M", "1W", "1D"):
                    lane_val = "INTRADAY"
                elif (s_date_clean and re.match(r"^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}", s_date_clean)) or (
                    e_date_clean and re.match(r"^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}", e_date_clean)
                ):
                    lane_val = "INTRADAY"
                else:
                    lane_val = "HTF"
                entry = {
                    "id": lid,
                    "type": ltype,
                    "startCol": sc,
                    "startPrice": round(sp, 4),
                    "endCol": ec,
                    "endPrice": round(ep, 4),
                    "color": color.strip() if isinstance(color, str) and color.strip() else "#0F766E",
                    "lineWidth": lw,
                    "createdAt": int(created_at)
                    if (isinstance(created_at, (int, float)) and not isinstance(created_at, bool) and math.isfinite(created_at))
                    else int(time.time() * 1000),
                    "lane": lane_val,
                }
                if tf_clean:
                    entry["sourceTimeframe"] = tf_clean
                if s_date_clean:
                    entry["startDate"] = s_date_clean
                if e_date_clean:
                    entry["endDate"] = e_date_clean
                raw_mm = item.get("measurementMode")
                if isinstance(raw_mm, str) and raw_mm.strip().upper() in {"PRICE", "TIME", "PRICE_TIME"}:
                    entry["measurementMode"] = raw_mm.strip().upper()
                clean_list.append(entry)
            if clean_list:
                clean_map[sym_key] = clean_list
        return clean_map

    def _sanitize_measurement_scale_map(self, raw_map):
        clean_map = {}
        if not isinstance(raw_map, dict):
            return clean_map
        valid_modes = {"PRICE", "TIME", "PRICE_TIME"}
        for sym, mode in raw_map.items():
            if not self._is_allowed_indian_symbol(sym) or not isinstance(mode, str):
                continue
            m = mode.strip().upper()
            if m in valid_modes and m != "PRICE_TIME":
                clean_map[sym.strip().upper()] = m
        return clean_map

    def load_line_drawings(self):
        path = self._get_line_drawings_path()
        bak_path = f"{path}.bak"
        corrupt_bak = False
        with self._lines_lock:
            for candidate in (path, bak_path):
                if not os.path.isfile(candidate):
                    continue
                try:
                    with open(candidate, "r", encoding="utf-8") as f:
                        data = json.load(f)
                    if not isinstance(data, dict) or ("bySymbol" not in data and "measurementScaleBySymbol" not in data):
                        raise ValueError("Invalid line_drawings schema")
                    by_sym = self._sanitize_line_drawings_map(data.get("bySymbol"))
                    scale_by_sym = self._sanitize_measurement_scale_map(data.get("measurementScaleBySymbol"))
                    return {
                        "success": True,
                        "bySymbol": by_sym,
                        "measurementScaleBySymbol": scale_by_sym,
                        "path": candidate,
                        "recoveredFromBackup": candidate == bak_path,
                    }
                except (json.JSONDecodeError, ValueError) as e:
                    if candidate == path:
                        quarantine = f"{path}.corrupt.{int(time.time())}"
                        try:
                            os.replace(path, quarantine)
                            print(f"[DESKTOP-APP] Quarantined corrupt line_drawings.json -> {quarantine}: {e}", flush=True)
                        except Exception:
                            pass
                    else:
                        corrupt_bak = True
                except Exception as e:
                    print(f"[DESKTOP-APP] Failed to load line drawings from {candidate}: {e}", flush=True)
                    if candidate == bak_path or not os.path.isfile(bak_path):
                        return {"success": False, "bySymbol": {}, "measurementScaleBySymbol": {}, "path": path, "message": str(e)}
            return {
                "success": True,
                "bySymbol": {},
                "measurementScaleBySymbol": {},
                "path": path,
                "corruptRecoveryFailed": corrupt_bak,
            }

    def save_line_drawings(self, payload=None):
        path = self._get_line_drawings_path()
        with self._lines_lock:
            try:
                by_sym = {}
                scale_by_sym = {}
                if isinstance(payload, dict):
                    by_sym = self._sanitize_line_drawings_map(payload.get("bySymbol"))
                    scale_by_sym = self._sanitize_measurement_scale_map(payload.get("measurementScaleBySymbol"))
                digest = self._atomic_write_verified_json(
                    path,
                    {"bySymbol": by_sym, "measurementScaleBySymbol": scale_by_sym},
                )
                return {
                    "success": True,
                    "symbols": len(by_sym),
                    "scaleSymbols": len(scale_by_sym),
                    "sha256": digest,
                    "path": path,
                }
            except Exception as e:
                print(f"[DESKTOP-APP] Failed to save line drawings to {path}: {e}", flush=True)
                return {"success": False, "path": path, "message": str(e)}

    def _get_script_workspaces_path(self):
        vault_root = r"D:\GannMarketVault"
        if os.path.isdir(vault_root):
            target_dir = vault_root
        else:
            local_app = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
            target_dir = os.path.join(local_app, "GannDraftingDesk")
            os.makedirs(target_dir, exist_ok=True)
        return os.path.join(target_dir, "script_workspaces.json")

    def _sanitize_chart_mode_map(self, raw_map):
        clean_map = {}
        if not isinstance(raw_map, dict):
            return clean_map
        valid_modes = {"CANDLESTICK", "OHLC_BAR", "SWING_STEP", "HYBRID_CANDLE_SWING"}
        for sym, mode in raw_map.items():
            if not self._is_allowed_indian_symbol(sym) or not isinstance(mode, str):
                continue
            m = mode.strip().upper()
            if m in valid_modes and m != "CANDLESTICK":
                clean_map[sym.strip().upper()] = m
        return clean_map

    def _sanitize_transparent_overlay(self, raw_cfg):
        cfg = raw_cfg if isinstance(raw_cfg, dict) else {}
        mode = cfg.get("mode") if cfg.get("mode") in ("GENERAL", "PERMANENT", "CUSTOM") else "GENERAL"
        gen_raw = str(cfg.get("generalType") or "SQ90").strip().upper()
        if not re.match(r"^(?:SQ\d{1,4}|CIRCLE360)$", gen_raw):
            gen_raw = "SQ90"
        anchor_src = cfg.get("anchorSource") if cfg.get("anchorSource") in ("LOWEST_SEED", "HIGHEST_SEED", "AUTO_SWING") else "LOWEST_SEED"
        direction = "DOWN" if cfg.get("direction") == "DOWN" else "UP"
        try:
            p_raw = cfg.get("permanentSize")
            p_num = float(p_raw) if isinstance(p_raw, (int, float)) or (isinstance(p_raw, str) and p_raw.strip()) else float("nan")
            perm_size = max(4, min(500, int(round(p_num)))) if math.isfinite(p_num) and p_num >= 4 else 19
        except (TypeError, ValueError):
            perm_size = 19
        def _clamp_f(val, lo, hi, default):
            try:
                f = float(val)
                return max(lo, min(hi, f)) if math.isfinite(f) else default
            except (TypeError, ValueError):
                return default
        def _clamp_i(val, lo, hi, default):
            try:
                f = float(val)
                return max(lo, min(hi, int(round(f)))) if math.isfinite(f) else default
            except (TypeError, ValueError):
                return default
        c_sub = _clamp_i(cfg.get("customSubdivisions"), 8, 16, 8)
        if c_sub not in (8, 12, 16):
            c_sub = 8
        raw_rays = cfg.get("customRays")
        clean_rays = [str(r)[:16] for r in raw_rays if isinstance(r, str)][:24] if isinstance(raw_rays, list) else ["1x1", "2x1", "1x2", "4x1", "1x4", "8x1", "1x8"]
        return {
            "enabled": bool(cfg.get("enabled", False)),
            "mode": mode,
            "generalType": gen_raw,
            "permanentSize": perm_size,
            "anchorSource": anchor_src,
            "direction": direction,
            "opacity": round(_clamp_f(cfg.get("opacity"), 0.15, 0.60, 0.28), 3),
            "priceMultiplier": round(_clamp_f(cfg.get("priceMultiplier"), 0.01, 100.0, 1.0), 4),
            "timeRepeat": _clamp_i(cfg.get("timeRepeat"), 1, 12, 1),
            "priceRepeat": _clamp_i(cfg.get("priceRepeat"), 1, 12, 1),
            "showSixteenths": bool(cfg.get("showSixteenths", False)),
            "customPriceSpan": round(_clamp_f(cfg.get("customPriceSpan"), 1.0, 1000000.0, 144.0), 4),
            "customTimeSpan": _clamp_i(cfg.get("customTimeSpan"), 1, 5000, 144),
            "customSubdivisions": c_sub,
            "customRays": clean_rays,
        }

    def _sanitize_master_360_circle(self, raw_cfg):
        cfg = raw_cfg if isinstance(raw_cfg, dict) else {}
        def _clamp_f(val, lo, hi, default):
            try:
                f = float(val)
                return max(lo, min(hi, f)) if math.isfinite(f) else default
            except (TypeError, ValueError):
                return default
        def _clamp_i(val, lo, hi, default):
            try:
                f = float(val)
                return max(lo, min(hi, int(round(f)))) if math.isfinite(f) else default
            except (TypeError, ValueError):
                return default
        raw_sf = cfg.get("scaleFactor")
        try:
            sf_val = int(round(float(raw_sf))) if raw_sf is not None and not isinstance(raw_sf, bool) else 1
        except (TypeError, ValueError):
            sf_val = 1
        scale_factor = sf_val if sf_val in (1, 2, 4, 5) else 1
        anchor_src = cfg.get("anchorSource") if cfg.get("anchorSource") in ("AUTO_SWING", "LOWEST_SEED", "HIGHEST_SEED") else "AUTO_SWING"
        direction = "DOWN" if cfg.get("direction") == "DOWN" else "UP"
        return {
            "enabled": cfg.get("enabled") is True,
            "opacity": round(_clamp_f(cfg.get("opacity"), 0.15, 0.60, 0.40), 2),
            "scaleFactor": scale_factor,
            "timeRepeat": _clamp_i(cfg.get("timeRepeat"), 1, 12, 1),
            "priceRepeat": _clamp_i(cfg.get("priceRepeat"), 1, 12, 1),
            "anchorSource": anchor_src,
            "direction": direction,
        }

    def _sanitize_harmonic_resistance_config(self, raw_cfg):
        cfg = raw_cfg if isinstance(raw_cfg, dict) else {}
        anchor_price = None
        raw_ap = cfg.get("anchorPrice")
        if raw_ap is not None and not isinstance(raw_ap, bool):
            try:
                ap_val = float(raw_ap)
                if math.isfinite(ap_val) and ap_val > 0:
                    anchor_price = ap_val
            except (TypeError, ValueError):
                anchor_price = None
        anchor_source = "MAGNET_PICK" if cfg.get("anchorSource") == "MAGNET_PICK" else "MANUAL"
        raw_ak = cfg.get("anchorKind")
        anchor_kind = raw_ak if raw_ak in ("CUSTOM", "HIGH", "LOW") else "CUSTOM"
        anchor_grid_col = None
        raw_col = cfg.get("anchorGridCol")
        if raw_col is not None and not isinstance(raw_col, bool):
            try:
                col_val = float(raw_col)
                if math.isfinite(col_val) and col_val >= 0:
                    anchor_grid_col = int(math.floor(col_val))
            except (TypeError, ValueError):
                anchor_grid_col = None
        raw_lane = cfg.get("anchorLane")
        anchor_lane = raw_lane if raw_lane in ("HTF", "INTRADAY") else None
        base_percent = 1.0
        try:
            bp_val = float(cfg.get("basePercent", 1.0))
            if math.isfinite(bp_val):
                base_percent = max(0.01, min(100.0, bp_val))
        except (TypeError, ValueError):
            base_percent = 1.0
        raw_mode = cfg.get("mode")
        mode = raw_mode if raw_mode in ("HARMONIC", "MULTIPLE", "COMPOUND", "SQUARE") else "HARMONIC"
        harmonic_eighths = 8
        try:
            he_val = float(cfg.get("harmonicEighths", 8))
            if math.isfinite(he_val):
                harmonic_eighths = max(0, min(8, int(round(he_val))))
        except (TypeError, ValueError):
            harmonic_eighths = 8
        multiple = 1.0
        try:
            m_val = float(cfg.get("multiple", 1.0))
            if math.isfinite(m_val):
                multiple = max(0.0, min(100.0, m_val))
        except (TypeError, ValueError):
            multiple = 1.0
        raw_dir = cfg.get("direction")
        direction = raw_dir if raw_dir in ("ABOVE", "BELOW", "BOTH") else "BOTH"
        level_count = 6
        try:
            lc_val = float(cfg.get("levelCount", 6))
            if math.isfinite(lc_val):
                level_count = max(1, min(12, int(round(lc_val))))
        except (TypeError, ValueError):
            level_count = 6
        resistance_count = level_count
        try:
            rc_raw = cfg.get("resistanceCount", level_count)
            if rc_raw is not None and not isinstance(rc_raw, bool):
                rc_val = float(rc_raw)
                if math.isfinite(rc_val):
                    resistance_count = max(0, min(12, int(round(rc_val))))
        except (TypeError, ValueError):
            resistance_count = level_count
        support_count = level_count
        try:
            sc_raw = cfg.get("supportCount", level_count)
            if sc_raw is not None and not isinstance(sc_raw, bool):
                sc_val = float(sc_raw)
                if math.isfinite(sc_val):
                    support_count = max(0, min(12, int(round(sc_val))))
        except (TypeError, ValueError):
            support_count = level_count
        include_sq_mid = cfg.get("includeSquareMidpoint") is True
        raw_mid_kind = cfg.get("squareMidpointKind")
        sq_mid_kind = "SQRT_HALF" if raw_mid_kind == "SQRT_HALF" else "ARITHMETIC"
        return {
            "anchorPrice": anchor_price,
            "anchorSource": anchor_source,
            "anchorKind": anchor_kind,
            "anchorGridCol": anchor_grid_col,
            "anchorLane": anchor_lane,
            "basePercent": base_percent,
            "mode": mode,
            "harmonicEighths": harmonic_eighths,
            "multiple": multiple,
            "direction": direction,
            "levelCount": level_count,
            "resistanceCount": resistance_count,
            "supportCount": support_count,
            "includeSquareMidpoint": include_sq_mid,
            "squareMidpointKind": sq_mid_kind,
        }

    def _sanitize_workspaces_map(self, raw_map):
        clean_map = {}
        if not isinstance(raw_map, dict):
            return clean_map
        valid_modes = {"CANDLESTICK", "OHLC_BAR", "SWING_STEP", "HYBRID_CANDLE_SWING"}
        valid_monthly_modes = {"CORE_10", "FIXED_MONTHLY", "FULL_12_MONTH"}
        iso_date_re = re.compile(r"^\d{4}-\d{2}-\d{2}$")
        for sym, snap in raw_map.items():
            if not self._is_allowed_indian_symbol(sym) or not isinstance(snap, dict):
                continue
            sym_key = sym.strip().upper()
            entry = dict(snap)
            entry["symbol"] = sym_key
            # Strip removed legacy fields (P1-12)
            entry.pop("shortTermRanges", None)
            entry.pop("customPinnedDates", None)
            raw_cm = entry.get("chartMode")
            if isinstance(raw_cm, str) and raw_cm.strip().upper() in valid_modes:
                entry["chartMode"] = raw_cm.strip().upper()
            else:
                entry["chartMode"] = "CANDLESTICK"
            raw_xmode = entry.get("xAxisTimeMode")
            if isinstance(raw_xmode, str) and raw_xmode.strip().upper() == "T_PLUS_ONLY":
                entry["xAxisTimeMode"] = "T_PLUS_ONLY"
            else:
                entry["xAxisTimeMode"] = "CALENDAR_DATES"
            raw_toggles = entry.get("importantDateToggles")
            raw_toggles_dict = raw_toggles if isinstance(raw_toggles, dict) else {}
            entry["importantDateToggles"] = {
                "SEASONAL": raw_toggles_dict.get("SEASONAL") is True,
                "ANNIVERSARY": raw_toggles_dict.get("ANNIVERSARY") is True,
                "LONG_DURATION": raw_toggles_dict.get("LONG_DURATION") is True,
            }
            raw_anchor = entry.get("circleDegreeAnchorDate")
            if isinstance(raw_anchor, str) and iso_date_re.match(raw_anchor.strip()):
                entry["circleDegreeAnchorDate"] = raw_anchor.strip()
            else:
                entry["circleDegreeAnchorDate"] = None
            raw_lb = entry.get("monthlyImportantLookbackMonths")
            try:
                lb_val = float(raw_lb)
                if math.isfinite(lb_val):
                    entry["monthlyImportantLookbackMonths"] = max(0, min(120, int(round(lb_val))))
                else:
                    entry["monthlyImportantLookbackMonths"] = 3
            except (TypeError, ValueError):
                entry["monthlyImportantLookbackMonths"] = 3
            raw_mmode = entry.get("monthlyImportantMode")
            mmode = raw_mmode.strip().upper() if isinstance(raw_mmode, str) and raw_mmode.strip().upper() in valid_monthly_modes else "FIXED_MONTHLY"
            entry["monthlyImportantMode"] = mmode
            raw_mz = entry.get("monthlyZoneToggles")
            if isinstance(raw_mz, dict):
                mz = {
                    "CORE_10": raw_mz.get("CORE_10") is True,
                    "FIXED_MONTHLY": raw_mz.get("FIXED_MONTHLY") is True,
                    "FULL_12_MONTH": raw_mz.get("FULL_12_MONTH") is True,
                }
            elif entry.get("showMonthlyImportantDays") is True:
                mz = {
                    "CORE_10": mmode == "CORE_10",
                    "FIXED_MONTHLY": mmode == "FIXED_MONTHLY",
                    "FULL_12_MONTH": mmode == "FULL_12_MONTH",
                }
            else:
                mz = {"CORE_10": False, "FIXED_MONTHLY": False, "FULL_12_MONTH": False}
            entry["monthlyZoneToggles"] = mz
            entry["showMonthlyImportantDays"] = any(mz.values())
            entry["showSwingVisualizer"] = entry.get("showSwingVisualizer") is True
            entry["showMechanicalTrend1D"] = entry.get("showMechanicalTrend1D") is True
            entry["showMechanicalTrend2D"] = entry.get("showMechanicalTrend2D") is True
            entry["showMechanicalTrend3D"] = entry.get("showMechanicalTrend3D") is True
            entry["showSwingBalanceLabels"] = entry.get("showSwingBalanceLabels") is True
            raw_sb_mode = entry.get("swingBalanceDisplayMode")
            entry["swingBalanceDisplayMode"] = raw_sb_mode if raw_sb_mode in ("COMPACT", "FULL", "ALERTS_ONLY") else "COMPACT"
            entry["showHarmonicResistance"] = entry.get("showHarmonicResistance") is True
            entry["harmonicResistanceConfig"] = self._sanitize_harmonic_resistance_config(entry.get("harmonicResistanceConfig"))
            entry["showTopAxis"] = entry.get("showTopAxis") is not False
            entry["showBottomAxis"] = entry.get("showBottomAxis") is not False
            entry["showLeftAxis"] = entry.get("showLeftAxis") is not False
            entry["showRightAxis"] = entry.get("showRightAxis") is not False
            entry["isAxisTransparent"] = entry.get("isAxisTransparent") is True
            entry["transparentOverlay"] = self._sanitize_transparent_overlay(entry.get("transparentOverlay"))
            entry["master360Circle"] = self._sanitize_master_360_circle(entry.get("master360Circle"))
            if isinstance(entry.get("tieredSeeds"), list):
                entry["tieredSeeds"] = self._sanitize_seed_map({sym_key: entry.get("tieredSeeds")}, historic_only=False).get(sym_key, [])
            entry["customAngles"] = self._sanitize_custom_angles(entry.get("customAngles"))
            entry["lineDrawings"] = self._sanitize_line_drawings_map({sym_key: entry.get("lineDrawings")}).get(sym_key, [])
            raw_msm = entry.get("measurementScaleMode")
            if isinstance(raw_msm, str) and raw_msm.strip().upper() in {"PRICE", "TIME", "PRICE_TIME"}:
                entry["measurementScaleMode"] = raw_msm.strip().upper()
            else:
                entry["measurementScaleMode"] = "PRICE_TIME"
            # Sanitize scale fields & canonicalize lock triad so NaN/Inf/legacy VIBRATION_LOCKED never corrupt workspaces (P1-2)
            raw_ppu = entry.get("pricePerUnit")
            try:
                ppu_val = float(raw_ppu) if raw_ppu is not None and not isinstance(raw_ppu, bool) else 25.0
                entry["pricePerUnit"] = round(max(0.01, min(10000.0, ppu_val)), 4) if (math.isfinite(ppu_val) and ppu_val > 0) else 25.0
            except (TypeError, ValueError):
                entry["pricePerUnit"] = 25.0
            raw_smode = entry.get("scaleLockMode")
            smode_upper = raw_smode.strip().upper() if isinstance(raw_smode, str) else ""
            is_scale_locked = (
                (entry.get("customScaleLocked") is True)
                or (smode_upper in ("CUSTOM", "VIBRATION_LOCKED"))
                or (entry.get("autoFitY") is False)
            )
            entry["customScaleLocked"] = is_scale_locked
            entry["scaleLockMode"] = "CUSTOM" if is_scale_locked else "AUTO_FIT"
            entry["autoFitY"] = not is_scale_locked
            clean_map[sym_key] = entry
        return clean_map

    def _sanitize_custom_angles(self, raw_angles):
        clean = []
        if not isinstance(raw_angles, list):
            return clean
        seen = set()
        valid_latches = {"HIGH", "LOW", "FREE", "GRID", "SEED_LOW", "SEED_HIGH"}
        for item in raw_angles:
            if not isinstance(item, dict):
                continue
            aid = item.get("id")
            if not isinstance(aid, str) or not aid.strip() or aid.strip() in seen:
                continue
            aid = aid.strip()
            raw_col = item.get("anchorCol", 0)
            raw_price = item.get("anchorPrice", 0)
            raw_p = item.get("priceMult", 1)
            raw_t = item.get("timeMult", 1)
            if any(isinstance(v, bool) for v in (raw_col, raw_price, raw_p, raw_t)):
                continue
            try:
                col = float(raw_col)
                price = float(raw_price)
                pm = float(raw_p)
                tm = float(raw_t)
            except (TypeError, ValueError):
                continue
            if not all(math.isfinite(v) for v in (col, price, pm, tm)):
                continue
            if pm <= 0 or tm <= 0:
                continue
            pm = round(max(0.01, min(1000.0, pm)), 2)
            tm = round(max(0.01, min(1000.0, tm)), 2)
            col = round(max(0.0, col), 2)
            price = round(max(0.0, price), 4)
            trend = "SELL" if item.get("trend") == "SELL" else "BUY"
            latch = item.get("latchType") if item.get("latchType") in valid_latches else "FREE"
            adate = item.get("anchorDate")
            adate = adate.strip() if isinstance(adate, str) and adate.strip() else f"T+{col:.1f}"
            lane = item.get("lane") if item.get("lane") in ("HTF", "INTRADAY") else ("INTRADAY" if len(adate) > 10 and ":" in adate else "HTF")
            seen.add(aid)
            sanitized = dict(item)
            sanitized["id"] = aid
            sanitized["anchorCol"] = col
            sanitized["anchorPrice"] = price
            sanitized["anchorDate"] = adate
            sanitized["priceMult"] = pm
            sanitized["timeMult"] = tm
            sanitized["trend"] = trend
            sanitized["latchType"] = latch
            sanitized["visible"] = item.get("visible") is not False
            sanitized["lane"] = lane
            clean.append(sanitized)
        return clean

    def load_script_workspaces(self):
        path = self._get_script_workspaces_path()
        bak_path = f"{path}.bak"
        corrupt_bak = False
        with self._workspaces_lock:
            for candidate in (path, bak_path):
                if not os.path.isfile(candidate):
                    continue
                try:
                    with open(candidate, "r", encoding="utf-8") as f:
                        data = json.load(f)
                    if not isinstance(data, dict) or ("bySymbol" not in data and "chartModeBySymbol" not in data):
                        raise ValueError("Invalid script_workspaces schema")
                    by_sym = self._sanitize_workspaces_map(data.get("bySymbol"))
                    cm_by_sym = self._sanitize_chart_mode_map(data.get("chartModeBySymbol"))
                    return {
                        "success": True,
                        "bySymbol": by_sym,
                        "chartModeBySymbol": cm_by_sym,
                        "path": candidate,
                        "recoveredFromBackup": candidate == bak_path,
                    }
                except (json.JSONDecodeError, ValueError) as e:
                    if candidate == path:
                        quarantine = f"{path}.corrupt.{int(time.time())}"
                        try:
                            os.replace(path, quarantine)
                            print(f"[DESKTOP-APP] Quarantined corrupt script_workspaces.json -> {quarantine}: {e}", flush=True)
                        except Exception:
                            pass
                    else:
                        corrupt_bak = True
                except Exception as e:
                    print(f"[DESKTOP-APP] Failed to load script workspaces from {candidate}: {e}", flush=True)
                    if candidate == bak_path or not os.path.isfile(bak_path):
                        return {"success": False, "bySymbol": {}, "chartModeBySymbol": {}, "path": path, "message": str(e)}
            return {
                "success": True,
                "bySymbol": {},
                "chartModeBySymbol": {},
                "path": path,
                "corruptRecoveryFailed": corrupt_bak,
            }

    def save_script_workspaces(self, payload=None):
        path = self._get_script_workspaces_path()
        with self._workspaces_lock:
            try:
                by_sym = {}
                cm_by_sym = {}
                if isinstance(payload, dict):
                    by_sym = self._sanitize_workspaces_map(payload.get("bySymbol"))
                    cm_by_sym = self._sanitize_chart_mode_map(payload.get("chartModeBySymbol"))
                digest = self._atomic_write_verified_json(
                    path,
                    {"bySymbol": by_sym, "chartModeBySymbol": cm_by_sym},
                )
                return {"success": True, "symbols": len(by_sym), "chartModeSymbols": len(cm_by_sym), "sha256": digest, "path": path}
            except Exception as e:
                print(f"[DESKTOP-APP] Failed to save script workspaces to {path}: {e}", flush=True)
                return {"success": False, "path": path, "message": str(e)}

    # ── Standalone Time by Degrees (TBD) Offline Ephemeris Cache & Config Persistence ──
    def _get_ephemeris_cache_dir(self):
        vault_root = r"D:\GannMarketVault"
        if os.path.isdir(vault_root):
            target_dir = os.path.join(vault_root, "ephemeris_cache")
        else:
            local_app = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
            target_dir = os.path.join(local_app, "GannDraftingDesk", "ephemeris_cache")
        os.makedirs(target_dir, exist_ok=True)
        return target_dir

    def _get_tbd_configs_path(self):
        return os.path.join(self._get_ephemeris_cache_dir(), "tbd_configs.json")

    def _get_tbd_ephemeris_cache_path(self):
        return os.path.join(self._get_ephemeris_cache_dir(), "solar_ephemeris_ist.json")

    def _atomic_write_verified_json(self, path, payload_dict, compact=False):
        """Write JSON to .tmp, verify parse + SHA-256 checksum, backup previous file to .bak, then atomically swap."""
        if compact:
            raw_text = json.dumps(payload_dict, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
        else:
            raw_text = json.dumps(payload_dict, indent=2, ensure_ascii=False, allow_nan=False)
        raw_bytes = raw_text.encode("utf-8")
        digest = hashlib.sha256(raw_bytes).hexdigest()
        tmp_path = f"{path}.{threading.get_ident()}.tmp"
        bak_path = f"{path}.bak"
        try:
            with open(tmp_path, "wb") as f:
                f.write(raw_bytes)
                f.flush()
                try:
                    os.fsync(f.fileno())
                except Exception:
                    pass
            # Verify written bytes and checksum before swapping
            with open(tmp_path, "rb") as vf:
                verify_bytes = vf.read()
            if hashlib.sha256(verify_bytes).hexdigest() != digest:
                raise IOError("Checksum verification failed for atomic TBD cache write.")
            json.loads(verify_bytes.decode("utf-8"))
            if os.path.isfile(path):
                try:
                    shutil.copy2(path, bak_path)
                except Exception:
                    pass
            last_err = None
            for attempt in range(4):
                try:
                    os.replace(tmp_path, path)
                    last_err = None
                    break
                except PermissionError as pe:
                    last_err = pe
                    time.sleep(0.05 * (attempt + 1))
            if last_err is not None:
                raise last_err
            return digest
        except Exception:
            try:
                if os.path.isfile(tmp_path):
                    os.remove(tmp_path)
            except Exception:
                pass
            raise

    def _validate_iso_date(self, raw_val, min_year=1800, max_year=2200):
        s = str(raw_val or "").strip()[:10]
        if len(s) != 10:
            return None
        try:
            d = datetime.date.fromisoformat(s)
            if min_year <= d.year <= max_year:
                return d.isoformat()
        except Exception:
            pass
        return None

    def _sanitize_tbd_configs_map(self, raw_map):
        clean = {}
        if not isinstance(raw_map, dict):
            return clean
        for raw_sym, cfg in raw_map.items():
            sym = str(raw_sym or "").strip().upper()
            if not sym or _BULLION_RE.search(sym):
                continue
            if not isinstance(cfg, dict):
                continue
            enabled = bool(cfg.get("enabled", False))
            anchor_kind = cfg.get("anchorKind") if cfg.get("anchorKind") in ("BIRTH", "SWING") else "BIRTH"
            circle_mode = cfg.get("circleMode") if cfg.get("circleMode") in ("ELLIPTICAL_SOLAR", "LINEAR_DEGREE_DAY") else "ELLIPTICAL_SOLAR"
            angle_tier = cfg.get("angleTier") if cfg.get("angleTier") in ("FULL_GANN", "EIGHTHS_45", "STANDARD_30", "MULTI_REV", "CUSTOM") else "FULL_GANN"
            raw_angles = cfg.get("angles")
            angles = []
            seen = set()
            if isinstance(raw_angles, list):
                for a in raw_angles:
                    try:
                        v = float(a)
                    except (TypeError, ValueError):
                        continue
                    if not math.isfinite(v) or v <= 0 or v > 3600:
                        continue
                    r = round(v, 3)
                    if r not in seen:
                        seen.add(r)
                        angles.append(r)
            if not angles:
                angles = [30.0, 45.0, 60.0, 90.0, 105.0, 120.0, 135.0, 144.0, 150.0, 180.0, 210.0, 225.0, 240.0, 270.0, 300.0, 315.0, 330.0, 360.0]
            angles.sort()
            try:
                look_ahead = int(round(float(cfg.get("lookAheadYears", 1))))
            except (TypeError, ValueError):
                look_ahead = 1
            look_ahead = max(1, min(5, look_ahead))
            birth_dt = self._validate_iso_date(cfg.get("birthDate"))
            first_dt = self._validate_iso_date(cfg.get("firstTradeDate"))
            swing_dt = self._validate_iso_date(cfg.get("swingDate"))
            clean[sym] = {
                "enabled": enabled,
                "anchorKind": anchor_kind,
                "birthDate": birth_dt,
                "birthLabel": str(cfg.get("birthLabel") or "Instrument Birth")[:48],
                "useFirstTradeDate": bool(cfg.get("useFirstTradeDate", False)),
                "firstTradeDate": first_dt,
                "swingDate": swing_dt,
                "linkedSeedId": str(cfg.get("linkedSeedId") or "")[:80] if cfg.get("linkedSeedId") else None,
                "circleMode": circle_mode,
                "angleTier": angle_tier,
                "angles": angles[:64],
                "lookAheadYears": look_ahead,
                "repeatCurrentWindow": bool(cfg.get("repeatCurrentWindow", True)),
            }
        return clean

    def load_tbd_configs(self):
        path = self._get_tbd_configs_path()
        bak_path = f"{path}.bak"
        with self._tbd_lock:
            for candidate in (path, bak_path):
                if not os.path.isfile(candidate):
                    continue
                try:
                    with open(candidate, "r", encoding="utf-8") as f:
                        data = json.load(f)
                    if not isinstance(data, dict) or not isinstance(data.get("bySymbol"), dict):
                        continue
                    return {"success": True, "bySymbol": self._sanitize_tbd_configs_map(data["bySymbol"]), "path": candidate}
                except (json.JSONDecodeError, ValueError) as e:
                    _CRASH_LOGGER.warning("Corrupt TBD configs at %s: %s", candidate, e)
                    if candidate == path:
                        try:
                            os.replace(path, f"{path}.corrupt.{int(time.time())}")
                        except Exception:
                            pass
                except Exception as e:
                    _CRASH_LOGGER.warning("Failed to read TBD configs from %s: %s", candidate, e)
                    if candidate == bak_path or not os.path.isfile(bak_path):
                        return {"success": False, "bySymbol": {}, "path": path, "message": str(e)}
            return {"success": True, "bySymbol": {}, "path": path}

    def save_tbd_configs(self, payload=None):
        path = self._get_tbd_configs_path()
        with self._tbd_lock:
            try:
                raw_map = payload.get("bySymbol", {}) if isinstance(payload, dict) else {}
                clean = self._sanitize_tbd_configs_map(raw_map)
                digest = self._atomic_write_verified_json(
                    path,
                    {"version": 1, "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"), "bySymbol": clean},
                )
                return {"success": True, "symbols": len(clean), "sha256": digest, "path": path}
            except Exception as e:
                print(f"[DESKTOP-APP] Failed to save TBD configs to {path}: {e}", flush=True)
                return {"success": False, "path": path, "message": str(e)}

    _DEFAULT_IST_SAMPLE_OFFSET_UTC_MS = 3 * 3600000 + 45 * 60000  # 09:15 IST = 03:45 UTC
    _HORIZONS_DATE_RE = re.compile(r"^(\d{4})-([A-Za-z]{3})-(\d{2})(?:[T\s]+(\d{2}):(\d{2}))?")
    _ISO_DATETIME_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})(?:[T\s]+(\d{2}):(\d{2}))?")
    _MONTH_MAP = {
        "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
        "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
    }

    def _parse_ephemeris_date_and_offset(self, raw_val, min_year=1800, max_year=2200):
        """Parse YYYY-MM-DD[ HH:MM] or NASA JPL Horizons YYYY-Mon-DD[ HH:MM]; returns (iso_date, offset_utc_ms_or_None)."""
        s = str(raw_val or "").strip()
        m_iso = self._ISO_DATETIME_RE.match(s)
        if m_iso:
            iso = self._validate_iso_date(m_iso.group(1), min_year, max_year)
            if iso:
                if m_iso.group(2) is not None and m_iso.group(3) is not None:
                    hh, mm = int(m_iso.group(2)), int(m_iso.group(3))
                    if 0 <= hh < 24 and 0 <= mm < 60:
                        return iso, (hh * 3600 + mm * 60) * 1000
                return iso, None
        m_h = self._HORIZONS_DATE_RE.match(s)
        if m_h:
            yr, mon_str, day = int(m_h.group(1)), m_h.group(2).lower(), int(m_h.group(3))
            mon = self._MONTH_MAP.get(mon_str)
            if mon and min_year <= yr <= max_year:
                try:
                    iso = datetime.date(yr, mon, day).isoformat()
                except ValueError:
                    return None, None
                if m_h.group(4) is not None and m_h.group(5) is not None:
                    hh, mm = int(m_h.group(4)), int(m_h.group(5))
                    if 0 <= hh < 24 and 0 <= mm < 60:
                        return iso, (hh * 3600 + mm * 60) * 1000
                return iso, 0  # Horizons without HH:MM defaults to 00:00 UT
        return None, None

    def _compute_rows_sha256(self, rows_dict):
        canonical = json.dumps(rows_dict, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    def _read_tbd_ephemeris_rows_unlocked(self):
        path = self._get_tbd_ephemeris_cache_path()
        bak_path = f"{path}.bak"
        for candidate in (path, bak_path):
            if not os.path.isfile(candidate):
                continue
            try:
                with open(candidate, "r", encoding="utf-8") as f:
                    data = json.load(f)
                if not isinstance(data, dict) or not isinstance(data.get("rows"), dict) or len(data["rows"]) == 0:
                    continue
                stored_hash = data.get("rowsSha256")
                if stored_hash and self._compute_rows_sha256(data["rows"]) != stored_hash:
                    print(f"[DESKTOP-APP] Checksum mismatch in {candidate}; falling back.", flush=True)
                    continue
                return data, candidate
            except Exception as e:
                print(f"[DESKTOP-APP] Failed to read TBD ephemeris cache {candidate}: {e}", flush=True)
        return None, path

    def _build_tbd_cache_meta(self, data, path, sanitized_rows=None):
        raw_rows = sanitized_rows if isinstance(sanitized_rows, dict) else (data.get("rows") if isinstance(data, dict) else None)
        if not isinstance(raw_rows, dict) or len(raw_rows) == 0:
            return {
                "success": True,
                "available": False,
                "startYear": 0,
                "endYear": 0,
                "rowCount": 0,
                "source": "ANALYTICAL_BUILTIN",
                "lastUpdated": None,
                "path": path,
                "sampleOffsetUtcMs": self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS,
                "missingYears": [],
                "isContiguous": True,
            }
        valid_dates = sorted(dt for dt in raw_rows.keys() if self._validate_iso_date(dt))
        if not valid_dates:
            return {
                "success": True,
                "available": False,
                "startYear": 0,
                "endYear": 0,
                "rowCount": 0,
                "source": "ANALYTICAL_BUILTIN",
                "lastUpdated": None,
                "path": path,
                "sampleOffsetUtcMs": self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS,
                "missingYears": [],
                "isContiguous": True,
            }
        years_present = sorted({int(d[:4]) for d in valid_dates})
        start_year, end_year = years_present[0], years_present[-1]
        year_set = set(years_present)
        missing_years = [y for y in range(start_year, end_year + 1) if y not in year_set]
        raw_offset = data.get("sampleOffsetUtcMs") if isinstance(data, dict) else None
        try:
            sample_offset = int(raw_offset) if raw_offset is not None else self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS
            if sample_offset < 0 or sample_offset >= 86400000:
                sample_offset = self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS
        except (TypeError, ValueError):
            sample_offset = self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS
        return {
            "success": True,
            "available": True,
            "startYear": start_year,
            "endYear": end_year,
            "rowCount": len(valid_dates),
            "source": str(data.get("source") or "OFFLINE_CACHE") if isinstance(data, dict) else "OFFLINE_CACHE",
            "lastUpdated": data.get("updatedAt") if isinstance(data, dict) else None,
            "path": path,
            "sampleOffsetUtcMs": sample_offset,
            "missingYears": missing_years,
            "isContiguous": len(missing_years) == 0,
        }

    def get_tbd_ephemeris_meta(self):
        with self._tbd_lock:
            data, path = self._read_tbd_ephemeris_rows_unlocked()
            return self._build_tbd_cache_meta(data, path)

    def load_tbd_ephemeris_cache(self, start_year=None, end_year=None):
        with self._tbd_lock:
            data, path = self._read_tbd_ephemeris_rows_unlocked()
            rows_out = {}
            if isinstance(data, dict) and isinstance(data.get("rows"), dict):
                s_yr = int(start_year) if start_year is not None else None
                e_yr = int(end_year) if end_year is not None else None
                for dt, lam in data["rows"].items():
                    valid_dt = self._validate_iso_date(dt)
                    if not valid_dt:
                        continue
                    yr = int(valid_dt[:4])
                    if s_yr is not None and yr < s_yr:
                        continue
                    if e_yr is not None and yr > e_yr:
                        continue
                    try:
                        val = float(lam)
                    except (TypeError, ValueError):
                        continue
                    if math.isfinite(val):
                        rows_out[valid_dt] = round(((val % 360.0) + 360.0) % 360.0, 6)
            meta = self._build_tbd_cache_meta(data, path, sanitized_rows=rows_out)
            return {"success": True, "rows": rows_out, "meta": meta}

    def clear_tbd_ephemeris_cache(self):
        path = self._get_tbd_ephemeris_cache_path()
        bak_path = f"{path}.bak"
        with self._tbd_lock:
            try:
                for p in (path, bak_path):
                    if os.path.isfile(p):
                        os.remove(p)
                return self._build_tbd_cache_meta(None, path)
            except Exception as e:
                print(f"[DESKTOP-APP] Failed to clear TBD ephemeris cache: {e}", flush=True)
                return {
                    "success": False,
                    "available": False,
                    "startYear": 0,
                    "endYear": 0,
                    "rowCount": 0,
                    "source": "ANALYTICAL_BUILTIN",
                    "lastUpdated": None,
                    "path": path,
                    "sampleOffsetUtcMs": self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS,
                    "missingYears": [],
                    "isContiguous": True,
                    "message": str(e),
                }

    def save_tbd_ephemeris_cache(self, payload=None):
        path = self._get_tbd_ephemeris_cache_path()
        with self._tbd_lock:
            try:
                rows_in = payload.get("rows", []) if isinstance(payload, dict) else []
                merge = bool(payload.get("merge", True)) if isinstance(payload, dict) else True
                source = str(payload.get("source") or "OFFLINE_CACHE")[:48] if isinstance(payload, dict) else "OFFLINE_CACHE"
                req_offset = payload.get("sampleOffsetUtcMs") if isinstance(payload, dict) else None
                try:
                    sample_offset = int(req_offset) if req_offset is not None else self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS
                    if sample_offset < 0 or sample_offset >= 86400000:
                        sample_offset = self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS
                except (TypeError, ValueError):
                    sample_offset = self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS

                existing_rows = {}
                prev_source = ""
                if merge:
                    prev_data, _ = self._read_tbd_ephemeris_rows_unlocked()
                    if isinstance(prev_data, dict) and isinstance(prev_data.get("rows"), dict):
                        prev_offset = prev_data.get("sampleOffsetUtcMs", self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS)
                        # Only merge if sample epoch matches (never mix 00:00 UT and 03:45 UT rows in one table — P0-2)
                        if prev_offset == sample_offset:
                            prev_source = str(prev_data.get("source") or "")
                            for k_dt, v_lam in prev_data["rows"].items():
                                clean_dt = self._validate_iso_date(k_dt)
                                if not clean_dt:
                                    continue
                                try:
                                    f_lam = float(v_lam)
                                except (TypeError, ValueError):
                                    continue
                                if math.isfinite(f_lam):
                                    existing_rows[clean_dt] = round(((f_lam % 360.0) + 360.0) % 360.0, 6)

                had_existing = len(existing_rows) > 0
                for item in rows_in:
                    if not isinstance(item, dict):
                        continue
                    dt = self._validate_iso_date(item.get("date"))
                    if not dt:
                        continue
                    try:
                        lam = float(item.get("lambdaDeg"))
                    except (TypeError, ValueError):
                        continue
                    if not math.isfinite(lam):
                        continue
                    existing_rows[dt] = round(((lam % 360.0) + 360.0) % 360.0, 6)

                if had_existing and prev_source and prev_source != source:
                    resolved_source = "MIXED_CACHE_AND_HORIZONS"
                else:
                    resolved_source = source

                out_payload = {
                    "version": 2,
                    "source": resolved_source,
                    "sampleOffsetUtcMs": sample_offset,
                    "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
                    "rowsSha256": self._compute_rows_sha256(existing_rows),
                    "rows": existing_rows,
                }
                self._atomic_write_verified_json(path, out_payload, compact=True)
                return self._build_tbd_cache_meta(out_payload, path, sanitized_rows=existing_rows)
            except Exception as e:
                print(f"[DESKTOP-APP] Failed to save TBD ephemeris cache: {e}", flush=True)
                return {
                    "success": False,
                    "available": False,
                    "startYear": 0,
                    "endYear": 0,
                    "rowCount": 0,
                    "source": "ANALYTICAL_BUILTIN",
                    "lastUpdated": None,
                    "sampleOffsetUtcMs": self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS,
                    "missingYears": [],
                    "isContiguous": True,
                    "message": str(e),
                }

    def _parse_ephemeris_file_content(self, src_path):
        """Parse CSV, NASA JPL Horizons .txt/.csv ($$SOE..$$EOE + YYYY-Mon-DD HH:MM), or JSON ephemeris files."""
        parsed_by_date = {}  # date -> (abs_dist_from_target, offset_ms, lambda_deg)
        detected_offsets = []

        def record_row(dt, offset_ms, lam_val):
            eff_offset = offset_ms if offset_ms is not None else self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS
            detected_offsets.append(eff_offset)
            # If sub-daily rows exist for same date, prefer the one closest to 03:45 UT (09:15 IST)
            dist = abs(eff_offset - self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS)
            prev = parsed_by_date.get(dt)
            if prev is None or dist < prev[0]:
                parsed_by_date[dt] = (dist, eff_offset, lam_val)

        if src_path.lower().endswith(".json"):
            with open(src_path, "r", encoding="utf-8-sig") as f:
                raw = json.load(f)
            json_offset = None
            if isinstance(raw, dict) and raw.get("sampleOffsetUtcMs") is not None:
                try:
                    cand = int(raw["sampleOffsetUtcMs"])
                    if 0 <= cand < 86400000:
                        json_offset = cand
                except (TypeError, ValueError):
                    pass
            if isinstance(raw, dict) and isinstance(raw.get("rows"), dict):
                for dt_raw, lam in raw["rows"].items():
                    valid_dt, row_off = self._parse_ephemeris_date_and_offset(dt_raw)
                    if not valid_dt:
                        continue
                    try:
                        lam_val = float(lam)
                    except (TypeError, ValueError):
                        continue
                    if math.isfinite(lam_val):
                        record_row(valid_dt, row_off if row_off is not None else json_offset, lam_val)
            elif isinstance(raw, list):
                for item in raw:
                    if not isinstance(item, dict):
                        continue
                    valid_dt, row_off = self._parse_ephemeris_date_and_offset(item.get("date"))
                    if not valid_dt:
                        continue
                    lam_raw = item.get("lambdaDeg", item.get("longitude", item.get("ObsEcLon")))
                    try:
                        lam_val = float(lam_raw)
                    except (TypeError, ValueError):
                        continue
                    if math.isfinite(lam_val):
                        record_row(valid_dt, row_off if row_off is not None else json_offset, lam_val)
        else:
            with open(src_path, "r", encoding="utf-8-sig", errors="ignore", newline="") as f:
                lines = f.readlines()
            has_soe = any("$$SOE" in ln for ln in lines)
            in_data = not has_soe
            date_col = 0
            lon_col = 1
            header_found = False
            for raw_line in lines:
                stripped = raw_line.strip()
                if not stripped:
                    continue
                if "$$SOE" in stripped:
                    in_data = True
                    continue
                if "$$EOE" in stripped:
                    break
                parts = next(csv.reader([raw_line]), [])
                cleaned = [p.strip() for p in parts]
                if not header_found and len(cleaned) >= 2:
                    lower_cols = [c.lower() for c in cleaned]
                    d_idx = next((i for i, c in enumerate(lower_cols) if c in ("date", "datetime", "date__(ut)__hr:mn", "ist_date")), None)
                    l_idx = next((i for i, c in enumerate(lower_cols) if c in ("lambdadeg", "longitude", "obseclon", "ec_lon", "solar_lon", "lon")), None)
                    if d_idx is not None and l_idx is not None:
                        date_col = d_idx
                        lon_col = l_idx
                        header_found = True
                        continue
                if not in_data or len(cleaned) <= max(date_col, lon_col):
                    continue
                valid_dt, row_off = self._parse_ephemeris_date_and_offset(cleaned[date_col])
                if not valid_dt:
                    continue
                try:
                    lam_val = float(cleaned[lon_col])
                except (TypeError, ValueError):
                    continue
                if math.isfinite(lam_val):
                    record_row(valid_dt, row_off, lam_val)

        if not parsed_by_date:
            return [], self._DEFAULT_IST_SAMPLE_OFFSET_UTC_MS

        # Determine dominant sampleOffsetUtcMs from selected daily rows
        selected_offsets = [v[1] for v in parsed_by_date.values()]
        sample_offset = max(set(selected_offsets), key=selected_offsets.count)
        rows = [{"date": dt, "lambdaDeg": v[2]} for dt, v in sorted(parsed_by_date.items())]
        return rows, sample_offset

    def import_tbd_ephemeris_file(self):
        if not self._window:
            return {"success": False, "message": "Desktop window unavailable."}
        file_types = (
            "Ephemeris Files (*.csv;*.txt;*.json)",
            "NASA Horizons / Text Files (*.txt)",
            "CSV Files (*.csv)",
            "JSON Files (*.json)",
            "All Files (*.*)",
        )
        res = self._window.create_file_dialog(
            webview.OPEN_FILENAME_DIALOG,
            allow_multiple=False,
            file_types=file_types,
        )
        if not res or len(res) == 0:
            return {"success": False, "cancelled": True, "message": "Import cancelled."}
        src_path = res[0]
        try:
            max_bytes = 25 * 1024 * 1024  # 25 MB safety cap
            if os.path.getsize(src_path) > max_bytes:
                return {"success": False, "message": "File exceeds 25 MB limit for offline ephemeris import."}
            parsed_rows, sample_offset = self._parse_ephemeris_file_content(src_path)
            if not parsed_rows:
                return {"success": False, "message": "No valid (date, solar longitude) rows found in selected file."}
            return self.save_tbd_ephemeris_cache({
                "rows": parsed_rows,
                "merge": True,
                "source": "IMPORTED_HORIZONS",
                "sampleOffsetUtcMs": sample_offset,
            })
        except Exception as e:
            return {"success": False, "message": f"Import failed: {e}"}

    def _get_custom_overlay_sheets_path(self):
        vault_root = r"D:\GannMarketVault"
        if os.path.isdir(vault_root):
            target_dir = vault_root
        else:
            local_app = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
            target_dir = os.path.join(local_app, "GannDraftingDesk")
            os.makedirs(target_dir, exist_ok=True)
        return os.path.join(target_dir, "custom_overlay_sheets.json")

    def _sanitize_overlay_sheets_payload(self, payload):
        clean_gen = []
        clean_perm = []
        if not isinstance(payload, dict):
            return clean_gen, clean_perm
        raw_gen = payload.get("generalSheets")
        if isinstance(raw_gen, list):
            seen_ids = set()
            for item in raw_gen:
                if not isinstance(item, dict):
                    continue
                sid = item.get("id")
                if not isinstance(sid, str) or not sid.strip():
                    continue
                sid = sid.strip().upper()
                if sid in seen_ids:
                    continue
                try:
                    raw_units = float(item.get("units", 0))
                    if not math.isfinite(raw_units):
                        continue
                    units = int(round(raw_units))
                except (TypeError, ValueError, OverflowError):
                    continue
                if units < 4 or units > 1000:
                    continue
                seen_ids.add(sid)
                lbl = item.get("label")
                slbl = item.get("shortLabel")
                desc = item.get("desc")
                clean_gen.append({
                    "id": sid,
                    "label": lbl.strip()[:32] if isinstance(lbl, str) and lbl.strip() else f"Square of {units}",
                    "shortLabel": slbl.strip()[:16] if isinstance(slbl, str) and slbl.strip() else f"Sq {units}",
                    "units": units,
                    "desc": desc.strip() if isinstance(desc, str) and desc.strip() else f"{units}x{units} Custom Gann Master Square",
                    "isCustom": sid not in {"SQ52", "SQ90", "SQ144", "CIRCLE360"},
                })
        raw_perm = payload.get("permanentSizes")
        if isinstance(raw_perm, list):
            seen_n = set()
            for item in raw_perm:
                try:
                    raw_n = float(item)
                    if not math.isfinite(raw_n):
                        continue
                    n = int(round(raw_n))
                except (TypeError, ValueError, OverflowError):
                    continue
                if 4 <= n <= 500 and n not in seen_n:
                    seen_n.add(n)
                    clean_perm.append(n)
            clean_perm.sort()
        return clean_gen, clean_perm

    def load_custom_overlay_sheets(self):
        path = self._get_custom_overlay_sheets_path()
        bak_path = f"{path}.bak"
        with self._sheets_lock:
            for candidate in (path, bak_path):
                if not os.path.isfile(candidate):
                    continue
                try:
                    with open(candidate, "r", encoding="utf-8") as f:
                        data = json.load(f)
                    if not isinstance(data, dict) or ("generalSheets" not in data and "permanentSizes" not in data):
                        raise ValueError("Invalid custom_overlay_sheets schema")
                    clean_gen, clean_perm = self._sanitize_overlay_sheets_payload(data)
                    return {
                        "success": True,
                        "hasSaved": True,
                        "generalSheets": clean_gen,
                        "permanentSizes": clean_perm,
                        "path": candidate,
                        "recoveredFromBackup": candidate == bak_path,
                    }
                except (json.JSONDecodeError, ValueError) as e:
                    if candidate == path:
                        quarantine = f"{path}.corrupt.{int(time.time())}"
                        try:
                            os.replace(path, quarantine)
                            print(f"[DESKTOP-APP] Quarantined corrupt custom_overlay_sheets.json -> {quarantine}: {e}", flush=True)
                        except Exception:
                            pass
                except Exception as e:
                    print(f"[DESKTOP-APP] Failed to load custom overlay sheets from {candidate}: {e}", flush=True)
                    if candidate == bak_path or not os.path.isfile(bak_path):
                        return {"success": False, "hasSaved": False, "generalSheets": [], "permanentSizes": [], "path": path, "message": str(e)}
            return {"success": True, "hasSaved": False, "generalSheets": [], "permanentSizes": [], "path": path}

    def save_custom_overlay_sheets(self, payload=None):
        path = self._get_custom_overlay_sheets_path()
        with self._sheets_lock:
            try:
                clean_gen, clean_perm = self._sanitize_overlay_sheets_payload(payload)
                digest = self._atomic_write_verified_json(
                    path,
                    {"generalSheets": clean_gen, "permanentSizes": clean_perm},
                )
                return {
                    "success": True,
                    "generalCount": len(clean_gen),
                    "permanentCount": len(clean_perm),
                    "sha256": digest,
                    "path": path,
                }
            except Exception as e:
                print(f"[DESKTOP-APP] Failed to save custom overlay sheets to {path}: {e}", flush=True)
                return {"success": False, "path": path, "message": str(e)}

    def _get_tiered_seeds_path(self):
        vault_root = r"D:\GannMarketVault"
        if os.path.isdir(vault_root):
            target_dir = vault_root
        else:
            local_app = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
            target_dir = os.path.join(local_app, "GannDraftingDesk")
            os.makedirs(target_dir, exist_ok=True)
        return os.path.join(target_dir, "tiered_seeds.json")

    def _is_allowed_indian_symbol(self, symbol):
        if not isinstance(symbol, str) or not symbol.strip():
            return False
        return _BULLION_RE.search(symbol.strip()) is None

    def _sanitize_seed_map(self, raw_map, historic_only=False):
        clean_map = {}
        if not isinstance(raw_map, dict):
            return clean_map
        ctrl_re = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\ufeff]+")
        ws_re = re.compile(r"\s+")
        for sym, items in raw_map.items():
            if not self._is_allowed_indian_symbol(sym) or not isinstance(items, list):
                continue
            sym_key = sym.strip().upper()
            clean_list = []
            for item in items:
                if not isinstance(item, dict):
                    continue
                origin = item.get("originSymbol") or sym_key
                if not self._is_allowed_indian_symbol(str(origin)):
                    continue
                if historic_only and item.get("tier") != "HISTORIC":
                    continue
                raw_price = item.get("price", 0)
                raw_col = item.get("gridCol", 0)
                if isinstance(raw_price, bool) or isinstance(raw_col, bool):
                    continue
                try:
                    price = float(raw_price)
                    grid_col = float(raw_col)
                except (TypeError, ValueError):
                    continue
                if not (math.isfinite(price) and math.isfinite(grid_col)):
                    continue
                sanitized = dict(item)
                sanitized["price"] = max(0.0, round(price, 4))
                sanitized["gridCol"] = max(0, int(round(grid_col)))
                if isinstance(sanitized.get("name"), str):
                    sanitized["name"] = ws_re.sub(" ", ctrl_re.sub("", sanitized["name"])).strip()[:48]
                clean_list.append(sanitized)
            if clean_list:
                clean_map[sym_key] = clean_list
        return clean_map

    def _derive_cross_sector_historic(self, by_sym):
        cross = {}
        for sym_key, items in by_sym.items():
            if not self._is_allowed_indian_symbol(sym_key):
                continue
            native_historic = [
                s for s in items
                if s.get("tier") == "HISTORIC"
                and (not s.get("originSymbol") or str(s.get("originSymbol")).strip().upper() == sym_key)
            ]
            if native_historic:
                cross[sym_key] = native_historic
        return cross

    def load_tiered_seeds(self):
        path = self._get_tiered_seeds_path()
        bak_path = f"{path}.bak"
        with self._seeds_lock:
            for candidate in (path, bak_path):
                if not os.path.isfile(candidate):
                    continue
                try:
                    with open(candidate, "r", encoding="utf-8") as f:
                        data = json.load(f)
                    if not isinstance(data, dict):
                        raise ValueError("Invalid tiered_seeds schema (expected dict)")
                    by_sym = self._sanitize_seed_map(data.get("bySymbol"), historic_only=False)
                    cross = self._derive_cross_sector_historic(by_sym)
                    return {
                        "success": True,
                        "bySymbol": by_sym,
                        "crossSectorHistoric": cross,
                        "path": candidate,
                        "recoveredFromBackup": candidate == bak_path,
                    }
                except (json.JSONDecodeError, ValueError) as e:
                    _CRASH_LOGGER.warning("Corrupt tiered seeds at %s: %s", candidate, e)
                    if candidate == path:
                        try:
                            quarantine = f"{path}.corrupt.{int(time.time())}"
                            os.replace(path, quarantine)
                        except Exception:
                            pass
                except Exception as e:
                    _CRASH_LOGGER.warning("Failed to load tiered seeds from %s: %s", candidate, e)
                    if candidate == bak_path or not os.path.isfile(bak_path):
                        return {"success": False, "bySymbol": {}, "crossSectorHistoric": {}, "path": path, "message": str(e)}
            return {"success": True, "bySymbol": {}, "crossSectorHistoric": {}, "path": path}

    def save_tiered_seeds(self, payload=None):
        path = self._get_tiered_seeds_path()
        with self._seeds_lock:
            try:
                if isinstance(payload, str):
                    payload = json.loads(payload)
                if not isinstance(payload, dict):
                    payload = {}
                by_sym = self._sanitize_seed_map(payload.get("bySymbol"), historic_only=False)
                cross = self._derive_cross_sector_historic(by_sym)
                out = {"bySymbol": by_sym, "crossSectorHistoric": cross}
                self._atomic_write_verified_json(path, out)
                return {"success": True, "symbols": len(by_sym), "path": path}
            except Exception as e:
                print(f"[DESKTOP-APP] Failed to save tiered seeds to {path}: {e}", flush=True)
                return {"success": False, "path": path, "message": str(e)}


_shutdown_event = threading.Event()
_close_sync_lock = threading.Lock()
_has_performed_close_sync = False


def perform_startup_sync(window_ref=None):
    """
    1/3: App Opening / Startup Sync (Non-blocking background worker — P1-3)
    Scans 01_DROP_INBOX after window creation, ingests new market data into DuckDB,
    and notifies the frontend if new rows arrived.
    """
    if not vault_manager:
        return
    try:
        print("[VAULT-SCHEDULE] Point 1/3: App Opening Sync starting...", flush=True)
        res = vault_manager.process_drop_inbox()
        print(f"[VAULT-SCHEDULE] App Opening Sync completed: {res.get('message', '')}", flush=True)
        if res.get("rows", 0) > 0 and window_ref and window_ref[0] and not _shutdown_event.is_set():
            try:
                window_ref[0].evaluate_js(
                    "if (window.DataDisplayCoordinator) { window.DataDisplayCoordinator.pollVaultUpdates(); }"
                )
            except Exception:
                pass
    except Exception as e:
        print(f"[VAULT-SCHEDULE] Error during startup sync: {e}", flush=True)


def start_3hour_scheduler(window_ref):
    """
    2/3: Every 3 Hours Scheduled Sync
    Runs a low-resource background daemon using shutdown_event.wait(10800) so it
    terminates cleanly on app exit without touching a closing window (P2-1).
    """
    THREE_HOURS_SECONDS = 3 * 60 * 60

    def _3hour_worker():
        while not _shutdown_event.wait(THREE_HOURS_SECONDS):
            try:
                print("[VAULT-SCHEDULE] Point 2/3: 3-Hour Scheduled Vault Sync commencing...", flush=True)
                if vault_manager:
                    res = vault_manager.process_drop_inbox()
                    print(f"[VAULT-SCHEDULE] 3-Hour Sync completed: {res.get('message', '')}", flush=True)
                    if window_ref and window_ref[0] and not _shutdown_event.is_set():
                        try:
                            window_ref[0].evaluate_js(
                                "if (window.DataDisplayCoordinator) { window.DataDisplayCoordinator.pollVaultUpdates(); }"
                            )
                        except Exception:
                            pass
            except Exception as e:
                print(f"[VAULT-SCHEDULE] 3-Hour sync exception: {e}", flush=True)

    t = threading.Thread(target=_3hour_worker, daemon=True, name="3HourVaultSyncDaemon")
    t.start()


def perform_close_sync():
    """
    3/3: App Closing / Shutdown Sync
    Runs a final sync on 01_DROP_INBOX when the application is closing,
    persisting any pending data before clean exit (lock-guarded — P2-1).
    """
    global _has_performed_close_sync
    _shutdown_event.set()
    with _close_sync_lock:
        if _has_performed_close_sync:
            return
        _has_performed_close_sync = True

    if not vault_manager:
        return
    try:
        print("[VAULT-SCHEDULE] Point 3/3: App Closing / Shutdown Sync starting...", flush=True)
        res = vault_manager.process_drop_inbox()
        print(f"[VAULT-SCHEDULE] App Closing Sync completed: {res.get('message', '')}", flush=True)
    except Exception as e:
        print(f"[VAULT-SCHEDULE] Error during closing sync: {e}", flush=True)


def get_entry_url():
    """
    Locates the compiled React/TypeScript frontend (dist/index.html)
    whether running from source or within a PyInstaller bundle (sys._MEIPASS).
    """
    if getattr(sys, "frozen", False):
        base_dir = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    else:
        base_dir = os.path.dirname(os.path.abspath(__file__))

    dist_index = os.path.join(base_dir, "dist", "index.html")

    if not os.path.exists(dist_index):
        # Secondary fallback to project root dist
        fallback = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dist", "index.html")
        if os.path.exists(fallback):
            dist_index = fallback
        else:
            raise FileNotFoundError(
                f"Compiled frontend not found at {dist_index}. "
                "Please run `python build_pipeline.py` to compile the TypeScript/React application."
            )

    abs_path = os.path.abspath(dist_index).replace("\\", "/")
    return f"file:///{abs_path}"


def main():
    _install_exception_hooks()
    try:
        # Register 3/3: App Closing / Shutdown Sync
        atexit.register(perform_close_sync)

        entry_url = get_entry_url()
        vault_api = VaultJsApi()
        window = webview.create_window(
            title="W.D. Gann Digital Drafting Desk — K&E 8x8 Fixed Coordinate Studio",
            url=entry_url,
            width=1440,
            height=900,
            min_size=(1024, 700),
            resizable=True,
            fullscreen=False,
            js_api=vault_api,
        )
        vault_api.set_window(window)

        # Window closing hook: MUST stay strictly non-blocking on the WinForms UI thread.
        # NEVER call window.evaluate_js() or blocking I/O here — EdgeWebView2 evaluate_js waits on
        # the UI thread and deadlocks Form.OnFormClosing when clicking the window 'X' button.
        def on_window_closing():
            _shutdown_event.set()

        window.events.closing += on_window_closing

        window_container = [window]

        # 1/3: Non-blocking App Opening / Startup Sync (delayed slightly so initial chart paint never contends for _DUCKDB_LOCK)
        def _delayed_startup_sync():
            if not _shutdown_event.wait(1.5):
                perform_startup_sync(window_container)

        threading.Thread(
            target=_delayed_startup_sync,
            daemon=True,
            name="StartupVaultSync",
        ).start()

        # 2/3: Start 3-Hour Scheduled Sync Daemon
        start_3hour_scheduler(window_container)

        webview.start(gui="edgechromium")

        # 3/3: Run final closing sync cleanly AFTER the UI window has closed (zero UI freeze)
        perform_close_sync()
    except Exception as exc:
        details = traceback.format_exc()
        _CRASH_LOGGER.critical("Fatal startup/runtime error:\n%s", details)
        log_hint = f"\n\nCrash details saved to:\n{_CRASH_LOG_PATH}" if _CRASH_LOG_PATH else ""
        _show_crash_dialog(
            "W.D. Gann Drafting Desk — Startup Error",
            f"The application encountered an unexpected error and had to close:\n\n{exc}{log_hint}",
        )
        raise


if __name__ == "__main__":
    main()
