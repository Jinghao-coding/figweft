import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { paperTool } from '../scripts/paper-tools.mjs';
import { inferStructure } from '../scripts/paper-structure.mjs';
import { layerLayouts } from '../scripts/paper-bands.mjs';
import { composeLayers } from '../scripts/paper-layer-render.mjs';
import { drawio } from '../scripts/paper-graphics/drawio.mjs';
import { primary } from '../scripts/paper-graphics/palette.mjs';

const membership = 'The user layer contains a client and a gateway. The service layer contains a scheduler and a worker.';
const transfers = 'The client sends tasks to the scheduler. The scheduler sends weights to the worker. The scheduler sends orders to the worker.';
const owned = 'The worker maintains a queue.';
const infer = (...parts) => inferStructure(parts.map((text,i)=>({text,section:'System design',id:'p'+(i+1)})));

test('The same paper can change its layers, glyphs and links by changing only its body', () => {
  const a = infer(membership, transfers, owned);
  assert.equal(a.adequate,true);
  assert.deepEqual(a.layers.map(b=>b.label),['User layer','Service layer']);
  assert.deepEqual(a.nodes.find(n=>n.id==='worker').details,[{kind:'queue',label:'Queue',evidence:['p3']}]);
  assert.deepEqual(a.edges.filter(e=>e.source==='scheduler').map(e=>e.label).sort(),['orders','weights']);
  const b = infer(transfers, 'The worker does not use a queue. The worker sends data to the GPU.');
  assert.deepEqual(b.layers.map(b=>b.id), ['access','control','execution','devices']);
  assert.equal(b.nodes.find(n=>n.id==='worker').details,undefined);
  assert.equal(b.nodes.find(n=>n.id==='gpu').kind,'gpu');
  assert.ok(!a.nodes.some(n=>n.kind==='gpu'));
  assert.ok(b.edges.every(e=>e.evidence.length));
  assert.equal(infer(membership).adequate,false);
});

test('Repeated unfamiliar roles and explicit predicates yield a new graph without a manifest',()=>{
  const g = infer('The master assigns records to mosaic servers.',
    'As with other machines, traffic does not pass through the master: clients communicate directly with mosaic servers for reads and writes.',
    'The mosaic servers maintain data.');
  assert.ok(g.adequate);
  assert.equal(g.nodes.find(n=>n.id==='mosaic-server').kind,'server');
  assert.deepEqual(g.edges.map(e=>e.target),['mosaic-server','mosaic-server']);
  assert.ok(!g.edges.some(e=>e.target==='master'));
});

test('Unrelated work and negation do not create diagram contents',()=>{
  const g = inferStructure([{id:'p1',section:'Design',text:transfers},
    {id:'p2',section:'Related work',text:'The worker sends batches to the GPU.'},
    {id:'p3',section:'Design',text:'The scheduler never sends requests to a cache.'}]);
  assert.deepEqual(g.nodes.map(n=>n.id).sort(),['client','scheduler','worker']);
});

test('Layered layouts bind connectors to components in either orientation',()=>{
  const g = infer(membership,transfers,owned);
  for (const direction of ['LR','TB']) {
    const [choice]=layerLayouts(g,direction,1.5);
    assert.equal(choice.direction,direction);
    const xml=drawio(composeLayers(choice.layout,'Demo',[],'auto'));
    for(const e of g.edges) assert.ok(xml.includes('source="node-'+e.source+'" target="node-'+e.target+'"'));
    assert.equal(choice.metrics.overlaps,0);
  }
});

