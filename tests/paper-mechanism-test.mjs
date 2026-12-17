import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {paperTool} from '../scripts/paper-tools.mjs';
import {interpret} from '../scripts/paper-mechanism/evidence.mjs';
import {primary,retained,change,series,white} from '../scripts/paper-graphics/palette.mjs';

const examples={
  iteration:[
    'We propose iteration-level scheduling. The scheduler invokes one iteration of the engine at a time.',
    'Completed requests retire and waiting requests join after every iteration.',
    'Attention runs separately per request. The other operations are batched. We batch linear projections.',
  ],
  pipeline:[
    'We introduce pipeline parallelism across multiple devices. The model is split into pipeline stages.',
    'Successive microbatches execute in parallel. For example, consider four stages and three microbatches.',
  ],
  route:[
    'We introduce a mixture of experts layer in our transformer.',
    'The router assigns each token to two experts. The output is a weighted sum.',
  ],
  verify:[
    'We propose speculative decoding. A draft model proposes four tokens.',
    'The target checks these tokens in parallel and accepts a prefix. We reject the first invalid token.',
  ],
  prefix:[
    'We implement prefix caching for reused prompts.',
    'A radix tree returns the longest matching prefix. We reuse the cached KV state for its tokens.',
  ],
  partition:[
    'We partition optimizer states across GPUs.',
    'Our data parallel algorithm removes redundant copies of model parameters.',
  ],
  tiles:[
    'We present IO-aware attention. We load tiles from HBM to on-chip SRAM.',
    'Queries and keys are split into blocks. We use online softmax to update row statistics.',
  ],
};

async function run(t,paragraphs,options={}) {
  const dir=await mkdtemp(path.join(os.tmpdir(),'figweft-method-'));
  t.after(()=>rm(dir,{force:true,recursive:true}));
  const input_path=path.join(dir,'anonymous.tex');
  const output_path=path.join(dir,'overview.svg');
  await writeFile(input_path,'\\title{A neutral title}\n\\begin{document}\n\\section{Method}\n'+
    paragraphs.join('\n\n')+'\n\\end{document}\n');
  const call=(args={})=>paperTool(args.output_path?'paper_architecture':'paper_audit',
    {input_path,...shared,...args},{normalizeOutputPath:x=>x,xmlEscape:s=>s});
  const {theme,...shared}=options;
  const a=await paperTool('paper_audit',{input_path,...shared},{normalizeOutputPath:x=>x});
  const r=await call({output_path,...(theme && {theme})});
  assert.deepEqual(r.layout,a.layout);
  assert.deepEqual(r.mechanism,a.mechanism);
  return {dir,result:r,call,svg:await readFile(output_path,'utf8')};
}

for (const [kind,paragraphs] of Object.entries(examples)) {
  test('Auto chooses an evidence-backed '+kind+' operation from anonymous prose',async t=>{
    const {result:r,svg}=await run(t,paragraphs);
    assert.equal(r.view,'mechanism');
    assert.equal(r.mechanism.operation,kind);
    assert.equal(r.layout.candidates[0].metrics.text_issues,0);
    assert.ok(r.structure.regions.every(g=>g.evidence.length && g.evidence.every(id=>r.evidence.some(p=>p.id===id))));
    assert.match(svg,/data-evidence="p\d/);
    assert.doesNotMatch(svg, /(?:fill|stroke)="undefined"/);
    const trace=r.mechanism.illustration;
    if(kind==='iteration') {
      assert.deepEqual(trace.next,['B','C']);
      assert.equal(trace.splitAttention,true);
      assert.match(svg,/Attention A/);
    }
    if(kind==='pipeline') {
      assert.equal(trace.schedule.length,4);
      assert.equal(trace.inputs.length,3);
      trace.schedule.forEach((row,i)=>assert.deepEqual(row.slice(i,i+3),trace.inputs));
    }
    if(kind==='route') assert.deepEqual(trace.selected,[0,2]);
    if(kind==='verify') assert.deepEqual(trace.committed,['a','b','x']);
    if(kind==='prefix') assert.deepEqual(trace.suffix,['g','h']);
    if(kind==='partition') assert.equal(new Set(trace.owners).size,trace.ranks);
    if(kind==='tiles') assert.deepEqual(trace.consumed,[...trace.prior,trace.col]);
  });
}

test('Retained items keep their color across views and differ from new work and rejection',async t=>{
  const prefix=await run(t,examples.prefix);
  const verify=await run(t,examples.verify);
  const batch=await run(t,examples.iteration);
  assert.equal(new Set([primary.color,retained.color,change.color]).size,3);
  for(const [view,label,role] of [
    [prefix,'Cache hit',retained], [prefix,'New suffix',primary],
    [verify,'Accept prefix',retained], [verify,'Reject',change],
    [batch,'B continues',retained], [batch,'C joins',change],
  ]) assert.ok(view.svg.includes(`fill="${role.color}">${label}</text>`),label);
});

test('Light and solid cells both keep readable text contrast',()=>{
  function luminance(hex) {
    const channels=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255)
      .map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
    return channels[0]*0.2126 + channels[1]*0.7152 + channels[2]*0.0722;
  }
  for(const {color,fill} of [...series,retained]) {
    for(const light of [fill,white])
      assert.ok((luminance(light)+0.05)/(luminance(color)+0.05)>=4.5,color+' on '+light);
  }
});

