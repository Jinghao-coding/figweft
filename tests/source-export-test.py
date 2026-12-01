"""Round-trip saved documents through the public CLI and the emitted Python source."""
import base64
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from urllib.parse import quote
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import zlib

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches

ROOT = Path(__file__).resolve().parents[1]


class SourceExportTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)

    def call(self, group, tool, args):
        env = dict(os.environ, FIGWEFT_PYTHON=sys.executable, FIGWEFT_ALLOWED_ROOT=str(self.work),
                   FIGWEFT_STATE_DIR=str(self.work / "session"), FIGWEFT_POWERPOINT_SYNC="0",
                   FIGWEFT_PPT_BACKEND="ooxml")
        result = subprocess.run(["node", str(ROOT / "scripts/figweft.mjs"), group, tool,
                                 "--json", json.dumps(args)], capture_output=True, text=True, env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)["result"]

    def rebuild(self, group, original):
        code = self.work / (original.stem + ".py")
        report = self.call(group, "export-python", {"input_path": str(original), "output_path": str(code)})
        self.assertGreaterEqual(report["objects"], 2)
        source = code.read_text(encoding="utf-8")
        self.assertIn("obj_", source)
        self.assertIn("图表 A", source)
        code.write_text(source.replace("图表 A", "Edited B"), encoding="utf-8")
        out = self.work / ("new" + original.suffix)
        subprocess.run([sys.executable, str(code), str(out)], check=True)
        self.assertNotEqual(subprocess.run([sys.executable, str(code), str(out)], capture_output=True).returncode, 0)
        return out

    def test_compressed_multipage_drawio(self):
        model = '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="A" value="图表 A" vertex="1" parent="1"><mxGeometry x="10" y="20" width="50" height="30" as="geometry"/></mxCell><mxCell id="B" vertex="1" parent="1"/><mxCell id="edge" edge="1" parent="1" source="A" target="B"/></root></mxGraphModel>'
        compressor = zlib.compressobj(wbits=-15)
        packed = base64.b64encode(compressor.compress(quote(model, safe="").encode()) + compressor.flush()).decode()
        original = self.work / "多页.drawio"
        original.write_text(f'<mxfile><diagram id="one" name="一">{packed}</diagram><diagram id="two" name="二">{model}</diagram></mxfile>', encoding="utf-8")
        result = ET.parse(self.rebuild("file", original))
        self.assertEqual([p.get("name") for p in result.findall("diagram")], ["一", "二"])
        for page in result.findall("diagram"):
            self.assertEqual(page.find(".//mxCell[@id='A']").get("value"), "Edited B")
            edge = page.find(".//mxCell[@id='edge']")
            self.assertEqual((edge.get("source"), edge.get("target")), ("A", "B"))

    def test_native_pptx(self):
        ppt = Presentation()
        slide = ppt.slides.add_slide(ppt.slide_layouts[6])
        box = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(1), Inches(1), Inches(2), Inches(1))
        box.text = "图表 A"
        group = slide.shapes.add_group_shape()
        group.shapes.add_shape(MSO_SHAPE.OVAL, Inches(2), Inches(2), Inches(1), Inches(1))
        data = CategoryChartData()
        data.categories = ["A", "B"]
        data.add_series("Trials", (3, 5))
        slide.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, 1, 1, Inches(2), Inches(2), data)
        slide.shapes.add_table(1, 1, 0, 0, Inches(2), Inches(1)).table.cell(0, 0).text = "Table"
        slide.shapes.add_picture(str(ROOT / "officejs/assets/icon-32.png"), 0, 0)
        original = self.work / "objects.pptx"
        ppt.save(original)
        out = self.rebuild("ppt", original)
        shapes = Presentation(out).slides[0].shapes
        self.assertEqual(len(shapes), 5)
        self.assertEqual(shapes[0].text, "Edited B")
        self.assertEqual(len(shapes[1].shapes), 1)
        self.assertEqual(shapes[2].chart.series[0].values, (3.0, 5.0))
        self.assertEqual(shapes[3].table.cell(0, 0).text, "Table")
        self.assertEqual(shapes[4].image.blob, (ROOT / "officejs/assets/icon-32.png").read_bytes())
        with ZipFile(original) as a, ZipFile(out) as b:
            self.assertEqual(set(a.namelist()), set(b.namelist()))
            for key in a.namelist():
                if key.endswith((".rels", ".xlsx")):
                    self.assertEqual(a.read(key), b.read(key))

    def test_panel_and_editable_title(self):
        args = {"host_application": "wps"}
        self.call("ppt", "new-presentation", args)
        img = self.work / "panel.png"
        img.write_bytes((ROOT / "officejs/assets/icon-32.png").read_bytes())
        self.call("ppt", "draw-sequence", dict(args, operations=[
            dict(type="add_image", image_role="figure_panel", slide_index=1, name="Panel", image_path=str(img), left=12, top=46, width=72, height=72),
            dict(type="add_textbox", slide_index=1, name="Title", text="图表 A", left=12, top=5, width=140, height=25),
        ]))
        out = self.work / "panel.pptx"
        self.call("ppt", "save", {"output_path": str(out)})
        shapes = Presentation(out).slides[0].shapes
        self.assertEqual(len(shapes), 2)
        self.assertEqual(shapes[0].image.blob, img.read_bytes())
        self.assertEqual(shapes[1].text, "图表 A")

        preview = self.call("ppt", "refresh", dict(args, preview_copy=True))
        snapshot = Path(preview["file_path"])
        working = Path(preview["working_path"])
        self.assertNotEqual(snapshot, working)
        self.assertEqual(snapshot.read_bytes(), out.read_bytes())
        self.call("ppt", "update-shape", {"slide_index": 1, "shape_name": "Title", "text": "修订 B"})
        self.assertEqual(Presentation(working).slides[0].shapes[1].text, "修订 B")
        self.assertEqual(snapshot.read_bytes(), out.read_bytes())


if __name__ == "__main__":
    unittest.main()
