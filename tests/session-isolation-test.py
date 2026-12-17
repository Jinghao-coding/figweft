"""Exercise distinct background clients sharing one input and state root."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from xml.etree import ElementTree

from pptx import Presentation

ROOT = Path(__file__).resolve().parents[1]


class ConcurrentSessions(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)
        self.env = dict(os.environ, FIGWEFT_PYTHON=sys.executable, FIGWEFT_STATE_DIR=temp.name,
                        FIGWEFT_POWERPOINT_SYNC="0", FIGWEFT_PPT_HOST="wps")

    def call(self, key, group, action, error=None, **args):
        command = ["node", str(ROOT / "scripts/figweft.mjs"), group, action,
                   "--isolated", key, "--json", json.dumps(args)]
        env = dict(self.env, FIGWEFT_PPT_HOST="powerpoint" if key == "task-B" else "wps")
        result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=60)
        if error:
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(error, result.stderr)
            return
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)["result"]

    def test_parallel_working_copies(self):
        source = self.work / "shared.pptx"
        deck = Presentation()
        deck.slides.add_slide(deck.slide_layouts[6])
        deck.save(source)
        diagram = self.work / "shared.drawio"
        diagram.write_bytes((ROOT / "tests/fixtures/reference.xml").read_bytes())
        originals = source.read_bytes(), diagram.read_bytes()
        clients = ["task-A", "task-B"]
        with ThreadPoolExecutor(max_workers=2) as pool:
            # Interleave phases. A shared active document would redirect at least one write.
            def open_copy(key):
                reply = self.call(key, "ppt", "launch", file_path=str(source), visible=True)
                self.assertEqual(reply["target_application"], "powerpoint" if key == "task-B" else "wps")
                self.assertEqual(reply["backend_selection"]["selected"], "ooxml")
                self.assertIsNone(reply["open_result"])
                return reply["opened_path"]

            paths = list(pool.map(open_copy, clients))
            self.assertNotEqual(*paths)

            def apply(key):
                self.call(key, "ppt", "add-shape", slide_index=1, name="Worker", shape="rectangle",
                          left=40, top=40, width=100, height=40, text=key)
                return self.call(key, "file", "update-cells", input_path=str(diagram),
                                 patches=[{"id": "unit", "label": key}])["output_path"]

            diagrams = list(pool.map(apply, clients))
            self.assertNotEqual(*diagrams)
            for key, path, output in zip(clients, paths, diagrams):
                self.assertEqual(Presentation(path).slides[0].shapes[0].text, key)
                slide = self.call(key, "ppt", "inspect")["slides"][0]
                self.assertEqual([s["text"] for s in slide["shapes"]], [key])
                cell = ElementTree.parse(output).find(".//mxCell[@id='unit']")
                self.assertEqual(cell.get("value"), key)
            shared = self.work / "one-output.pptx"
            self.call(clients[0], "ppt", "save", output_path=str(shared))
            self.call(clients[1], "ppt", "save", output_path=str(shared), error="Output exists")
            self.assertEqual(Presentation(shared).slides[0].shapes[0].text, clients[0])
            self.assertEqual(originals, (source.read_bytes(), diagram.read_bytes()))

    def test_batch_is_file_only_and_checks_activation_before_writing(self):
        self.call("job", "ppt", "new-presentation")
        box = dict(type="add_shape", slide_index=1, name="Worker", shape="rectangle",
                   left=40, top=40, width=100, height=40)
        self.call("job", "ppt", "draw-sequence", error="cannot activate",
                  operations=[box, dict(type="activate_slide", slide_index=1)])
        result = self.call("job", "ppt", "draw-sequence", operations=[box])
        self.assertEqual(result["file_refresh_count"], 0)
        self.assertEqual(result["operations_applied"], 1)

    def test_refuse_shared_windows_and_overwrites(self):
        for group, action in [("ppt", "close-presentation"), ("ppt", "refresh"),
                              ("ppt", "activate-slide"), ("live", "close-session"), ("file", "open")]:
            args = {"close-presentation": {"confirm": True}, "close-session": {"confirm": True},
                    "activate-slide": {"slide_index": 1}, "open": {"input_path": str(self.work / "a.drawio")}}
            self.call("A", group, action, error="background session", **args.get(action, {}))
        self.call("A", "ppt", "save", overwrite=True, error="new output")
        self.call("A", "ppt", "set-backend", backend="com", error="OOXML")
        self.call("A", "ppt", "set-focus-policy", focus_policy="foreground", error="cannot foreground")

    def test_generated_clients_start_isolated_servers(self):
        cli = ["node", str(ROOT / "scripts/figweft.mjs")]
        def config(command):
            return subprocess.check_output([*cli, command, "--isolated", "plot one"], encoding="utf-8", timeout=15)

        servers = json.loads(config("mcp-config"))["mcpServers"]
        opencode = json.loads(config("opencode-config"))["mcp"]["servers"]
        self.assertEqual(config("dsh-config").count('"--isolated","plot one"'), 3)
        for name, spec in servers.items():
            command = [spec["command"], *spec["args"]]
            self.assertEqual(opencode[name]["command"], command)
            self.assertEqual(command[-2:], ["--isolated", "plot one"])
            request = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
            reply = subprocess.check_output(command, input=json.dumps(request) + "\n", encoding="utf-8", timeout=15)
            tools = {t["name"] for t in json.loads(reply)["result"]["tools"]}
            self.assertTrue(tools)
            self.assertFalse(tools & {"drawio_live_launch", "drawio_open", "drawio_export",
                                      "powerpoint_refresh", "powerpoint_activate_slide", "powerpoint_quit_application"})

    def test_default_background_and_explicit_visible_session(self):
        # Exercise the real CLI, server and batching with a stand-in desktop bridge.
        # Even a failed assertion must not open an actual presentation.
        scripts = self.work / "scripts"
        scripts.mkdir()
        for module in (ROOT / "scripts").glob("*.mjs"):
            shutil.copy(module, scripts)
        shutil.copy(ROOT / "package.json", self.work)
        (scripts / "powerpoint-mac-bridge.py").write_text("""
