"""
SutraScale / W.D. Gann Drafting Desk — Backend Reliability & Data Safety Test Suite (Phase D).
Verifies:
  1. Strict bullion & precious metal exclusion parity (GOLD, SILVER, XAU, XAG, XPT, XPD, BULLDEX, MCXBULLDEX).
  2. Permitted Indian market instruments (NIFTY 50, BANKNIFTY, CRUDEOIL, NATURALGAS, COPPER, ZINC, ALUMINIUM, LEAD).
  3. Zip-Slip path traversal blocking in vault_manager.restore_vault().
  4. User JSON state file inclusion in vault_manager.export_mail_bundle().
  5. check_vault_status(fast=True) speed mode and duckdb=None non-healthy error reporting.
  6. Atomic JSON write + .bak recovery + corrupt quarantine for desktop_app.VaultJsApi custom_timeframes.
"""

import json
import os
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_INJ = REPO_ROOT / "src" / "modules" / "data-injection"
for p in (str(REPO_ROOT), str(DATA_INJ)):
    if p not in sys.path:
        sys.path.insert(0, p)

import vault_manager  # noqa: E402
import desktop_app  # noqa: E402


class TestBullionExclusionParity(unittest.TestCase):
    def test_excluded_bullion_and_precious_metals(self):
        blocked = [
            "GOLD",
            "GOLDM",
            "GOLDPETAL",
            "SILVER",
            "SILVERMIC",
            "BULLION",
            "BULLDEX",
            "MCXBULLDEX",
            "XAUUSD",
            "XAGUSD",
            "XPTUSD",
            "XPDUSD",
            "PLATINUM",
            "PALLADIUM",
        ]
        for sym in blocked:
            self.assertTrue(
                vault_manager.is_bullion_or_excluded(sym),
                f"Expected {sym} to be blocked by vault_manager.is_bullion_or_excluded",
            )
            self.assertFalse(
                vault_manager.is_permitted_indian_instrument(sym),
                f"Expected {sym} to be rejected by is_permitted_indian_instrument",
            )

    def test_permitted_indian_instruments(self):
        allowed = [
            ("NIFTY 50", "NSE"),
            ("NIFTY BANK", "NSE"),
            ("CRUDEOIL", "MCX"),
            ("NATURALGAS", "MCX"),
            ("COPPER", "MCX"),
            ("ZINC", "MCX"),
            ("ALUMINIUM", "MCX"),
            ("LEAD", "MCX"),
        ]
        for sym, exch in allowed:
            self.assertFalse(vault_manager.is_bullion_or_excluded(sym))
            self.assertTrue(
                vault_manager.is_permitted_indian_instrument(sym, exch),
                f"Expected {sym} ({exch}) to be permitted",
            )


