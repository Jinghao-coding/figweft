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
from pptx.enum.text import PP_ALIGN
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parents[1]


class SourceExportTest(unittest.TestCase):
    def test_wps_paper_reconstructions_are_editable_inside_the_diagram(self):
        path = ROOT / "examples" / "paper-figures" / "paper-figures-editable.pptx"
        deck = Presentation(path)
        cases = [
            ("s-in-a", "dispatch-cross-a", 46, 0),
            ("block-2-label", "cross-2", 67, 5),
            ("cfg", "api-config", 8, 0),
            ("node-a-role-1", "app-bracket-stem", 18, 0),
            ("sorted-a-num-0", "dispatch-cross-a", 12, 1),
            ("block-2-label", "cross-2", 32, 1),
        ]
        self.assertEqual(len(deck.slides), len(cases))
        for i, (label, connector, line_count, photo_count) in enumerate(cases):
            with self.subTest(slide=i + 1):
                slide = deck.slides[i]._element
                self.assertTrue(slide.xpath(f'.//p:sp[p:nvSpPr/p:cNvPr[@name="{label}"]]//a:t'))
                self.assertTrue(slide.xpath(f'.//p:cxnSp/p:nvCxnSpPr/p:cNvPr[@name="{connector}"]'))
                self.assertEqual(len(slide.xpath('.//p:cxnSp')), line_count)
                pictures = slide.xpath('.//p:pic/p:nvPicPr/p:cNvPr')
                self.assertEqual(len(pictures), photo_count)
                if i >= 4:
                    self.assertEqual(pictures[0].get("name"), "Published detail")
                shape_ids = {el.get("id") for el in slide.xpath('.//p:cNvPr')}
                links = slide.xpath('.//a:stCxn | .//a:endCxn')
                self.assertTrue(links)
                self.assertTrue(all(end.get("id") in shape_ids for end in links))

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)

    def test_word_batch_preserves_runs_and_original_paragraph_addresses(self):
        from shutil import copyfile
        original = self.work / "review.docx"
        copyfile(ROOT / "examples/word/figure-review.docx", original)
        output = self.work / "reviewed.docx"
        def inspect(file):
            return self.call("word", "inspect", {"input_path": str(file), "include_styles": True})
        base = inspect(original)
        self.assertEqual(base["paragraphs"][10]["table_cell"], {"table": 1, "row": 2, "cell": 3})
        self.assertIn("Heading2", base["paragraph_styles"])
        edits = [
            {"paragraph": 4, "find": "the exchange arrows at", "replacement": "the token links at"},
            {"type": "insert_paragraph_after", "paragraph": 4, "text": "Inspect the size."},
            {"type": "insert_paragraph_after", "paragraph": 4, "text": "Inspect the direction."},
            {"paragraph": 11, "find": "Pending", "replacement": "Reviewed"},
            {"type": "set_paragraph_style", "paragraph": 18, "style": "Heading2"},
        ]
        args = {"input_path": str(original), "output_path": str(output), "edits": edits}
        self.assertEqual(self.call("word", "edit", args)["edits_applied"], len(edits))
        rows = inspect(output)["paragraphs"]
        self.assertEqual([p["text"] for p in rows[4:6]], ["Inspect the size.", "Inspect the direction."])
        self.assertEqual((rows[12]["text"], rows[12]["table_cell"]), ("Reviewed", base["paragraphs"][10]["table_cell"]))
        self.assertEqual(rows[19]["style"], "Heading2")
        self.assertEqual(inspect(original), base)
        w = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
        with ZipFile(original) as before, ZipFile(output) as after:
            self.assertEqual(set(before.namelist()), set(after.namelist()))
            self.assertEqual([n for n in before.namelist() if before.read(n) != after.read(n)], ["word/document.xml"])
            xml = ET.fromstring(after.read("word/document.xml"))
            para = xml.find(w+"body").findall(w+"p")[3]
            bold_text = [r.findtext(w+"t") for r in para.findall(w+"r") if r.find(w+"rPr/"+w+"b") is not None]
            self.assertEqual(bold_text, ["token links"])

    def test_word_fields_and_ambiguous_matches_fail_without_partial_output(self):
        original = self.work / "field.docx"
        with ZipFile(ROOT / "examples/word/figure-review.docx") as source, ZipFile(original, "w") as out:
            for item in source.infolist():
                data = source.read(item)
                if item.filename == "word/document.xml":
                    field = b'<w:p><w:r><w:t>ref ref </w:t></w:r><w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p>'
                    data = data.replace(b"<w:body>", b"<w:body>"+field)
                out.writestr(item, data)
        output = self.work / "copy.docx"
        def edit(edits):
            args = {"input_path": str(original), "output_path": str(output), "edits": edits}
            return subprocess.run(["node", str(ROOT/"scripts/figweft.mjs"), "word", "edit", "--json", json.dumps(args)],
                                  env=dict(os.environ, FIGWEFT_PYTHON=sys.executable), capture_output=True, text=True)
        ambiguous = {"paragraph": 1, "find": "ref", "replacement": "page"}
        self.assertNotEqual(edit([ambiguous]).returncode, 0)
        first = {**ambiguous, "occurrence": 1}
        failed = edit([first, {"paragraph": 1, "find": "1", "replacement": "2"}])
        self.assertIn("boundary", failed.stderr)
        self.assertFalse(output.exists())
        self.assertEqual(edit([first]).returncode, 0)
        data = output.read_bytes()
        self.assertNotEqual(edit([first]).returncode, 0)
        self.assertEqual(output.read_bytes(), data)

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

    def test_width_only_edit_preserves_dashes_and_arrows(self):
        from pptx.enum.shapes import MSO_CONNECTOR
        ppt = Presentation()
        slide = ppt.slides.add_slide(ppt.slide_layouts[6])
        line = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Pt(5), Pt(22), Pt(90), Pt(22))
        line.name = "Residual"
        group = slide.shapes.add_group_shape()
        inner = group.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Pt(5), Pt(40), Pt(90), Pt(40))
        inner.name = "Text bus"
        path = self.work / "reference.pptx"
        ppt.save(path)
        self.call("ppt", "launch", {"file_path": str(path), "visible": False})

        def inspect():
            return self.call("ppt", "inspect", {"include_line_styles": True})["slides"][0]["shapes"][0]["line_style"]

        self.assertEqual(inspect()["width_source"], "theme")
        target = {"slide_index": 1, "shape_name": "Residual"}
        self.call("ppt", "update-shape", {**target, "line_width": 1.75, "line_color": "#123456", "line_dash": "dash", "end_arrow": "open"})
        before = inspect()
        self.assertEqual((before["line_width"], before["unit"], before["line_color"], before["line_dash"], before["end_arrow"]),
                         (1.75, "pt", "#123456", "dash", "open"))
        self.call("ppt", "update-shape", {**target, "end_arrow_length": "large", "end_arrow_width": "small"})
        self.assertEqual(inspect(), {**before, "end_arrow_length": "large", "end_arrow_width": "small"})
        before = inspect()
        self.call("ppt", "update-shape", {**target, "line_width": 3})
        self.assertEqual(inspect(), {**before, "line_width": 3})
        self.call("ppt", "update-shape", {"slide_index": 1, "shape_name": "Text bus", "line_width": .75})
        shapes = self.call("ppt", "inspect", {"include_line_styles": True})["slides"][0]["shapes"]
        self.assertEqual(shapes[1]["children"][0]["line_style"]["line_width"], .75)
        self.assertEqual(shapes[0]["line_style"]["line_width"], 3)

    def test_raster_reference_stroke_in_pixels(self):
        from PIL import Image, ImageDraw
        file = self.work / "strokes.png"
        image = Image.new("RGB", (80, 48), "white")
        draw = ImageDraw.Draw(image)
        draw.line((5, 10, 74, 10), fill="black", width=4)
        for x in range(5, 70, 12):
            draw.line((x, 30, x + 6, 30), fill="#808080", width=2)
        image.save(file)

        def sample(y):
            return self.call("file", "measure-reference-stroke", {"input_path": str(file), "start": {"x": 7, "y": y},
                                                                   "end": {"x": 69, "y": y}, "radius": 5})

        self.assertAlmostEqual(sample(10)["width_px"], 4, delta=.15)
        gray = sample(30)
        self.assertEqual((gray["pattern"], gray["color_estimate"]), ("interrupted", "#808080"))
        self.assertAlmostEqual(gray["width_px"], 2, delta=.15)
        self.assertFalse(sample(40)["detected"])

    def test_update_text_preserves_template_formatting(self):
        original = self.work / "template.pptx"
        ppt = Presentation()
        slide = ppt.slides.add_slide(ppt.slide_layouts[6])
        box = slide.shapes.add_textbox(0, 0, Inches(4), Inches(1))
        box.name = "Title"
        table = slide.shapes.add_table(1, 1, 0, Inches(1), Inches(4), Inches(1))
        table.name = "Metrics"
        for frame in [box.text_frame, table.table.cell(0, 0).text_frame]:
            p = frame.paragraphs[0]
            p.alignment = PP_ALIGN.CENTER
            prefix = p.add_run()
            prefix.text = "Throughput "
            prefix.font.bold = True
            prefix.font.size = Pt(24)
            number = p.add_run()
            number.text = "12"
            number.font.italic = True
            suffix = p.add_run()
            suffix.text = " jobs"
            suffix.hyperlink.address = "https://example.org/jobs"
        ppt.save(original)
        self.call("ppt", "launch", {"file_path": str(original), "host_application": "wps", "visible": False})
        self.call("ppt", "draw-sequence", {"operations": [
            {"type": "update_shape", "slide_index": 1, "shape_name": "Title", "text": "Throughput 48 jobs"},
            {"type": "update_table_cell", "slide_index": 1, "shape_name": "Metrics", "row": 1, "column": 1, "text": "Throughput 48 jobs"},
        ]})
        out = self.work / "formatted.pptx"
        self.call("ppt", "save", {"output_path": str(out)})
        shapes = Presentation(out).slides[0].shapes
        for frame in [shapes[0].text_frame, shapes[1].table.cell(0, 0).text_frame]:
            p = frame.paragraphs[0]
            self.assertEqual(p.alignment, PP_ALIGN.CENTER)
            self.assertEqual([r.text for r in p.runs], ["Throughput ", "48", " jobs"])
            self.assertTrue(p.runs[0].font.bold)
            self.assertEqual(p.runs[0].font.size, Pt(24))
            self.assertTrue(p.runs[1].font.italic)
            self.assertEqual(p.runs[2].hyperlink.address, "https://example.org/jobs")

    def test_font_name_applies_to_chinese_and_latin_text(self):
        self.call("ppt", "new-presentation", {"host_application": "wps"})
        geometry = {"slide_index": 1, "left": 0, "top": 0, "width": 160, "height": 40}
        self.call("ppt", "draw-sequence", {"operations": [
            {**geometry, "type": "add_textbox", "name": "Title", "text": "吞吐 QPS", "font_name": "Songti SC"},
            {**geometry, "type": "add_table", "name": "Metrics", "rows": 1, "columns": 1, "data": [["吞吐 QPS"]], "font_name": "PingFang SC"},
            {"type": "update_shape", "slide_index": 1, "shape_name": "Title", "font_name": "PingFang SC"},
        ]})
        out = self.work / "fonts.pptx"
        self.call("ppt", "save", {"output_path": str(out)})
        shapes = Presentation(out).slides[0].shapes
        for frame in [shapes[0].text_frame, shapes[1].table.cell(0, 0).text_frame]:
            props = frame.paragraphs[0].runs[0]._r.rPr
            self.assertEqual(props.xpath("./a:latin/@typeface"), ["PingFang SC"])
            self.assertEqual(props.xpath("./a:ea/@typeface"), ["PingFang SC"])

    def test_multiline_edit_keeps_slide_number_and_paragraph_properties(self):
        original = self.work / "fields.pptx"
        ppt = Presentation()
        slide = ppt.slides.add_slide(ppt.slide_layouts[6])
        box = slide.shapes.add_textbox(0, 0, Inches(3), Inches(1))
        box.name = "Footer"
        frame = box.text_frame
        first = frame.paragraphs[0]
        first.text = "Slide "
        field = OxmlElement("a:fld")
        field.set("id", "{669FDA36-8127-460C-9B55-2E59EB004AA1}")
        field.set("type", "slidenum")
        number = OxmlElement("a:t")
        number.text = "3"
        field.append(number)
        first._p.append(field)
        second = frame.add_paragraph()
        second.level = 1
        second.alignment = PP_ALIGN.RIGHT
        second.text = "Review\vnotes"
        ppt.save(original)
        self.call("ppt", "launch", {"file_path": str(original), "host_application": "wps", "visible": False})
        updated = "Preface\nSlide 3.\nReview\vnotes"
        self.call("ppt", "update-shape", {"slide_index": 1, "shape_name": "Footer", "text": updated})
        out = self.work / "edited-fields.pptx"
        self.call("ppt", "save", {"output_path": str(out)})
        result = Presentation(out).slides[0].shapes[0].text_frame
        self.assertEqual(result.text, updated)
        self.assertEqual(result.paragraphs[1]._p.xpath("a:fld[@type='slidenum']/a:t/text()"), ["3"])
        self.assertEqual(result.paragraphs[2].alignment, PP_ALIGN.RIGHT)
        self.assertEqual(result.paragraphs[2].level, 1)
        self.assertEqual(len(result.paragraphs[2]._p.xpath("a:br")), 1)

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
        self.assertFalse(preview["open_dispatched"])
        self.assertFalse(preview["sync_enabled"])
        snapshot = Path(preview["file_path"])
        working = Path(preview["working_path"])
        self.assertNotEqual(snapshot, working)
        self.assertEqual(snapshot.read_bytes(), out.read_bytes())
        self.call("ppt", "update-shape", {"slide_index": 1, "shape_name": "Title", "text": "修订 B"})
        self.assertEqual(Presentation(working).slides[0].shapes[1].text, "修订 B")
        self.assertEqual(snapshot.read_bytes(), out.read_bytes())


if __name__ == "__main__":
    unittest.main()
