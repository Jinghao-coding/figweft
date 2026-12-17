import {scene, heading, footer, ink, muted, white, blue, sky, peach, rust, rule, gold, amber} from '../../../scripts/paper-graphics/scene.mjs';
import {gpu, layers, queue, memory} from '../../../scripts/paper-graphics/hardware.mjs';

function scheduler(s) {
  const {group, rect, text, line} = s;
  group('scheduler','集中式调度器与先到先服务队列','p122','p300','p327');
  rect(46,131,592,364,'#F3F7FB',ink,2,8);
  rect(46,131,592,87,ink,'none',0,7);
  rect(46,207,592,11,ink);
  text(71,174,'集中式调度器',26,white,true,'start');
  text(284,175,'FCFS',19,'#C1DCED',true);
  queue(s,393,175,['F','E','D','C'],'#416383');

  group('cache-manager','统一管理每个请求的逻辑块与物理块映射','p122','p207','p327');
  text(72,255,'KV 缓存管理器',24,ink,true,'start');
  text(72,298,'为每个请求维护块表',19,muted,false,'start');
  for(let i=0;i<2;i++) {
    const x=368+i*133;
    const {name,light,color,rows}=requests[i];
    rect(x,232,111,24,light);
    text(x+55,244,'块表 '+name,17,color,true);
    rows.forEach(({physical},j)=>{
      const y=256+j*23;
      rect(x,y,111,23,white,rule,1);
      line([[x+54,y],[x+54,y+23]],rule,1);
      text(x+27,y+11,'L'+j,16,muted);
      text(x+82,y+11,'P'+physical,16,color,true);
    });
  }
  line([[342,321],[342,343]],muted,2.4);
  line([[342,343],[201,343],[201,371]],muted,2.4,'end');
  line([[342,343],[483,343],[483,371]],muted,2.4,'end');
  for(let i=0;i<2;i++) {
    const x=70+i*281;
    group(i?'gpu-allocator':'cpu-allocator',i?'GPU 块分配器':'CPU 块分配器','p296','p207');
    rect(x,374,263,98,white,rule,1.5,5);
    memory(s,x+15,405,i?blue:muted,i?sky:'#E6EFF4');
    text(x+179,405,i?'GPU 块分配器':'CPU 块分配器',19,ink,true);
    text(x+179,441,i?'分配显存块':'管理换出块',18,muted);
  }
}

function worker(s, i, y) {
  const {group, rect, text} = s;
  group('worker-'+i,'GPU Worker '+i,'p122','p327');
  rect(984,y,650,151,'#F0F6FC','#85ACCB',2,8);
  text(1007,y+29,'Worker '+i,23,ink,true,'start');
  text(1611,y+29,'本地存储部分注意力头的 KV',18,muted,false,'end');
  group('cache-engine-'+i,'缓存引擎 '+i,'p122','p206','p327');
  rect(1005,y+56,174,77,white,'#93B2CE',1.5,5);
  text(1092,y+78,'缓存引擎',19,blue,true);
  for(let j=0;j<4;j++) rect(1032+j*32,y+98,25,21,j===2?peach:sky,j===2?rust:blue,1,3);
  group('model-shard-'+i,'模型分片 '+i,'p327');
  rect(1193,y+56,187,77,'#FFF6DC','#E8BF70',1.5,5);
  layers(s,1207,y+71);
  text(1324,y+95,'模型分片 '+i,18,amber,true);
  group('worker-gpu-'+i,'GPU '+i,'p327');
  gpu(s,1403,y+51,i,'#71CCF8');
}

function communication(s) {
  const {text,line} = s;
  s.group('iteration','每轮广播输入与块表，返回采样结果','p327');
  text(806,158,'每轮广播',22,blue,true);
  text(806,193,'输入 token ID 和块表',20,ink);
  line([[639,221],[981,221]],blue,3.2,'end');
  line([[938,221],[938,417],[981,417]],blue,3.2,'end');
  s.circle(938,221,5,blue);
  line([[983,263],[907,263]],white,9);
  line([[983,263],[907,263],[907,461],[983,461]],rust,3.2);
  line([[907,363],[641,363]],rust,3.2,'end');
  s.circle(907,363,5,rust);
  text(773,333,'返回采样 token',20,rust,true);
  text(773,413,'各 GPU 的块映射一致',19,muted);
  text(773,444,'各自存储 KV 分片',19,muted);
  line([[1507,285],[1507,341]],ink,2.6,'both');
  text(1474,312,'All-reduce 同步中间结果',19,ink,true,'end');
}

const requests = [
  {name:'A', color:blue, light:sky, rows:[
    {physical:7,tokens:['Four','score','and','seven']},
    {physical:1,tokens:['years','ago','our','fathers']},
    {physical:3,tokens:['brought']},
  ]},
  {name:'B', color:rust, light:peach, rows:[
    {physical:5,tokens:['It','was','the','best']},
    {physical:2,tokens:['of','times']},
  ]},
];

