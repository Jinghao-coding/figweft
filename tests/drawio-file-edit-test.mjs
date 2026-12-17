import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
async function call(tool, args, env = process.env) {
  const { stdout } = await run(process.execPath, ["scripts/figweft.mjs", "file", tool, "--json", JSON.stringify(args)], { cwd: root, env });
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

test("status and doctor discover an executable on PATH without starting it", async (t) => {
  const dir = await scratch(t);
  const marker = path.join(dir, "invoked");
  const file = process.platform === "win32" ? process.execPath : path.join(dir, "fake-drawio");
  if (process.platform !== "win32") {
    await writeFile(file, '#!/bin/sh\necho invoked > "$TEST_MARKER"\necho 42.0.0\n', { mode: 0o755 });
  }
  const env = { ...process.env, DRAWIO_PATH: path.basename(file), TEST_MARKER: marker,
    PATH: path.dirname(file) + path.delimiter + process.env.PATH, FIGWEFT_OFFICEJS_DIR: dir };
  const status = await call("status", {}, env);
  assert.equal(status.available, true);
  assert.equal(status.path, file);
  assert.equal(status.version, "unknown");
  const isolated = await call("status", {}, { ...env, FIGWEFT_ISOLATED_SESSION: "diagnostics" });
  assert.equal(isolated.available, true);
  assert.equal(isolated.version, "unknown");
  const { stdout } = await run(process.execPath, ["scripts/figweft.mjs", "doctor"], { cwd: root, env });
  const probe = JSON.parse(stdout).servers.find(s => s.group === "file");
  assert.equal(probe.drawio_available, true);
  assert.equal(probe.drawio_version, "unknown");
  assert.equal(probe.path, file);
  await assert.rejects(readFile(marker), { code: "ENOENT" });
});

test("status rejects a directory and a non-executable file", async (t) => {
  const dir = await scratch(t);
  const check = file => call("status", {}, { ...process.env, DRAWIO_PATH: file });
  assert.equal((await check(dir)).available, false);
  if (process.platform !== "win32") {
    const file = path.join(dir, "drawio");
    await writeFile(file, "not an executable", { mode: 0o644 });
    assert.equal((await check(file)).available, false);
  }
});

test("macOS status reads the bundle version and tolerates missing metadata", { skip: process.platform !== "darwin" }, async (t) => {
  const dir = path.join(await scratch(t), "draw.io.app", "Contents");
  const file = path.join(dir, "MacOS", "draw.io");
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const env = { ...process.env, DRAWIO_PATH: file };
  assert.equal((await call("status", {}, env)).version, "unknown");
  await writeFile(path.join(dir, "Info.plist"),
    '<plist version="1.0"><dict><key>CFBundleShortVersionString</key><string>32.8.0</string></dict></plist>');
  assert.equal((await call("status", {}, env)).version, "32.8.0");
});
