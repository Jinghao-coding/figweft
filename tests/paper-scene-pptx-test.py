"""Exercise the same single-figure scene and JSON bridge as paper architecture."""
import base64
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
import unittest
from xml.etree import ElementTree as ET

from PIL import Image
from pptx import Presentation
from pptx.oxml.ns import qn

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts/paper-scene-pptx.py"
SAMPLE = """
import { scene, svg } from './scripts/paper-graphics/scene.mjs';
const s = scene('Memory hierarchy', 'Queue and cache');
s.width = 640; s.height = 320;
s.group('objects', 'Test object', 'p2');
s.rect(40, 115, 180, 90, '#145780', 'none', 0, 7);
s.circle(500,160,80,'#978550');
s.line([[220,160],[320,160],[420,160]],'#113355',4,'both','10 5');
s.polygon([[460,160],[510,140],[515,190]],'#AABBCC');
s.text(320, 45, process.argv[1], 25, '#19354D', true);
console.log(JSON.stringify({...s, svg:svg(s)}));
"""


def render(label):
    data = subprocess.check_output(["node", "--input-type=module", "-e", SAMPLE, label], cwd=ROOT)
    result = subprocess.run([sys.executable, SCRIPT, "-"], input=data, capture_output=True, timeout=30)
    if result.returncode:
        raise RuntimeError(result.stderr.decode())
    binary = base64.b64decode(json.loads(result.stdout)["pptx"])
    return Presentation(BytesIO(binary))


class SceneExport(unittest.TestCase):
    def get_picture(self, deck):
        self.assertEqual(len(deck.slides), 1)
        slide = deck.slides[0]
        self.assertEqual(len(slide.shapes), 1)
        picture = slide.shapes[0]
        self.assertEqual((picture.width, picture.height), (deck.slide_width, deck.slide_height))
        self.assertEqual(picture.width, 2 * picture.height)
        self.assertEqual(picture._element.nvPicPr.cNvPr.get("descr"), "Queue and cache")
        ref = picture._element.find(".//{http://schemas.microsoft.com/office/drawing/2016/SVG/main}svgBlip")
        part = slide.part.related_part(ref.get(qn("r:embed")))
        self.assertEqual(part.content_type, "image/svg+xml")
        return ET.fromstring(part.blob), Image.open(BytesIO(picture.image.blob))

    def test_svg_relationship_preview_and_direction(self):
        svg, image = self.get_picture(render("Queue & cache"))
        self.assertEqual(svg.find(".//{*}text").text, "Queue & cache")
        self.assertEqual(svg.find(".//{*}g").get("data-evidence"), "p2")
        tips = [s for s in svg.findall(".//{*}polygon") if s.get("fill") == "#113355"]
        self.assertEqual(len(tips), 2)
        offsets = []
        for tip in tips:
            x, left, right = (float(p.split(",")[0]) for p in tip.get("points").split())
            offsets.append(x - (left + right) / 2)
        self.assertLess(min(offsets), 0)
        self.assertGreater(max(offsets), 0)
        self.assertEqual(image.format, "PNG")
        self.assertEqual(image.width, 2 * image.height)
        scale = image.width // 640
        self.assertEqual(image.getpixel((100 * scale, 150 * scale)), (20, 87, 128))
        self.assertEqual(image.getpixel((500 * scale, 160 * scale)), (170, 187, 204))
        self.assertLess(image.crop((0, 0, image.width, 70 * scale)).convert("L").getextrema()[0], 100)

    def test_chinese_copy_needs_no_viewer_font(self):
        try:
            svg, image = self.get_picture(render("调度器 GPU"))
        except RuntimeError as error:
            if "Install Noto Sans CJK" in str(error):
                self.skipTest("CJK font unavailable on this runner")
            raise
        path = svg.find(".//{*}g/{*}path")
        self.assertEqual(path.find("{*}title").text, "调度器 GPU")
        self.assertTrue(path.get("d"))
        self.assertLess(image.crop((0, 0, image.width, image.height // 4)).convert("L").getextrema()[0], 100)

    def test_empty_scene_reports_error_instead_of_blank_deck(self):
        scene = {"width": 600, "height": 400, "title": "Empty", "groups": [], "svg": "<svg/>"}
        result = subprocess.run([sys.executable, SCRIPT, "-"], input=json.dumps(scene).encode(),
                                capture_output=True, timeout=30)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"empty slide", result.stderr)
        self.assertEqual(result.stdout, b"")


if __name__ == "__main__":
    unittest.main()
