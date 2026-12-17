import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { promisify } from "node:util";
import { pythonWith } from "../scripts/python-runtime.mjs";

const exec = promisify(execFile);
const cli = fileURLToPath(new URL("../scripts/figweft.mjs", import.meta.url));
const example = new URL("../examples/paper-architecture/serving.tex", import.meta.url);

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "figweft-paper-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = name => path.join(dir, name);
  await fs.copyFile(example, file("paper.tex"));
  async function run(command, ...args) {
    const { stdout } = await exec(process.execPath, [cli, "paper", command, ...args], {
      cwd: dir, env: { ...process.env, FIGWEFT_ALLOWED_ROOT: dir, FIGWEFT_STATE_DIR: file("state") },
    });
    return JSON.parse(stdout).result;
  }
  const draw = (output, options = {}) => run("architecture", "paper.tex", "--output", output, "--json", JSON.stringify(options));
  return { file, run, draw };
}

test("CLI and MCP expose a grounded paper workflow with stable, paged passage IDs", async t => {
  const { run, draw, file } = await fixture(t);
  const page = await run("extract", "paper.tex", "--json", JSON.stringify({ query: "DESIGN", limit: 1 }));
  assert.equal(page.matched, 2);
  assert.ok(page.sections.includes("System design"));
  assert.equal(page.next_offset, 1);
  assert.deepEqual(page.passages.map(p => p.id), ["p2"]);
  const next = await run("extract", "--json", JSON.stringify({ input_path: "paper.tex", query: "design", offset: 1 }));
  assert.equal(next.next_offset, null);
  assert.equal(next.passages[0].id, "p3");
  const result = await draw("figure.svg");
  assert.equal(result.mode, "automatic");
  assert.equal(result.graph.nodes.length, 6);
  assert.equal(result.graph.edges.length, 7);
  const names = new Map(result.graph.nodes.map(n => [n.id, n.label.toLowerCase()]));
  const rows = result.graph.edges.map(e => [names.get(e.source), names.get(e.target), e.label, ...e.evidence]);
  assert.deepEqual(rows.find(row => row[2] === "matching blocks"), ["cache manager", "router", "matching blocks", "p2"]);
  assert.deepEqual(rows.find(row => row[2] === "KV blocks"), ["prefill worker", "decode worker", "KV blocks", "p3"]);
  assert.deepEqual(result.evidence.map(e => [e.file, e.line]), [["paper.tex", 13], ["paper.tex", 17]]);
  const svg = await fs.readFile(file("figure.svg"), "utf8");
  assert.equal(svg.match(/marker-end=/g).length, 7);
  assert.equal(svg.match(/data-evidence=/g).length, 13);
  assert.doesNotMatch(svg, /<image|<script|NaN|undefined|Evaluation/);
  const review = await draw("review.svg", { graph: result.graph });
  assert.equal(review.mode, "provided_graph");
  assert.equal(await fs.readFile(file("review.svg"), "utf8"), svg);
  const subset = await draw("prefix.svg", { query: "prefix keys" });
  assert.equal(subset.graph.edges.length, 3);
  assert.deepEqual(subset.evidence.map(p => p.id), ["p2"]);
  await assert.rejects(draw("absent.svg", { query: "absent" }), /No passages matched/);
});