import json, os, sys
request = json.load(sys.stdin)
args = request["arguments"]
ops = args.get("operations", [])
print(json.dumps(dict(target_application="wps", sync=os.environ.get("FIGWEFT_POWERPOINT_SYNC"),
                      visible=args.get("visible"), action=request["action"], operations_applied=len(ops),
                      results=[dict(index=i, type=o["type"], result={}) for i, o in enumerate(ops)])))
""", encoding="utf-8")
        env = dict(self.env, FIGWEFT_PPT_BACKEND="auto", FIGWEFT_FOCUS_POLICY="preserve", FIGWEFT_PPT_HOST="auto")
        env.pop("FIGWEFT_POWERPOINT_SYNC", None)
        env.pop("FIGWEFT_ISOLATED_SESSION", None)
        ops = [dict(type="add_shape", slide_index=1, shape="rectangle", left=i, top=5,
                    width=20, height=10) for i in range(25)]
        def session(commands):
            lines = "".join(json.dumps(dict(tool=tool, arguments=args)) + "\n" for tool, args in commands)
            replies = subprocess.check_output(["node", str(scripts / "figweft.mjs"), "ppt", "session"],
                                              input=lines, encoding="utf-8", env=env, timeout=45)
            return [json.loads(line)["result"] for line in replies.splitlines()]

        for launch, sync in [({}, "0"), ({"visible": True}, "1")]:
            opened, status, batch = session([("launch", launch), ("status", {}), ("draw-sequence", {"operations": ops})])
            self.assertEqual(opened["backend_selection"]["selected"], "ooxml")
            self.assertFalse(status["officejs_live"]["checked"])
            self.assertEqual(opened["visible"], sync == "1")
            self.assertEqual(opened["sync"], sync)
            self.assertEqual(status["sync"], sync)
            self.assertEqual(batch["object_operations_applied"], 25)
            self.assertEqual([r["after_operation_count"] for r in batch["file_refreshes"]],
                             [10, 20, 25] if sync == "1" else [])

        foreground = ("set-focus-policy", {"focus_policy": "foreground"})
        _, opened, edit, refresh, later, _, visible = session([
            foreground, ("launch", {"visible": False}), ("add-slide", {}), ("refresh", {}),
            ("add-slide", {}), foreground, ("add-slide", {})])
        self.assertEqual([r["sync"] for r in (opened, edit, refresh, later, visible)], ["0", "0", "1", "0", "1"])

    def test_live_backend_rejects_incompatible_launch_before_connecting(self):
        for backend, args, error in [("com", {"visible": False}, "hidden window"),
                                     ("officejs", {"file_path": "copy.pptx"}, "currently connected")]:
            env = dict(self.env, FIGWEFT_PPT_HOST="powerpoint")
            env.pop("FIGWEFT_ISOLATED_SESSION", None)
            result = subprocess.run(["node", str(ROOT / "scripts/figweft.mjs"), "ppt", "launch",
                                     "--backend", backend, "--json", json.dumps(args)],
                                    env=env, capture_output=True, text=True, timeout=15)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(error, result.stderr)


if __name__ == "__main__":
    unittest.main()
