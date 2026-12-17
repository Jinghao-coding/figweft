import {figure} from './figure.mjs';
import {ink,muted,white,rule,primary,retained,neutral,series} from '../paper-graphics/palette.mjs';

// A score is encoded by length, selection by outline. Unrouted experts
// stay visible so the figure shows which computation the router avoids.
export function route(plan) {
  const {k,scores,selected,shared,unit}=plan.illustration;
  const {s,group,text,line,arrow,cell,rect,brace}=figure(plan,1210,shared?568:464);
  const top=121,pitch=81,mid=top+pitch*(scores.length-1)/2;
  group('input','Input','unit');
  text(95,mid-64,unit,23,ink,true);
  for(let j=0;j<5;j++) rect(36+j*24,mid-34,20,68,j%2?rule:neutral.color,'none');
  arrow([[156,mid],[217,mid]]);
  group('router','Routing scores','choose','sparse');
  rect(217,42,328,362,white,ink,2,6);
  text(240,76,'Router',25,ink,true,'start');
  text(517,77,'Top '+k,20,muted,true,'end');
  text(735,75,'Experts',23,ink,true);
  const max=Math.max(...scores);
  scores.forEach((v,i)=>{
    const y=top+i*pitch;
    const on=selected.includes(i);
    const color=on?series[selected.indexOf(i)].color:rule;
    text(253,y,i+1,19,on?color:muted,true);
    rect(281,y-11,221,22,neutral.fill,'none');
    rect(281,y-11,221*v/max,22,color,'none');
    if(on) arrow([[503,y],[645,y]],color,2.7);
  });
  group('experts','Sparse activation','choose','sparse');
  const focused=selected.map(i=>top+i*pitch);
  scores.forEach((v,i)=>{
    const y=top+i*pitch;
    if(selected.includes(i)) cell(645,y-26,180,52,'Expert '+(i+1),series[selected.indexOf(i)],22,true);
    else {
      rect(645,y-26,180,52,white,rule,1.6,3);
      text(735,y,'Expert '+(i+1),22,muted);
    }
  });
  if(shared) {
    group('shared','Shared expert path','shared');
    const y=top+scores.length*pitch+21;
    arrow([[95,mid+34],[95,y],[645,y]]);
    text(325,y-22,'Every input',19,muted);
    cell(645,y-26,180,52,'Shared path',series[selected.length]);
    focused.push(y);
  }
  group('combine','Expert outputs','choose','weighted');
  const join=focused.length===3?focused[1]:(Math.min(...focused)+Math.max(...focused))/2;
  const merge=focused.length>1;
  focused.forEach((y,j)=>{
    const c=series[j].color;
    const end=merge?join+(y===join?0:y<join?-21:21):join;
    if(y===join) arrow([[825,y],[merge?970:1088,y]],c);
    else arrow([[825,y],[992,y],[992,end]],c);
  });
  if(merge) {
    s.circle(992,join,22,white,ink,2);
    text(992,join-1,'+',30,ink,true);
    arrow([[1014,join],[1088,join]]);
    text(1022,shared?78:Math.max(...focused)+52,plan.facts.weighted?'Weighted sum':'Combine',20,muted,true);
  }
  for(let j=0;j<4;j++) rect(1088+j*20,join-32,17,64,j%2?rule:neutral.color,'none');
  text(1127,join-57,'Output',21,ink,true);
  text(34,s.height-18,'Illustrative routing scores and expert counts',17,muted,false,'start');
  return s;
}

export function tiles(plan) {
  const {row,col,tiles:n,consumed}=plan.illustration;
  const {s,group,text,line,arrow,rect,cell,matrix,brace}=figure(plan,1280,622);
  group('slow','Off-chip memory','memory','split');
  text(36,40,'Off-chip memory',26,ink,true,'start');
  const d=46,left=39,top=136;
  for(const [key,j,which] of [['Q',0,row],['K',1,col],['V',2,col]]) {
    const x=left+j*147;
    const c=series[j].color;
    text(x+55,99,key,25,c,true);
    for(let i=0;i<n;i++) {
      const y=top+i*d;
      rect(x,y,110,d-3,which===i?series[j].fill:neutral.fill,which===i?c:rule,which===i?2:1);
      if (i===which) text(x+55,y+d/2,key+' '+(i+1),20,c,true);
    }
  }
  text(240,379,'Trace query block '+(row+1),22,ink,true);
  text(240,415,'Process matching K and V blocks',20,muted);
  brace(left+147,left+404,330,true);
  arrow([[444,235],[542,235]],ink,2.5);
  text(493,208,'Load',18,muted,true);
  group('fast','On-chip computation','memory','reduce');
  rect(542,61,698,442,white,ink,2.2,5);
  text(572,100,'On-chip memory',26,ink,true,'start');
  matrix(584,153,n,n,43,(i,j)=>i===row ? j===col?primary.color:j<col?primary.fill:white : neutral.fill);
  rect(582,151+row*43,43*n+1,44,'none',primary.color,1.8);
  text(670,355,'Score tiles',22,ink,true);
  text(670,386,'One tile at a time',18,muted);
  arrow([[762,237],[827,237]]);
  rect(827,155,371,166,neutral.fill,'none');
  text(1012,193,'Online softmax',24,ink,true);
  line([[852,223],[1172,223]],rule,1.5);
  text(1012,255,'Update row statistics',20);
  text(1012,287,'Rescale and accumulate V',20);
  group('state','Running output','reduce','output');
  arrow([[1012,321],[1012,379]]);
  for(let i=0;i<n;i++) rect(867+i*73,379,70,41,i<consumed.length?retained.color:neutral.fill,'none');
  text(1012,450,'Tiles processed   '+consumed.length+' / '+n,20,retained.color,true);
  line([[867,399],[794,399],[794,285]],retained.color,2);
  arrow([[794,285],[827,285]],retained.color,2);
  text(712,451,'Next tile',19,retained.color,true);
  group('store','Final output','memory','reduce');
  arrow([[1012,470],[1012,542],[237,542],[237,487]],ink,2.3);
  cell(140,442,194,45,'Output '+(row+1),retained,20);
  text(579,526,'Write the completed output block',21,ink,true);
  text(36,597,'Illustrative tile order. The grid shows score coordinates, not a stored matrix.',17,muted,false,'start');
  return s;
}

