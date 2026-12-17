import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cases, bit, field, save, digest } from './papers.mjs';

const out = process.argv[2];
const load = async name => JSON.parse(await readFile(path.join(out,name),'utf8'));
const first = await load('questions.json');
const manifest = await load('manifest.json');
const second = [], mirrored = [], key = [];
for (const {card,id,arm} of manifest) {
  const c = cases.find(c=>c.id===id);
  const fact = c.facts[1-bit('route-'+id)];
  const choices = c.facts.map(rr=>rr[field(c)]);
  if (bit('other-order-'+id)) choices.reverse();
  const tag = digest('other-'+card).slice(0,12);
  const answer = choices[0]===fact[field(c)]?'A':'B';
  const query = {source:fact.source,target:fact.target,field:field(c),A:choices[0],B:choices[1]};
  key.push({card:tag,first:card,id,arm,answer});
  second.push({card:tag,...query});
  const swap = ({source,target,field,A,B})=>({source,target,field,A:B,B:A});
  mirrored.push({card, questions:[swap(first.find(p=>p.card===card)),swap(query)]});
}
await save(path.join(out,'second-key.json'),key);
await save(path.join(out,'second.json'),second.sort((a,b)=>a.card.localeCompare(b.card)));
mirrored.sort((a,b)=>a.card.localeCompare(b.card));
for (const i of [0,1]) {
  await save(path.join(out,'r'+(i+1)+'.json'),mirrored.map(m=>({card:m.card,...m.questions[i]})));
}
