"""Exercise independent CLI clients and saved OOXML documents."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from pptx import Presentation

ROOT = Path(__file__).resolve().parents[1]
CLI = ["node", str(ROOT / "scripts/figweft.mjs")]


def box(name, x=60, **extra):
    return dict(type="add_shape", slide_index=1, shape="rectangle", name=name,
                left=x, top=60, width=80, height=40, **extra)


class WorkingCopy(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)
        self.env = dict(os.environ, FIGWEFT_STATE_DIR=temp.name, FIGWEFT_PYTHON=sys.executable,
                        FIGWEFT_POWERPOINT_SYNC="0", FIGWEFT_PPT_BACKEND="ooxml", FIGWEFT_PPT_HOST="wps")
        self.path = self.call("new-presentation")["path"]

    def start(self, action, **args):
        return subprocess.Popen([*CLI, "ppt", action, "--json", json.dumps(args)], env=self.env,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding="utf-8")

    def read(self, proc, error=False):
        out, err = proc.communicate(timeout=60)
        self.assertEqual(proc.returncode, int(error), err or out)
        return json.loads(err) if error else json.loads(out)["result"]

    def call(self, action, error=False, **args):
        return self.read(self.start(action, **args), error)

    def draw(self, *ops):
        return self.call("draw-sequence", operations=ops, pacing_mode="fast")

    def inventory(self, **args):
        return self.call("inspect", **args)["slides"][0]

    def test_independent_writers(self):
        clients = [self.start("draw-sequence", operations=[box(f"{i}-{n}") for n in range(12)],
                              pacing_mode="fast") for i in range(3)]
        reports = [self.read(client) for client in clients]
        self.assertEqual([r["operations_applied"] for r in reports], [12] * 3)
        self.assertEqual({s.name for s in Presentation(self.path).slides[0].shapes},
                         {f"{i}-{n}" for i in range(3) for n in range(12)})

    def test_partial_cli_error(self):
        r = self.call("draw-sequence", error=True, operations=[box("A"), box("A"), box("B")])
        self.assertEqual((r["failed_operation_index"], r["object_operations_applied"]), (1, 1))
        self.assertEqual(r["results"][0]["result"]["shape_name"], "A")
        self.assertEqual(self.inventory()["shape_count"], 1)

    def test_reopen_and_group_audit(self):
        icon = str(ROOT / "officejs/assets/icon-32.png")
        self.draw(box("obstacle"), dict(type="add_line", slide_index=1, name="shaft",
                  begin_x=10, begin_y=80, end_x=185, end_y=80, end_arrow="triangle"),
                  dict(type="add_image", slide_index=1, name="photo", image_path=icon,
                       left=330, top=40, width=30, height=30, atomic_raster_unit=True,
                       contains_reconstructable_content=False, source_is_tightly_cropped=True,
                       raster_reason="An original photo", decomposition_note="No labels in the photo"))
        def check():
            report = self.call("audit-figure", slide_index=1)
            self.assertEqual([f["category"] for f in report["findings"]], ["connector_path_through_object"])
        check()
        saved = str(self.work / "export.pptx")
        self.call("save", output_path=saved)
        self.call("launch", file_path=saved, visible=False)
        check()
        self.call("group-shapes", slide_index=1, name="unit", shape_names=["photo", "obstacle", "shaft"])
        check()
        self.assertEqual(self.inventory()["total_shape_count"], 4)
        self.assertEqual(len(self.inventory()["shapes"][0]["children"]), 3)
        self.assertTrue(self.inventory(max_shapes_per_slide=1)["truncated"])

    def test_only_the_selected_pair_is_exempt(self):
        sample = ROOT / "examples/paper-figures/paper-figures-editable.pptx"
        self.call("launch", file_path=str(sample), visible=False)
        declaration = dict(shape_names=["dispatch-cross-b", "dispatch-cross-a"], reason="Cross-rank dispatch")
        report = self.call("audit-figure", slide_index=1, intentional_crossings=[declaration])
        self.assertEqual(report["intentional_crossings"], [declaration])
        self.assertEqual([f["shape_name"] for f in report["findings"] if f["category"] == "connector_crossing"],
                         ["combine-cross-a"])
        self.call("audit-figure", slide_index=1, intentional_crossings=[dict(declaration, reason=" ")], error=True)
        info = self.call("inspect", max_slides=2, max_shapes_per_slide=500)["slides"][1]
        self.assertFalse(info["truncated"])
        self.assertEqual(info["total_shape_count"], 344)

    def test_capped_findings_do_not_mask_bounds_error(self):
        self.draw(box("warning", text="much more text than this small box can show " * 2), box("bad", 1400))
        report = self.call("audit-figure", slide_index=1, max_findings=1)
        self.assertFalse(report["passed_deterministic_gate"])
        self.assertTrue(report["findings_truncated"])
        self.assertEqual(report["hard_failure_count"], 1)
        self.assertEqual(report["findings"][0]["category"], "bounds")

    def test_target_selection_and_group_layer(self):
        self.draw(box("child"), box("other"), dict(type="group_shapes", slide_index=1,
                  shape_names=["child", "other"], name="pair"), box("front"))
        deck = Presentation(self.path)
        group, front = deck.slides[0].shapes
        child = group.shapes[0]
        front.name = child.name
        deck.save(self.path)
        self.call("update-shape", slide_index=1, shape_id=child.shape_id, shape_name="child", text="changed")
        self.call("update-shape", error=True, slide_index=1, shape_name="child", text="ambiguous")
        self.call("update-shape", error=True, slide_index=1, shape_id=front.shape_id, shape_name="stale", text="wrong")
        self.call("update-shape", error=True, slide_index=1, shape_name="pair", text="ignored")
        self.call("ungroup-shape", slide_index=1, shape_name="pair")
        items = self.inventory()["shapes"]
        self.assertEqual([s["shape_id"] for s in items], [child.shape_id, group.shapes[1].shape_id, front.shape_id])
        self.assertEqual([s["text"] for s in items], ["changed", "", ""])

    def test_table_bounds(self):
        self.call("add-table", slide_index=1, name="table", rows=2, columns=2, left=20, top=10,
                  width=120, height=60, data=[["a", "b"], ["c", "d"]])
        before = Path(self.path).read_bytes()
        for row, col in [(0, 1), (1, -1), (1, 3), (1.5, 2)]:
            self.call("update-table-cell", error=True, slide_index=1, shape_name="table",
                      row=row, column=col, text="bad")
        self.assertEqual(before, Path(self.path).read_bytes())

    def test_svg_capability_matches_insertion(self):
        family = next(f for f in self.call("get-capabilities")["native_object_families"]
                      if f["family"] == "picture_or_svg")
        self.assertFalse(family["svg_supported"])
        error = self.call("add-image", error=True, slide_index=1, image_role="figure_panel",
                          image_path=str(ROOT / "examples/original/paged-kv-cache.svg"),
                          left=10, top=20, width=320, height=130)
        self.assertIn("SVG", error["error"])
        self.assertIn("PNG", error["error"])
        self.assertEqual(self.inventory()["shape_count"], 0)


if __name__ == "__main__":
    unittest.main()
