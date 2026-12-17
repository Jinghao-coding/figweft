#!/usr/bin/env python3
"""Focused regression tests for the file-backed PowerPoint/WPS bridge."""

from __future__ import annotations

import importlib.util
import os
from pathlib import Path
import plistlib
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
BRIDGE_PATH = ROOT / "scripts" / "powerpoint-mac-bridge.py"
SPEC = importlib.util.spec_from_file_location("scientific_illustrator_powerpoint_bridge", BRIDGE_PATH)
BRIDGE = importlib.util.module_from_spec(SPEC)
assert SPEC and SPEC.loader
SPEC.loader.exec_module(BRIDGE)


class WpsBridgeReliabilityTests(unittest.TestCase):
    def managed_session(self, temporary: str):
        state_dir = Path(temporary) / "state"
        return (
            mock.patch.object(BRIDGE, "STATE_DIR", state_dir),
            mock.patch.object(BRIDGE, "STATE_PATH", state_dir / "session.json"),
            mock.patch.dict(os.environ, {
                "FIGWEFT_POWERPOINT_SYNC": "0",
                "FIGWEFT_DEFER_REFRESH": "1",
            }),
        )

    def test_localized_wps_path_is_built_in(self):
        self.assertIn(
            Path("/Applications/wpsoffice.localized/wpsoffice.app"),
            BRIDGE.MAC_HOSTS["wps"]["paths"],
        )

    def test_wps_environment_override_accepts_main_executable(self):
        with tempfile.TemporaryDirectory() as temporary:
            app = Path(temporary) / "wpsoffice.localized" / "wpsoffice.app"
            executable = app / "Contents" / "MacOS" / "wpsoffice"
            executable.parent.mkdir(parents=True)
            executable.write_text("test", "utf-8")
            plist_path = app / "Contents" / "Info.plist"
            with plist_path.open("wb") as handle:
                plistlib.dump({
                    "CFBundleIdentifier": "com.kingsoft.wpsoffice.mac",
                    "CFBundleExecutable": "wpsoffice",
                    "CFBundleShortVersionString": "12.1-test",
                }, handle)
            with mock.patch.dict(os.environ, {"WPS_PRESENTATION_PATH": str(executable)}), \
                    mock.patch.object(BRIDGE.shutil, "which", return_value=None):
                host = BRIDGE._mac_host_descriptor("wps")
            self.assertTrue(host["installed"])
            self.assertEqual(host["path"], str(app))
            self.assertEqual(host["bundle_id"], "com.kingsoft.wpsoffice.mac")
            self.assertEqual(host["executable_path"], str(executable))

    def test_main_process_filter_excludes_wps_helpers(self):
        main = "/Applications/wpsoffice.localized/wpsoffice.app/Contents/MacOS/wpsoffice"
        process_list = "\n".join([
            "1316 /Applications/wpsoffice.localized/wpsoffice.app/Contents/PlugIns/WPSFinderMenu.appex/Contents/MacOS/WPSFinderMenu",
            "1451 /Applications/wpsoffice.localized/wpsoffice.app/Contents/PlugIns/recentfiles.appex/Contents/MacOS/recentfiles",
            f"96497 {main}",
            "96506 /Applications/wpsoffice.localized/wpsoffice.app/Contents/SharedSupport/wpscloudsvr.app/Contents/MacOS/wpscloudsvr",
        ])
        self.assertEqual(BRIDGE._parse_macos_process_ids(process_list, main), [96497])

    def test_powerpoint_open_verification_uses_application_path_not_only_lsof(self):
        completed = subprocess.CompletedProcess(["osascript"], 0, stdout="true\n", stderr="")
        with mock.patch.object(BRIDGE.sys, "platform", "darwin"), \
                mock.patch.object(BRIDGE, "_run", return_value=completed) as runner:
            verified = BRIDGE._document_open_verification(Path("/tmp/exact-deck.pptx"), [1234], "powerpoint")
        self.assertTrue(verified)
        command = runner.call_args.args[0]
        self.assertEqual(command[-1], "exact-deck.pptx")
        expected_directory = Path("/tmp")
        self.assertEqual(Path(command[-3]), expected_directory)
        self.assertEqual(Path(command[-2]), expected_directory.resolve())

    def test_powerpoint_open_verification_timeout_is_unknown(self):
        with mock.patch.object(BRIDGE.sys, "platform", "darwin"), \
                mock.patch.object(BRIDGE, "_run", side_effect=subprocess.TimeoutExpired(["osascript"], 8)):
            verified = BRIDGE._document_open_verification(Path("/tmp/exact-deck.pptx"), [1234], "powerpoint")
        self.assertIsNone(verified)

    def test_windows_wps_discovery_supports_versioned_and_configured_installs(self):
        with tempfile.TemporaryDirectory() as temporary:
            program_files = Path(temporary) / "Program Files"
            versioned = program_files / "Kingsoft" / "WPS Office" / "12.2.0.19000" / "office6" / "wpp.exe"
            versioned.parent.mkdir(parents=True)
            versioned.write_text("test", "utf-8")
            configured_root = Path(temporary) / "portable-wps"
            configured = configured_root / "13.0.0" / "office6" / "wpsoffice.exe"
            configured.parent.mkdir(parents=True)
            configured.write_text("test", "utf-8")
            environment = {
                "ProgramFiles": str(program_files),
                "ProgramFiles(x86)": "",
                "LOCALAPPDATA": "",
                "WPS_PRESENTATION_PATH": str(configured_root),
            }
            with mock.patch.dict(os.environ, environment, clear=False), \
                    mock.patch.object(BRIDGE.shutil, "which", return_value=None):
                candidates = BRIDGE._windows_wps_candidates()
            self.assertIn(versioned, candidates)
            self.assertIn(configured, candidates)

    def test_windows_tasklist_parser_matches_only_main_image_names(self):
        output = "\n".join([
            '"wpp.exe","4820","Console","1","120,000 K"',
            '"wpsoffice.exe","5001","Console","1","90,000 K"',
            '"wpscloudsvr.exe","6000","Console","1","10,000 K"',
            "INFO: No tasks are running which match the specified criteria.",
        ])
        self.assertEqual(BRIDGE._parse_windows_tasklist_process_ids(output, "wpp.exe"), [4820])
        self.assertEqual(BRIDGE._parse_windows_tasklist_process_ids(output, "wpsoffice.exe"), [5001])

    def test_status_does_not_treat_an_existing_file_as_an_open_document(self):
        with tempfile.NamedTemporaryFile(suffix=".pptx") as presentation:
            state = {
                "path": presentation.name,
                "source_path": None,
                "metadata": {},
                "owned": True,
                "refresh_pending": False,
                "last_refresh": {"open_dispatched": True, "refresh_verified": False},
            }
            host = {
                "host_application": "wps",
                "target_application": "wps",
                "microsoft_powerpoint_used": False,
                "main_process_running": True,
                "running_processes": 1,
                "process_ids": [96497],
            }
            with mock.patch.object(BRIDGE, "_state", return_value=state), \
                    mock.patch.object(BRIDGE, "_presentation_host_info", return_value=host), \
                    mock.patch.object(BRIDGE, "_document_open_verification", return_value=False):
                status = BRIDGE.action_status({"host_application": "wps"})
            self.assertTrue(status["managed_file_exists"])
            self.assertFalse(status["active_presentation"])
            self.assertFalse(status["document_open_verified"])
            self.assertFalse(status["connected_to_active_application"])
            self.assertEqual(status["connection_mode"], "file-backed-working-copy")

    def test_background_copies_skip_application_and_window_queries(self):
        for target, isolated, sync in (("powerpoint", "job", "1"), ("wps", "", "0"), ("auto", "", "0")):
            with self.subTest(target=target), tempfile.TemporaryDirectory() as temporary:
                directory, path, environment = self.managed_session(temporary)
                with directory, path, environment, \
                        mock.patch.object(BRIDGE, "_run", side_effect=AssertionError("desktop command")), \
                        mock.patch.object(BRIDGE, "_main_process_ids", side_effect=AssertionError("process probe")), \
                        mock.patch.object(BRIDGE, "_document_open_verification", side_effect=AssertionError("window probe")):
                    os.environ.update(FIGWEFT_ISOLATED_SESSION=isolated, FIGWEFT_POWERPOINT_SYNC=sync, FIGWEFT_DEFER_REFRESH="0")
                    source = Path(temporary) / "source.pptx"
                    BRIDGE._new_presentation(source)
                    opened = BRIDGE.action_launch({"host_application": target, "file_path": str(source), "visible": False})
                    self.assertIsNone(opened["open_result"])
                    self.assertFalse(opened["sync_enabled"])
                    self.assertFalse(opened["microsoft_powerpoint_used"])
                    self.assertIsNone(opened["main_process_running"])
                    self.assertIsNone(opened["document_open_verified"])
                    self.assertFalse(opened["document_open_verification_available"])
                    self.assertEqual(BRIDGE.action_capabilities({})["detection"]["basis"], ["python-pptx OOXML API"])
                    state = BRIDGE._state()
                    state["last_refresh"] = {"open_dispatched": True, "refresh_verified": True}
                    BRIDGE._write_state(state)
                    BRIDGE.action_add_shape({"slide_index": 1, "name": "Worker", "left": 10, "top": 10,
                                             "width": 40, "height": 20})
                    self.assertEqual(BRIDGE.action_inspect({})["slides"][0]["shapes"][0]["shape_name"], "Worker")
                    current = BRIDGE.action_status({})
                    self.assertFalse(current["open_dispatched"])
                    self.assertIsNone(current["refresh_verified"])
                    self.assertFalse(BRIDGE.action_new_presentation({"host_application": target})["open_result"]["open_dispatched"])
                    for action in (BRIDGE.action_activate_slide, BRIDGE.action_close_presentation, BRIDGE.action_quit_application):
                        with self.assertRaisesRegex(ValueError, "Desktop actions"):
                            action({"confirm": True, "slide_index": 1})

    def test_hidden_auto_copy_prefers_installed_wps_and_rejects_wrong_refresh(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory, path, environment = self.managed_session(temporary)
            executable = Path(temporary) / "WPS.app" / "Contents" / "MacOS" / BRIDGE.MAC_HOSTS["wps"]["executable_name"]
            executable.parent.mkdir(parents=True)
            executable.touch()
            with directory, path, environment, mock.patch.object(sys, "platform", "darwin"), \
                    mock.patch.dict(BRIDGE.MAC_HOSTS["powerpoint"], paths=[]), \
                    mock.patch.dict(os.environ, WPS_PRESENTATION_PATH=str(executable), POWERPOINT_PRESENTATION_PATH=""), \
                    mock.patch.object(BRIDGE, "_run", side_effect=AssertionError("desktop command")):
                result = BRIDGE.action_new_presentation({"host_application": "auto"})
                self.assertEqual(result["target_application"], "wps")
                with mock.patch.object(BRIDGE, "_refresh_presentation", side_effect=AssertionError("wrong host")):
                    with self.assertRaisesRegex(ValueError, "managed by wps"):
                        BRIDGE.action_refresh({"host_application": "powerpoint"})

    def test_windows_wps_refresh_never_claims_powerpoint_or_verified_reload(self):
        with tempfile.NamedTemporaryFile(suffix=".pptx") as presentation:
            file_path = Path(presentation.name)
            state = {"host_application": "wps", "refresh_pending": True}
            host = {
                "installed": True,
                "path": r"C:\Program Files\Kingsoft\WPS Office\office6\wpp.exe",
                "bundle_id": None,
                "executable_path": r"C:\Program Files\Kingsoft\WPS Office\office6\wpp.exe",
            }
            dispatched = {
                "open_dispatched": True,
                "dispatch_method": "direct-executable-no-activate",
                "dispatch_return_code": None,
            }
            with mock.patch.object(BRIDGE.sys, "platform", "win32"), \
                    mock.patch.object(BRIDGE, "_select_host", return_value=("wps", host)), \
                    mock.patch.object(BRIDGE, "_main_process_ids", return_value=[4820]), \
                    mock.patch.object(BRIDGE, "_document_open_verification", return_value=None), \
                    mock.patch.object(BRIDGE, "_open_windows_presentation", return_value=dispatched) as opener, \
                    mock.patch.object(BRIDGE, "_write_state"):
                result = BRIDGE._refresh_presentation(file_path, state)
            opener.assert_called_once_with(file_path, host["executable_path"], "preserve")
            self.assertEqual(result["target_application"], "wps")
            self.assertFalse(result["microsoft_powerpoint_used"])
            self.assertTrue(result["open_dispatched"])
            self.assertIsNone(result["document_open_verified"])
            self.assertIsNone(result["refresh_verified"])
            self.assertTrue(result["request_succeeded"])
            self.assertTrue(state["refresh_pending"])

    def test_failed_open_request_never_reports_refresh_success(self):
        with tempfile.NamedTemporaryFile(suffix=".pptx") as presentation:
            file_path = Path(presentation.name)
            state = {"host_application": "wps", "refresh_pending": True}
            host = {
                "installed": True,
                "path": "/Applications/wpsoffice.localized/wpsoffice.app",
                "bundle_id": "com.kingsoft.wpsoffice.mac",
                "executable_path": "/Applications/wpsoffice.localized/wpsoffice.app/Contents/MacOS/wpsoffice",
            }
            failed = {
                "open_dispatched": False,
                "dispatch_method": "launch-services-bundle-id",
                "dispatch_return_code": 1,
                "dispatch_error": "simulated failure",
            }
            with mock.patch.object(BRIDGE.sys, "platform", "darwin"), \
                    mock.patch.object(BRIDGE, "_select_host", return_value=("wps", host)), \
                    mock.patch.object(BRIDGE, "_main_process_ids", return_value=[]), \
                    mock.patch.object(BRIDGE, "_document_open_verification", return_value=False), \
                    mock.patch.object(BRIDGE, "_dispatch_macos_open", return_value=failed), \
                    mock.patch.object(BRIDGE, "_write_state"):
                result = BRIDGE._refresh_presentation(file_path, state)
            self.assertFalse(result["open_dispatched"])
            self.assertFalse(result["refresh_verified"])
            self.assertFalse(result["request_succeeded"])
            self.assertTrue(state["refresh_pending"])

    def test_powerpoint_refresh_never_discards_unsaved_user_changes(self):
        with tempfile.NamedTemporaryFile(suffix=".pptx") as presentation:
            file_path = Path(presentation.name)
            state = {"host_application": "powerpoint", "refresh_pending": True}
            host = {"installed": True, "path": "/Applications/Microsoft PowerPoint.app", "bundle_id": "com.microsoft.Powerpoint"}
            close_result = subprocess.CompletedProcess(["osascript"], 0, stdout="unsaved\n", stderr="")
            with mock.patch.object(BRIDGE.sys, "platform", "darwin"), \
                    mock.patch.object(BRIDGE, "_select_host", return_value=("powerpoint", host)), \
                    mock.patch.object(BRIDGE, "_main_process_ids", return_value=[1234]), \
                    mock.patch.object(BRIDGE, "_document_open_verification", return_value=True), \
                    mock.patch.object(BRIDGE, "_run", return_value=close_result), \
                    mock.patch.object(BRIDGE, "_dispatch_macos_open") as dispatcher, \
                    mock.patch.object(BRIDGE, "_write_state"):
                result = BRIDGE._refresh_presentation(file_path, state)
            dispatcher.assert_not_called()
            self.assertTrue(result["reload_blocked_by_unsaved_changes"])
            self.assertFalse(result["open_dispatched"])
            self.assertFalse(result["refresh_verified"])
            self.assertTrue(state["refresh_pending"])

    def test_powerpoint_refresh_does_not_query_unrelated_decks_when_target_is_closed(self):
        with tempfile.NamedTemporaryFile(suffix=".pptx") as presentation:
            file_path = Path(presentation.name)
            state = {"host_application": "powerpoint", "refresh_pending": True}
            host = {"installed": True, "path": "/Applications/Microsoft PowerPoint.app", "bundle_id": "com.microsoft.Powerpoint"}
            dispatched = {"open_dispatched": True, "dispatch_method": "launch-services-bundle-id", "dispatch_return_code": 0}
            with mock.patch.object(BRIDGE.sys, "platform", "darwin"), \
                    mock.patch.object(BRIDGE, "_select_host", return_value=("powerpoint", host)), \
                    mock.patch.object(BRIDGE, "_main_process_ids", return_value=[1234]), \
                    mock.patch.object(BRIDGE, "_document_open_verification", return_value=False), \
                    mock.patch.object(BRIDGE, "_wait_for_document_open", return_value=True), \
                    mock.patch.object(BRIDGE, "_dispatch_macos_open", return_value=dispatched) as dispatcher, \
                    mock.patch.object(BRIDGE, "_run") as apple_script, \
                    mock.patch.object(BRIDGE, "_write_state"):
                result = BRIDGE._refresh_presentation(file_path, state)
            apple_script.assert_not_called()
            dispatcher.assert_called_once_with(file_path, host, "preserve")
            self.assertTrue(result["document_open_verified"])
            self.assertTrue(result["refresh_verified"])
            self.assertFalse(state["refresh_pending"])

    def test_close_presentation_returns_verified_already_closed_without_applescript(self):
        with tempfile.NamedTemporaryFile(suffix=".pptx") as presentation:
            file_path = Path(presentation.name)
            state = {"path": str(file_path), "host_application": "powerpoint"}
            available = {"powerpoint": {"installed": True}, "wps": {"installed": True}}
            with mock.patch.object(BRIDGE.sys, "platform", "darwin"), \
                    mock.patch.object(BRIDGE, "_require_path", return_value=(state, file_path)), \
                    mock.patch.object(BRIDGE, "_select_host", return_value=("powerpoint", available["powerpoint"])), \
                    mock.patch.object(BRIDGE, "_available_hosts", return_value=available), \
                    mock.patch.object(BRIDGE, "_main_process_ids", return_value=[1234]), \
                    mock.patch.object(BRIDGE, "_document_open_verification", return_value=False), \
                    mock.patch.object(BRIDGE, "_run") as apple_script:
                result = BRIDGE.action_close_presentation({"confirm": True})
            apple_script.assert_not_called()
            self.assertTrue(result["closed"])
            self.assertTrue(result["already_closed"])
            self.assertTrue(result["close_verified"])

    def test_activate_slide_reports_unverified_open_as_not_activated(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "test.pptx"
            BRIDGE._new_presentation(path)
            state = {"path": str(path), "host_application": "wps"}
            refresh = {"document_open_verified": False, "open_dispatched": True, "refresh_verified": False}
            with mock.patch.object(BRIDGE, "_require_path", return_value=(state, path)), \
                    mock.patch.object(BRIDGE, "_refresh_presentation", return_value=refresh):
                result = BRIDGE.action_activate_slide({"slide_index": 1})
            self.assertFalse(result["activated"])
            self.assertFalse(result["document_activation_verified"])

    def test_deferred_save_marks_refresh_pending_without_dispatch(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "deferred.pptx"
            presentation = BRIDGE._new_presentation(path)
            state = {"path": str(path), "host_application": "wps"}
            with mock.patch.dict(os.environ, {"FIGWEFT_DEFER_REFRESH": "1"}), \
                    mock.patch.object(BRIDGE, "_refresh_presentation") as refresh:
                BRIDGE._save(presentation, state, path)
            refresh.assert_not_called()
            self.assertTrue(state["refresh_pending"])

    def test_read_only_launch_blocks_all_mutations(self):
        with tempfile.TemporaryDirectory() as temporary:
            source = Path(temporary) / "source.pptx"
            BRIDGE._new_presentation(source)
            original = source.read_bytes()
            state_dir_patch, state_path_patch, environment_patch = self.managed_session(temporary)
            with state_dir_patch, state_path_patch, environment_patch:
                launched = BRIDGE.action_launch({
                    "host_application": "wps",
                    "file_path": str(source),
                    "read_only": True,
                    "visible": False,
                })
                self.assertTrue(launched["read_only"])
                with self.assertRaisesRegex(PermissionError, "read_only=true"):
                    BRIDGE.action_add_shape({"slide_index": 1, "shape": "rectangle", "left": 10, "top": 10, "width": 20, "height": 20})
            self.assertEqual(source.read_bytes(), original)

    def test_editable_ooxml_launch_refuses_macro_or_slideshow_formats(self):
        with tempfile.TemporaryDirectory() as temporary:
            source = Path(temporary) / "macro-deck.pptm"
            source.write_bytes(b"format safety is checked before parsing")
            state_dir_patch, state_path_patch, environment_patch = self.managed_session(temporary)
            with state_dir_patch, state_path_patch, environment_patch:
                with self.assertRaisesRegex(ValueError, "could discard macros"):
                    BRIDGE.action_launch({"host_application": "wps", "file_path": str(source), "read_only": False, "visible": False})

    def test_quit_refuses_unknown_presentation_count(self):
        host = {
            "host_application": "powerpoint",
            "presentation_count": None,
            "process_ids": [1234],
        }
        with mock.patch.object(BRIDGE.sys, "platform", "darwin"), \
                mock.patch.object(BRIDGE, "_state", return_value={}), \
                mock.patch.object(BRIDGE, "_presentation_host_info", return_value=host):
            with self.assertRaisesRegex(RuntimeError, "could not be verified"):
                BRIDGE.action_quit_application({"confirm": True, "expected_process_id": 1234})

    def test_unknown_ooxml_shape_is_rejected_instead_of_becoming_rectangle(self):
        with self.assertRaisesRegex(ValueError, "Unsupported OOXML auto shape"):
            BRIDGE._shape_enum({"shape": "imaginary_complex_symbol"})
        self.assertEqual(BRIDGE._shape_enum({"shape": "msoShapeRoundedRectangle"}), BRIDGE.MSO_SHAPE.ROUNDED_RECTANGLE)

    def test_duplicate_ooxml_shape_name_is_an_ambiguous_target(self):
        presentation = BRIDGE.Presentation()
        slide = presentation.slides.add_slide(presentation.slide_layouts[6])
        first = slide.shapes.add_shape(BRIDGE.MSO_SHAPE.RECTANGLE, BRIDGE._pt(10), BRIDGE._pt(10), BRIDGE._pt(20), BRIDGE._pt(20))
        second = slide.shapes.add_shape(BRIDGE.MSO_SHAPE.RECTANGLE, BRIDGE._pt(40), BRIDGE._pt(10), BRIDGE._pt(20), BRIDGE._pt(20))
        first.name = second.name = "duplicate-semantic-name"
        with self.assertRaisesRegex(ValueError, "target is ambiguous"):
            BRIDGE._shape(slide, {"shape_name": "duplicate-semantic-name"})

    def test_ooxml_styles_include_transparency_dash_and_table_borders(self):
        presentation = BRIDGE.Presentation()
        slide = presentation.slides.add_slide(presentation.slide_layouts[6])
        shape = slide.shapes.add_shape(BRIDGE.MSO_SHAPE.RECTANGLE, BRIDGE._pt(10), BRIDGE._pt(10), BRIDGE._pt(100), BRIDGE._pt(50))
        BRIDGE._set_fill(shape, "#112233", 25)
        BRIDGE._set_line(shape, {
            "line_color": "#445566",
            "line_transparency": 40,
            "line_dash": "long_dash_dot_dot",
        })
        xml = shape._element.xml
        self.assertIn('val="75000"', xml)
        self.assertIn('val="60000"', xml)
        self.assertIn('val="lgDashDotDot"', xml)

        cell = slide.shapes.add_table(1, 1, BRIDGE._pt(10), BRIDGE._pt(80), BRIDGE._pt(100), BRIDGE._pt(40)).table.cell(0, 0)
        BRIDGE._style_cell(cell, {"text": "test", "fill_color": "#00FF00", "fill_transparency": 30, "border_color": "#FF0000", "border_width": 2})
        for tag in ("lnL", "lnR", "lnT", "lnB"):
            self.assertIn(f"<{tag if ':' in tag else 'a:' + tag}", cell._tc.xml)
        self.assertIn('val="FF0000"', cell._tc.xml)
        self.assertIn('val="70000"', cell._tc.xml)

    def test_table_layout_rejects_partial_dimension_arrays(self):
        with tempfile.TemporaryDirectory() as temporary:
            state_dir_patch, state_path_patch, environment_patch = self.managed_session(temporary)
            with state_dir_patch, state_path_patch, environment_patch:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                BRIDGE.action_add_table({
                    "slide_index": 1,
                    "name": "results-table",
                    "rows": 2,
                    "columns": 3,
                    "left": 20,
                    "top": 20,
                    "width": 300,
                    "height": 100,
                })
                with self.assertRaisesRegex(ValueError, "does not match table column count 3"):
                    BRIDGE.action_update_table_layout({
                        "slide_index": 1,
                        "shape_name": "results-table",
                        "column_widths": [100, 200],
                    })

    def test_table_rejects_truncation_and_bands_first_body_row(self):
        with tempfile.TemporaryDirectory() as temporary:
            state_dir_patch, state_path_patch, environment_patch = self.managed_session(temporary)
            with state_dir_patch, state_path_patch, environment_patch:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                with self.assertRaisesRegex(ValueError, "3 rows but rows=2"):
                    BRIDGE.action_add_table({
                        "slide_index": 1, "rows": 2, "columns": 2,
                        "left": 10, "top": 10, "width": 200, "height": 80,
                        "data": [[1], [2], [3]],
                    })
                with self.assertRaisesRegex(ValueError, "outside the table bounds"):
                    BRIDGE.action_add_table({
                        "slide_index": 1, "rows": 2, "columns": 2,
                        "left": 10, "top": 10, "width": 200, "height": 80,
                        "cell_styles": [{"row": 3, "column": 1, "fill_color": "#FF0000"}],
                    })
                BRIDGE.action_add_table({
                    "slide_index": 1, "name": "band-test", "rows": 4, "columns": 1,
                    "left": 10, "top": 10, "width": 200, "height": 160,
                    "fill_color": "#FFFFFF", "header_rows": 2,
                    "header_fill_color": "#CCCCCC", "banded_rows": True, "band_fill_color": "#00FF00",
                })
                state = BRIDGE._state()
                presentation = BRIDGE.Presentation(state["path"])
                table = presentation.slides[0].shapes[0].table
                self.assertEqual(str(table.cell(2, 0).fill.fore_color.rgb), "00FF00")
                self.assertEqual(str(table.cell(3, 0).fill.fore_color.rgb), "FFFFFF")

    def test_update_line_changes_arrowheads_instead_of_silently_ignoring_them(self):
        with tempfile.TemporaryDirectory() as temporary:
            state_dir_patch, state_path_patch, environment_patch = self.managed_session(temporary)
            with state_dir_patch, state_path_patch, environment_patch:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                BRIDGE.action_add_line({
                    "slide_index": 1,
                    "name": "editable-arrow",
                    "begin_x": 20,
                    "begin_y": 20,
                    "end_x": 200,
                    "end_y": 20,
                })
                BRIDGE.action_update_shape({
                    "slide_index": 1,
                    "shape_name": "editable-arrow",
                    "start_arrow": "diamond",
                    "end_arrow": "triangle",
                })
                inventory = BRIDGE.action_inspect({"include_line_styles": True})["slides"][0]["shapes"]
                line = next(item["line_style"] for item in inventory if item["shape_name"] == "editable-arrow")
                self.assertEqual(line["start_arrow"], "diamond")
                self.assertEqual(line["end_arrow"], "triangle")

    def test_connector_uses_ooxml_connection_sites_and_audits_binding(self):
        with tempfile.TemporaryDirectory() as temporary:
            state_dir_patch, state_path_patch, environment_patch = self.managed_session(temporary)
            with state_dir_patch, state_path_patch, environment_patch:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                source = BRIDGE.action_add_shape({"slide_index": 1, "name": "source", "shape": "rectangle", "left": 50, "top": 100, "width": 80, "height": 50})
                target = BRIDGE.action_add_shape({"slide_index": 1, "name": "target", "shape": "rectangle", "left": 250, "top": 100, "width": 80, "height": 50})
                result = BRIDGE.action_add_connector({"slide_index": 1, "name": "source-to-target", "source_name": "source", "target_name": "target", "connector_type": "straight"})
                self.assertEqual(result["attachment_mode"], "ooxml-connection-site")
                self.assertEqual((result["source_site"], result["target_site"]), (2, 4))
                _, _, presentation = BRIDGE._load()
                connector = next(shape for shape in presentation.slides[0].shapes if shape.name == "source-to-target")
                properties = connector._element.nvCxnSpPr.cNvCxnSpPr
                self.assertEqual(properties.find("a:stCxn", properties.nsmap).get("id"), str(source["shape_id"]))
                self.assertEqual(properties.find("a:endCxn", properties.nsmap).get("id"), str(target["shape_id"]))
                self.assertEqual(properties.find("a:stCxn", properties.nsmap).get("idx"), "3")
                self.assertEqual(properties.find("a:endCxn", properties.nsmap).get("idx"), "1")
                shapes = BRIDGE.action_inspect({"include_line_styles": True})["slides"][0]["shapes"]
                ends = next(item["connections"] for item in shapes if item["shape_name"] == "source-to-target")
                self.assertEqual(ends["source"], {"shape_id": source["shape_id"], "shape_name": "source", "native_site_index": 3})
                self.assertEqual(ends["target"], {"shape_id": target["shape_id"], "shape_name": "target", "native_site_index": 1})
                audit = BRIDGE.action_audit_figure({"slide_index": 1})
                self.assertNotIn("connector_detached", {item["category"] for item in audit["findings"]})

    def test_connector_metadata_survives_same_ids_on_inserted_slide_and_legacy_session(self):
        def draw(prefix):
            return [{"type": "add_shape", "slide_index": 1, "name": prefix + key, "shape": "rectangle",
                     "left": x, "top": 40, "width": 40, "height": 40} for key, x in (("src", 30), ("dst", 180))] + [
                {"type": "add_connector", "slide_index": 1, "name": prefix + "edge",
                 "source_name": prefix + "src", "target_name": prefix + "dst", "connector_type": "straight"}]

        with tempfile.TemporaryDirectory() as temporary:
            directory, path, environment = self.managed_session(temporary)
            with directory, path, environment:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                first = BRIDGE.action_draw_batch({"operations": draw("first-")})
                self.assertIsNone(first["failure"])
                first_edge = str(first["results"][-1]["result"]["shape_id"])
                state = BRIDGE._state()
                slide_id, metadata = next(iter(state["metadata"]["by_slide"].items()))
                state["metadata"] = {"connectors": metadata["connectors"], "slides": {"1": {"name": "original"}}}
                BRIDGE._write_state(state)
                BRIDGE.action_delete_shape({"slide_index": 1, "shape_name": "first-src", "confirm": True})
                batch = BRIDGE.action_draw_batch({"operations": [
                    {"type": "add_slide", "position": 1, "name": "inserted"}, *draw("second-")]})
                self.assertIsNone(batch["failure"])
                self.assertEqual(str(batch["results"][-1]["result"]["shape_id"]), first_edge)
                state, _, prs = BRIDGE._load(False)
                pages = state["metadata"]["by_slide"]
                self.assertEqual(pages[str(prs.slides[0].slide_id)]["connectors"][first_edge]["shape_name"], "second-edge")
                self.assertEqual(pages[slide_id]["connectors"][first_edge]["shape_name"], "first-edge")
                self.assertEqual(pages[slide_id]["name"], "original")
                for index, expected in ((1, []), (2, ["first-edge"])):
                    findings = BRIDGE.action_audit_figure({"slide_index": index})["findings"]
                    self.assertEqual([f["shape_name"] for f in findings if f["category"] == "connector_detached"], expected)
                BRIDGE.action_launch({"host_application": "wps", "file_path": state["path"], "visible": False})
                findings = BRIDGE.action_audit_figure({"slide_index": 2})["findings"]
                self.assertEqual([(f["shape_name"], f["endpoint"]) for f in findings
                                  if f["category"] == "connector_detached"], [("first-edge", "source")])

    def test_reused_deleted_id_and_batch_alignment_preserve_real_attachments(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory, path, environment = self.managed_session(temporary)
            with directory, path, environment:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                BRIDGE.action_add_line({"slide_index": 1, "name": "edge", "begin_x": 30, "begin_y": 30,
                                        "end_x": 160, "end_y": 120})
                shape = {"slide_index": 1, "shape": "rectangle", "width": 40, "height": 40}
                BRIDGE.action_add_shape(dict(shape, name="source", left=30, top=30))
                target = BRIDGE.action_add_shape(dict(shape, name="target", left=160, top=120))
                batch = BRIDGE.action_draw_batch({"operations": [
                    {"type": "update_shape", "slide_index": 1, "shape_name": "edge", "source_name": "source",
                     "source_site": 2, "target_name": "target", "target_site": 4},
                    {"type": "align_shapes", "slide_index": 1, "alignment": "top", "shape_names": ["source", "target"]},
                    {"type": "distribute_shapes", "slide_index": 1, "direction": "horizontal",
                     "relative_to": "slide", "shape_names": ["source", "target"]}]})
                self.assertIsNone(batch["failure"])
                _, _, prs = BRIDGE._load(False)
                edge, source, destination = list(prs.slides[0].shapes)
                _, positions = BRIDGE._connector_route(edge)
                self.assertEqual(positions, [BRIDGE._site_in_slide(source, 2), BRIDGE._site_in_slide(destination, 4)])
                BRIDGE.action_delete_shape({"slide_index": 1, "shape_name": "target", "confirm": True})
                replacement = BRIDGE.action_add_shape(dict(shape, name="unrelated", left=60, top=200))
                self.assertEqual(replacement["shape_id"], target["shape_id"])
                findings = BRIDGE.action_audit_figure({"slide_index": 1})["findings"]
                self.assertEqual([(f["shape_name"], f["endpoint"]) for f in findings
                                  if f["category"] == "connector_detached"], [("edge", "target")])

    def test_connector_inside_moved_group_keeps_external_end_on_target(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory, path, environment = self.managed_session(temporary)
            with directory, path, environment:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                for name, x, y in (("inside", 30, 40), ("outside", 180, 120)):
                    BRIDGE.action_add_shape({"slide_index": 1, "shape": "rectangle", "name": name,
                                             "left": x, "top": y, "width": 40, "height": 40})
                BRIDGE.action_add_connector({"slide_index": 1, "name": "route", "source_name": "inside",
                                             "source_site": 2, "target_name": "outside", "target_site": 4})
                BRIDGE.action_group_shapes({"slide_index": 1, "name": "module", "shape_names": ["inside", "route"]})
                BRIDGE.action_update_shape({"slide_index": 1, "shape_name": "module", "left": 90, "top": 145})
                _, _, prs = BRIDGE._load(False)
                shapes = {s.name: s for s in BRIDGE._nested_shapes(prs.slides[0].shapes)}
                route = shapes["route"]
                _, points = BRIDGE._connector_route(route)
                page_points = [BRIDGE._group_space(p, route._element) for p in points]
                expected = [BRIDGE._site_in_slide(shapes["inside"], 2), BRIDGE._site_in_slide(shapes["outside"], 4)]
                for actual, wanted in zip(page_points, expected):
                    for x, y in zip(actual, wanted):
                        self.assertAlmostEqual(x, y, delta=1)

    def test_steervte_import_rebind_and_move_preserve_custom_bend_and_opposite_binding(self):
        def findings():
            return {(f["shape_name"], f["endpoint"]) for f in BRIDGE.action_audit_figure(
                {"slide_index": 2, "max_findings": 200})["findings"] if f["category"] in ("connector_detached", "connector_unbound_endpoint")}

        def objects():
            _, _, prs = BRIDGE._load(False)
            return {s.name: s for s in BRIDGE._nested_shapes(prs.slides[1].shapes)}

        def reference(connector, tag):
            ref = connector._element.nvCxnSpPr.cNvCxnSpPr.find(BRIDGE.qn(tag))
            return dict(ref.attrib) if ref is not None else None

        with tempfile.TemporaryDirectory() as temporary:
            directory, path, environment = self.managed_session(temporary)
            with directory, path, environment:
                sample = BRIDGE.Presentation(ROOT / "examples" / "paper-figures" / "paper-figures-editable.pptx")
                missing = {"truth-crop-rgb": "a:stCxn", "video-frame-condition": "a:stCxn",
                           "vae-decode-out": "a:endCxn"}
                for shape in sample.slides[1].shapes:
                    if shape.name in missing:
                        props = shape._element.nvCxnSpPr.cNvCxnSpPr
                        ref = props.find(BRIDGE.qn(missing[shape.name]))
                        if ref is not None:
                            props.remove(ref)
                source = Path(temporary) / "steervte.pptx"
                sample.save(source)
                BRIDGE.action_launch({"file_path": str(source), "host_application": "wps", "visible": False})
                self.assertNotEqual(Path(BRIDGE._state()["path"]).resolve(), source.resolve())
                self.assertEqual(findings(), {("truth-crop-rgb", "source"), ("video-frame-condition", "source"),
                                              ("vae-decode-out", "target")})
                shapes = objects()
                edge = shapes["video-frame-condition"]
                _, original = BRIDGE._connector_route(edge)
                self.assertGreater(len(original), 2)
                old_target = reference(edge, "a:endCxn")
                old_line = edge._element.spPr.ln.xml
                new_start = BRIDGE._site_in_slide(shapes["video-frame"], 1)
                BRIDGE.action_update_shape({"slide_index": 2, "shape_name": edge.name,
                                            "source_name": "video-frame", "source_site": 1})
                edge = objects()[edge.name]
                self.assertEqual(reference(edge, "a:stCxn")["id"], str(shapes["video-frame"].shape_id))
                self.assertEqual(reference(edge, "a:endCxn"), old_target)
                self.assertEqual(edge._element.spPr.ln.xml, old_line)
                _, repaired = BRIDGE._connector_route(edge)
                for actual, expected in zip(repaired, [new_start, *original[1:]]):
                    for x, y in zip(actual, expected):
                        self.assertAlmostEqual(x, y, delta=1)
                BRIDGE.action_update_shape({"slide_index": 2, "shape_name": "video-frame",
                                            "left": shapes["video-frame"].left.pt + 15})
                edge = objects()[edge.name]
                _, moved = BRIDGE._connector_route(edge)
                for actual, expected in zip(moved, [(new_start[0] + BRIDGE._pt(15), new_start[1]), *original[1:]]):
                    for x, y in zip(actual, expected):
                        self.assertAlmostEqual(x, y, delta=1)
                self.assertEqual(reference(edge, "a:endCxn"), old_target)
                self.assertEqual(edge._element.spPr.ln.xml, old_line)
                self.assertEqual(findings(), {("truth-crop-rgb", "source"), ("vae-decode-out", "target")})
                batch = BRIDGE.action_draw_batch({"operations": [
                    {"type": "update_shape", "slide_index": 2, "shape_name": "truth-crop-rgb", "source_name": "truth-frame"},
                    {"type": "update_shape", "slide_index": 2, "shape_name": "vae-decode-out", "target_name": "out-frame"}]})
                self.assertIsNone(batch["failure"])
                self.assertEqual(findings(), set())

    def test_resized_group_ungroups_without_jumping_back(self):
        with tempfile.TemporaryDirectory() as temporary:
            state_dir_patch, state_path_patch, environment_patch = self.managed_session(temporary)
            with state_dir_patch, state_path_patch, environment_patch:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                BRIDGE.action_add_shape({"slide_index": 1, "name": "first", "shape": "rectangle", "left": 100, "top": 100, "width": 50, "height": 40})
                BRIDGE.action_add_shape({"slide_index": 1, "name": "second", "shape": "rectangle", "left": 200, "top": 160, "width": 70, "height": 30})
                BRIDGE.action_group_shapes({"slide_index": 1, "shape_names": ["first", "second"], "name": "scaled-group"})
                BRIDGE.action_update_shape({"slide_index": 1, "shape_name": "scaled-group", "left": 300, "top": 250, "width": 340, "height": 180})
                BRIDGE.action_ungroup_shape({"slide_index": 1, "shape_name": "scaled-group"})
                shapes = {item["shape_name"]: item for item in BRIDGE.action_inspect({})["slides"][0]["shapes"]}
                self.assertAlmostEqual(shapes["first"]["left"], 300, places=2)
                self.assertAlmostEqual(shapes["first"]["top"], 250, places=2)
                self.assertAlmostEqual(shapes["first"]["width"], 100, places=2)
                self.assertAlmostEqual(shapes["second"]["left"], 500, places=2)
                self.assertAlmostEqual(shapes["second"]["top"], 370, places=2)

    def test_duplicate_group_remaps_every_nested_shape_id(self):
        with tempfile.TemporaryDirectory() as temporary:
            state_dir_patch, state_path_patch, environment_patch = self.managed_session(temporary)
            with state_dir_patch, state_path_patch, environment_patch:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                BRIDGE.action_add_shape({"slide_index": 1, "name": "member-a", "shape": "rectangle", "left": 20, "top": 20, "width": 50, "height": 30})
                BRIDGE.action_add_shape({"slide_index": 1, "name": "member-b", "shape": "rectangle", "left": 90, "top": 20, "width": 50, "height": 30})
                BRIDGE.action_group_shapes({"slide_index": 1, "shape_names": ["member-a", "member-b"], "name": "motif"})
                BRIDGE.action_duplicate_shape({"slide_index": 1, "shape_name": "motif", "new_name": "motif-copy", "left": 200})
                _, _, presentation = BRIDGE._load(False)
                identifiers = [int(item.get("id")) for item in presentation.slides[0]._element.xpath(".//p:cNvPr")]
                self.assertEqual(len(identifiers), len(set(identifiers)))
                duplicate = next(shape for shape in presentation.slides[0].shapes if shape.name == "motif-copy")
                self.assertEqual([member.name for member in duplicate.shapes], ["motif-copy__member-a", "motif-copy__member-b"])

    def test_duplicate_chart_is_rejected_instead_of_sharing_embedded_data(self):
        with tempfile.TemporaryDirectory() as temporary:
            state_dir_patch, state_path_patch, environment_patch = self.managed_session(temporary)
            with state_dir_patch, state_path_patch, environment_patch:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                BRIDGE.action_add_chart({
                    "slide_index": 1,
                    "name": "source-chart",
                    "chart_type": "line",
                    "categories": ["A", "B"],
                    "series": [{"name": "signal", "values": [1, 2]}],
                    "left": 20,
                    "top": 20,
                    "width": 250,
                    "height": 160,
                })
                with self.assertRaisesRegex(ValueError, "share one embedded data part"):
                    BRIDGE.action_duplicate_shape({"slide_index": 1, "shape_name": "source-chart", "new_name": "unsafe-chart-copy"})

    def test_atomic_picture_crop_alt_text_and_aspect_lock_are_serialized(self):
        with tempfile.TemporaryDirectory() as temporary:
            image_path = Path(temporary) / "microscopy.png"
            Image.new("RGB", (100, 50), "white").save(image_path)
            state_dir_patch, state_path_patch, environment_patch = self.managed_session(temporary)
            with state_dir_patch, state_path_patch, environment_patch:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                BRIDGE.action_add_image({
                    "slide_index": 1,
                    "name": "atomic-microscopy",
                    "image_path": str(image_path),
                    "left": 20,
                    "top": 20,
                    "width": 200,
                    "height": 100,
                    "raster_reason": "Microscopy texture cannot be reconstructed natively.",
                    "source_is_tightly_cropped": False,
                    "atomic_raster_unit": True,
                    "contains_reconstructable_content": False,
                    "decomposition_note": "Labels and frame were rebuilt as separate native objects.",
                    "crop_left_points": 20,
                    "lock_aspect_ratio": False,
                    "alt_text": "Atomic microscopy field",
                })
                _, _, presentation = BRIDGE._load()
                picture = next(shape for shape in presentation.slides[0].shapes if shape.name == "atomic-microscopy")
                self.assertAlmostEqual(picture.crop_left, 0.1, places=4)
                self.assertEqual(picture._element.nvPicPr.cNvPr.get("descr"), "Atomic microscopy field")
                locks = picture._element.nvPicPr.find("p:cNvPicPr", picture._element.nsmap).find("a:picLocks", picture._element.nsmap)
                self.assertEqual(locks.get("noChangeAspect"), "0")

    def test_audit_detects_a_straight_route_through_an_object(self):
        with tempfile.TemporaryDirectory() as temporary:
            state_dir_patch, state_path_patch, environment_patch = self.managed_session(temporary)
            with state_dir_patch, state_path_patch, environment_patch:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                BRIDGE.action_add_shape({"slide_index": 1, "name": "obstacle", "shape": "rectangle", "left": 100, "top": 100, "width": 80, "height": 50})
                BRIDGE.action_add_line({"slide_index": 1, "name": "bad-route", "begin_x": 50, "begin_y": 125, "end_x": 230, "end_y": 125, "end_arrow": "triangle"})
                audit = BRIDGE.action_audit_figure({"slide_index": 1})
                self.assertIn("connector_path_through_object", {item["category"] for item in audit["findings"]})

    def test_scatter_chart_and_chart_length_validation(self):
        with tempfile.TemporaryDirectory() as temporary:
            state_dir_patch, state_path_patch, environment_patch = self.managed_session(temporary)
            with state_dir_patch, state_path_patch, environment_patch:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                chart = BRIDGE.action_add_chart({
                    "slide_index": 1,
                    "name": "native-scatter",
                    "chart_type": "xlScatter",
                    "categories": [0, 1, 2],
                    "series": [{"name": "signal", "values": [1, 3, 2]}],
                    "left": 20,
                    "top": 20,
                    "width": 300,
                    "height": 180,
                    "category_axis_title": "Time",
                    "value_axis_title": "Signal",
                })
                self.assertEqual(chart["series_count"], 1)
                _, _, presentation = BRIDGE._load(False)
                native_chart = next(shape.chart for shape in presentation.slides[0].shapes if shape.name == "native-scatter")
                self.assertEqual(native_chart.category_axis.axis_title.text_frame.text, "Time")
                self.assertEqual(native_chart.value_axis.axis_title.text_frame.text, "Signal")
                with self.assertRaisesRegex(ValueError, "values for 3 categories"):
                    BRIDGE.action_add_chart({
                        "slide_index": 1,
                        "chart_type": "line",
                        "categories": ["A", "B", "C"],
                        "series": [{"name": "bad", "values": [1, 2]}],
                        "left": 20,
                        "top": 220,
                        "width": 300,
                        "height": 180,
                    })
                with self.assertRaisesRegex(ValueError, "does not expose category axis"):
                    BRIDGE.action_add_chart({
                        "slide_index": 1,
                        "name": "pie-with-invalid-axis",
                        "chart_type": "pie",
                        "categories": ["A", "B"],
                        "series": [{"name": "share", "values": [1, 2]}],
                        "left": 340,
                        "top": 20,
                        "width": 250,
                        "height": 180,
                        "category_axis_title": "Unsupported",
                    })

    def test_preview_dimensions_preserve_slide_aspect_ratio(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "four-three.pptx"
            BRIDGE._new_presentation(path)
            requested_width, requested_height, width, height, preserved = BRIDGE._render_dimensions(
                path,
                {"slide_index": 1, "width": 1920, "height": 1080},
            )
            self.assertEqual((requested_width, requested_height), (1920, 1080))
            self.assertEqual((width, height), (1440, 1080))
            self.assertTrue(preserved)
            _, _, width_only, height_only, _ = BRIDGE._render_dimensions(path, {"slide_index": 1, "width": 2000})
            self.assertEqual((width_only, height_only), (2000, 1500))

    def test_save_requires_output_extension_to_match_format(self):
        with tempfile.TemporaryDirectory() as temporary:
            state_dir_patch, state_path_patch, environment_patch = self.managed_session(temporary)
            with state_dir_patch, state_path_patch, environment_patch:
                BRIDGE.action_new_presentation({"host_application": "wps"})
                with self.assertRaisesRegex(ValueError, "requires an \\.pptx"):
                    BRIDGE.action_save({"output_path": str(Path(temporary) / "misnamed.pdf"), "format": "pptx"})
                with self.assertRaisesRegex(ValueError, "requires an \\.pdf"):
                    BRIDGE.action_save({"output_path": str(Path(temporary) / "misnamed.pptx"), "format": "pdf"})
                with self.assertRaisesRegex(ValueError, "PDF export requires"):
                    BRIDGE.action_save({"format": "pdf"})


if __name__ == "__main__":
    unittest.main(verbosity=2)
