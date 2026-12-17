import {scene} from '../paper-graphics/scene.mjs';
import {ink,neutral,white} from '../paper-graphics/palette.mjs';
import {textWidth} from '../paper-layout.mjs';

// Keep each semantic region together in both editable formats. Coordinates
// belong to the renderer. Neither the source nor the agent can supply SVG.
export function figure(plan,width,height) {
  const {facts,title,description}=plan;
  const s=scene(title,description);
  s.width=width;
  s.height=height;
  function group(id,label,...keys) {
    const refs=keys.flatMap(k=>facts[k] || []);
    s.group(id,label,...new Set(refs.length ? refs : facts.topic));
  }
  function text(x,y,v,size=21,color=ink,bold=false,align='middle',limit=Infinity) {
    const value=String(v);
    const measured=textWidth(value,1);
    s.text(x,y,value,Math.min(size,Math.floor(limit/Math.max(1,measured))),color,bold,align);
  }
  const line=(points,c=ink,sw=2,dash='')=>s.line(points,c,sw,'none',dash);
  const arrow=(points,c=ink,sw=2.4,dash='')=>s.line(points,c,sw,'end',dash);
  const rect=(x,y,w,h,fill=white,c=ink,sw=1.6,r=0)=>s.rect(x,y,w,h,fill,c,sw,r);
  function cell(x,y,w,h,label,{color,fill}=neutral,size=21,solid=false) {
    rect(x,y,w,h,solid ? color : fill,color,1.7,3);
    text(x+w/2,y+h/2,label,size,solid?white:color,true,'middle',w-8);
  }
  function matrix(x,y,cols,rows,step,paint) {
    for (let i=0;i<rows;i++) for (let j=0;j<cols;j++)
      rect(x+j*step,y+i*step,step-2,step-2,paint(i,j),'none',0);
  }
  function brace(x1,x2,y,down=false,c=ink) {
    const d=down?1:-1;
    line([[x1,y],[x1,y+d*8],[x2,y+d*8],[x2,y]],c,1.6);
  }
  function label(x,y,v,limit=Infinity) { text(x,y,v,23,ink,true,'start',limit); }
  return {s,group,text,label,line,arrow,rect,cell,matrix,brace};
}

export function diagnostics(s) {
  const boxes=[], issues=[];
  for (const g of s.groups) {
    for (const p of g.shapes) {
      if (p.kind!=='text') continue;
      const w=textWidth(p.value,p.size);
      const x=p.x-(p.align==='end'?w:p.align==='middle'?w/2:0);
      const b={id:g.id,x,y:p.y-p.size/2,w,h:p.size};
      if (p.size<14 || x<-1 || x+w>s.width+1 || b.y<0 || b.y+b.h>s.height) issues.push('Check text fit in '+g.id);
      for (const a of boxes) {
        if (b.x<a.x+a.w-2 && b.x+b.w>a.x+2 && b.y<a.y+a.h-2 && b.y+b.h>a.y+2)
          issues.push('Check adjacent labels in '+a.id+' and '+g.id);
      }
      boxes.push(b);
    }
  }
  return {warnings:[...new Set(issues)],metrics:{text_issues:issues.length, labels:boxes.length}};
}