export function partition(plan) {
  const {states,ranks,owners}=plan.illustration;
  const {s,group,text,line,rect,arrow,brace}=figure(plan,1208,545);
  group('replicated','Replicated state','replicas','state');
  text(35,41,'Data-parallel ranks',26,ink,true,'start');
  text(354,104,'Replicated',23,muted,true);
  text(859,104,'Partitioned',23,ink,true);
  const width=87;
  function shard(x,y,j) {
    rect(x,y,width-3,54,series[j].fill,series[j].color,1.4,2);
    text(x+width/2,y+27,String.fromCharCode(65+j),23,series[j].color,true);
  }
  owners.forEach((rank,i)=>{
    const y=147+77*i;
    text(35,y+27,'Rank '+rank,21,ink,true,'start');
    for(let j=0;j<ranks;j++) shard(180+j*width,y,j);
  });
  group('ownership','Disjoint ownership','topic','owners','gradients','weights');
  owners.forEach((j,i)=>{
    const y=147+77*i;
    arrow([[551,y+27],[670,y+27]],muted,2);
    rect(687,y,width*ranks-3,54,white,rule,1.4,2);
    shard(687+width*j,y,j);
    text(1057,y+27,'Owns '+String.fromCharCode(65+j),19,muted,true,'start');
  });
  brace(180,525,452,true);
  text(354,487,'Four complete copies',20,muted);
  brace(687,1032,452,true);
  text(859,487,'One distributed copy',20,ink,true);
  text(1170,41,states.join('   /   '),21,muted,false,'end');
  text(35,526,'Equal-sized example shards. Positions denote ownership, not allocated addresses.',17,muted,false,'start');
  return s;
}

// Draw the shared path once. Split at fan-out or at the first unseen token.
export function prefix(plan) {
  const {paths,request,reused,suffix}=plan.illustration;
  const {s,group,text,line,rect,cell,arrow,brace}=figure(plan,1170,504);
  const x=276,step=132,w=82;
  group('lookup','Longest matching prefix','match');
  text(34,73,'Incoming tokens',22,ink,true,'start');
  request.forEach((token,i)=>cell(x+step*i,46,w,54,token,i<reused.length?retained:primary,23));
  brace(x,x+(reused.length-1)*step+w,111,true,retained.color);
  text(x+step+w/2,144,'Cache hit',20,retained.color,true);
  brace(x+reused.length*step,x+(request.length-1)*step+w,111,true,primary.color);
  text(x+step*3.5+w/2,144,'New suffix',20,primary.color,true);
  group('tree','Prefix tree','tree','reuse');
  text(34,275,'Prefix index',22,ink,true,'start');
  s.circle(199,275,10,ink);
  let prev=[209,275];
  const paint=(v,i,y,hit,start)=>{
    const left=x+step*i;
    const c=hit?retained.color:muted;
    line([start,[left-26,start[1]],[left-26,y],[left,y]],c,hit?4:1.8);
    cell(left,y-25,w,50,v,hit?retained:neutral,22,hit);
    return [left+w,y];
  };
  let fork;
  paths[0].forEach((v,i)=>{
    prev=paint(v,i,i<2?275:208,i<reused.length,prev);
    if(i===1) fork=prev;
  });
  for (let i=2;i<paths[1].length;i++) fork=paint(paths[1][i],i,344,false,fork);
  group('extend','Uncached extension','match','reuse');
  const branch=x+(reused.length-1)*step+w;
  arrow([[branch,208],[branch+24,208],[branch+24,276],[x+step*3,276]],primary.color,2.5,'6 5');
  suffix.forEach((v,i)=>cell(x+(i+3)*step,251,w,50,v,primary,22));
  line([[x+step*3+w,276],[x+step*4,276]],primary.color,2.5,'6 5');
  text(957,276,'Extend',19,primary.color,true,'start');
  text(34,411,'KV state',22,ink,true,'start');
  request.forEach((_,i)=>{
    for(let j=0;j<6;j++) rect(x+step*i+j*14,391,12,40,i<reused.length?retained.color:primary.color,'none');
  });
  text(448,459,'Reuse cached blocks',20,retained.color,true);
  text(779,459,'Compute new blocks',20,primary.color,true);
  text(1135,485,'Illustrative token paths',16,muted,false,'end');
  return s;
}
