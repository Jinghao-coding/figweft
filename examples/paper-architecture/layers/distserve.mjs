import { scene, heading, footer, ink, muted, white, blue, sky, peach, rust, violet, amber } from '../../../scripts/paper-graphics/scene.mjs';
import { gpu, layers, queue, kv, step } from '../../../scripts/paper-graphics/hardware.mjs';

function ingress(s) {
  const {rect, text, line, circle} = s;
  s.group('api', '不同长度的提示词经 API 进入系统', 'p124', 'p152');
  text(46,143,'请求',21,ink,true,'start');
  text(111,143,'输入 token',19,muted,false,'start');
  [7,4,6].forEach((n,i)=>{
    text(64,178+i*31,'ABC'[i],18,blue,true);
    for(let j=0;j<n;j++) rect(101+j*23,168+i*31,19,20,sky,blue,1.2,2);
  });
  line([[267,208],[328,208]],ink,3,'end');
  text(387,143,'API 前端',21,ink,true);
  for(let i=0;i<3;i++) {
    const y=168+i*29;
    rect(343,y,88,24,'#EDF4F9',ink,1.8,3);
    for(let j=0;j<3;j++) line([[354+j*6,y+7],[354+j*6,y+17]],muted,2);
    circle(416,y+12,4,rust);
  }
  line([[439,208],[505,208]],ink,3,'end');
}

function controller(s) {
  const {rect, text, line} = s;
  s.group('controller','两次调度依次发生', 'p107');
  rect(512,134,656,121,ink,'none',0,10);
  text(549,174,'集中式控制器',28,white,true,'start');
  text(549,218,'先到先服务  FCFS',21,'#C6DEEF',false,'start');
  line([[786,156],[786,233]],'#607E95',1.5);
  text(916,166,'调度队列',20,'#D0E3F0',true,'start');
  text(1129,166,'队首',17,'#D0E3F0',false,'end');
  queue(s,916,213,['C','B','A'],'#416383');
  line([[673,255],[673,277],[346,277],[346,348]],ink,3.6,'end');
  line([[1007,255],[1007,277],[1334,277],[1334,348]],ink,3.6,'end');
  step(s,388,311,1,'到达时选队列最短的预填充实例',blue);
  step(s,970,311,2,'预填充后选负载最低的解码实例',rust);

  s.group('outputs','输出序列的两个阶段','p17','p152');
  line([[1168,192],[1245,192]],ink,3,'end');
  text(1259,143,'请求 A 的输出序列',21,ink,true,'start');
  ['y₁','y₂','y₃','y₄','…','yₙ'].forEach((t,i)=>{
    const x=1259+i*63;
    rect(x,171,54,42,i?peach:sky,i?rust:blue,1.5,5);
    text(x+27,191,t,23,i?rust:blue,true);
  });
  line([[1259,221],[1313,221]],blue,2);
  line([[1322,221],[1628,221]],rust,2);
  text(1286,242,'首个',18,blue,true);
  text(1475,242,'逐步解码',18,rust,true);
}

