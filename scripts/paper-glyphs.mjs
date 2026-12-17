import { blue, sky, violet, gold, amber, white, muted, ink, rule } from './paper-graphics/scene.mjs';
import { gpu, layers, memory } from './paper-graphics/hardware.mjs';

// Glyphs are drawn in their own coordinates. Scale the geometry and strokes
// together so the SVG and draw.io backends receive the same editable shapes.
function viewport(s, x, y, w, h, width, height) {
  const k = Math.min(w / width, h / height);
  const ox = x + (w - width * k) / 2;
  const oy = y + (h - height * k) / 2;
  const map = pts => pts.map(([u, v]) => [ox + u*k, oy + v*k]);
  return {
    rect: (u,v,a,b,fill,stroke,sw=1,r=0) => s.rect(ox+u*k,oy+v*k,a*k,b*k,fill,stroke,sw*k,r*k),
    circle: (u,v,r,fill,stroke,sw=1) => s.circle(ox+u*k,oy+v*k,r*k,fill,stroke,sw*k),
    line: (pts,color,sw=2) => s.line(map(pts),color,sw*k),
    polygon: (pts,fill,stroke,sw=1) => s.polygon(map(pts),fill,stroke,sw*k),
    // Numbered device labels belong to the enclosing node.
    text() {},
  };
}

const steel = '#91AEC6', highlight = '#81B5FF', lilac = '#E7E0FB', pale = '#EDF5FB', lemon = '#FFEAAC';

function client({rect, line, polygon}) {
  rect(14,6,100,62,ink,ink,2,6);
  rect(19,11,90,52,white);
  rect(19,11,90,11,sky);
  for (let i=0;i<3;i++) rect(24+i*7,15,4,4,blue);
  rect(26,29,21,27,violet,'none',0,2);
  for (let i=0;i<3;i++) line([[53,32+9*i],[94-8*i,32+9*i]],steel,4);
  polygon([[3,68],[125,68],[118,77],[10,77]],steel,ink,2);
  line([[49,69],[79,69]],ink,4);
}

function api({rect, line, circle}) {
  rect(21,6,86,68,pale,blue,3,6);
  rect(21,6,86,14,blue);
  for(let i=0;i<3;i++) circle(30+i*9,13,2.4,white);
  line([[49,33],[34,46],[49,59]],ink,5);
  line([[79,33],[94,46],[79,59]],ink,5);
  line([[70,28],[58,64]],violet,5);
}

function controller({rect, line, circle}) {
  rect(5,7,118,66,ink,ink,2,7);
  [64,94,41].forEach((x,i)=>{
    const y = 22+i*18;
    line([[17,y],[111,y]],steel,3);
    line([[17,y],[x,y]],i===1 ? gold : highlight,4);
    circle(x,y,6,i===1 ? gold : white,ink,1.5);
  });
}

function scheduler({rect, line, circle}) {
  rect(6,5,100,64,pale,blue,2.5,5);
  for (let i=0;i<4;i++) line([[23+i*21,12],[23+i*21,62]],rule,1.6);
  rect(14,14,43,10,blue,'none',0,2);
  rect(35,31,58,10,violet,'none',0,2);
  rect(14,48,23,10,gold,'none',0,2);
  rect(41,48,22,10,blue,'none',0,2);
  circle(100,53,23,white,ink,4);
  line([[100,37],[100,53],[112,59]],ink,4);
  circle(100,53,3.5,violet);
}

function queue({rect, line, polygon}) {
  line([[3,15],[101,15]],muted,3);
  line([[3,65],[101,65]],muted,3);
  for(let i=0;i<4;i++) {
    const x = 5+24*i;
    rect(x,22,19,36,[sky,sky,blue,gold][i],i===3 ? amber : blue,1.6,3);
    line([[x+4,30],[x+15,30]],i===2 ? white : ink,2);
    line([[x+4,36],[x+12,36]],i===2 ? white : ink,2);
  }
  polygon([[104,37],[112,37],[112,30],[125,40],[112,50],[112,43],[104,43]],ink);
}

