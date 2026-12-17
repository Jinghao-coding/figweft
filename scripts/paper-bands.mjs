import { conflicts, geometryMetrics, routeEdges, textWidth, wrap } from './paper-layout.mjs';

// A layer occupies a column or a row. Store coordinates in the same LR
// space used by the flow router and transpose after laying out all labels.
const flip = ({x,y,width,height,...rest}) => ({...rest,x:y,y:x,width:height,height:width});
function label(text, vertical) {
  const suffix = / \[\d+\]$/.exec(text)?.[0] || '';
  const lines = wrap(suffix ? text.slice(0,-suffix.length) : text,17,158);
  if (suffix) lines[lines.length-1] += suffix;
  const box = {lines,width:Math.ceil(Math.max(...lines.map(l=>textWidth(l,17))))+15,height:lines.length*21+7};
  return vertical ? flip(box) : box;
}

function order(graph, reverse, variant) {
  const bands = graph.layers.map(g=>({...g,members:[...g.members]}));
  if (variant === 'paper') return bands;
  const endpoints = new Map(graph.nodes.map(n=>[n.id,[]]));
  for (const {source,target} of graph.edges) {
    endpoints.get(source).push(target);
    endpoints.get(target).push(source);
  }
  // Neighbour medians put communicating components opposite one another.
  // Sweep from both ends as the source may have described the response first.
  const pos = new Map();
  const update = b => b.members.forEach((id,i)=>pos.set(id,(i+0.5)/b.members.length));
  bands.forEach(update);
  const median = id => {
    const a = endpoints.get(id).map(peer=>pos.get(peer)).sort((a,b)=>a-b);
    return a.length ? a[Math.floor(a.length/2)] : pos.get(id);
  };
  for (let i=0;i<3;i++) {
    for(const b of (reverse !== Boolean(i%2) ? bands.slice().reverse() : bands)){
      b.members.sort((a,b)=>median(a)-median(b));
      update(b);
    }
  }
  // Keep adjacent in-layer dependencies together before considering
  // inter-layer alignment. This avoids crossing several siblings in one row.
  if (variant.startsWith('chain')) for (const [i,band] of bands.entries()) {
    const peers = id=>endpoints.get(id).filter(k=>band.members.includes(k));
    const pool = new Set([...band.members].sort((a,b)=>peers(a).length-peers(b).length));
    const chain = [];
    for (const root of pool) {
      let next = root;
      while (next) {
        pool.delete(next);
        chain.push(next);
        next = peers(next).find(k=>pool.has(k));
      }
    }
    const mirror = variant==='chain-mirror' && i%2 === 1;
    band.members = reverse !== mirror ? chain.reverse() : chain;
  }
  if (variant==='chain-align') {
    bands.forEach(update);
    for (const band of bands) {
      // Move nodes that only communicate across bands next to their peers.
      if (band.members.some(id=>endpoints.get(id).some(peer=>band.members.includes(peer)))) continue;
      const priority = id=>endpoints.get(id).length ? median(id) + (median(id)-0.5)*endpoints.get(id).length/10 : 0.5;
      band.members.sort((a,b)=>priority(a)-priority(b));
    }
  }
  return bands;
}

