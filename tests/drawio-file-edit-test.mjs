import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
async function call(tool, args) {
  const { stdout } = await run(process.execPath, ["scripts/figweft.mjs", "file", tool, "--json", JSON.stringify(args)], { cwd: root });
  return JSON.parse(stdout).result;
}
async function scratch(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "figweft-file-edit-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test("inspect and edit desktop snapshots with wrapped images and lines", async (t) => {
  const dir = await scratch(t);
  for (const [file, id] of [["neurips26-steervte", "truth-picture"], ["osdi18-ray", "app-bracket-stem"]]) {
    const input_path = path.join(root, "examples/paper-figures", file + ".drawio");
    const output_path = path.join(dir, file + ".drawio");
    const before = await call("inspect", { input_path, max_cells: 1000 });
    assert.deepEqual(before.errors, []);
    const cell = before.pages[0].cells.find((item) => item.id === id);
    assert.ok(cell);
    const label = "Measured $& < data";
    await call("update-cells", { input_path, output_path, patches: [{ id, label }] });
    const after = await call("inspect", { input_path: output_path, max_cells: 1000 });
    assert.deepEqual(after.errors, []);
    assert.deepEqual(after.pages[0].cells, before.pages[0].cells.map((item) => item === cell ? { ...item, label } : item));
    const original = await readFile(input_path, "utf8");
    const saved = await readFile(output_path, "utf8");
    assert.equal(saved.replace('label="Measured $&amp; &lt; data"', 'label=""'), original);
  }
});

test("edit a UserObject by page ID, including quoted XML and ordered patches", async (t) => {
  const dir = await scratch(t);
  const input_path = path.join(dir, "two-pages.drawio");
  const output_path = path.join(dir, "patched.drawio");
  const inner = '<UserObject id="item" custom="leave label=\'untouched\' &amp; keep" label="A > B"><mxCell parent="1" vertex="1" style="rounded=1;"><mxGeometry x="0" y="0" width="20" height="10" as="geometry"/></mxCell></UserObject>';
  const page = (id, cell) => '<diagram id="' + id + '" name="' + id + '"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' + cell + '</root></mxGraphModel></diagram>';
  const original = '<mxfile>' + page("a", inner) + page("b", inner) + '</mxfile>';
  await writeFile(input_path, original);
  const inspect = await call("inspect", { input_path });
  assert.equal(inspect.pages[0].cells[2].label, "A > B");
  await assert.rejects(call("update-cells", { input_path, output_path, patches: [{id: "item", label: "B"}] }), /specify page_id/);
  const target = { page_id: "b", id: "item" };
  await call("update-cells", { input_path, output_path, patches: [
    { ...target, label: "Second", style_updates: { strokeWidth: 3 }, x: 11 },
    { ...target, style_updates: { rounded: 0 }, height: 21 },
  ] });
  const saved = await readFile(output_path, "utf8");
  assert.ok(saved.includes(page("a", inner)));
  assert.ok(saved.includes('custom="leave label=\'untouched\' &amp; keep"'));
  const edited = await call("inspect", { input_path: output_path });
  const cell = edited.pages[1].cells.find((c) => c.id === "item");
  assert.deepEqual(edited.errors, []);
  assert.equal(cell.label, "Second");
  assert.equal(cell.geometry.x, 11);
  assert.equal(cell.geometry.height, 21);
  assert.match(cell.style, /rounded=0;/);
  assert.match(cell.style, /strokeWidth=3;/);
});

test("a bad geometry patch leaves the original unchanged", async (t) => {
  const input_path = path.join(await scratch(t), "ray.drawio");
  const xml = await readFile(path.join(root, "examples/paper-figures/osdi18-ray.drawio"), "utf8");
  await writeFile(input_path, xml);
  await assert.rejects(call("update-cells", { input_path, patches: [{ id: "node-a-local", width: -5 }] }), /Invalid width/);
  assert.equal(await readFile(input_path, "utf8"), xml);
});

test("doctor reports a missing draw.io executable even when the MCP probe succeeds", async (t) => {
  const missing = path.join(await scratch(t), "missing-drawio");
  await assert.rejects(run(process.execPath, ["scripts/figweft.mjs", "doctor"], {
    cwd: root, env: { ...process.env, DRAWIO_PATH: missing },
  }), error => {
    const report = JSON.parse(error.stdout);
    const file = report.servers.find(s => s.group === "file");
    return !report.ok && file.drawio_available === false && file.path === missing && !!file.error;
  });
});