function pool(s, x, prefill) {
  const {rect, line, text, group} = s;
  const firstGPU=prefill?0:2;
  const key=prefill?'prefill':'decoding';
  const name=prefill?'预填充':'解码';
  const color=prefill?blue:rust, tint=prefill?sky:peach;
  const face=prefill?'#F1F7FE':'#FFF6EE', light=prefill?'#A4C8EC':'#F4BA94';
  group(key+'-instances', name+'实例池', 'p45','p107','p123');
  // Stagger the back edges away from the transfer channel.
  const offset=prefill?1:-1;
  rect(x+offset*22,352,588,567,tint,light,2,9);
  rect(x+offset*11,363,588,575,face,light,2,9);
  rect(x,374,588,582,white,color,2.4,9);
  rect(x+1,375,586,67,tint,'none',0,8);
  rect(x+1,425,586,17,tint);
  text(x+25,408,prefill?'预填充实例   Prefill':'解码实例   Decoding',27,color,true,'start');
  text(x+562,409,prefill?'生成首个 token':'生成后续 token',20,color,true,'end');

  group(key+'-batch',name+'批次示例','p107');
  text(x+26,484,prefill?'提示词批次':'当前解码步',22,ink,true,'start');
  if(prefill) {
    // Several tokens of one prompt can enter a prefill batch together.
    for (const [start,label,n] of [[175,'A',7],[405,'B',4]]) {
      text(x+start,484,label,20,color,true);
      for(let i=0;i<n;i++) rect(x+start+19+i*25,470,21,28,tint,color,1.4,3);
    }
  } else {
    for (let i=0;i<4;i++) {
      const left=x+167+i*102;
      text(left,484,'ABCD'[i],20,color,true);
      rect(left+19,470,21,28,tint,color,1.4,3);
    }
    text(x+553,484,'…',23,muted,true);
  }
  group(key+'-weights',name+'实例的完整模型权重','p45');
  rect(x+21,523,546,79,'#FFF6DC','#E8BF70',1.5,5);
  layers(s,x+38,540);
  text(x+125,562,'完整模型权重',21,amber,true,'start');
  for (const [dx,label] of [[279,'第 1 层'],[362,'第 2 层'],[474,'第 N 层']]) {
    rect(x+dx,542,76,40,'#FFEAAC','#D1A24C',1.2,3);
    text(x+dx+38,562,label,17,amber,true);
  }
  text(x+456,562,'…',18,amber,true);

  group(key+'-runtime',name+'实例的并行执行引擎','p45','p152');
  rect(x+21,615,546,193,face,light,1.5,5);
  text(x+42,647,'并行执行引擎',22,color,true,'start');
  text(x+543,647,'GPU Workers',19,muted,true,'end');
  for(let i=0;i<2;i++) {
    group(key+'-gpu-'+i, name+' GPU '+(firstGPU+i),'p45','p152');
    gpu(s,x+50+282*i,691,firstGPU+i,prefill?'#6FB7FF':'#FFAC74');
  }
  group(key+'-interconnect',name+'实例内通信','p152');
  line([[x+264,729],[x+325,729]],muted,2.8,'both');

  group(key+'-vram',name+'显存中的 KV 缓存','p107','p123');
  rect(x+21,821,546,112,face,light,1.5,5);
  text(x+40,852,'显存中请求 A 的 KV',20,ink,true,'start');
  text(x+40,893,prefill?'暂存提示词 KV':'追加新 token 的 KV',18,muted,false,'start');
  kv(s,x+265,849,7,prefill?0:3,28,26);
  if (prefill) line([[x+466,877],[x+542,877]],blue,2.5,'end');
}

function transfer(s) {
  const {text,line} = s;
  s.group('pull','解码端按需发起拉取','p107','p123');
  step(s,752,427,3,'按需拉取 KV',violet);
  line([[1017,474],[663,474]],violet,3.4,'end','11 7');
  text(840,511,'由解码实例发起',20,violet,true);
  text(840,553,'等待传输的 KV 仍保留在',19,muted);
  text(840,581,'预填充实例的显存中',19,muted);

  s.group('transfer','显存之间传输 KV 数据','p85','p106','p107','p152');
  step(s,729,664,4,'按对应层传输 KV',rust);
  text(840,718,'节点内异步复制',20,muted);
  text(840,751,'跨节点使用 NCCL',20,muted);
  kv(s,774,798,7,0,24,20);
  line([[635,877],[1045,877]],rust,6,'end');
  text(840,917,'解码端还会接收首个 token',19,rust,true);
}

export function distserve() {
  const s=scene('DistServe · 预填充与解码分离',
    '请求先进入队列最短的预填充实例，再进入负载最低的解码实例。解码端按需拉取 KV，数据从预填充显存流向解码显存。');
  heading(s,'DistServe',289,'预填充与解码分离');
  s.line([[1110,55],[1178,55]],violet,3,'end','9 6');
  s.text(1193,54,'拉取请求',19,violet,true,'start');
  s.line([[1360,55],[1428,55]],rust,5,'end');
  s.text(1444,54,'KV 缓存数据',19,rust,true,'start');
  ingress(s);
  controller(s);
  pool(s,46,true);
  pool(s,1046,false);
  transfer(s);
  footer(s,'各阶段展示请求在不同时刻的状态。实例与 GPU 数量为示意。蓝色为提示词 KV，绿色为追加的 KV。','DistServe   /   OSDI 2024    ·    Fig. 6, §4, §5');
  return s;
}
