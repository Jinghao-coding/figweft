// Replay two reviewed compositions. Recheck anchors before writing because
// passage IDs can drift when the PDF edition or the text extractor changes.
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { cases, digest, save } from '../../../research/architecture-fidelity/papers.mjs';
import { readPaper } from '../../../scripts/paper-source.mjs';
import { atomicWrite } from '../../../scripts/file-access.mjs';
import { distserve } from './distserve.mjs';
import { vllm } from './vllm.mjs';
import { svg } from '../../../scripts/paper-graphics/scene.mjs';
import { drawio } from '../../../scripts/paper-graphics/drawio.mjs';

const figures = [
  {
    id:'distserve', compose:distserve, figures:[{page:9, number:6}],
    anchors:{
      p17:'first token of the response', p45:'complete copy of model weights',
      p85:'receives the KV caches', p106:'between corresponding layers',
      p107:'queuing buffer', p123:'Figure 6', p124:'RESTful API', p152:'NCCL',
    },
    illustration:'请求、队列顺序、GPU 数量与编号为示例。各阶段展示不同时刻的状态。',
  },
  {
    id:'vllm', compose:vllm, figures:[{page:5, number:4},{page:6, number:6},{page:6, number:7}],
    anchors:{
      p122:'centralized scheduler', p204:'Figure 7', p205:'Figure 6',
      p206:'PagedAttention kernel', p207:'filled positions', p215:'7 and 1',
      p218:'physical block 3', p296:'CPU block allocator', p300:'FCFS', p327:'attention heads',
    },
    illustration:'队列和 Worker 数量为示例。块编号、槽位和 token 顺序取自论文图 6 和图 7。',
  },
];

async function prepare(dir, {id, compose, figures, anchors, illustration}) {
  const pdf = path.resolve(dir, id + '.pdf');
  const {title, venue, url, sha256} = cases.find(c => c.id === id);
  if (digest(await readFile(pdf)) !== sha256) throw new Error('Check PDF edition for ' + id);
  const {passages} = await readPaper(pdf);
  const diagram = compose();
  const groups = diagram.groups.filter(g => g.evidence.length).map(({id, label, evidence}) => ({
    id, label, evidence, pages:[...new Set(evidence.map(key => {
      const passage = passages.find(p => p.id === key);
      if (!anchors[key] || !passage?.text.normalize('NFKC').includes(anchors[key])) {
        throw new Error('Recheck ' + pdf + ' passage ' + key);
      }
      return passage.page;
    }))],
  }));
  return {id, diagram, source:{title, venue, url, sha256, figures, illustration, groups}};
}

const [dir, out] = process.argv.slice(2);
if (!dir || !out) throw new Error('Supply a PDF directory and a new output directory.');
const prepared = await Promise.all(figures.map(f => prepare(dir, f)));
await mkdir(out);
for (const {id, diagram, source} of prepared) {
  await atomicWrite(path.join(out, id + '.svg'), svg(diagram));
  await atomicWrite(path.join(out, id + '.drawio'), drawio(diagram));
  await save(path.join(out, id + '.sources.json'), source);
  console.log(id, diagram.groups.length, 'groups,', source.groups.length, 'linked to paper passages');
}
