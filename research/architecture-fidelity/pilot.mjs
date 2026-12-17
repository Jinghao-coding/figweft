import { spawnSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseLayout } from '../../scripts/paper-layout.mjs';
import { renderArchitecture } from '../../scripts/paper-render.mjs';
import { cases, digest, field, originals, question, save } from './papers.mjs';
import { namedFacts, parse, signature, visibleGraph } from './probe.mjs';

const arms = ['local', 'clauses', 'bound'];
const variants = ['base', 'flip', 'rewrite', 'rewrite-flip'];
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const xmlEscape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

export function stimulus(c, variant) {
  const swap = variant.includes('flip');
  const alt = variant.startsWith('rewrite');
  const slot = field(c);
  const expected = c.facts.map((f,i) => ({ ...f, [slot]: c.facts[swap ? 1 - i : i][slot] }));
  const text = expected.map(({source, target, payload, when}) => {
    if (!when && alt) return `${target} receives ${payload} from ${source}.`;
    const prefix = when ? `${alt ? 'If' : 'When'} ${when}, ` : '';
    if (payload === 'triggers' || payload === 'becomes') return `${prefix}${source} ${payload} ${target}.`;
    return `${prefix}${source} sends ${payload} to ${target}.`;
  }).join(' ');
  return {text, expected};
}

export function score(c, arm) {
  const inputs = {};
  for (const variant of variants) {
    const {text, expected} = stimulus(c, variant);
    const graph = parse(text, arm);
    const predicted = namedFacts(graph);
    const visible = namedFacts(visibleGraph(graph));
    const topology = signature(expected,true) === signature(predicted,true);
    const exact = signature(expected) === signature(predicted);
    inputs[variant] = {text, expected, predicted, visible, warnings:graph.warnings, topology, exact};
  }
  function pair(a, b) {
    const x = inputs[a], y = inputs[b];
    const present = x.visible.length > 0 && y.visible.length > 0;
    return {complete:x.exact && y.exact, topology:x.topology && y.topology,
      identicalNonempty:present && signature(x.visible) === signature(y.visible),
      bothEmpty:!x.visible.length && !y.visible.length};
  }
  return {id:c.id, type:c.type, arm, inputs, original:pair('base','flip'),
    rewritten:pair('rewrite','rewrite-flip'), robust:Object.values(inputs).every(v=>v.exact),
    stableTrue:pair('base','rewrite').complete};
}

export function summarize(rows) {
  const count = key => rows.filter(key).length;
  const pairs = rows.flatMap(row => [row.original, row.rewritten]);
  const n = key => pairs.filter(p=>p[key]).length;
  return {papers:rows.length, pairs:pairs.length, originalExact:count(r=>r.inputs.base.exact),
    topology:n('topology'), complete:n('complete'), identicalNonempty:n('identicalNonempty'),
    bothEmpty:n('bothEmpty'), stableTrue:count(r=>r.stableTrue), robust:count(r=>r.robust)};
}

async function cards(out, rows) {
  const figures = path.join(out, 'cards');
  await mkdir(figures);
  const inputs = new Map(), key = [];
  // Use the same question for factual and counterfactual diagrams. One
  // reader response per unique drawing, including when both twins collide.
  for (const row of rows.filter(r=>r.arm !== 'clauses')) {
    const c = cases.find(c=>c.id === row.id);
    const {query, answer} = question(c,c.id);
    for (const variant of ['base','flip']) {
      const {text} = row.inputs[variant];
      const graph = visibleGraph(parse(text, row.arm));
      const correct = variant === 'base' ? answer : answer === 'A' ? 'B' : 'A';
      const record = {id:c.id, arm:row.arm, variant, correct, card:null};
      key.push(record);
      if (!graph.edges.length) continue;
      const card = digest(JSON.stringify([query,graph.nodes,graph.edges])).slice(0,12);
      const {layout, warnings} = chooseLayout(graph);
      Object.assign(record, {card, warnings});
      if (inputs.has(card)) continue;
      inputs.set(card,{card,...query});
      await renderArchitecture(path.join(figures,card + '.svg'), 'Diagram',layout,{xmlEscape});
    }
  }
  await save(path.join(out,'card-key.json'),key);
  await save(path.join(figures,'questions.json'),[...inputs.values()].sort((a,b)=>a.card.localeCompare(b.card)));
}

async function run() {
  const {values} = parseArgs({options:{out:{type:'string'}, papers:{type:'string'}}});
  if (!values.out) throw new Error('Specify a new output directory with --out.');
  const out = path.resolve(values.out);
  await mkdir(out);
  const files = ['scripts/paper-source.mjs', 'scripts/paper-relations.mjs', 'scripts/paper-layout.mjs',
    'scripts/paper-render.mjs', 'scripts/paper-tools.mjs', 'scripts/figweft.mjs', 'scripts/server.mjs',
    ...['cases.json','probe.mjs','papers.mjs','pilot.mjs','render-plans.mjs','mirror.mjs','score.mjs','report.mjs']
      .map(f=>path.relative(root,path.join(here,f)))];
  const fingerprints = {};
  for (const file of files) fingerprints[file] = digest(await readFile(path.join(root,file)));
  // The exported run can also be replayed from a directory without Git metadata.
  const git = (...args) => {
    const result = spawnSync('git',args,{cwd:root,encoding:'utf8'});
    return result.status === 0 ? result.stdout.trim() : null;
  };
  const head = git('rev-parse','--show-toplevel') === root ? git('rev-parse','HEAD') : null;
  await save(path.join(out,'run.json'),{started:new Date().toISOString(), node:process.version,
    platform:process.platform, arch:process.arch, head,
    status:head && git('status','--short','--untracked-files=all','--',...files), fingerprints});
  const rows = arms.flatMap(arm=>cases.map(c=>score(c,arm)));
  await save(path.join(out,'trials.json'),rows);
  const summary = {};
  for (const arm of arms) {
    const data = rows.filter(r=>r.arm===arm);
    summary[arm] = {overall:summarize(data), triggers:summarize(data.filter(r=>r.type!=='payload')),
      payloads:summarize(data.filter(r=>r.type==='payload'))};
  }
  await save(path.join(out,'summary.json'),summary);
  console.table(arms.map(arm=>({arm,...summary[arm].overall})));
  await cards(out,rows);
  if (values.papers) await originals(values.papers, out);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await run();
