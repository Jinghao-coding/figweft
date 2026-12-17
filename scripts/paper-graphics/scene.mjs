// Coordinates are in the same 1680 × 1050 page space for both editable formats.
export const ink = '#142F49', muted = '#47627B', rule = '#BCCDD9', white = '#FFFFFF';
export const blue = '#2263AD', sky = '#DCECFD', rust = '#A54720', peach = '#FFE6D6';
export const violet = '#7151A3', gold = '#F6BB50', amber = '#975708';

const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const pairs = points => points.map(p => p.join(',')).join(' ');
const round = n => Math.round(n * 100) / 100;

export function scene(title, description) {
  const groups = [];
  let shapes;
  function group(id, label, ...evidence) {
    shapes = [];
    groups.push({id, label, evidence, shapes});
  }
  function rect(x, y, w, h, fill, stroke = 'none', sw = 1, r = 0) {
    shapes.push({kind:'rect', x, y, w, h, fill, stroke, sw, r});
  }
  function circle(x, y, radius, fill, stroke = 'none', sw = 1) {
    shapes.push({kind:'ellipse', x:x-radius, y:y-radius, w:2*radius, h:2*radius, fill, stroke, sw});
  }
  function text(x, y, value, size = 22, fill = ink, bold = false, align = 'middle') {
    shapes.push({kind:'text', x, y, value:String(value), size, fill, bold, align});
  }
  function line(points, stroke = ink, sw = 2, arrow = 'none', dash = '') {
    shapes.push({kind:'line', points, stroke, sw, arrow, dash});
  }
  function polygon(points, fill, stroke = 'none', sw = 1) {
    shapes.push({kind:'polygon', points, fill, stroke, sw});
  }
  return {width:1680, height:1050, title, description, groups, group, rect, circle, text, line, polygon};
}

function shapeSvg(s, markers) {
  const paint = `fill="${s.fill || 'none'}" stroke="${s.stroke}" stroke-width="${s.sw}"`;
  switch (s.kind) {
    case 'text':
      return `<text x="${s.x}" y="${round(s.y+s.size*0.34)}" text-anchor="${s.align}" font-size="${s.size}" font-weight="${s.bold ? 700 : 400}" fill="${s.fill}">${esc(s.value)}</text>`;
    case 'rect':
      return `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.r}" ${paint}/>`;
    case 'ellipse':
      return `<ellipse cx="${s.x+s.w/2}" cy="${s.y+s.h/2}" rx="${s.w/2}" ry="${s.h/2}" ${paint}/>`;
    case 'polygon':
      return `<polygon points="${pairs(s.points)}" ${paint}/>`;
    case 'line': {
      let ends = '';
      if (s.arrow !== 'none') {
        const id = 'tip-' + s.stroke.slice(1) + '-' + Math.ceil(s.sw);
        const len = Math.max(10, 7 + Math.ceil(s.sw)*2);
        markers.set(id, `<marker id="${id}" viewBox="0 0 12 12" markerWidth="${len}" markerHeight="${len}" markerUnits="userSpaceOnUse" orient="auto-start-reverse" refX="11" refY="6"><path d="M0 1L12 6L0 11Z" fill="${s.stroke}"/></marker>`);
        ends = `marker-end="url(#${id})"` + (s.arrow === 'both' ? ` marker-start="url(#${id})"` : '');
      }
      return `<polyline points="${pairs(s.points)}" ${paint} ${ends} ${s.dash ? 'stroke-dasharray="'+s.dash+'"' : ''}/>`;
    }
  }
}

export function svg({width, height, title, description, groups}) {
  const markers = new Map();
  const ports = t => t ? ` data-source="${esc(t.source)}" data-target="${esc(t.target)}"` : '';
  const body = groups.map(g => [
    `<g id="${esc(g.id)}" data-evidence="${esc(g.evidence.join(' '))}"${ports(g.terminals)}><title>${esc(g.label)}</title>`,
    ...g.shapes.map(s => shapeSvg(s, markers)), '</g>',
  ].join('\n')).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Arial, PingFang SC, Microsoft YaHei, sans-serif" stroke-linejoin="round">
<title>${esc(title)}</title><desc>${esc(description)}</desc>
<defs>${[...markers.values()].join('')}</defs>
<rect width="100%" height="100%" fill="white"/>
${body}
</svg>\n`;
}

export function heading(s, name, divider, title) {
  s.group('heading', name);
  s.text(46, 53, name, 47, ink, true, 'start');
  s.line([[divider,34],[divider,73]], rule, 2);
  s.text(divider+28, 54, title, 32, ink, true, 'start');
  s.line([[46,101],[1634,101]], rule, 1.6);
}

export function footer(s, note, source) {
  s.group('source', '图例与出处');
  s.line([[46,984],[1634,984]], rule, 1.5);
  s.text(46, 1016, note, 18, muted, false, 'start');
  s.text(1634, 1016, source, 18, muted, true, 'end');
}
