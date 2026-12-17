// Replay frozen, independently produced plans against the actual papers.
// Common routing and format for both prompts. No edits to proposed labels.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cases, digest, question, save } from './papers.mjs';
import { readPaper } from '../../scripts/paper-source.mjs';

const [pdfDir, target] = process.argv.slice(2);
if (!pdfDir || !target) throw new Error('Specify the paper directory and a new output directory.');
const out = path.resolve(target);
await mkdir(out);
const cli = fileURLToPath(new URL('../../scripts/figweft.mjs',import.meta.url));
const questions = [], manifest = [];

function graphFrom(edges) {
  const ids = new Map();
  function register(name) {
    if (!ids.has(name)) ids.set(name, 'n' + (ids.size + 1));
    return ids.get(name);
  }
  const links = edges.map(e => ({
    source:register(e.source), target:register(e.target),
    label:e.label ?? [e.when,e.payload].filter(Boolean).join(' · '), evidence:e.evidence,
  }));
  const nodes = [...ids].map(([label,id])=>({id,label}));
  return {nodes,edges:links};
}

for (const arm of ['m','j']) {
  const plans = JSON.parse(await readFile(new URL('observations/plan-' + arm + '.json', import.meta.url)));
  for (const c of cases) {
    const input = path.resolve(pdfDir,c.id + '.pdf');
    if (digest(await readFile(input)) !== c.sha256) throw new Error('Wrong source: ' + c.id);
    const graph = graphFrom(plans[c.id]);
    const paper = await readPaper(input);
    const allowed = new Set(paper.passages.filter(p => c.pages.includes(p.page)).map(p=>p.id));
    const outside = graph.edges.flatMap(e => e.evidence.filter(id => !allowed.has(id)));
    const {query,answer} = question(c,c.id);
    const card = digest(JSON.stringify(graph)).slice(0,12);
    const output = path.join(out,card + '.svg');
    const record = {arm,id:c.id,card,answer,outside};
    try {
      const bytes = execFileSync(process.execPath, [cli,'paper','architecture',input,'--output',output,
        '--json',JSON.stringify({graph}), '--isolated','research-' + card], {encoding:'utf8',stdio:'pipe'});
      const {result} = JSON.parse(bytes);
      Object.assign(record,{warnings:result.warnings, evidence:result.evidence, graph:result.graph});
      questions.push({card,...query});
    } catch (e) {
      record.error = e.stderr || e.message;
      console.error(c.id,arm,record.error);
    }
    manifest.push(record);
  }
}
await save(path.join(out,'manifest.json'),manifest);
await save(path.join(out,'questions.json'),questions.sort((a,b)=>a.card.localeCompare(b.card)));
console.log(questions.length + ' diagrams. Issues:',manifest.filter(m => m.error || m.outside.length || m.warnings?.length)
  .map(({arm,id,outside,warnings})=>({arm,id,outside,warnings})));
