// Generate the six review examples from the exact PDF editions in cases.json.
// Run from the repository with two arguments: PDF directory and a new output directory.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cases, digest, save } from './papers.mjs';

const [pdfDir, output] = process.argv.slice(2);
if (!pdfDir || !output) throw new Error('Supply a PDF directory and a new output directory.');
const figures = JSON.parse(await readFile(new URL('figures.json', import.meta.url), 'utf8'));
const cli = fileURLToPath(new URL('../../scripts/figweft.mjs', import.meta.url));
const root = path.resolve(output);
await mkdir(root);

for (const {slug, paper, query, graph, facts, title, note} of figures) {
  const pdf = path.resolve(pdfDir, paper + '.pdf');
  const src = cases.find(c => c.id === paper);
  if (digest(await readFile(pdf)) !== src.sha256) throw new Error('Check PDF edition for ' + paper);
  const dir = path.join(root, slug);
  await mkdir(dir);
  const args = graph ? {graph} : {query,view:'flow'};
  function run(options, file) {
    const command = [cli, 'paper', file ? 'architecture' : 'audit', pdf, '--isolated', slug,
      '--json', JSON.stringify(options)];
    if (file) command.push('--output', path.join(dir, file));
    return JSON.parse(execFileSync(process.execPath, command, { encoding: 'utf8' })).result;
  }
  const audit = run(args);
  assert.equal(audit.graph.edges.length, facts.length, 'Recheck explanation order for ' + slug);
  assert.equal(audit.semantics.summary.conflict, 0);
  const options = graph ? args : {...args, semantic_check: 'strict'};
  for (const ext of ['svg', 'drawio', 'pptx']) {
    const result = run(options, slug + '.' + ext);
    assert.deepEqual(result.graph, audit.graph);
    assert.deepEqual(result.layout, audit.layout);
    if (ext === 'drawio') assert.equal(result.validation.valid, true);
  }

  // Keep all of the scored alternatives available for visual inspection.
  for (const {id} of audit.layout.candidates.slice(1)) {
    const variant = run({...options, layout_id:id}, id + '.svg');
    assert.equal(variant.layout.selected, id);
  }
  if (slug === 'checksum') {
    const swapped = structuredClone(audit.graph);
    const [a,b] = swapped.edges;
    [a.label,b.label] = [b.label,a.label];
    const negative = run({graph:swapped});
    assert.deepEqual(negative.semantics.edges.map(e => e.code), ['payload_binding', 'payload_binding']);
    await save(path.join(dir, 'swapped-audit.json'), {graph:swapped, semantics:negative.semantics});
  }
  const {url,venue,sha256,title:publication} = src;
  await save(path.join(dir, 'audit.json'), {slug, paper, publication, venue, url, sha256, title, note, facts, args, audit});
  const {overlaps, shared_segments, crossings} = audit.layout.candidates[0].metrics;
  console.log(slug, audit.mode, audit.layout.selected, audit.layout.candidates.length,
    {overlaps,shared_segments,crossings},audit.semantics.summary);
}
