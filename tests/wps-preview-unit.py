"""Check slide isolation, preview ownership, and WPS capture failure handling."""

from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from pptx import Presentation

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import wps_preview


class PreviewTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.deck = ROOT / "examples/paper-figures/paper-figures-editable.pptx"

    def test_only_requested_slide_is_visible_and_native_parts_are_preserved(self):
        snapshot = self.root / "selected.pptx"
        wps_preview._single_slide_copy(self.deck, snapshot, 2)
        source = Presentation(self.deck)
        selected = Presentation(snapshot)
        self.assertEqual(len(selected.slides), 1)
        self.assertEqual(selected.slides[0].slide_id, source.slides[1].slide_id)
        with ZipFile(self.deck) as original, ZipFile(snapshot) as copied:
            self.assertEqual(copied.namelist(), original.namelist())
            for member in original.namelist():
                if member != "ppt/presentation.xml":
                    self.assertEqual(copied.read(member), original.read(member), member)
        with self.assertRaises(ValueError):
            wps_preview._single_slide_copy(self.deck, self.root / "absent.pptx", 999)

    def test_only_registered_snapshot_can_close(self):
        with patch.object(wps_preview.sys, "platform", "darwin"), patch.object(wps_preview, "_mac_close") as close:
            opened = wps_preview.open_preview(self.root, self.deck, open_in_wps=lambda path: {"open_dispatched": True})
            with self.assertRaises(ValueError):
                wps_preview.close_preview(self.root, str(self.deck))
            with self.assertRaises(ValueError):
                wps_preview.close_preview(self.root, "4" * 32)
            close.assert_not_called()
            result = wps_preview.close_preview(self.root, opened["preview_id"])
            close.assert_called_once_with(Path(opened["preview_path"]))
            self.assertTrue(result["close_verified"])
            self.assertEqual(Path(opened["preview_path"]).read_bytes(), self.deck.read_bytes())

    def test_failed_capture_closes_its_preview_and_preserves_existing_image(self):
        output = self.root / "keep.png"
        output.write_bytes(b"previous export")
        with patch.object(wps_preview.sys, "platform", "darwin"), \
                patch.object(wps_preview, "_mac_capture", side_effect=RuntimeError("capture failed")), \
                patch.object(wps_preview, "_mac_close") as close:
            with self.assertRaisesRegex(RuntimeError, "capture failed"):
                wps_preview.verify_slide(self.root, self.deck, 2, output, open_in_wps=None, overwrite=True)
            close.assert_called_once()
            self.assertNotEqual(close.call_args.args[0], self.deck)
            self.assertEqual(output.read_bytes(), b"previous export")


if __name__ == "__main__":
    unittest.main()
