import {figure} from './figure.mjs';
import {ink,rule,muted,series,neutral,white} from '../paper-graphics/palette.mjs';
import {textWidth,wrap} from '../paper-layout.mjs';

// The host describes a series of states. Ownership, multiplicity, lifetime
// and identity determine the marks. No rendering vocabulary is accepted.
const word = {type:'string',minLength:1,maxLength:28};
export const observationsSchema={
  type:'array',minItems:2,maxItems:8,
  description:'An optional worked execution inferred by the host from the paper. Give ordered snapshots with complete contents for each listed resource. Omission means empty. Use stable object names. Illustrative IDs are allowed. Cite each transition. No coordinates or styles.',
  items:{type:'object',additionalProperties:false,required:['event','state','evidence'],properties:{
    event:{...word,maxLength:54},evidence:{type:'array',minItems:1,items:{type:'string'}},
    state:{type:'array',minItems:1,maxItems:8,items:{type:'object',additionalProperties:false,required:['owner','items'],properties:{
      owner:word,items:{type:'array',maxItems:10,items:{...word,maxLength:18}},
    }}},
  }},
};

function string(value,limit) {
  if (typeof value!=='string' || !value.trim() || value.length>limit || /[\p{Cc}\p{Cs}\uFFFE\uFFFF]/u.test(value))
    throw new Error('Use short plain text in observations (up to '+limit+' characters).');
  return value.trim();
}
function array(a,min,max) {
  if (!Array.isArray(a) || a.length<min || a.length>max)
    throw new Error('Expected '+min+'–'+max+' entries in observations.');
  return a;
}
function keys(o,fields) {
  if(!o || typeof o!=='object' || Object.keys(o).some(k=>!fields.includes(k)))
    throw new Error('Supply facts only in observations. Expected '+fields.join(', ')+'.');
}

export function observations(raw,passages) {
  const valid=new Set(passages.map(p=>p.id)), facts={}, all=new Set();
  const steps=array(raw,2,8).map((step,i)=>{
    keys(step,['event','evidence','state']);
    const refs=new Set(array(step.evidence,1,passages.length));
    if ([...refs].some(id=>!valid.has(id))) throw new Error('Cite existing passage IDs in every observation.');
    facts['step'+i]=[...refs];
    const state=new Map();
    for (const entry of array(step.state,1,8)) {
      keys(entry,['owner','items']);
      const owner=string(entry.owner,28);
      if (state.has(owner)) throw new Error('Describe each owner once per snapshot.');
      all.add(owner);
      const items=array(entry.items,0,10).map(v=>string(v,18));
      state.set(owner,items);
    }
    return {event:string(step.event,54),state};
  });
  if (all.size>8) throw new Error('Keep a worked example to eight owners.');
  const owners=[...all];
  const snapshots=steps.map(({event,state})=>({event,rows:owners.map(k=>state.get(k) || [])}));
  const occurrences=new Map();
  snapshots.forEach(({rows},t)=>rows.forEach((row,i)=>row.forEach(item=>{
    if(!occurrences.has(item)) occurrences.set(item,snapshots.map(()=>[]));
    occurrences.get(item)[t].push(i);
  })));
  if(!occurrences.size) throw new Error('The observations contain no objects to trace.');
  const transferred=[...occurrences].filter(([,path])=>path.some((row,i)=>i && row.some(r=>!path[i-1].includes(r)) && path[i-1].length));
  const changed=snapshots.some(({rows},i)=>i && JSON.stringify(rows)!==JSON.stringify(snapshots[i-1].rows));
  if(!changed) throw new Error('No state changes in observations. Use an architecture overview instead.');
  const replicated=transferred.some(([,path])=>path.some(list=>new Set(list).size>1));
  const operation=replicated?'replication':transferred.length?'placement':'lifetime';
  const focus=(transferred.length?transferred:[...occurrences]).map(([k])=>k).slice(0,3);
  const title={replication:'Shared state',placement:'Changes in ownership',lifetime:'Changes in local state'}[operation];
  return {operation,title,description:steps.map(s=>s.event).join(' / '),facts,
    illustration:{snapshots,owners,focus}};
}

// Size rows to their content, compare the two time directions and keep each
// resource in the same lane. An object keeps its color across all snapshots.
export function history(plan,direction) {
  const {snapshots,owners,focus}=plan.illustration;
  const horizontal=direction==='LR';
  const headings=horizontal?snapshots.map(v=>v.event):owners;
  const labels=horizontal?owners:snapshots.map(v=>v.event);
  const items=(i,j)=>horizontal?snapshots[j].rows[i]:snapshots[i].rows[j];
  const cols=headings.length, rows=labels.length;
  const size=k=>Math.max(50,Math.ceil(textWidth(k,20))+25);
  const pitch=Math.max(250,...snapshots.flatMap(v=>v.rows.flat().map(v=>size(v)+38)));
  const left=268;
  const top=40+Math.max(...headings.map(h=>wrap(h,21,pitch-35).length))*27;
  function flow(list) {
    let x=15,y=0;
    const cells=list.map(v=>{
      const w=size(v);
      if(x+w>pitch-12) { x=15; y+=49; }
      const pos={x,y,w,v}; x+=w+6;
      return pos;
    });
    return {cells,height:y+43};
  }
  const grid=labels.map((_,i)=>headings.map((_,j)=>flow(items(i,j))));
  const heights=grid.map((row,i)=>Math.max(92,wrap(labels[i],21,left-57).length*26+36,...row.map(r=>r.height+38)));
  const height=heights.reduce((a,b)=>a+b,0)+top+56, width=left+pitch*cols+28;
  const {s,text,group,line,rect}=figure(plan,width,height);
  const all=Object.keys(plan.facts);
  group('keys',plan.title,...all);
  text(27,top/2,horizontal?'Resource':'Event',20,muted,true,'start');
  function multi(v,x,y,limit,align) {
    const lines=wrap(v,21,limit);
    lines.forEach((l,i)=>text(x,y+(i-(lines.length-1)/2)*26,l,21,ink,true,align,limit));
  }
  headings.forEach((v,j)=>multi(v,left+(j+.5)*pitch,top/2,pitch-35,'middle'));
  line([[25,top],[width-25,top]],ink,2.5);
  let y=top;
  grid.forEach((row,i)=>{
    const h=heights[i];
    group('lane-'+i,labels[i],...(horizontal?all:['step'+i]));
    if(i%2) rect(25,y+1,width-50,h-2,'#F9FAFB','none');
    multi(labels[i],29,y+h/2,left-57,'start');
    line([[25,y+h],[width-25,y+h]],rule,1.5);
    row.forEach(({cells,height},j)=>{
      const x=left+j*pitch,t=horizontal?j:i;
      group('state-'+i+'-'+j,snapshots[t].event,'step'+t);
      line([[x,y+11],[x,y+h-11]],rule,1.3);
      if(!cells.length) line([[x+20,y+h/2],[x+54,y+h/2]],rule,2);
      for(const c of cells) {
        const {color,fill}=series[focus.indexOf(c.v)] ?? neutral;
        const px=x+c.x,py=y+(h-height)/2+c.y;
        const earlier=t?snapshots[t-1].rows[horizontal?i:j]:[];
        const changed=t && !earlier.includes(c.v);
        rect(px,py,c.w,43,changed?color:fill,color,1.5,3);
        text(px+c.w/2,py+21,c.v,20,changed?white:color,true);
      }
    });
    y+=h;
  });
  group('explanation','Trace legend',...all);
  text(26,height-24,'Illustrative trace. A solid fill marks a new arrival at that resource.',18,muted,false,'start');
  return s;
}
