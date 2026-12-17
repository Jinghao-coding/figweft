import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawn,execFile} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {composeDesign,designBrief} from '../scripts/paper-design.mjs';
import {paperTool} from '../scripts/paper-tools.mjs';
import {svg} from '../scripts/paper-graphics/scene.mjs';

const cli=fileURLToPath(new URL('../scripts/figweft.mjs',import.meta.url));
const server=fileURLToPath(new URL('../scripts/server.mjs',import.meta.url));
const input_path=fileURLToPath(new URL('../examples/paper-architecture/serving.tex',import.meta.url));
const base={
  title:'Two routes',message:'A hit can bypass a worker.',rationale:'Compare two paths. Violet identifies a cache hit.',
  width:660,height:240,palette:{hit:'#522F76',miss:'#EEC534',note:'#333333'},
  regions:[
    {label:'Keys',evidence:['p2'],marks:[
      {circle:[62,66,40],stroke:'note',text:'Key',size:17},
      {line:[[102,66],[170,66]],stroke:'note',arrow:'end'},
      {polygon:[[65,140],[94,187],[36,187]],stroke:'miss'},
    ]},
    {label:'Routing',evidence:['p2','p3'],marks:[
      {grid:[181,36,430,60],cols:2,gap:12,bold:true,cells:[{text:'Cached',fill:'hit'},{text:'Uncached',fill:'miss'}]},
      {box:[180,140,432,61],text:'Decode <A & B>',color:'note'},
    ]},
  ],
};
const passages=[{id:'p2'},{id:'p3'}];
const api={normalizeOutputPath:p=>p};
async function temp(t) {
  const dir=await mkdtemp(path.join(os.tmpdir(),'figweft-design-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return name=>path.join(dir,name);
}

test('Changing both palette and geometry on identical evidence changes the picture without selecting an operation',()=>{
  const first=composeDesign(base,passages);
  const xml=svg(first.s);
  assert.equal(first.metrics.text_issues,0);
  assert.equal(first.metrics.contrast_issues,0);
  assert.match(xml,/Decode &lt;A &amp; B&gt;/);
  assert.match(xml,/fill="#FFFFFF">Cached/);
  assert.match(xml,/fill="#181A1D">Uncached/);
  const other=structuredClone(base);
  other.palette={hit:'#D9E3AD',miss:'#153A2E',note:'#333333'};
  other.regions[0].marks=[{box:[10,40,125,100],text:'Key',fill:'miss',color:'miss'}];
  const second=composeDesign(other,passages);
  assert.equal(second.metrics.contrast_issues,1);
  const alternative=svg(second.s);
  assert.doesNotMatch(alternative,/<ellipse|#522F76|#EEC534/);
  assert.match(alternative,/fill="#D9E3AD"/);
  assert.match(alternative,/fill="#FFFFFF">Uncached/);
});

test('Independent text marks use the topmost filled surface underneath the actual label',()=>{
  const design=structuredClone(base);
  design.regions=[{label:'States',evidence:['p2'],marks:[
    {circle:[80,80,50],fill:'hit'},
    {box:[0,55,160,50],text:'A'},
    {polygon:[[150,160],[250,160],[200,20]],fill:'hit'},
    {box:[165,90,70,28],text:'B'},
    {box:[0,165,450,38],text:'C',align:'start',color:'hit'},
    {box:[321,90,70,28],text:'D',color:'miss'},
  ]}];
  const {s,warnings}=composeDesign(design,passages);
  assert.deepEqual(warnings,['Check text contrast: D']);
  assert.match(svg(s),/fill="#FFFFFF">A/);
  assert.match(svg(s),/fill="#FFFFFF">B/);
});

test('Untrusted model fields cannot redirect output, inject styles, overflow the canvas or invent passage IDs',async t=>{
  const file=await temp(t);
  const output_path=file('invalid.svg');
  for (const [change,pattern] of [
    [d=>d.output_path='new.svg',/Unsupported/],
    [d=>d.regions[0].marks[0].svg='<script>',/Unsupported/],
    [d=>d.regions[1].evidence=['p1234'],/existing passage/],
    [d=>d.palette.hit='url(http://invalid)',/palette/],
    [d=>d.regions[0].marks[0].fill='absent',/Unknown palette/],
    [d=>d.regions[1].marks[0].cells[0].box=[0,0,1,2],/Unsupported/],
    [d=>d.regions[1].marks[0].cols=0,/cols/],
    [d=>d.regions[0].marks[0].circle=[10,10,35],/outside/],
    [d=>d.regions[1].marks[1].box=[0,0,5,5],/Enlarge/],
  ]) {
    const design=structuredClone(base);
    change(design);
    await assert.rejects(paperTool('paper_architecture',{input_path,output_path,design},api),pattern);
  }
  for (const [options,pattern] of [[{view:'flow'},/composition/],[{graph:{}},/composition/],
    [{semantic_check:'strict'},/Strict semantic/],[{query:'evaluation'},/evidence|existing passage/]]) {
    await assert.rejects(paperTool('paper_architecture',{input_path,output_path,design:base,...options},api),pattern);
  }
  await assert.rejects(readFile(output_path),{code:'ENOENT'});
});

test('CLI replay uses the identical design and evidence, keeps grayscale optional and never calls a model on its own',async t=>{
  const file=await temp(t);
  const run=async(...args)=>JSON.parse((await promisify(execFile)(process.execPath,[cli,'paper',...args])).stdout).result;
  await writeFile(file('plan.json'),JSON.stringify(base));
  const brief=await run('brief',input_path);
  assert.equal(brief.omitted,0);
  assert.ok(brief.passages.some(p=>p.id==='p3'));
  await assert.rejects(run('audit',input_path,'--json','{"view":"model"}'),/requires an MCP client/);
  const args=[input_path,'--design',file('plan.json')];
  const audit=await run('audit',...args);
  assert.equal(audit.mode,'provided_design');
  assert.deepEqual(audit.design,base);
  assert.equal(audit.semantics.summary.review,2);
  for(const ext of ['svg','drawio']) {
    const result=await run('architecture',...args,'--output',file('new.'+ext));
    assert.deepEqual(result.layout,audit.layout);
    assert.deepEqual(result.evidence,audit.evidence);
    assert.deepEqual(result.design,base);
    const content=await readFile(file('new.'+ext),'utf8');
    assert.match(content,/#522F76/);
    assert.doesNotMatch(content,/undefined/);
    if (ext==='drawio') assert.equal(result.validation.valid,true);
  }
  await run('architecture',...args,'--output',file('print.svg'),'--json','{"theme":"mono"}');
  const mono=await readFile(file('print.svg'),'utf8');
  for(const [,hex] of mono.matchAll(/#([a-f\d]{6})\b/gi)) assert.equal(new Set(hex.match(/../g)).size,1);
});

test('Sampling excludes paths and unshown evidence and reports invalid model responses',async()=>{
  const excerpts=designBrief(Array.from({length:80},(_,i)=>({file:'/tmp/test.tex',id:'p'+i,text:'X'.repeat(1900)})));
  assert.ok(excerpts.omitted>0);
  assert.ok(excerpts.passages.every(p=>!('file' in p)));
  for(const text of ['not JSON','{"error":"Insufficient detail"}']) {
    await assert.rejects(paperTool('paper_audit',{input_path,view:'model'},
      {...api,sample:async()=>({content:{type:'text',text}})}),/complete JSON|Insufficient detail/);
  }
});

test('MCP model responses bypass the serial queue, match IDs, and respect client rejection and cancellation',{timeout:10000}, async t=>{
  const child=spawn(process.execPath,[server,'--isolated','design-'+process.pid],{stdio:['pipe','pipe','inherit']});
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  t.after(()=>{child.stdin.end();child.kill();});
  const send=msg=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n');
  const read=async()=>JSON.parse((await lines.next()).value);
  send({id:1,method:'initialize',params:{capabilities:{sampling:{}}}});
  assert.equal((await read()).id,1);
  const call=id=>send({id,method:'tools/call',params:{name:'paper_audit',arguments:{input_path,view:'model'}}});
  call(2);
  const request=await read();
  assert.equal(request.method,'sampling/createMessage');
  assert.ok(request.params.messages[0].content.text.includes('prefix keys'));
  assert.ok(!JSON.stringify(request.params).includes(input_path));
  send({id:'wrong',result:{}});
  send({id:3,method:'ping'});
  assert.equal((await read()).id,3);
  send({id:request.id,result:{model:'fixture',role:'assistant',content:{type:'text',text:JSON.stringify(base)}}});
  const result=(await read()).result.structuredContent;
  assert.equal(result.mode,'sampled_design');
  assert.deepEqual(result.design,base);
  call(4);
  send({id:(await read()).id,error:{code:-1,message:'deny'}});
  assert.match((await read()).result.structuredContent.error,/declined/);
  call(5);
  await read();
  send({method:'notifications/cancelled',params:{requestId:5}});
  assert.match((await read()).result.structuredContent.error,/cancelled/);
});