function slots(s, x, y, width, height, req, row) {
  for(let i=0;i<4;i++) {
    const token=row?.tokens[i], left=x+i*width;
    const fill=token==='brought'?gold:token?req.light:req?white:'#ECF1F5';
    s.rect(left,y-height/2,width,height,fill,req?req.color:rule,1.25);
    if(token) s.text(left+width/2,y,token,17,ink,token==='brought');
    else if (req) s.line([[left+width/2-6,y],[left+width/2+6,y]],req.color,1.8);
  }
}

const physY = index => 662+index*35;
const logY = index => 728+index*54;

function physicalMemory(s) {
  s.group('physical-blocks','按实际编号排列的 GPU 显存块','p204','p205','p207','p218');
  s.text(840,618,'GPU 显存中的物理 KV 块',22,ink,true);
  for(let index=0;index<9;index++){
    const req=requests.find(r=>r.rows.some(row=>row.physical===index));
    const row=req?.rows.find(r=>r.physical===index);
    const y=physY(index);
    s.rect(641,y-15,50,30,req?.color||'#DDE6ED');
    s.text(666,y,'P'+index,17,req?white:muted,true);
    slots(s,691,y,87,30,req,row);
  }
}

function mappings(s, req, right) {
  const {group, rect, text, line}=s;
  const {name,color,light,rows}=req;
  const x=right?1142:46;
  group('request-'+name,'请求 '+name+' 的逻辑块与块表','p204','p205','p215','p218');
  text(x,623,'请求 '+name,24,color,true,'start');
  text(x+113,624,right?'6 个 token':'9 个 token',19,muted,false,'start');
  const l=x+(right?132:0), table=x+(right?0:360);
  rect(l,657,352,44,light);
  text(l+176,679,'逻辑 KV 块',19,color,true);
  rect(table,657,132,44,ink);
  text(table+66,679,'块表',19,white,true);
  rows.forEach((row,i)=>{
    const y=logY(i);
    text(l+20,y,'L'+i,18,color,true);
    slots(s,l+44,y,77,42,req,row);
    rect(table,y-21,132,42,'#F0F5F8');
    text(table+(right?99:33),y,row.tokens.length+'/4',18,muted);
    text(table+(right?33:99),y,'P'+row.physical,19,color,true);
    line([[table+66,y-12],[table+66,y+12]],rule,1.3);
  });
  // White halos keep the two independent translations legible at crossings.
  rows.forEach(({physical},i)=>{
    const from=right?1138:542, to=right?1042:638, sign=right?-1:1;
    const y=logY(i), target=physY(physical);
    const path=[[from,y],[from+sign*13,y],[to-sign*19,target],[to,target]];
    line(path,white,8);
    line(path,color,2.45,'end');
  });
  if (!right) {
    text(x,906,'L1 填满后，分配 P3 存放 brought 的 KV。',20,color,true,'start');
    text(x,942,'P3 已用 1 个槽位，剩下 3 个可继续写入。',18,muted,false,'start');
  } else {
    text(x,865,'逻辑相邻，物理位置可以分散。',20,color,true,'start');
    text(x,905,'L0 和 L1 分别映射到 P5 和 P2。',18,muted,false,'start');
    text(x,942,'两请求在同一显存池中占用不同的块。',18,muted,false,'start');
  }
}

export function vllm() {
  const s=scene('vLLM · 调度与分页式 KV 缓存',
    '集中调度器向 GPU 工作进程广播 token ID 和块表。请求 A 映射到物理块 7、1、3，请求 B 映射到 5、2。');
  heading(s,'vLLM',205,'调度与分页式 KV 缓存');
  s.text(1634,55,'张量并行示例   /   两个 GPU Worker',21,muted,true,'end');
  scheduler(s);
  worker(s,0,131);
  worker(s,1,344);
  communication(s);
  s.group('legend','分页映射图例','p204','p207');
  s.line([[46,525],[1634,525]],rule,1.5);
  s.text(46,563,'PagedAttention',27,ink,true,'start');
  s.text(268,563,'本例每块容纳 4 个 token 的 KV',21,muted,false,'start');
  for (const [x,fill,stroke,name] of [
    [850,gold,amber,'新写入'], [1020,white,blue,'块内空位'], [1210,'#ECF1F5',rule,'空闲块'],
  ]) {
    s.rect(x,552,33,22,fill,stroke,1.2);
    if(fill===white) s.line([[x+10,563],[x+23,563]],blue,1.8);
    s.text(x+45,563,name,18,muted,false,'start');
  }
  s.text(1634,563,'4/4 表示该块已满',18,muted,false,'end');
  physicalMemory(s);
  requests.forEach((req,i)=>mappings(s,req,i===1));
  footer(s,'显存格中的单词表示对应 token 的 KV。P0、P4、P6 和 P8 尚未分配。','vLLM   /   SOSP 2023    ·    Figs. 4, 6–7, §4.6');
  return s;
}