async function fixture(t) {
  const dir=await mkdtemp(path.join(os.tmpdir(),'figweft-layers-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=name=>path.join(dir,name);
  const input_path=file('anonymous.tex');
  await writeFile(input_path,'\\title{A new architecture}\n\\begin{document}\n\\section{System design}\n'+
    [membership,transfers,owned].join('\n\n')+'\n\\end{document}\n');
  const run=(options={})=>paperTool(options.output_path?'paper_architecture':'paper_audit',
    {input_path,...options},{normalizeOutputPath:p=>p,xmlEscape:s=>s});
  return {file,run};
}

test('Auto audit, rendering and JSON replay agree, including isolated declared members',async t=>{
  const {file,run}=await fixture(t);
  const a=await run();
  assert.equal(a.view,'layered');
  const graph=JSON.parse(JSON.stringify(a.graph));
  const b=await run({graph,output_path:file('overview.svg')});
  assert.deepEqual(a.structure,b.structure);
  assert.deepEqual(a.layout,b.layout);
  const xml=await readFile(file('overview.svg'),'utf8');
  assert.match(xml,/data-evidence="p\d/);
  assert.ok(xml.includes(`stroke="${primary.color}"`));
  const panels=[...xml.matchAll(/<g id="layer-\d+"[^>]*><title>.*?<\/title>\s*<rect [^>]*fill="([^"]+)"/g)];
  assert.equal(panels.length,a.structure.layers.length);
  assert.equal(new Set(panels.map(m=>m[1])).size,1);
  const layout_id=a.layout.candidates.at(-1).id;
  const result=await run({theme:'mono',output_path:file('mono.svg'),layout_id});
  assert.equal(result.layout.selected,layout_id);
  for (const [,hex] of (await readFile(file('mono.svg'),'utf8')).matchAll(/#([a-f\d]{6})\b/gi))
    assert.equal(new Set(hex.match(/../g)).size,1);
  graph.edges[0].label='replacement';
  assert.equal((await run({graph})).graph.edges[0].label,'replacement');
  await assert.rejects(run({graph,semantic_check:'strict',output_path:file('blocked.svg')}),/Strict semantic/);
  await assert.rejects(readFile(file('blocked.svg')), {code:'ENOENT'});
  graph.edges[0].evidence=['p9999'];
  await assert.rejects(run({graph}),/existing passage/);
  assert.equal((await run({view:'flow'})).view,'flow');
  await assert.rejects(run({view:'unknown'}),/Choose view/);
});

test('Chinese layer membership and queue ownership retain the source vocabulary',()=>{
  const graph = infer('接入层包含客户端和网关。服务层包含调度器和工作节点。',
    '客户端将请求发送给调度器。调度器将任务发送给工作节点。工作节点维护一个队列。');
  assert.deepEqual(graph.layers.map(l=>l.label), ['接入层','服务层']);
  assert.ok(graph.layers[0].members.includes('gateway'));
  assert.deepEqual(graph.edges.map(e=>e.label),['请求','任务']);
  assert.equal(graph.nodes.find(n=>n.id==='worker').details[0].label,'队列');
});

test('Renaming a file or giving it a different title cannot select a layout or a graph',async t=>{
  const {run,file}=await fixture(t);
  const a=await run();
  const input_path=file('another.tex');
  await writeFile(input_path,(await readFile(file('anonymous.tex'),'utf8')).replace('A new architecture','Unrelated heading'));
  const b=await run({input_path});
  for (const key of ['graph','layout','view']) assert.deepEqual(b[key],a[key]);
  assert.deepEqual(b.structure.layers,a.structure.layers);
  assert.deepEqual(b.structure.glyphs,a.structure.glyphs);
});

test('Deployment, delegation, queue policies and conditional resource assignment are explicit relations',()=>{
  const hosted=infer('Each group hosts several model replicas. The controller dispatches a request to the group with the lowest load.',
    'Each group manages a FIFO queue. The parameter server hosts the master copy of the model.');
  assert.ok(hosted.edges.some(e=>e.target==='group' && e.condition==='Group with the lowest load'));
  assert.ok(hosted.edges.some(e=>e.target==='model-replica' && e.label==='hosts'));
  assert.ok(!hosted.edges.some(e=>e.target==='master'));
  assert.equal(hosted.nodes.find(n=>n.id==='group').details[0].kind,'queue');
  const scheduling=infer('Unlike previous systems, we have a new design. The scheduler schedules jobs from a queue.',
    'When a job starts, the controller relies on the scheduler to allocate GPUs.',
    'Whenever a new container is created, the scheduler assigns it to a GPU.');
  assert.ok(scheduling.edges.some(e=>e.source==='queue' && e.target==='scheduler'));
  assert.ok(scheduling.edges.some(e=>e.target==='scheduler' && e.label==='delegates' && e.condition==='When a job starts'));
  assert.ok(scheduling.edges.some(e=>e.target==='gpu' && e.label==='container' && e.condition==='Whenever a new container is created'));
  assert.ok(!infer('The jobs are not packaged in containers.').edges.length);
});
