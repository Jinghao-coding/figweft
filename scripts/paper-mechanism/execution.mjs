import {figure} from './figure.mjs';
import {ink,muted,white,rule,neutral,primary,retained,change} from '../paper-graphics/palette.mjs';

// One schedule decision encloses a real execution step. The next active set
// is computed from completions and waiting requests, not a second copy.
export function iteration(plan) {
  const {active,waiting,finished,next,splitAttention}=plan.illustration;
  const {s,group,text,rect,cell,line,arrow}=figure(plan,1460,534);
  const {pool,engine,endpoint,token,projection}=plan.facts;
  const requestTone = name => waiting.includes(name) ? change : next.includes(name) ? retained : primary;
  group('pool','Request states','pool','step','admit');
  rect(30,32,274,290,white,ink,2.1,4);
  text(167,74,pool?'Request pool':'Requests',26,ink,true);
  line([[50,110],[284,110]],rule,1.4);
  text(51,167,'Active',21,muted,false,'start');
  active.forEach((name,i)=>cell(150+i*65,140,55,54,name,requestTone(name),24,true));
  text(51,254,'Waiting',21,muted,false,'start');
  waiting.forEach((name,i)=>cell(150+i*65,227,55,54,name,requestTone(name),24));
  group('schedule','Two consecutive scheduling decisions','topic','step','retire','admit');
  rect(422,32,224,290,white,ink,2.1,4);
  text(534,74,'Scheduler',26,ink,true);
  line([[442,110],[626,110]],rule,1.4);
  text(534,142,'This iteration',20,muted);
  active.forEach((name,i)=>cell(482+i*59,163,46,42,name,requestTone(name),21,true));
  text(534,235,'Next iteration',20,muted);
  next.forEach((name,i)=>cell(482+i*59,256,46,42,name,requestTone(name),21,active.includes(name)));
  arrow([[304,165],[422,165]]);
  text(363,140,'Select',19,ink,true);
  arrow([[422,263],[304,263]]);
  text(363,237,'Update',19,ink,true);
  group('execute','One iteration of a batch','step','engine');
  arrow([[646,181],[769,181]]);
  text(707,156,'Batch',20,ink,true);
  text(707,207,active.join(' + '),20,muted);
  rect(769,32,661,290,white,ink,2.1,4);
  text(797,74,engine?'Execution engine':'Model execution',26,ink,true,'start');
  text(1402,74,'One iteration',20,muted,false,'end');
  line([[790,110],[1409,110]],rule,1.4);
  if(splitAttention) {
    group('attention','Selective batching','separate','batch','projection');
    for (const x of [803,1257]) {
      text(x+70,145,'Batched',19,muted);
      rect(x,177,140,112,neutral.fill,'none');
      text(x+70,216,projection?(x<1000?'QKV':'Output'):'Linear',22,ink,true);
      text(x+70,249,'projection',21);
    }
    text(1100,145,'Per request',19,muted);
    active.forEach((name,i)=>{
      const y=202+i*63;
      line([[943,233],[976,233],[976,y]],ink,2);
      arrow([[976,y],[1008,y]]);
      const {fill,color}=requestTone(name);
      rect(1008,y-24,184,48,fill,color,1.8,3);
      text(1100,y,'Attention '+name,21,color,true);
      line([[1192,y],[1224,y],[1224,233]],ink,2);
    });
    arrow([[1224,233],[1257,233]]);
  } else {
    active.forEach((name,i)=>{
      const y=178+i*82;
      const {fill,color}=requestTone(name);
      text(815,y,name,24,color,true);
      for(let j=0;j<3+i;j++) rect(843+j*35,y-15,28,30,fill,color,1.4);
      arrow([[993,y],[1050,y]]);
      cell(1304,y-22,85,44,token?'+1':'Done',requestTone(name));
      arrow([[1220,y],[1304,y]]);
    });
    rect(1050,140,170,156,neutral.fill,'none');
    text(1135,203,'Model',23,ink,true);
    text(1135,235,'step',22);
  }
  group('return','Results after a single iteration','step','retire','token');
  arrow([[1325,322],[1325,402],[534,402],[534,322]],ink,2.5);
  text(930,374,token?'One generated token per active request':'Results for the active requests',22,ink,true);
  if (endpoint && pool) {
    group('endpoint','Request arrival and completion','endpoint','pool','retire','admit');
    rect(30,432,274,63,white,ink,2,4);
    text(167,463,'Endpoint',23,ink,true);
    arrow([[77,432],[77,322]]);
    arrow([[251,322],[251,432]]);
    text(94,374,'In',19,muted,false,'start');
    text(232,374,'Out',19,muted,false,'end');
  }
  group('effect','Active set change','admit','retire');
  const notes=[[finished[0],'finishes'],[next[0],'continues'],[waiting[0],'joins']];
  notes.forEach(([name,action],i)=>{
    const x=423+i*235;
    const {color}=requestTone(name);
    s.circle(x,466,6,color);
    text(x+20,466,name+' '+action,22,color,true,'start');
  });
  text(1429,466,'Illustrative requests',17,muted,false,'end');
  return s;
}


