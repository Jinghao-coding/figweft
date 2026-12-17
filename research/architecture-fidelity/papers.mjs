import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readPaper } from '../../scripts/paper-source.mjs';
import { inferArchitecture } from '../../scripts/paper-relations.mjs';
import { matches, namedFacts } from './probe.mjs';

export const cases = JSON.parse(await readFile(new URL('cases.json', import.meta.url), 'utf8'));
export const digest = data => createHash('sha256').update(data).digest('hex');
export const save = (file, data) => writeFile(file, JSON.stringify(data, null, 2) + '\n', {flag:'wx'});
export const bit = key => parseInt(digest(key)[0], 16) % 2;
export const field = c => c.type === 'payload' ? 'payload' : 'when';

export function question(c, key) {
  const first = bit('route-' + key);
  const {source, target} = c.facts[first];
  const choices = c.facts.map(f => f[field(c)]);
  // Keep the first question and option order identical across the three reading conditions.
  const order = cases.map(row => row.id).sort((a, b) => digest(a).localeCompare(digest(b)));
  const correctIndex = key === c.id ? Number(order.indexOf(key) >= order.length / 2) : bit('position-' + key);
  if (first !== correctIndex) choices.reverse();
  const answer = choices.indexOf(c.facts[first][field(c)]) ? 'B' : 'A';
  return { query: { source, target, field: field(c), A: choices[0], B: choices[1] }, answer };
}

// Only this optional pass needs the full papers. Generate separate input
// directories for the two readers, with the answer key kept elsewhere.
export async function originals(pdfDir, out) {
  const records = [], prompts = [], key = {};
  const sourceDir = path.join(out, 'pages');
  await mkdir(sourceDir, {recursive:true});
  for (const c of cases) {
    const file = path.resolve(pdfDir, c.id + '.pdf');
    const sha256 = digest(await readFile(file));
    if (sha256 !== c.sha256) throw new Error('Different PDF edition: ' + c.id);
    const paper = await readPaper(file);
    const pages = paper.passages.filter(p => c.pages.includes(p.page));
    const anchor = pages.filter(p => p.text.normalize('NFKC').toLowerCase().includes(c.anchor.toLowerCase()));
    if (anchor.length !== 1) throw new Error('Recheck source anchor: ' + c.id);
    const pageText = pages.map(p => '[' + p.id + ' page ' + p.page + '] ' + p.text).join('\n\n');
    await writeFile(path.join(sourceDir, c.id + '.txt'), pageText + '\n', {flag:'wx'});
    function analyze(passages) {
      const graph = inferArchitecture({passages});
      const hit = matches(c.facts, namedFacts(graph), true);
      return {passages: passages.length, endpointHits: hit, ...graph};
    }
    const {query, answer} = question(c, c.id);
    key[c.id] = answer;
    prompts.push({id:c.id, ...query});
    records.push({id:c.id, sha256, anchor:anchor[0].id, pages:c.pages,
      full: analyze(paper.passages), selected: analyze(pages), sourceWarnings: paper.warnings});
  }
  await save(path.join(out, 'questions.json'), prompts);
  await save(path.join(out, 'paper-key.json'), key);
  await save(path.join(out, 'pdf-results.json'), {pdftotext:spawnSync('pdftotext',['-v'],{encoding:'utf8'}).stderr.split(/\r?\n/)[0], records});
}