function worker({rect, line, circle, polygon}) {
  rect(8,6,93,61,ink,ink,2,6);
  rect(8,6,93,14,muted);
  for (let i=0;i<3;i++) circle(16+i*8,13,2.1,white);
  line([[22,30],[33,40],[22,50]],highlight,4);
  line([[39,50],[56,50]],white,4);
  const gear = Array.from({length:32},(_,i)=>{
    const angle = (i-0.5)*Math.PI/16, r = i%4<2 ? 25 : 20;
    return [96+r*Math.cos(angle),51+r*Math.sin(angle)];
  });
  polygon(gear,violet,white,2);
  circle(96,51,10,white);
  circle(96,51,6,ink);
}

function accelerator(s) {
  gpu(s,3,3,null,highlight);
  s.line([[111,46],[128,46],[137,33],[147,50],[158,36],[169,46],[193,46]],'#DBE9FC',3);
}

function cpu({line, rect, circle}) {
  for(let i=0;i<6;i++) {
    const p=20+i*8;
    line([[3,p],[77,p]],amber,4);
    line([[p,3],[p,77]],amber,4);
  }
  rect(10,10,60,60,ink,ink,2,5);
  rect(18,18,44,44,steel,white,2,2);
  for(let i=0;i<2;i++) for(let j=0;j<2;j++)
    rect(22+i*20,22+j*20,16,16,i===j ? blue : violet,'none',0,2);
  circle(14,14,2,gold);
}

function cache({rect, line}) {
  // Independent slots, visually distinct from both a request queue and a DIMM.
  rect(6,9,116,62,pale,ink,2.5,5);
  for(let i=0;i<2;i++) {
    const y = 16+27*i;
    rect(13,y,12,21,ink);
    line([[31,y],[31,y+21]],muted,2);
    for(let j=0;j<5;j++) {
      const fill = [[blue,sky,white,blue,sky],[lilac,violet,lilac,white,gold]][i][j];
      rect(37+j*16,y,13,21,fill,muted,1.3,2);
    }
  }
}

function disk({rect,circle,polygon}) {
  rect(13,6,102,68,steel,ink,2.5,7);
  circle(52,40,29,pale,muted,2);
  circle(52,40,22,sky,steel,1.5);
  circle(52,40,10,blue,ink,2);
  circle(52,40,4,white);
  polygon([[64,31],[105,49],[95,60]],gold,amber,2);
  circle(98,54,10,ink);
  circle(98,54,4,white);
  for(const x of [20,108]) for(const y of [13,67]) circle(x,y,2.5,ink);
}

function table({rect,line}) {
  rect(13,6,102,68,white,ink,2,3);
  rect(13,6,102,16,ink);
  rect(14,23,25,50,sky);
  rect(14,40,100,17,lilac);
  for(let i=0;i<3;i++) {
    line([[39+25*i,22],[39+25*i,74]],muted,1.6);
    line([[13,22+17*i],[115,22+17*i]],muted,1.6);
  }
  for(let i=0;i<4;i++) line([[20+25*i,14],[32+25*i,14]],i ? white : gold,3);
}

function network({line,circle}) {
  const nodes = [[14,39],[47,12],[44,65],[86,16],[79,68],[114,40]];
  for(const [from,to] of [[0,1],[0,2],[1,2],[1,3],[2,3],[2,4],[3,4],[3,5],[4,5]])
    line([nodes[from],nodes[to]],muted,3);
  nodes.forEach(([x,y],i)=>circle(x,y,9,i===0 ? gold : i===5 ? lilac : sky,ink,2.5));
}

function server({rect,line,circle}) {
  for (let i=0;i<3;i++) {
    const y=5+i*24;
    rect(11,y,106,20,i===1 ? sky : pale,ink,2.5,3);
    rect(16,y+4,35,12,muted,'none',0,2);
    for(let j=0;j<4;j++) line([[58+j*5,y+5],[58+j*5,y+15]],muted,2);
    circle(93,y+10,3.6,violet);
    circle(105,y+10,3.6,i===0 ? gold : violet);
  }
}

