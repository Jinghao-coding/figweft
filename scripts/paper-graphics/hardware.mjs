import { ink, white, muted, gold, amber, sky, blue, peach, rust } from './scene.mjs';

// Accelerator board, 206 × 84. A bracket and edge connector distinguish it
// from the small memory modules in the allocator and cache diagrams.
export function gpu(s, x, y, index, accent) {
  const {rect, line, polygon, circle, text} = s;
  rect(x+28,y+69,110,14,'#D2A055',ink,1.5,2);
  for (let i=0;i<17;i++) rect(x+33+i*6,y+73,3,8,'#FFE5A2');
  rect(x+113,y+76,5,8,white);
  rect(x+6,y+4,198,70,'#203D56',ink,2,7);
  polygon([[x+11,y+10],[x+80,y+10],[x+97,y+27],[x+97,y+50],[x+78,y+68],[x+11,y+68]],'#385571');
  line([[x+1,y+1],[x+8,y+1],[x+8,y+78]],'#809AAE',5);
  rect(x+3,y+18,10,12,'#ACBFCA',ink,1,1);
  rect(x+3,y+43,10,12,'#ACBFCA',ink,1,1);
  const cx=x+52, cy=y+39;
  circle(cx,cy,29,'#0D253C','#9AB4C9',2);
  const polar = (angle, r) => [Math.round(cx+Math.cos(angle)*r), Math.round(cy+Math.sin(angle)*r)];
  for (let i=0;i<9;i++) {
    const a=i*Math.PI*2/9;
    polygon([polar(a,7),polar(a+0.16,17),polar(a+0.46,25),polar(a+0.86,23),polar(a+0.53,13),polar(a+0.35,7)],'#8EAEC2');
  }
  circle(cx,cy,8,ink,'#CCDFED',1.6);
  rect(x+106,y+15,58,5,accent,'none',0,2);
  for(let i=0;i<4;i++) rect(x+175+5*i,y+14,2,8,'#90AABD');
  text(x+150,y+41,'GPU '+index,23,white,true);
  for(let i=0;i<3;i++) line([[x+106,y+57+i*4],[x+191,y+57+i*4]],'#62829B',1.4);
}

// Isometric weight tensors, 68 × 52.
export function layers(s, x, y) {
  for (let i=2;i>=0;i--) {
    const h=y+i*10;
    s.polygon([[x,h+13],[x+32,h],[x+66,h+13],[x+34,h+26]],i===0?'#FFDF94':gold,amber,1.6);
  }
  for(let i=1;i<=3;i++) {
    s.line([[x+i*8,y+13-i*3.25],[x+34+i*8,y+26-i*3.25]],'#C18123',1.3);
    s.line([[x+32+i*8.5,y+i*3.25],[x+i*8.5,y+13+i*3.25]],'#C18123',1.3);
  }
}

// A sequence of independent request records with a head at the right.
export function queue(s, x, y, labels, color) {
  const w=labels.length*42+8;
  s.line([[x,y-21],[x+w,y-21]],'#98B7CF',2);
  s.line([[x,y+21],[x+w,y+21]],'#98B7CF',2);
  labels.forEach((value,i)=>{
    const head=i===labels.length-1;
    s.rect(x+7+i*42,y-15,36,30,head?gold:color,'none',0,3);
    s.text(x+25+i*42,y,value,19,head?ink:white,true);
  });
  s.line([[x+w+4,y],[x+w+37,y]],white,2.6,'end');
}

export function memory(s, x, y, color, light) {
  s.rect(x,y,88,36,light,color,1.8,3);
  for(let i=0;i<4;i++) s.rect(x+7+i*20,y+6,14,20,color,'none',0,2);
  for(let i=0;i<12;i++) s.rect(x+8+i*6,y+30,3,6,'#C7953C');
}

// Each column in the pair represents the key and value for the same position.
export function kv(s, x, y, count, extra, pitch=26, h=21) {
  for(let j=0;j<2;j++) {
    const top=y+j*(h+4);
    s.text(x-20,top+h/2,j?'V':'K',17,muted,true);
    for(let i=0;i<count+extra;i++) {
      const [fill,stroke] = i<count ? [j?sky:'#82B8EE',blue] : [j?peach:'#EE9262',rust];
      s.rect(x+i*pitch,top,pitch-4,h,fill,stroke,1,2);
    }
  }
}

export function step(s, x, y, number, label, color) {
  s.circle(x,y,16,color);
  s.text(x,y,number,19,white,true);
  s.text(x+26,y,label,22,ink,true,'start');
}