// Time is the horizontal coordinate. Equal slots show dependencies only.
export function pipeline(plan) {
  const {inputs,schedule,ticks,phase}=plan.illustration;
  const stages=schedule.length, span=schedule[0].length;
  const two=phase==='forward-backward',t=Math.min(stages,inputs.length)-1;
  const x=273,dx=Math.max(58,Math.min(161,Math.ceil(918/span))),dy=84,y=168;
  const right=x+dx*span,end=y+dy*stages;
  const {s,group,text,rect,line,arrow,cell,brace}=figure(plan,right+48,end+105);
  group('split','Microbatch split','split','dimensions');
  text(34,43,'Input batch',24,ink,true,'start');
  const block=214/inputs.length;
  inputs.forEach((name,i)=>cell(34+i*block,77,block-5,46,name,i===0?primary:neutral,23));
  group('dependency','Pipeline stages','stages','overlap','activation','flush','dimensions');
  text(x,43,'Forward sweep',27,ink,true,'start');
  if(two) {
    text(x+dx*ticks+14,43,'Backward sweep',27,ink,true,'start');
    line([[x+dx*ticks,21],[x+dx*ticks,end-5]],ink,2);
  }
  arrow([[x,101],[right,101]],ink,2);
  text(right,75,'Logical time',18,muted,false,'end');
  for (let i=0;i<=span;i++) {
    line([[x+i*dx,117],[x+i*dx,end-7]],rule,1.4,'4 6');
    if(i<span) text(x+(i+0.5)*dx,135,i+1,19,muted);
  }
  rect(x+t*dx+1,151,dx-2,stages*dy+10,change.fill,'none');
  schedule.forEach((row,i)=>{
    const top=y+i*dy;
    text(34,top+31,'Stage '+(i+1),22,ink,true,'start');
    for(let j=0;j<stages;j++) rect(149+j*18,top+14,13,32,j===i?ink:neutral.fill,'none');
    row.forEach((name,j)=>{
      const left=x+j*dx;
      if (!name) {
        line([[left+dx/2-14,top+31],[left+dx/2+14,top+31]],rule,2);
        return;
      }
      const index=inputs.indexOf(name), reverse=j>=ticks;
      cell(left+6,top,dx-12,62,name,index===0?primary:neutral,23,index===0);
      if (index===0 && !reverse && i>0)
        arrow([[left-dx/3,top-dy+62],[left-dx/3,top-11],[left+dx/3,top-11],[left+dx/3,top]],primary.color,2.3);
      if (index===0 && reverse && i<stages-1)
        arrow([[left-dx/3,top+dy],[left-dx/3,top+73],[left+dx/3,top+73],[left+dx/3,top+62]],primary.color,2.3);
    });
  });
  group('overlap','Concurrent microbatches','overlap');
  brace(x+t*dx,x+(t+1)*dx,end+9,true);
  text(x+(t+0.5)*dx,end+43,(t+1)+' stages active',21,ink,true);
  text(34,end+82,'Illustrative schedule. Slot widths do not represent measured durations.',17,muted,false,'start');
  return s;
}

export function verify(plan) {
  const {proposed,accepted,committed}=plan.illustration;
  const {s,group,text,rect,line,arrow,cell,brace}=figure(plan,1190,548);
  const x=360,dx=169,w=98;
  group('propose','Candidate tokens','propose','tree');
  text(37,55,plan.facts.small?'Draft model':'Proposal',26,ink,true,'start');
  text(37,92,plan.facts.tree?'One path':'Candidates',19,muted,false,'start');
  cell(200,34,110,56,'Prefix',neutral,20);
  proposed.forEach((v,i)=>{
    const start=x+i*dx;
    if (!plan.facts.tree || !i) arrow([[i?start-dx+w:310,62],[start,62]]);
    cell(start,34,w,56,v,neutral,26);
    arrow([[start+w/2,90],[start+w/2,158]],muted,1.9);
  });
  if(plan.facts.tree) brace(x,x+dx*3+w,27);
  group('check','Parallel scoring','check','onePass');
  text(37,195,'Target model',26,ink,true,'start');
  text(37,233,plan.facts.onePass?'Single forward pass':'Parallel scoring',19,muted,false,'start');
  rect(x-33,158,dx*3+w+66,103,neutral.fill,ink,2.1,5);
  text(x+(dx*3+w)/2,208,'Verify all candidate positions in parallel',24,ink,true);
  group('decide','First rejection','accept');
  const boundary=x+dx*accepted.length;
  text(37,335,'Decision',25,ink,true,'start');
  proposed.forEach((v,i)=>{
    const start=x+i*dx;
    arrow([[start+w/2,261],[start+w/2,310]],muted,1.9);
    const yes=i<accepted.length, rejected=i===accepted.length;
    cell(start,310,w,54,v,yes?retained:rejected?change:neutral,24,yes);
    if(!yes) line([[start+8,357],[start+w-8,317]],rejected?change.color:muted,2.5);
  });
  brace(x,boundary-dx+w,377,true,retained.color);
  text((x+boundary-dx+w)/2,408,'Accept prefix',21,retained.color,true);
  text(boundary+w/2,405,'Reject',21,change.color,true);
  text(boundary+dx+w/2,405,'Drop suffix',20,muted);
  group('commit','Committed sequence','accept','repair');
  text(37,470,'Commit',25,ink,true,'start');
  cell(200,442,110,56,'Prefix',neutral,20);
  committed.forEach((v,i)=>cell(x+i*dx,442,w,56,v,i<accepted.length?retained:primary,24,true));
  text(boundary+w+25,470,plan.facts.repair?'Correction token':'Target token',20,primary.color,true,'start');
  text(37,530,'Illustrative rejection at the third position',17,muted,false,'start');
  return s;
}