function database({polygon, line}) {
  const arc = y => Array.from({length:17},(_,i)=>[
    64+42*Math.cos(i*Math.PI/16), y+11*Math.sin(i*Math.PI/16),
  ]);
  polygon([...arc(64),...arc(16).reverse()],lilac,violet,2.5);
  for(const y of [32,48]) line(arc(y),violet,2.5);
  polygon([...arc(16),...arc(16).reverse().map(([x,y])=>[x,32-y])],violet,violet,2);
  line([[31,25],[31,65]],white,4);
}

function log({rect,line}) {
  rect(8,6,112,68,pale,muted,2.5,4);
  for(let i=0;i<4;i++) {
    const y=16+i*16;
    if(i===3) rect(13,y-7,102,14,lemon);
    rect(16,y-4,13,8,i===3 ? amber : blue);
    line([[37,y],[60,y]],ink,3);
    line([[65,y],[108-8*(i%2),y]],muted,3);
  }
}

function replica({rect,line,circle}) {
  for(let i=2;i>=0;i--) {
    const x=9+i*15, y=27-i*11;
    rect(x,y,80,48,i ? sky : white,blue,2.5,4);
    circle(x+10,y+10,3,violet);
    line([[x+21,y+10],[x+61,y+10]],blue,3);
    if(i===0) for(let j=0;j<3;j++)
      line([[x+8,y+21+j*9],[x+71-j*8,y+21+j*9]],steel,3);
  }
}

function router({rect,line,polygon}) {
  const y0=40;
  for(const y of [12,40,68]) {
    line([[62,y0],[80,y0],[80,y],[104,y]],blue,3.5);
    polygon([[101,y-7],[114,y],[101,y+7]],blue);
  }
  line([[7,40],[37,40]],ink,4);
  polygon([[29,32],[41,40],[29,48]],ink);
  polygon([[54,20],[74,40],[54,60],[34,40]],gold,ink,2.5);
  rect(48,34,12,12,ink,'none',0,2);
}

function expert({circle,line}) {
  const nodes=[[[22,23],[22,57]],[[64,10],[64,40],[64,70]],[[106,23],[106,57]]];
  for (const middle of nodes[1]) for(const dst of [...nodes[0],...nodes[2]])
    line([middle,dst],steel,2.5);
  for (const [i,column] of nodes.entries()) {
    for(const [x,y] of column) circle(x,y,8,[sky,gold,lilac][i],ink,2.5);
  }
}

function tensor({polygon,line}) {
  polygon([[16,21],[49,5],[112,5],[79,21]],sky,blue,2);
  polygon([[79,21],[112,5],[112,58],[79,74]],violet,ink,2);
  polygon([[16,21],[79,21],[79,74],[16,74]],'#85B7EA',blue,2);
  for(let i=1;i<4;i++) {
    const x=16+i*15.75, y=21+i*13.25;
    line([[x,74],[x,21],[x+33,5]],white,1.6);
    line([[16,y],[79,y],[112,y-16]],white,1.6);
  }
  for(let i=1;i<3;i++) line([[16+i*11,21-i*16/3],[79+i*11,21-i*16/3],[79+i*11,74-i*16/3]],white,1.6);
}

function generic({rect,line}) {
  rect(22,10,84,60,sky,blue,2.5,6);
  for(const x of [12,96]) for(const y of [19,48]) rect(x,y,20,13,white,blue,2.5,2);
  for(let i=0;i<3;i++) line([[44,28+i*12],[84-i*6,28+i*12]],muted,4);
}

const drawings = {
  client, api, controller, scheduler, queue, worker,
  gpu: accelerator, cpu, cache, memory:s=>memory(s,2,2,violet,lilac),
  disk, table, model:s=>layers(s,2,2), network, server, database,
  log, replica, router, expert, tensor, generic,
};
const sizes = { cpu:[80,80], memory:[92,40], model:[70,50], gpu:[212,90] };

export const glyphKinds = Object.keys(drawings);

export function glyph(s, kind, x, y, w, h) {
  const key = Object.hasOwn(drawings,kind) ? kind : 'generic';
  const [width,height] = sizes[key] ?? [128,80];
  drawings[key](viewport(s,x,y,w,h,width,height));
}