test("draw.io keeps editable labels, bound terminals and explicit elbows, with no template title", async t => {
  const { run, file } = await fixture(t);
  const result = await run("architecture", "paper.tex", "--output", "figure.drawio", "--isolated", "test");
  assert.equal(result.validation.valid, true);
  assert.deepEqual(result.validation.warnings, []);
  assert.equal(result.validation.pages[0].edges, 7);
  assert.equal(result.validation.pages[0].raster_images, 0);
  const xml = await fs.readFile(file("figure.drawio"), "utf8");
  assert.match(xml, /<Array as="points">/);
  assert.equal(xml.match(/source="node-.*?" target="node-/g).length, 7);
  assert.doesNotMatch(xml, /__figure_title__|html=1/);
});

test("reviewed graph supports cross-passage evidence and treats labels as plain text", async t => {
  const { draw, file } = await fixture(t);
  const graph = {
    nodes: [{ id: "a", label: "<Router & Cache>" }, { id: "b", label: "推理节点" }],
    edges: [{ source: "a", target: "b", label: "KV <data>", evidence: ["p2", "p3"] }],
  };
  const result = await draw("graph.svg", { direction: "TB", graph });
  assert.deepEqual(result.graph.nodes[0].evidence, ["p2", "p3"]);
  const xml = await fs.readFile(file("graph.svg"), "utf8");
  assert.match(xml, /&lt;Router &amp; Cache&gt;/);
  assert.match(xml, /推理节点/);
  const [, , sourceY, , targetY] = xml.match(/<path d="M([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+)"/);
  assert.ok(Number(targetY) > Number(sourceY));
  await draw("graph.drawio", { graph });
  assert.match(await fs.readFile(file("graph.drawio"), "utf8"), /&lt;Router &amp; Cache&gt;/);
});

test("reject missing evidence, invented IDs, disconnected components and unsupported outputs before writing", async t => {
  const { draw, file } = await fixture(t);
  const nodes = [{ id: "a", label: "Client" }, { id: "b", label: "Worker" }];
  const edge = { source: "a", target: "b", evidence: ["p2"] };
  for (const [graph, message] of [
    [{ nodes, edges: [{ ...edge, evidence: ["p999"] }] }, /passage IDs/],
    [{ nodes, edges: [{ ...edge, evidence: [] }] }, /passage IDs/],
    [{ nodes, edges: [{ ...edge, source: "missing" }] }, /two different existing/],
    [{ nodes, edges: [{ ...edge, target: "a" }] }, /two different existing/],
    [{ nodes: [...nodes, { id: "c", label: "C" }], edges: [edge] }, /Unconnected/],
    [{ nodes: [nodes[0], nodes[0]], edges: [edge] }, /unique component/],
    [{ nodes, edges: [edge, edge] }, /duplicate/],
  ]) await assert.rejects(draw("invalid.svg", { graph }), message);
  await assert.rejects(draw("invalid.svg", { direction: "RL" }), /LR or TB/);
  await assert.rejects(draw("invalid.pdf"), /output path/);
  await assert.rejects(draw("../outside.svg"), /FIGWEFT_ALLOWED_ROOT/);
  await fs.writeFile(file("paper.tex"), "Components include a scheduler, an executor and storage.");
  await assert.rejects(draw("invalid.svg"), /No explicit component flows/);
  await assert.rejects(fs.access(file("invalid.svg")), { code: "ENOENT" });
});

test("simultaneous paper jobs create one complete file and never replace an existing output", async t => {
  const { draw, file } = await fixture(t);
  const attempts = await Promise.allSettled([draw("same.svg"), draw("same.svg")]);
  assert.equal(attempts.filter(r => r.status === "fulfilled").length, 1);
  assert.match(attempts.find(r => r.status === "rejected").reason.message, /EEXIST/);
  assert.match(await fs.readFile(file("same.svg"), "utf8"), /<\/svg>\n$/);
  await fs.writeFile(file("existing.pptx"), "original");
  await assert.rejects(draw("existing.pptx", { overwrite: true }), /Unsupported argument/);
  assert.equal(await fs.readFile(file("existing.pptx"), "utf8"), "original");
});

test("PPTX reopens with one editable shape per component, flow and label without touching the session", async t => {
  const { run, file } = await fixture(t);
  const python = await pythonWith("pptx", "This test requires python-pptx.");
  await run("architecture", "paper.tex", "--output", "figure.pptx", "--isolated", "ppt-test");
  const { stdout } = await exec(python.executable, [...python.args, "-c", `
from pptx import Presentation
from pptx.oxml.ns import qn
import sys
prs = Presentation(sys.argv[1])
assert len(prs.slides) == 1
items = list(prs.slides[0].shapes)
assert len(items) == 20
assert len([s for s in items if s.name.startswith("node-") and s.text]) == 6
assert len([s for s in items if s.name.startswith("label-") and s.text]) == 7
arrows = [s for s in items if s.name.startswith("flow-")]
assert len(arrows) == 7
assert all(s._element.find(".//" + qn("a:tailEnd")).get("type") == "triangle" for s in arrows)
assert any(s._element.xpath("./p:spPr/a:custGeom/a:pathLst/a:path/a:lnTo") for s in arrows)
assert any(s._element.xpath(".//a:stCxn") and s._element.xpath(".//a:endCxn") for s in arrows)
print("ok")
`, file("figure.pptx")]);
  assert.equal(stdout.trim(), "ok");
  await assert.rejects(fs.access(file("state")), { code: "ENOENT" });
});

test("audit ranks layouts without writing and a selected candidate is reproducible", async t => {
  const { run, file, draw } = await fixture(t);
  const before = await fs.readdir(path.dirname(file("paper.tex")));
  const audit = await run("audit", "paper.tex", "--isolated", "compare");
  assert.deepEqual(await fs.readdir(path.dirname(file("paper.tex"))), before);
  assert.deepEqual(audit.semantics.summary, { supported: 7, review: 0, conflict: 0 });
  const { candidates, selected, recommended } = audit.layout;
  assert.ok(candidates.length > 2);
  assert.equal(selected, recommended);
  assert.equal(recommended, candidates[0].id);
  const alt = candidates.find(c => c.direction !== audit.direction);
  const chosen = await draw("alt.svg", { graph: audit.graph, layout_id: alt.id, theme: "mono", semantic_check: "strict" });
  assert.equal(chosen.layout.selected, alt.id);
  assert.equal(chosen.layout.recommended, recommended);
  const svg = await fs.readFile(file("alt.svg"), "utf8");
  assert.ok(svg.includes('viewBox="0 0 ' + alt.width + ' ' + alt.height + '"'));
  assert.match(svg, /stroke-dasharray/);
  for (const [,r,g,b] of svg.matchAll(/#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/gi)) {
    assert.equal(r,g);
    assert.equal(r,b);
  }
  for (const bad of [{ aspect_ratio: 0 }, { aspect_ratio: "4:3" }, { layout_id: "unknown" },
                     { theme: "missing" }, { semantic_check: "skip" }]) {
    await assert.rejects(draw("missing.svg", bad), /aspect_ratio|layout_id|theme|semantic_check/);
  }
  await assert.rejects(fs.access(file("missing.svg")), { code: "ENOENT" });
});

test("strict requests stop on reversed arrows and on missing conditions before writing", async t => {
  const { draw, file, run } = await fixture(t);
  await fs.writeFile(file("paper.tex"), "When the cache misses, Router sends requests to Worker.");
  const {graph} = await run("audit", "paper.tex");
  const [edge] = graph.edges;
  assert.equal(edge.label, "requests");
  assert.equal(edge.condition, "When the cache misses");
  const bad = { ...graph, edges: [{ ...edge, source: edge.target, target: edge.source }] };
  const audit = await run("audit", "paper.tex", "--json", JSON.stringify({ graph: bad }));
  assert.equal(audit.semantics.edges[0].code, "reversed");
  await assert.rejects(draw("blocked.pptx", { graph: bad, semantic_check: "strict" }), /conflict/);
  await assert.rejects(fs.access(file("blocked.pptx")), { code: "ENOENT" });
  delete edge.condition;
  await assert.rejects(draw("blocked.drawio", { graph, semantic_check: "strict" }), /review/);
  await assert.rejects(fs.access(file("blocked.drawio")), { code: "ENOENT" });
  const report = await draw("draft.svg", { graph });
  assert.equal(report.semantics.edges[0].code, "missing_condition");
  assert.ok(report.warnings.some(w => w.includes("[review]")));
});

test("shared conditions render once in each format while per-edge conditions stay distinct", async t => {
  const { file, draw } = await fixture(t);
  await fs.writeFile(file("paper.tex"), "If busy, Router sends keys to Cache and sends jobs to Worker.");
  for (const ext of ["svg", "drawio", "pptx"]) {
    const result = await draw("guard." + ext, { semantic_check: "strict" });
    assert.deepEqual(result.graph.edges.map(e => e.condition), ["If busy", "If busy"]);
    if (ext === "pptx") {
      const python = await pythonWith("pptx", "Needs python-pptx");
      await exec(python.executable, [...python.args, "-c", `
from pptx import Presentation
import sys
items = Presentation(sys.argv[1]).slides[0].shapes
assert [s.text for s in items if s.name == "condition"] == ["If busy"]
assert sum(s.name.startswith("flow-") for s in items) == 2
`, file("guard.pptx")]);
    } else {
      const xml = await fs.readFile(file("guard." + ext), "utf8");
      assert.equal(xml.match(/If busy/g).length, 1);
      assert.match(xml, /id="condition"/);
    }
  }
  await fs.writeFile(file("paper.tex"), "If busy, Router sends jobs to Worker. If idle, Router sends jobs to Worker.");
  const result = await draw("two.svg", { semantic_check: "strict" });
  const reviewed = await draw("reviewed.svg", { graph: result.graph, semantic_check: "strict" });
  assert.equal(reviewed.graph.edges.length, 2);
  const xml = await fs.readFile(file("reviewed.svg"), "utf8");
  assert.doesNotMatch(xml, /id="condition"/);
  assert.match(xml, /If busy/);
  assert.match(xml, /If idle/);
});