class TestVaultBackupAndZipSlip(unittest.TestCase):
    def test_zip_slip_blocked_in_restore_vault(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "vault"
            vault_manager.create_vault_structure(root)
            evil_zip = Path(tmp) / "evil.zip"
            with zipfile.ZipFile(evil_zip, "w") as zf:
                zf.writestr("../../escaped_payload.txt", "malicious")
                zf.writestr("04_VAULT_DB/gann_market_data.duckdb", b"fake")

            res = vault_manager.restore_vault(str(evil_zip), vault_root=root)
            self.assertFalse(res.get("success"), "Zip-Slip archive must not succeed")
            self.assertFalse((Path(tmp) / "escaped_payload.txt").exists(), "Zip-Slip payload must never escape vault root")

    def test_mail_bundle_includes_user_json_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "vault"
            out_dir = Path(tmp) / "out"
            init_res = vault_manager.initialize_fresh_vault(vault_root=root)
            self.assertTrue(init_res.get("success"))

            # Seed user JSON state files
            (root / "script_workspaces.json").write_text('{"bySymbol": {}}', encoding="utf-8")
            (root / "custom_timeframes.json").write_text('{"customIntradayMinutes": [12]}', encoding="utf-8")
            (root / "ephemeris_cache").mkdir(parents=True, exist_ok=True)
            (root / "ephemeris_cache" / "tbd_configs.json").write_text('{"bySymbol": {}}', encoding="utf-8")

            res = vault_manager.export_mail_bundle(str(out_dir), vault_root=root)
            self.assertTrue(res.get("success"), f"export_mail_bundle failed: {res}")
            zip_path = Path(res["zipPath"])
            self.assertTrue(zip_path.exists())
            with zipfile.ZipFile(zip_path, "r") as zf:
                names = set(zf.namelist())
                self.assertIn("04_VAULT_DB/gann_market_data.duckdb", names)
                self.assertIn("script_workspaces.json", names)
                self.assertIn("custom_timeframes.json", names)
                self.assertIn("ephemeris_cache/tbd_configs.json", names)

    def test_check_vault_status_fast_and_missing_duckdb(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "vault"
            vault_manager.initialize_fresh_vault(vault_root=root)

            fast_status = vault_manager.check_vault_status(vault_root=root, fast=True)
            self.assertIn(fast_status["status"], ("HEALTHY", "EMPTY_DB"))
            self.assertTrue(fast_status["isHealthy"])

            with mock.patch.object(vault_manager, "duckdb", None):
                err_status = vault_manager.check_vault_status(vault_root=root, fast=True)
                self.assertEqual(err_status["status"], "ERROR")
                self.assertFalse(err_status["isHealthy"])
                self.assertEqual(err_status["recordCount"], 0)

    def test_export_full_vault_blocks_self_containment_and_folder_restore_preserves_json(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "vault"
            vault_manager.initialize_fresh_vault(vault_root=root)
            (root / "script_workspaces.json").write_text('{"bySymbol": {"NIFTY 50": {}}}', encoding="utf-8")

            # Self-containment must be blocked
            self_res = vault_manager.export_full_vault(str(root / "05_BACKUPS"), vault_root=root)
            self.assertFalse(self_res.get("success"))

            # Export to external folder, then restore into a fresh vault and confirm JSON restored
            ext_dir = Path(tmp) / "external_usb"
            exp_res = vault_manager.export_full_vault(str(ext_dir), vault_root=root)
            self.assertTrue(exp_res.get("success"), f"export_full_vault failed: {exp_res}")
            backup_folder = Path(exp_res["targetPath"])

            restored_root = Path(tmp) / "restored_vault"
            rest_res = vault_manager.restore_vault(str(backup_folder), vault_root=restored_root)
            self.assertTrue(rest_res.get("success"), f"restore_vault folder failed: {rest_res}")
            self.assertTrue((restored_root / "script_workspaces.json").exists())


class TestDesktopAtomicJsonPersistence(unittest.TestCase):
    def test_custom_timeframes_atomic_save_and_bak_recovery(self):
        with tempfile.TemporaryDirectory() as tmp:
            api = desktop_app.VaultJsApi()
            tf_path = Path(tmp) / "custom_timeframes.json"
            bak_path = Path(tmp) / "custom_timeframes.json.bak"

            with mock.patch.object(api, "_get_custom_timeframes_path", return_value=str(tf_path)):
                save1 = api.save_custom_timeframes({"customIntervals": ["12m", "24m"], "hiddenPresets": []})
                self.assertTrue(save1["success"])
                save2 = api.save_custom_timeframes({"customIntervals": ["12m", "24m", "45m"], "hiddenPresets": []})
                self.assertTrue(save2["success"])
                self.assertTrue(bak_path.exists(), "Second atomic save should produce a .bak snapshot")

                # Corrupt primary file and verify .bak recovery + quarantine
                tf_path.write_text("{corrupt json", encoding="utf-8")
                loaded = api.load_custom_timeframes()
                self.assertTrue(loaded["success"])
                self.assertTrue(loaded.get("recoveredFromBackup"))
                self.assertEqual(loaded["customIntervals"], ["12m", "24m"])
                quarantined = list(Path(tmp).glob("custom_timeframes.json.corrupt.*"))
                self.assertGreaterEqual(len(quarantined), 1)

    def test_on_window_closing_never_calls_evaluate_js(self):
        """Regression guard: calling window.evaluate_js inside on_window_closing deadlocks WinForms EdgeWebView2."""
        src = (REPO_ROOT / "desktop_app.py").read_text(encoding="utf-8")
        marker = "def on_window_closing():"
        self.assertIn(marker, src)
        body = src.split(marker, 1)[1].split("window.events.closing", 1)[0]
        self.assertNotIn("evaluate_js", body)
        self.assertNotIn("perform_close_sync", body)

    def test_workspace_sanitizer_coerces_show_mechanical_trend_1d_strictly(self):
        api = desktop_app.VaultJsApi()
        sanitized = api._sanitize_workspaces_map(
            {
                "NIFTY 50": {
                    "showMechanicalTrend1D": True,
                    "showMechanicalTrend2D": True,
                    "showMechanicalTrend3D": True,
                    "showSwingBalanceLabels": True,
                    "swingBalanceDisplayMode": "ALERTS_ONLY",
                },
                "CRUDEOIL": {
                    "showMechanicalTrend1D": "true",
                    "showMechanicalTrend2D": "yes",
                    "showMechanicalTrend3D": "1",
                    "showSwingBalanceLabels": "true",
                    "swingBalanceDisplayMode": "INVALID_MODE",
                    "showHarmonicResistance": "yes",
                    "harmonicResistanceConfig": {
                        "anchorPrice": -500,
                        "anchorSource": "BAD",
                        "basePercent": 999,
                        "mode": "UNKNOWN",
                        "harmonicEighths": 20,
                        "multiple": -5,
                        "direction": "SIDEWAYS",
                        "levelCount": 99,
                        "resistanceCount": 25,
                        "supportCount": -3,
                        "includeSquareMidpoint": "yes",
                        "squareMidpointKind": "BOGUS",
                    },
                },
                "NIFTY_SQ": {
                    "showHarmonicResistance": True,
                    "harmonicResistanceConfig": {
                        "anchorPrice": 24000,
                        "mode": "SQUARE",
                        "resistanceCount": 4,
                        "supportCount": 0,
                        "includeSquareMidpoint": True,
                        "squareMidpointKind": "SQRT_HALF",
                    },
                },
                "GOLD": {"showMechanicalTrend1D": True, "showSwingBalanceLabels": True, "showHarmonicResistance": True},
            }
        )
        self.assertIn("NIFTY 50", sanitized)
        self.assertIs(sanitized["NIFTY 50"]["showMechanicalTrend1D"], True)
        self.assertIs(sanitized["NIFTY 50"]["showMechanicalTrend2D"], True)
        self.assertIs(sanitized["NIFTY 50"]["showMechanicalTrend3D"], True)
        self.assertIs(sanitized["NIFTY 50"]["showSwingBalanceLabels"], True)
        self.assertEqual(sanitized["NIFTY 50"]["swingBalanceDisplayMode"], "ALERTS_ONLY")
        self.assertIs(sanitized["NIFTY 50"]["showHarmonicResistance"], False)
        self.assertIn("CRUDEOIL", sanitized)
        self.assertIs(sanitized["CRUDEOIL"]["showMechanicalTrend1D"], False)
        self.assertIs(sanitized["CRUDEOIL"]["showMechanicalTrend2D"], False)
        self.assertIs(sanitized["CRUDEOIL"]["showMechanicalTrend3D"], False)
        self.assertIs(sanitized["CRUDEOIL"]["showSwingBalanceLabels"], False)
        self.assertEqual(sanitized["CRUDEOIL"]["swingBalanceDisplayMode"], "COMPACT")
        self.assertIs(sanitized["CRUDEOIL"]["showHarmonicResistance"], False)
        hr_cfg = sanitized["CRUDEOIL"]["harmonicResistanceConfig"]
        self.assertIsNone(hr_cfg["anchorPrice"])
        self.assertEqual(hr_cfg["anchorSource"], "MANUAL")
        self.assertEqual(hr_cfg["basePercent"], 100.0)
        self.assertEqual(hr_cfg["mode"], "HARMONIC")
        self.assertEqual(hr_cfg["harmonicEighths"], 8)
        self.assertEqual(hr_cfg["multiple"], 0.0)
        self.assertEqual(hr_cfg["direction"], "BOTH")
        self.assertEqual(hr_cfg["levelCount"], 12)
        self.assertEqual(hr_cfg["resistanceCount"], 12)
        self.assertEqual(hr_cfg["supportCount"], 0)
        self.assertIs(hr_cfg["includeSquareMidpoint"], False)
        self.assertEqual(hr_cfg["squareMidpointKind"], "ARITHMETIC")
        sq_cfg = sanitized["NIFTY_SQ"]["harmonicResistanceConfig"]
        self.assertEqual(sq_cfg["mode"], "SQUARE")
        self.assertEqual(sq_cfg["resistanceCount"], 4)
        self.assertEqual(sq_cfg["supportCount"], 0)
        self.assertIs(sq_cfg["includeSquareMidpoint"], True)
        self.assertEqual(sq_cfg["squareMidpointKind"], "SQRT_HALF")
        self.assertNotIn("GOLD", sanitized)

    def test_process_drop_inbox_ingests_nifty_csv_with_str_archive_paths(self):
        """Regression guard: vault_manager passes str paths to zerodha_sync importers (must not fail with str.mkdir)."""
        with tempfile.TemporaryDirectory() as tmp:
            vault_root = Path(tmp) / "vault"
            inbox_nifty = vault_root / "01_DROP_INBOX" / "nifty_index"
            inbox_nifty.mkdir(parents=True, exist_ok=True)
            init_res = vault_manager.initialize_fresh_vault(vault_root)
            self.assertTrue(init_res.get("success"))

            sample_csv = inbox_nifty / "NIFTY 50-10-12-2026-to-11-12-2026.csv"
            sample_csv.write_text(
                "Date ,Open ,High ,Low ,Close ,Shares Traded ,Turnover (₹ Cr)\n"
                "11-DEC-2026,25590.35,25953.9,25549.9,25921.8,295644523,27631.84\n"
                "10-DEC-2026,25891.15,26008.25,25704.4,25719.45,306414268,28167.27\n",
                encoding="utf-8",
            )
            res = vault_manager.process_drop_inbox(vault_root)
            self.assertTrue(res.get("success"), msg=f"process_drop_inbox failed: {res}")
            self.assertEqual(res.get("processed"), 1)
            self.assertEqual(res.get("rows"), 2)
            self.assertFalse(sample_csv.exists(), "Processed CSV must be archived out of 01_DROP_INBOX")
            self.assertTrue(
                (vault_root / "02_PROCESSED_ARCHIVE" / "nifty_index" / sample_csv.name).exists(),
                "Processed CSV must be moved to 02_PROCESSED_ARCHIVE/nifty_index",
            )


if __name__ == "__main__":
    unittest.main(verbosity=2)
