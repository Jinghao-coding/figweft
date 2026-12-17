import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { atomicWrite } from './file-access.mjs';
import { pythonWith } from './python-runtime.mjs';
import { runPythonJson } from './source-export.mjs';
import { textWidth, wrap } from './paper-layout.mjs';
import { glyph } from './paper-glyphs.mjs';
import { drawio } from './paper-graphics/drawio.mjs';
import { scene, svg } from './paper-graphics/scene.mjs';
import { ink, muted, rule, white, primary, secondary } from './paper-graphics/palette.mjs';

const mono = color => {
  if (!color?.startsWith('#')) return color;
  const value = [1,3,5].reduce((n,offset,i)=>n+parseInt(color.slice(offset,offset+2),16)*[0.3,0.59,0.11][i],0);
  return '#'+Math.round(value).toString(16).padStart(2,'0').repeat(3);
};

// Poppler can return just the first title line. Prefer a recurring system
// name from that line or from the paper's introduction over a clipped title.
export function displayTitle({title,passages}) {
  const clean = title.replace(/[\p{Cc}\p{Cs}\uFFFE\uFFFF]/gu,' ').trim();
  if (/[\u3400-\u9fff]/.test(clean)) return clean.slice(0,26);
  const first = clean.split(':')[0];
  if (passages[0]?.text.startsWith(clean+' ')) {
    const continuation = /^ (?:with|using|via) (?:the |a |an )?([A-Z][a-z]+(?: [A-Z][a-z]+)?)/.exec(passages[0].text.slice(clean.length));
    if (continuation && first===clean) return first+continuation[0];
  }
  if (first !== clean && /^[\w-]{2,30}$/.test(first)) return first;
  if (first.length <= 48 && /^(?:the |scaling |serving |building )/i.test(first) && !first.endsWith(':') && first === clean) return first;
  const counts = new Map();
  for (const p of passages) {
    const words = p.text.replace(/\b([A-Z]) ([A-Z]{2,})\b/g,'$1$2').match(/\b[A-Z][A-Za-z0-9-]{2,25}\b/g) || [];
    for (const word of new Set(words)) {
      if (/^(?:Figure|Table|Section|The|This|That|When|Each|Our|First|For|Using|With|From|USENIX|Association|However|GPU|CPU|DNN|LLM|SLO|RAM|API|Instead|System|Design|Architecture|Example|Since|These|They|Thus)$/i.test(word)) continue;
      counts.set(word,(counts.get(word)||0)+1);
    }
  }
  const ranked = [...counts].sort((a,b)=>b[1]-a[1]);
  const found = ranked.find(([word,n])=>n>=4 && clean.split(/\W+/).includes(word) &&
    (n>=ranked[0][1]/2 || first.endsWith(word)));
  if (found) return found[0];
  if (ranked[0]?.[1] >= 12 && passages.slice(0,12).some(p=>p.text.includes(ranked[0][0]))) return ranked[0][0];
  return wrap(first,36,640)[0] || 'Architecture';
}

function drawBand(s,b,i,vertical) {
  const {x,y,width,height,evidence,label} = b;
  // Boundaries are structural. Reserve color for paths within the diagram.
  const accent=ink, tint='#F8F9FB';
  s.group('layer-'+(i+1),label,...evidence);
  if (vertical) {
    s.rect(x-192,y,width+192,height,tint);
    s.rect(x-192,y,6,height,accent);
    s.line([[x-4,y+20],[x-4,y+height-20]],rule,1.5);
  } else {
    s.rect(x,y-62,width,height+62,tint);
    s.rect(x,y-62,width,6,accent);
    s.line([[x+16,y-2],[x+width-16,y-2]],rule,1.5);
  }
  const lines = wrap(label,23,vertical?162:width-22);
  lines.forEach((v,k)=>s.text(vertical?x-96:x+width/2,(vertical?y+height/2:y-29)+(k-(lines.length-1)/2)*26,v,23,accent,true));
}

