"""Reference image and copy-only correction tests. Add --render to exercise desktop renderers."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from zipfile import ZipFile

from PIL import Image, ImageDraw
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Pt

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from reference_compare import evaluate

SPEC = importlib.util.spec_from_file_location("ppt_reference", ROOT / "scripts/powerpoint-mac-bridge.py")
bridge = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(bridge)
RENDER = "--render" in sys.argv


def box(x, y, width, height):
    return dict(x=x, y=y, width=width, height=height)


class Scratch(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.work = Path(work.name)

    def call(self, command, *, error=False, **args):
        env = dict(os.environ, FIGWEFT_PYTHON=sys.executable, FIGWEFT_ALLOWED_ROOT=str(self.work),
                   FIGWEFT_STATE_DIR=str(self.work / "session"))
        result = subprocess.run(["node", "scripts/figweft.mjs", "file", command, "--json", json.dumps(args, default=str)],
                                env=env, cwd=ROOT, text=True, capture_output=True, timeout=180)
        self.assertEqual(result.returncode, int(error), result.stderr or result.stdout)
        return json.loads(result.stderr)["error"] if error else json.loads(result.stdout)["result"]

    def deck(self):
        source = self.work / "source.pptx"
        prs = Presentation()
        prs.slides.add_slide(prs.slide_layouts[6])
        slide = prs.slides.add_slide(prs.slide_layouts[6])
        shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Pt(100), Pt(100), Pt(90), Pt(50))
        shape.name = "Worker"
        shape.fill.solid()
        shape.fill.fore_color.rgb = RGBColor.from_string("ABCDEF")
        prs.save(source)
        return source


class ReferenceTests(Scratch):
    def setUp(self):
        super().setUp()
        self.reference = self.work / "original.png"
        self.actual = self.work / "actual.png"
        self.candidate = self.work / "candidate.png"
        for path, x, color, stroke in ((self.reference, 42, "#4273BF", 6),
                                       (self.actual, 58, "#92446F", 2),
                                       (self.candidate, 42, "#92446F", 2)):
            image = Image.new("RGB", (340, 200), "white")
            draw = ImageDraw.Draw(image)
            draw.rectangle([x, 50, x + 60, 100], fill=color)
            draw.line([(186, 145), (290, 145)], "black", stroke)
            image.save(path)
        self.args = dict(reference_path=self.reference, input_path=self.actual)
        self.region = box(20, 20, 115, 100)

    def test_metrics_overlay_and_untouched_sources(self):
        output = self.work / "map.png"
        report = self.call("compare-reference", **self.args, output_path=output,
                           regions=[dict(name="Worker", **self.region), box(150, 0, 100, 40)])
        self.assertEqual(report["hotspot_count"], 2)
        self.assertEqual(report["changed_pixels"], 77 * 51 + 105 * 4)
        self.assertEqual(report["regions"][0]["changed_box"], box(42, 50, 77, 51))
        self.assertEqual(report["regions"][1]["changed_pixels"], 0)
        with Image.open(output) as image:
            self.assertEqual(image.getpixel((42, 50)), (216, 27, 73))
        self.assertIn("exists", self.call("compare-reference", **self.args, output_path=self.reference, error=True))
        self.assertIn("outside", self.call("compare-reference", input_path=self.actual, reference_path=ROOT / "README.md", error=True))
        self.assertEqual(evaluate(dict(self.args, input_path=self.reference))["hotspots"], [])

    def test_crop_scale_and_absolute_coordinates(self):
        small = self.work / "half.png"
        with Image.open(self.reference) as original:
            original.resize((170, 100)).save(small)
        args = dict(self.args, reference_path=small)
        with self.assertRaisesRegex(ValueError, "differ"):
            evaluate(args)
        self.assertEqual(evaluate(dict(args, fit_reference=True))["pixels"], 340 * 200)
        with self.assertRaisesRegex(ValueError, "Aspect ratios"):
            evaluate(dict(args, fit_reference=True, render_box=box(20, 20, 95, 80)))
        cropped = evaluate(dict(self.args, reference_box=self.region, render_box=self.region))
        self.assertEqual(cropped["changed_box"], box(42, 50, 77, 51))
        with self.assertRaisesRegex(ValueError, "bounds"):
            evaluate(dict(self.args, regions=[box(0, 0, 999, 1)]))

    def test_threshold_and_alpha(self):
        overlay = self.work / "alpha.png"
        image = Image.new("RGBA", (340, 200), (0, 0, 0, 0))
        image.putpixel((0, 0), (243, 255, 255, 255))
        image.save(overlay)
        Image.new("RGB", image.size, "white").save(self.actual)
        args = dict(self.args, reference_path=overlay)
        self.assertEqual(evaluate(args)["changed_pixels"], 0)
        self.assertEqual(evaluate(dict(args, threshold=11))["changed_pixels"], 1)

    def test_inference_and_refusal(self):
        args = dict(self.args, region=self.region, mode="position")
        self.assertEqual(evaluate(args)["proposal"]["dx_px"], -16)
        self.assertEqual(evaluate(dict(args, mode="fill_color"))["proposal"]["color"], "#4273BF")
        with self.assertRaisesRegex(ValueError, "max_shift_px"):
            evaluate(dict(args, max_shift_px=10))
        with self.assertRaisesRegex(ValueError, "clear background"):
            evaluate(dict(args, region=box(45, 30, 90, 100)))
        stroke = dict(self.args, mode="line_width", region=box(160, 120, 150, 50),
                      start=dict(x=190, y=145), end=dict(x=282, y=145))
        self.assertEqual(evaluate(stroke)["proposal"]["width_px"], 6)
        self.assertEqual(evaluate(dict(stroke, candidate_path=self.actual))["reason"], "shaft_not_improved")
        self.assertEqual(evaluate(dict(args, input_path=self.reference))["reason"], "already_within_threshold")
        for path, reason in [(self.reference, "changed_outside_region"), (self.actual, "no_improvement"),
                             (self.candidate, "improved")]:
            report = evaluate(dict(args, candidate_path=path))
            self.assertEqual(report["reason"], reason)
            self.assertEqual(report["accepted"], reason == "improved")

    def test_single_slide_mutation_without_a_working_session(self):
        source, candidate = self.deck(), self.work / "candidate.pptx"
        args = dict(input_path=source, candidate_path=candidate, slide_index=2, width=1440,
                    shape_name="Worker", proposal=dict(mode="position", dx_px=12, dy_px=-4))
        with mock.patch.object(bridge, "_export_slide_image", return_value={"renderer": "mock"}):
            report = bridge._render_reference_copy(args)
        self.assertEqual(report["patch"]["after"], {"left": 106, "top": 98})
        with ZipFile(source) as a, ZipFile(candidate) as b:
            self.assertEqual(a.namelist(), b.namelist())
            self.assertEqual([n for n in a.namelist() if a.read(n) != b.read(n)], ["ppt/slides/slide2.xml"])


@unittest.skipUnless(RENDER, "pass --render for draw.io Desktop, LibreOffice and Poppler")
class RendererTests(Scratch):
    def test_pptx_position_and_color(self):
        source = self.deck()
        image = self.work / "reference.png"
        bridge._export_slide_image(source, dict(output_path=image, slide_index=2, width=1440))
        changed = self.work / "shifted.pptx"
        prs = Presentation(source)
        unit = prs.slides[1].shapes[0]
        unit.left += Pt(10)
        unit.fill.fore_color.rgb = RGBColor.from_string("70D089")
        prs.save(changed)
        for mode in ("position", "fill_color"):
            output = self.work / (mode + ".pptx")
            result = self.call("correct-local", reference_path=image, input_path=changed, slide_index=2, width=1440,
                               shape_name="Worker", output_path=output, mode=mode, region=box(175, 175, 250, 160))
            self.assertTrue(result["accepted"], result)
            self.assertEqual(result["outside_changed_pixels"], 0)
            changed = output
        self.assertFalse((self.work / "session").exists())
        self.assertEqual(result["after"]["changed_pixels"], 0)

    def test_paper_connector_and_rejected_copy(self):
        source = ROOT / "examples/paper-figures/paper-figures-editable.pptx"
        image = self.work / "reference.png"
        bridge._export_slide_image(source, dict(output_path=image, slide_index=5, width=1440))
        prs = Presentation(source)
        line = next(s for s in prs.slides[4].shapes if s.name == "dispatch-cross-a")
        line.line.width = Pt(3.5)
        changed = self.work / "wide.pptx"
        prs.save(changed)
        before = changed.read_bytes()
        args = dict(reference_path=image, input_path=changed, slide_index=5, width=1440,
                    shape_name=line.name, mode="line_width", start=dict(x=1038, y=224), end=dict(x=1056, y=235), radius=9)
        output = self.work / "corrected.pptx"
        denied = self.call("correct-local", **args, output_path=output, region=box(1010, 196, 70, 64))
        self.assertEqual(denied["reason"], "changed_outside_region")
        self.assertFalse(output.exists())
        result = self.call("correct-local", **args, output_path=output, region=box(1010, 196, 143, 107))
        self.assertTrue(result["accepted"], result)
        self.assertEqual(result["outside_changed_pixels"], 0)
        self.assertEqual(changed.read_bytes(), before)
        self.assertTrue(output.exists())

    def test_drawio_second_page_and_local_edits(self):
        source = self.work / "diagram.drawio"
        doc = (ROOT / "tests/fixtures/reference.xml").read_text()
        source.write_text(doc)
        image = self.work / "reference.png"
        self.call("export", input_path=source, format="png", scale=1, output_path=image)
        first_page = doc.split("<mxfile compressed=\"false\">")[1].split("</mxfile>")[0]
        second_page = first_page.replace('id="diagram"', 'id="second"')
        source.write_text(doc.replace("</mxfile>", second_page + "</mxfile>"))
        changed = self.work / "changes.drawio"
        patches = [dict(id="unit", x=91, y=47), dict(id="store", style_updates=dict(fillColor="#a1d48a")),
                   dict(id="route", style_updates=dict(strokeWidth=2))]
        self.call("update-cells", input_path=source, output_path=changed,
                  patches=[dict(item, page_id="second") for item in patches])
        for mode, cell, region, extra in [
            ("position", "unit", box(40, 30, 200, 110), {}),
            ("fill_color", "store", box(260, 30, 160, 110), {}),
            ("line_width", "route", box(100, 150, 290, 80), dict(start=dict(x=155, y=187), end=dict(x=265, y=187))),
        ]:
            output = self.work / (mode + ".drawio")
            report = self.call("correct-local", mode=mode, input_path=changed, reference_path=image, page_id="second",
                               cell_id=cell, output_path=output, region=region, **extra)
            self.assertTrue(report["accepted"], report)
            self.assertEqual(report["outside_changed_pixels"], 0)
            self.assertIn(first_page, output.read_text())
            changed = output
        report = self.call("compare-reference", input_path=changed, reference_path=image, page_id="second")
        self.assertEqual(report["changed_pixels"], 0)


if __name__ == "__main__":
    if RENDER:
        sys.argv.remove("--render")
    unittest.main()
