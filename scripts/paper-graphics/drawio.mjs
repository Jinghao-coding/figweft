import { deflateRawSync } from 'node:zlib';

const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll('\n', '&#10;');
const round = n => Math.round(n * 100) / 100;
const align = {start:'left', middle:'center', end:'right'};

function bounds(points) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return {x, y, w:Math.max(1, Math.max(...xs)-x), h:Math.max(1, Math.max(...ys)-y)};
}

function box(s) {
  if (s.points) return bounds(s.points);
  if (s.kind !== 'text') return s;
  // Estimate the selection box only. Unwrapped text keeps its exact SVG anchor.
  const em = [...s.value].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 1 : 0.58), 0);
  const w = Math.max(1, em) * s.size, h = 1.3 * s.size;
  const x = s.align === 'start' ? s.x : s.align === 'end' ? s.x-w : s.x-w/2;
  return {x, y:s.y-h/2, w, h};
}

function geometry({x, y, w, h}, origin) {
  return `<mxGeometry x="${round(x-origin.x)}" y="${round(y-origin.y)}" width="${round(w)}" height="${round(h)}" as="geometry"/>`;
}

// draw.io stores custom vector paths as URI-encoded, raw-DEFLATE stencils.
function polygon({points}, {x, y, w, h}) {
  const path = points.map(([px, py], i) =>
    `<${i ? 'line' : 'move'} x="${round(px-x)}" y="${round(py-y)}"/>`).join('');
  const xml = `<shape w="${round(w)}" h="${round(h)}" strokewidth="inherit"><foreground><path>${path}<close/></path><fillstroke/></foreground></shape>`;
  return `shape=stencil(${deflateRawSync(encodeURIComponent(xml)).toString('base64')});`;
}

function style(s, b) {
  if (s.kind === 'text') {
    return 'text;html=0;strokeColor=none;fillColor=none;spacing=0;verticalAlign=middle;' +
      'fontFamily=Arial, PingFang SC, Microsoft YaHei, sans-serif;' +
      `align=${align[s.align]};fontSize=${s.size};fontColor=${s.fill};fontStyle=${s.bold ? 1 : 0};`;
  }
  const paint = `fillColor=${s.fill};strokeColor=${s.stroke};strokeWidth=${s.sw};`;
  if (s.kind === 'rect') return (s.r ? `rounded=1;absoluteArcSize=1;arcSize=${2*s.r};` : 'rounded=0;') + paint;
  if (s.kind === 'ellipse') return 'shape=ellipse;' + paint;
  if (s.kind === 'polygon') return polygon(s, b) + paint;
  throw new Error(`Unknown scene shape: ${s.kind}`);
}

function port(name, [px, py], {x, y, w, h}) {
  const u = +((px - x) / w).toFixed(6);
  const v = +((py - y) / h).toFixed(6);
  return `${name}X=${u};${name}Y=${v};${name}Perimeter=0;`;
}

function edge(s, origin, attrs, terminals, frames) {
  const point = ([x, y], role) => `<mxPoint x="${round(x-origin.x)}" y="${round(y-origin.y)}"${role ? ` as="${role}"` : ''}/>`;
  const via = s.points.slice(1, -1).map(p => point(p)).join('');
  const first = s.points[0], last = s.points.at(-1);
  let ports = '', endpoints = '';
  if (terminals) {
    const {source, target} = terminals;
    attrs += ` source="${esc(source)}" target="${esc(target)}"`;
    ports = 'noEdgeStyle=1;' + port('exit', first, frames.get(source)) + port('entry', last, frames.get(target));
  } else {
    endpoints = point(first, 'sourcePoint') + point(last, 'targetPoint');
  }
  // mxGraph adds roughly 2.6 stroke widths to the specified block tip length.
  const size = round(Math.max(10, 7 + Math.ceil(s.sw)*2) - 2.6*s.sw);
  const line = `edgeStyle=none;rounded=0;strokeColor=${s.stroke};strokeWidth=${s.sw};` +
    `startArrow=${s.arrow === 'both' ? 'block' : 'none'};endArrow=${s.arrow === 'none' ? 'none' : 'block'};` +
    `startSize=${size};endSize=${size};` + (s.dash ? `dashed=1;fixDash=1;dashPattern=${s.dash};` : '');
  return `<mxCell ${attrs} edge="1" style="${esc(line + ports)}"><mxGeometry relative="1" as="geometry">` + endpoints +
    (via ? `<Array as="points">${via}</Array>` : '') + '</mxGeometry></mxCell>';
}

function group({id, label, evidence, shapes, terminals}, frames) {
  const frame = frames.get(id);
  const cells = shapes.map((s, i) => {
    const attrs = `id="${esc(id)}.${i+1}" parent="${esc(id)}"`;
    if (s.kind === 'line') return edge(s, frame, attrs, terminals, frames);
    const b = box(s);
    const value = s.kind === 'text' ? esc(s.value) : '';
    return `<mxCell ${attrs} vertex="1" value="${value}" style="${esc(style(s, b))}">${geometry(b, frame)}</mxCell>`;
  });
  return [
    `<object id="${esc(id)}" label="" tooltip="${esc(label)}" evidence="${esc(evidence.join(' '))}">`,
    `  <mxCell parent="1" vertex="1" style="group;">${geometry(frame, {x:0, y:0})}</mxCell>`,
    '</object>', ...cells,
  ].join('\n');
}

export function drawio({width, height, title, groups}) {
  // Resolve both ends before emitting any lines, regardless of drawing order.
  const visible = groups.filter(g => g.shapes.length);
  const frames = new Map(visible.map(g => [g.id, g.frame ??
    bounds(g.shapes.map(box).flatMap(({x, y, w, h}) => [[x,y], [x+w,y+h]]))]));
  return `<?xml version="1.0" encoding="UTF-8"?>
<mxfile><diagram id="architecture" name="${esc(title)}">
<mxGraphModel grid="0" page="1" pageScale="1" pageWidth="${width}" pageHeight="${height}" background="#FFFFFF">
<root>
<mxCell id="0"/>
<mxCell id="1" parent="0"/>
${visible.map(g => group(g, frames)).join('\n')}
</root>
</mxGraphModel>
</diagram></mxfile>
`;
}