function plan(graph, direction, reverse, dense, variant) {
  const vertical = direction === 'TB';
  const bands = order(graph,reverse,variant);
  const across = Math.max(...bands.map(b=>b.members.length));
  const longest = Math.max(...graph.nodes.map(n=>wrap(n.label,21,228).length));
  const baseWidth = 222, baseHeight = 111 + longest*25;
  const pitch = vertical ? baseHeight + (dense?78:106) : baseWidth + (dense?105:157);
  const inner = vertical ? baseWidth + (dense?88:145) : baseHeight + (dense?69:102);
  const cross = Math.max(across*inner,vertical?860:390);
  const byId = new Map();
  const logical = new Map(graph.nodes.map(n=>[n.id,n]));
  bands.forEach((band,rank)=>{
    const spacing = variant==='chain-align' ? inner : Math.min(cross/band.members.length,inner*1.35);
    const slack = (across-band.members.length)*spacing;
    const skipTarget = variant==='chain-outer' && graph.edges.some(e=>band.members.includes(e.target) &&
      Math.abs(bands.findIndex(b=>b.members.includes(e.source))-rank)>1);
    // Give a transfer that skips a busy intervening layer a clear track
    // at the perimeter, without shifting all the intervening components.
    const offset = (reverse ? -1 : 1) * (skipTarget ? (across-1)*inner/2+inner*0.56 :
      variant==='chain-align' ? slack/2 : 0);
    band.members.forEach((id,i)=>{
      const lines = wrap(logical.get(id).label,21,218);
      const w = Math.max(logical.get(id).details ? 237 : 170,...lines.map(l=>Math.ceil(textWidth(l,21))+12));
      const h = 111+lines.length*25;
      const [width,height] = vertical ? [h,w] : [w,h];
      const x = Math.round(pitch*(rank+0.5)-width/2);
      const y = Math.round(cross/2+offset+spacing*(i-(band.members.length-1)/2)-height/2);
      byId.set(id,{id,rank,lines,x,y,width,height,folded:true,incoming:[],outgoing:[]});
    });
  });
  const guards = [...new Set(graph.edges.map(e=>e.condition).filter(Boolean))];
  const routes = graph.edges.map((e,index)=>{
    const from=byId.get(e.source),to=byId.get(e.target);
    const tag = e.condition ? '['+(guards.indexOf(e.condition)+1)+']' : '';
    const text = [e.label,tag].filter(Boolean).join(' ');
    const edge = {from,to,index,label:text ? label(text,vertical) : null,feedback:false};
    from.outgoing.push(edge);
    to.incoming.push(edge);
    return edge;
  });
  const extent = routeEdges([...byId.values()],[...routes]);
  const dx = Math.max(0,14-extent.x), dy = Math.max(0,14-extent.y);
  const along = Math.ceil(Math.max(pitch*bands.length,extent.x+extent.width+14)+dx);
  const span = Math.ceil(Math.max(cross,extent.y+extent.height+14)+dy);
  const baseX = vertical ? 230 : 38, baseY = vertical ? 102 : 167;
  function project({x,y,...rest}) {
    const b = {x:x+dx,y:y+dy,...rest};
    const v = vertical ? flip(b) : b;
    v.x += baseX;
    v.y += baseY;
    return v;
  }
  const nodes=graph.nodes.map(n=>{
    const {lines,x,y,width,height}=byId.get(n.id);
    return {...n,lines,...project({x,y,width,height})};
  });
  const edges=graph.edges.map((e,i)=>{
    const {from,to,points,labelBox}=routes[i];
    const feedback = to.rank < from.rank;
    return {...e,feedback,points:points.map(project),...(labelBox && {labelBox:project(labelBox)})};
  });
  const layerBoxes = bands.map((b,i)=>{
    const start = i===0 ? -dx : pitch*i;
    const end = i===bands.length-1 ? along-dx : pitch*(i+1);
    return {...b,...project({x:start+5,y:-dy,width:end-start-10,height:span})};
  });
  const width=baseX+(vertical?span:along)+38;
  const footY=baseY+(vertical?along:span);
  const footer = guards.map((text,i)=>wrap('['+(i+1)+']  '+text,17,width-94));
  const height=footY+70+footer.flat().length*24;
  return {direction,width,height,nodes,edges,bands:layerBoxes,footY,footer};
}

export function layerLayouts(graph, direction, aspectRatio) {
  const candidates = [], seen = new Set();
  for (const dir of direction?[direction]:['LR','TB']) {
    for (const compact of [true,false]) {
      for (const variant of ['median','chain','chain-mirror','chain-align','chain-outer','paper']) for (const backward of [false,true]) {
        const layout = plan(graph,dir,backward,compact,variant);
        const key = JSON.stringify(layout.nodes.map(n=>[n.x,n.y]));
        if (seen.has(key)) continue;
        seen.add(key);
        const warnings = conflicts(layout).map(e=>'Check the route or label for '+e.source+' → '+e.target+'.');
        const metrics = geometryMetrics(layout,warnings.length,aspectRatio);
        const id = ['layers',dir.toLowerCase(),compact?'compact':'roomy',backward?'back':'front',variant].join('-');
        candidates.push({id,direction:dir,layout,warnings,metrics});
      }
    }
  }
  const cost = m=>m.cost+48*m.aspect_error;
  return candidates.sort(({metrics:a},{metrics:b})=>a.overlaps-b.overlaps ||
    a.shared_segments-b.shared_segments || a.crossings-b.crossings || cost(a)-cost(b));
}