export function composeLayers(layout, title, evidence, theme) {
  const {width,height,bands,nodes,edges,footY,footer} = layout;
  const zh = nodes.some(n=>/[\u3400-\u9fff]/.test(n.label));
  const s = scene(title,nodes.map(n=>n.label).join(' · '));
  s.width=width;
  s.height=height;
  const {text,rect,line,group}=s;
  group('heading',title);
  const size = Math.min(40, Math.floor((width-320)/Math.max(1,textWidth(title,1))));
  text(38,52,title,size,ink,true,'start');
  const summary = zh ? '系统架构' : 'System architecture';
  text(width-38,53,summary,23,muted,true,'end');
  bands.forEach((b,i)=>drawBand(s,b,i,layout.direction==='TB'));
  for(const n of nodes) {
    const {x,y,width:w,lines}=n;
    group('node-'+n.id,n.label,...n.evidence);
    s.groups.at(-1).frame={x,y,w,h:n.height};
    if (n.details) {
      rect(x+2,y+1,w-4,n.height-2,white,rule,1.6,8);
      glyph(s,n.kind,x+10,y+5,107,87);
      n.details.forEach((d,i)=>{
        const ww=100/n.details.length;
        const left=x+123+i*ww;
        glyph(s,d.kind,left,y+14,ww-4,52);
        text(left+ww/2-2,y+80,d.label,Math.min(15,Math.floor(ww/textWidth(d.label,1))),muted,true);
      });
    } else glyph(s,n.kind,x+(w-161)/2,y+5,161,92);
    lines.forEach((v,i)=>text(x+w/2,y+117+i*25,v,21,ink,true));
  }
  edges.forEach((e,i)=>{
    group('flow-'+(i+1),e.label || e.source+' → '+e.target,...e.evidence);
    const points = e.points.map(p=>[p.x,p.y]);
    line(points,white,7);
    line(points,e.feedback?secondary.color:primary.color,3.2,'end',e.feedback?'9 6':'');
    s.groups.at(-1).terminals = {source:'node-'+e.source,target:'node-'+e.target};
  });
  edges.forEach(({labelBox:b,evidence,label,feedback},i)=>{
    if (!b) return;
    group('label-'+(i+1),label || b.lines.join(' '),...evidence);
    rect(b.x,b.y,b.width,b.height,white,'none',0,3);
    b.lines.forEach((v,j)=>text(b.x+b.width/2,b.y+14+j*21,v,17,feedback?secondary.color:ink,true));
  });
  group('notes',zh?'说明':'Notes');
  let y = footY+27;
  for (const rows of footer) {
    for (const row of rows) {
      text(44,y,row,17,muted,false,'start');
      y+=24;
    }
  }
  const pages = [...new Set(evidence.map(p=>p.page).filter(Boolean))].sort((a,b)=>a-b);
  const note = zh?'图元数量仅作示意':'Symbols are schematic';
  const basis = bands.every(b=>b.basis==='explicit') ? (zh?'原文分层':'Layers from the paper') : (zh?'按职责分组':'Grouped by function');
  text(40,y+7,basis+'    ·    '+note,16,muted,false,'start');
  const sources = pages.length ? (zh?'PDF 页码  ':'PDF pp. ')+pages.join(', ') : 'LaTeX';
  if (textWidth(sources,16) < width-450) text(width-40,y+7,sources,16,muted,false,'end');
  return applyTheme(s,theme);
}

export function applyTheme(s,theme) {
  if (theme==='mono') for (const g of s.groups) for (const item of g.shapes) {
    if (item.fill) item.fill=mono(item.fill);
    if (item.stroke) item.stroke=mono(item.stroke);
  }
  return s;
}

export async function renderLayers(output, layout, title, evidence, api, theme) {
  return writeScene(output,composeLayers(layout,title,evidence,theme),api);
}

export async function writeScene(output,model,api) {
  const ext = path.extname(output).toLowerCase();
  if (ext === '.drawio') return api.writeValidatedXml(output,drawio(model),false);
  let data = svg(model);
  if (ext === '.pptx') {
    const python = await pythonWith('pptx','PPTX generation requires python-pptx.');
    const script = fileURLToPath(new URL('./paper-scene-pptx.py',import.meta.url));
    const result = await runPythonJson(script,['-'],python,JSON.stringify({...model,svg:data}));
    data = Buffer.from(result.pptx,'base64');
  }
  await atomicWrite(output,data);
  return { output_path:output,bytes:Buffer.byteLength(data) };
}