test('Unsupported details and unrelated citations do not select an operation',async t=>{
  const p=examples.iteration.slice(0,2);
  const {result,svg}=await run(t,p);
  assert.equal(result.mechanism.illustration.splitAttention,false);
  assert.doesNotMatch(svg,/Attention|QKV|generated token/);
  for(const ps of Object.values(examples)){
    const rows=ps.map((text,i)=>({text,id:'p'+i,section:'Related work'}));
    assert.deepEqual(interpret(rows),[]);
    assert.deepEqual(interpret(rows.map(r=>({...r,text:'Unlike previous work, '+r.text.replaceAll('. ', ', '),section:'Method'}))),[]);
  }
  assert.deepEqual(interpret([{id:'p1',section:'Abstract',text:'We propose a speculative decoding service with a GPU.'}]),[]);
});

test('Source focus, layout replay, strict review and fallback options remain separate',async t=>{
  const {dir,call,result}=await run(t,[...examples.iteration,...examples.verify]);
  assert.equal(result.layout.candidates.length,2);
  const selected=await call({focus_evidence:['p4']});
  assert.equal(selected.mechanism.operation,'verify');
  const other=await call({output_path:path.join(dir,'alt.svg'),layout_id:result.layout.candidates.at(-1).id});
  assert.notEqual(other.mechanism.operation,result.mechanism.operation);
  const blocked=path.join(dir,'blocked.svg');
  await assert.rejects(call({output_path:blocked,semantic_check:'strict'}),/Strict semantic/);
  await assert.rejects(readFile(blocked),{code:'ENOENT'});
  await assert.rejects(call({output_path:blocked,layout_id:'absent'}),/Unknown layout/);
  await assert.rejects(call({focus_evidence:['p999']}),/existing passage/);
  await assert.rejects(call({view:'mechanism',graph:{}}),/without graph/);
  await assert.rejects(call({view:'mechanism',query:'waiting requests'}),/Insufficient evidence/);
});

test('New state histories determine ownership and orientation without drawing instructions',async t=>{
  const observations=[
    {event:'Read',state:[{owner:'Disk',items:['X','Y']}],evidence:['p1']},
    {event:'Cache',state:[{owner:'Disk',items:['X','Y']},{owner:'RAM',items:['Y']}],evidence:['p2']},
  ];
  const {result,call,svg}=await run(t,['Disk holds X and Y.','The worker copies Y to RAM.'],{observations,theme:'mono'});
  assert.equal(result.mode,'provided_observations');
  assert.equal(result.mechanism.operation,'replication');
  assert.equal(result.layout.candidates.length,2);
  assert.equal((await call({direction:'TB'})).direction,'TB');
  const moved=structuredClone(observations);
  moved[1].state[0].items=['X'];
  assert.equal((await call({observations:moved})).mechanism.operation,'placement');
  for(const [,hex] of svg.matchAll(/#([a-f\d]{6})\b/gi)) assert.equal(new Set(hex.match(/../g)).size,1);
  await assert.rejects(call({observations:[observations[0],{...observations[1],x:4}]}),/facts only/);
  await assert.rejects(call({observations:[observations[0],{...observations[1],evidence:['p999']}]}),/Cite existing/);
  await assert.rejects(call({observations:[observations[0],observations[0]]}),/No state changes/);
});
