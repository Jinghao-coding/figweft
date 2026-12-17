// Join the frozen predictions to regenerated stimuli. Keep abstentions and
// missing drawings in the denominator. A mirrored prompt is a robustness check.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { save, cases, question } from './papers.mjs';

const [out, figs] = process.argv.slice(2);
const load = async (base, name) => JSON.parse(await readFile(path.join(base,name),'utf8'));
const observed = async name => JSON.parse(await readFile(new URL('observations/'+name+'.json', import.meta.url),'utf8'));
const answers = await observed('responses');
const first = await observed('reads');
const other = await observed('second');
const reverse = await observed('reversed');
const rows = await load(figs,'manifest.json');
const prompts = await load(figs,'questions.json');
const second = await load(figs,'second-key.json');
const more = await load(figs,'second.json');
const mirrored = await Promise.all(['r1.json','r2.json'].map(name=>load(figs,name)));
const cards = await load(out,'card-key.json');
const source = await load(out,'pdf-results.json');
const controlled = await load(out,'summary.json');
const count = (items,test) => items.filter(test).length;
const swap = a => ({A:'B',B:'A',U:'U'})[a];
const tally = items => Object.fromEntries(['correct','incorrect','unreadable','absent'].map(s=>[s,count(items,x=>x===s)]));
function judge(predicted, truth) {
  assert.ok(['A','B','U'].includes(predicted));
  return predicted === 'U' ? 'unreadable' : predicted === truth ? 'correct' : 'incorrect';
}
const results = {controlled, source:{}, prior:{}, simulated:{}, plans:{}, details:[]};
assert.equal(source.records.length,cases.length);
for (const mode of ['full','selected']) {
  const graphs = source.records.map(r=>r[mode]);
  results.source[mode] = {nonempty:count(graphs,g=>g.edges.length>0),
    edges:graphs.reduce((n,g)=>n+g.edges.length,0),literalPairs:graphs.flatMap(g=>g.endpointHits).filter(Boolean).length};
}
for (const mode of ['noText','withText']) results.prior[mode] = tally(cases.map(c=>
  judge(mode==='withText' ? answers[mode][c.id][0] : answers[mode][c.id], question(c,c.id).answer)));
for (const arm of ['local','bound']) {
  const inputs = cards.filter(r=>r.arm===arm);
  assert.equal(inputs.length, cases.length * 2);
  const grades = inputs.map(r=>r.card ? judge(answers.cards[r.card],r.correct) : 'absent');
  const ids = new Set(inputs.map(r=>r.card).filter(Boolean));
  results.simulated[arm] = {...tally(grades), uniqueCards:ids.size,
    uniqueAbstentions:count([...ids],id=>answers.cards[id]==='U')};
}
assert.equal(rows.length,2*cases.length);
for (const row of rows) {
  const {card,arm,id,answer} = row;
  assert.ok(!row.error && !row.outside.length && row.graph.edges.every(e=>e.evidence.length));
  const k = second.find(s=>s.first===card);
  const qs = [prompts.find(q=>q.card===card),more.find(q=>q.card===k.card)];
  assert.equal(k.id,id);
  assert.equal(k.arm,arm);
  const reference = cases.find(c=>c.id===id);
  assert.equal(new Set(qs.map(q=>JSON.stringify([q.source,q.target]))).size,2);
  const scores = qs.map((q,i)=>{
    assert.deepEqual(mirrored[i].find(p=>p.card===card),{...q,card,A:q.B,B:q.A});
    const value = i ? other[k.card] : first.choice[card];
    const rev = swap(reverse[i][card]);
    const truth = i ? k.answer : answer;
    const fact = reference.facts.find(f=>f.source===q.source && f.target===q.target);
    assert.equal(q[truth],fact[q.field]);
    const correct = judge(value,truth);
    const repeat = judge(rev,truth);
    return {source:q.source, target:q.target, field:q.field, expected:q[truth], options:[q.A,q.B],
      choice:value, reversed:reverse[i][card], correct, repeat, agreed:value===rev,
      robust:correct==='correct' && repeat==='correct', ...(i===0 && {open:first.open[card]})};
  });
  const svg = await readFile(path.join(figs,card+'.svg'),'utf8');
  const [,w,h] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  results.details.push({card,arm,id,scores,area:Number(w)*Number(h),edges:row.graph.edges.length,
    chars:row.graph.edges.reduce((n,e)=>n+[...e.label].length,0), warnings:row.warnings});
}
for (const arm of ['m','j']) {
  const group = results.details.filter(r=>r.arm===arm);
  assert.equal(new Set(group.map(r=>r.id)).size,cases.length);
  const all = group.flatMap(r=>r.scores);
  const sum = key => group.reduce((n,r)=>n+r[key],0);
  results.plans[arm]={initial:tally(all.map(s=>s.correct)),mirrored:tally(all.map(s=>s.repeat)),
    agreed:count(all,s=>s.agreed),firstOnly:count(group,r=>r.scores[0].correct==='correct'),
    both:count(group,r=>r.scores.every(s=>s.correct==='correct')),
    robustFacts:count(all,s=>s.robust),robustPapers:count(group,r=>r.scores.every(s=>s.robust)),
    edges:sum('edges'),labelCharacters:sum('chars'),canvasArea:sum('area')};
}
await save(path.join(out,'results.json'),results);
for (const section of ['source','prior','simulated','plans']) console.log(section,results[section]);
