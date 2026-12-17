// Lay out every connected component left-to-right. For a vertical diagram we
// transpose the measured boxes before layout and transpose the geometry back.
const centerX = box => box.x + box.width / 2;
const centerY = box => box.y + box.height / 2;
const right = box => box.x + box.width;
const bottom = box => box.y + box.height;
const sum = values => values.reduce((total, value) => total + value, 0);
const even = value => 2 * Math.ceil(value / 2);

export function textWidth(text, font) {
  return font * sum(Array.from(text, char => {
    if (/\p{Mark}/u.test(char)) return 0;
    if (/[ijlI.,'!:|\s]/.test(char)) return 0.32;
    if (/[WMmw@]/.test(char)) return 0.92;
    if (/[A-Z]/.test(char)) return 0.74;
    if (char.charCodeAt(0) < 128 || /\p{Script=Latin}/u.test(char)) return 0.58;
    return 1.04;
  }));
}

export function wrap(text, font, limit) {
  const words = text.match(/\s+|[\p{Script=Latin}\d_]+(?:[-./][\p{Script=Latin}\d_]+)*|./gu) ?? [];
  // Balance Han text across the available lines to avoid a lone final glyph.
  if (/^\p{Script=Han}+$/u.test(text)) {
    const count = Math.ceil(words.length / Math.floor(limit / (1.04 * font)));
    const boundary = i => Math.ceil(words.length * i / count);
    return Array.from({ length: count }, (_, i) => words.slice(boundary(i), boundary(i + 1)).join(''));
  }
  const lines = [];
  let line = '';
  for (const word of words) {
    const parts = textWidth(word, font) > limit ? Array.from(word) : [word];
    for (const part of parts) {
      if (line && textWidth(line + part, font) > limit) {
        lines.push(line.trimEnd());
        line = '';
      }
      line += line ? part : part.trimStart();
    }
  }
  return [...lines, line.trimEnd()];
}

function measure(text, vertical, label, profile) {
  const font = label ? 13 : 17;
  const lines = text.trim().split(/\r?\n/).flatMap(line => wrap(line, font, label ? profile.labelWidth : 166));
  const width = even(Math.max(label ? 0 : profile.minText, ...lines.map(line => textWidth(line, font))) + (label ? 12 : 26));
  const height = even(Math.max(label ? 0 : 32, lines.length * (label ? 17 : 22)) + (label ? 5 : 22));
  return vertical ? { width: height, height: width, lines } : { width, height, lines };
}

function components(nodes) {
  const remaining = new Set(nodes);
  const groups = [];
  for (const node of nodes) {
    if (!remaining.delete(node)) continue;
    const group = [node];
    for (const member of group) {
      for (const neighbor of [...member.incoming.map(e => e.from), ...member.outgoing.map(e => e.to)]) {
        if (remaining.delete(neighbor)) group.push(neighbor);
      }
    }
    groups.push(group);
  }
  return groups;
}

function rankNodes(group) {
  // Prefer true inputs as roots. Remove DFS back edges only for ranking,
  // retaining the paper's original direction for every rendered connector.
  const active = new Set();
  const visited = new Set();
  const order = [];
  function visit(node) {
    if (visited.has(node)) return;
    visited.add(node);
    active.add(node);
    for (const edge of node.outgoing) {
      if (active.has(edge.to)) edge.feedback = true;
      else if (!edge.feedback) visit(edge.to);
    }
    active.delete(node);
    order.push(node);
  }
  group.filter(node => node.incoming.every(e => e.feedback)).forEach(visit);
  group.forEach(visit);
  for (const node of order.reverse()) {
    node.rank = Math.max(0, ...node.incoming.filter(e => !e.feedback).map(e => e.from.rank + 1));
  }
  const ranks = Array.from({ length: Math.max(...group.map(n => n.rank)) + 1 }, () => []);
  for (const node of group) ranks[node.rank].push(node);

  // Order siblings by the average position of their neighbors on each side.
  for (const rank of ranks) rank.forEach((node, i) => { node.order = (i + 0.5) / rank.length; });
  for (const forward of [true, false, true]) {
    for (const rank of forward ? ranks : ranks.slice().reverse()) {
      for (const node of rank) {
        const adjacent = (forward ? node.incoming : node.outgoing).filter(e => !e.feedback);
        if (adjacent.length) node.order = sum(adjacent.map(e => (forward ? e.from : e.to).order)) / adjacent.length;
      }
      rank.sort((a, b) => a.order - b.order);
      rank.forEach((node, i) => { node.order = (i + 0.5) / rank.length; });
    }
  }
  return ranks;
}

// Vary whitespace and wrapping, never text size. Keep the original layout as
// one of the alternatives so an optimization cannot introduce extra overlap.
const regular = { name: 'regular', spacing: 40, gap: 64, clearance: 36, minText: 112, labelWidth: 124 };
const compact = { name: 'compact', spacing: 28, gap: 48, clearance: 24, minText: 86, labelWidth: 124, fold: true };
const profiles = [
  regular, compact,
  { ...compact, name: 'aligned', labelWidth: 156, align: true },
  { ...regular, name: 'open', gap: 82, spacing: 58, clearance: 54, labelWidth: 154, align: true },
];

function placeNodes(ranks, vertical, profile, reverse) {
  const spacing = vertical ? even(0.75 * profile.spacing) : profile.spacing;
  let x = 0;
  for (const rank of ranks) {
    if (reverse) rank.reverse();
    const width = Math.max(...rank.map(n => n.width));
    if (profile.align) {
      const height = Math.max(...rank.map(n => n.height));
      for (const node of rank) node.height = height;
    }
    let y = -sum(rank.map(n => n.height + spacing)) / 2 + spacing / 2;
    let gap = profile.gap - (vertical ? 14 : 0);
    for (const node of rank) {
      Object.assign(node, { x, y, width });
      y += node.height + spacing;
      for (const edge of node.outgoing) {
        if (edge.label && !edge.feedback && edge.to.rank === node.rank + 1) {
          const branched = node.outgoing.length > 1 || edge.to.incoming.length > 1;
          gap = Math.max(gap, edge.label.width + profile.clearance + (branched ? 16 : 0));
        }
      }
    }
    x += width + gap;
  }
}

// Return rows read right to left. Aligned column centres let turns and
// shortcuts between corresponding columns use straight connectors.
function foldSequence(ranks, profile, rowCount) {
  const count = Math.ceil(ranks.length / rowCount);
  const rows = [];
  for (let i = 0; i < ranks.length; i += count) {
    const row = ranks.slice(i, i + count).flat();
    rows.push(rows.length % 2 ? row.reverse() : row);
  }
  const columnWidths = rows[0].map((_, i) => Math.max(...rows.map(row => row[i]?.width ?? 0)));
  const gaps = Array(count).fill(profile.gap);
  let middle = 78;
  for (const row of rows) {
    for (const [i, node] of row.entries()) {
      for (const { to, label } of node.outgoing) {
        if (!label) continue;
        const j = row.indexOf(to);
        if (j < 0) middle = Math.max(middle, label.height + 36);
        else if (Math.abs(j - i) === 1) {
          const gap = Math.min(i, j);
          gaps[gap] = Math.max(gaps[gap], label.width + 36);
        }
      }
    }
  }
  let y = 0;
  for (const row of rows) {
    const height = Math.max(...row.map(n => n.height));
    let x = 0;
    for (const [i, node] of row.entries()) {
      const width = columnWidths[i];
      Object.assign(node, { x, y, width, height, folded: true });
      x += width + gaps[i];
    }
    y += height + middle;
  }
}

function bounds(boxes) {
  const x = Math.min(...boxes.map(b => b.x));
  const y = Math.min(...boxes.map(b => b.y));
  return { x, y, width: Math.max(...boxes.map(right)) - x, height: Math.max(...boxes.map(bottom)) - y };
}

function intersects(a, b, gap) {
  return a.x < right(b) + gap && right(a) > b.x - gap && a.y < bottom(b) + gap && bottom(a) > b.y - gap;
}

// Dense diagrams may have no clear lane for a label. Test the final geometry
// after routing, including labels displaced by later edges.
export function conflicts({ nodes, edges }) {
  const boxes = nodes.concat(edges.flatMap(e => e.labelBox ? [e.labelBox] : []));
  return edges.filter(edge => {
    const other = boxes.filter(box => box !== edge.labelBox);
    return (edge.labelBox && other.some(box => intersects(edge.labelBox, box, 0))) ||
      segments(edge.points).some(part => other.some(box => intersects(part, box, 0)));
  });
}

export function geometryMetrics(layout, overlaps, target) {
  const drawn = [];
  let length = 0, bends = 0, crossings = 0, shared = 0;
  for (const edge of layout.edges) {
    const path = segments(edge.points);
    bends += path.length - 1;
    for (const part of path) {
      length += part.width + part.height;
      for (const other of drawn) {
        // Coincident runs obscure arrow ownership. Count them separately
        // from proper crossings; terminals on a common node are not crossings.
        if (part.height === 0 && other.height === 0 && part.y === other.y) {
          if (part.x < right(other) && right(part) > other.x) shared++;
        } else if (part.width === 0 && other.width === 0 && part.x === other.x) {
          if (part.y < bottom(other) && bottom(part) > other.y) shared++;
        } else if (intersects(part, other, 0)) crossings++;
      }
    }
    drawn.push(...path);
  }
  const area = layout.width * layout.height;
  const ratio = layout.width / layout.height;
  const error = Math.abs(Math.log(ratio) - Math.log(target));
  // With legibility tied, prefer fewer turns and less wire. The geometric
  // mean dimension rewards compact drawings; log aspect error treats a canvas
  // twice as wide and one twice as tall as equally far from the target.
  const cost = 2 * bends + length / 100 + Math.sqrt(area) / 16 + 18 * error;
  return { overlaps, shared_segments: shared, crossings, bends, length, area,
    aspect_ratio: +ratio.toFixed(4), aspect_error: +error.toFixed(4), cost: +cost.toFixed(4) };
}

export function chooseLayout(graph, direction, { aspectRatio = 16 / 9, decorate } = {}) {
  if (!Number.isFinite(aspectRatio) || aspectRatio <= 0) throw new Error('Use a positive aspect ratio.');
  const candidates = [];
  const seen = new Set();
  function attempt(orientation, profile, reverse = false, rows = 0) {
    const layout = arrange(graph, orientation, profile, reverse, rows);
    if (!layout) return;
    decorate?.(layout);
    const key = JSON.stringify([layout.nodes.map(n => [n.x, n.y, n.width, n.height]),
      layout.edges.map(e => [e.points, e.labelBox])]);
    if (seen.has(key)) return;
    seen.add(key);
    const warnings = conflicts(layout).map(edge =>
      'Check label or route overlap on ' + edge.source + ' → ' + edge.target + '.');
    const metrics = geometryMetrics(layout, warnings.length, aspectRatio);
    const suffix = rows ? (rows === 2 ? '-fold' : '-fold' + rows) : reverse ? '-reverse' : '';
    const id = orientation.toLowerCase() + '-' + profile.name + suffix;
    candidates.push({ id, layout, direction: orientation, warnings, metrics });
  }
  for (const orientation of direction ? [direction] : ['LR', 'TB']) {
    for (const profile of profiles) {
      attempt(orientation, profile);
      attempt(orientation, profile, true);
      // A forced direction requests monotonic reading order, without a return row.
      if (!direction && graph.nodes.length >= 4 && profile.fold) {
        attempt(orientation, profile, false, 2);
        if (graph.nodes.length >= 7) attempt(orientation, profile, false, Math.ceil(Math.sqrt(graph.nodes.length)));
      }
    }
  }
  candidates.sort(({ metrics: a }, { metrics: b }) =>
    a.overlaps - b.overlaps || a.shared_segments - b.shared_segments ||
    a.crossings - b.crossings || a.cost - b.cost);
  const { layout, direction: selected, warnings } = candidates[0];
  return { layout, direction: selected, warnings, candidates };
}

function segments(points) {
  return points.slice(1).map(({ x, y }, i) => {
    const start = points[i];
    return {
      x: Math.min(x, start.x), y: Math.min(y, start.y),
      width: Math.abs(x - start.x), height: Math.abs(y - start.y),
    };
  });
}

function port(edge, outgoing) {
  const node = outgoing ? edge.from : edge.to;
  const neighbor = e => e.from === node ? e.to : e.from;
  let incident = outgoing ? node.outgoing : node.incoming;
  if (node.folded) {
    // A return row can put an incoming arrow and an outgoing arrow on
    // the same side. Assign their ports together, in spatial order.
    const side = e => Math.sign(neighbor(e).x - node.x);
    incident = [...node.incoming, ...node.outgoing].filter(e => side(e) === side(edge));
  }
  const peers = incident.filter(e => !e.feedback).sort((a, b) => centerY(neighbor(a)) - centerY(neighbor(b)));
  const offset = peers.indexOf(edge) - (peers.length - 1) / 2;
  const step = Math.min(node.folded ? 20 : 18, (node.height - 24) / Math.max(1, peers.length - 1));
  return centerY(node) + Math.round(step * offset);
}

function* paths(edge, extent) {
  const { from, to, feedback } = edge;
  const sx = centerX(from);
  const sy = centerY(from);
  const tx = centerX(to);
  const ty = centerY(to);
  const top = box => box.y;
  const left = box => box.x;
  const aligned = Math.abs(sx - tx) <= 0.5;
  if (aligned) {
    yield [[sx, ty > sy ? bottom(from) : from.y], [sx, ty > sy ? to.y : bottom(to)]];
  }
  if (aligned || from.rank === to.rank) {
    for (const side of [right, left]) {
      const x = side === right ? Math.max(right(from), right(to)) + 32 : Math.min(left(from), left(to)) - 32;
      yield [[side(from), sy], [x, sy], [x, ty], [side(to), ty]];
    }
    return;
  }

  const start = tx > sx ? right(from) : from.x;
  const end = tx > sx ? to.x : right(to);
  const dir = Math.sign(end - start);
  const a = feedback ? sy : port(edge, true);
  const b = feedback ? ty : port(edge, false);
  if (!feedback) {
    if (a === b) yield [[start, a], [end, b]];
    else {
      if (Math.abs(a - b) < 12) yield [[start, (a + b) / 2], [end, (a + b) / 2]];
      const elbows = [start + dir * 18, end - dir * 18];
      if (to.incoming.length > from.outgoing.length) elbows.reverse();
      for (const x of [(start + end) / 2, ...elbows, start + dir * 10, end - dir * 10]) {
        yield [[start, a], [x, a], [x, b], [end, b]];
      }
    }
    if (Math.abs(ty - sy) >= from.height / 2 + 16) {
      yield [[sx, ty > sy ? bottom(from) : from.y], [sx, ty], [end, ty]];
    }
    if (Math.abs(ty - sy) >= to.height / 2 + 16) {
      yield [[start, sy], [tx, sy], [tx, ty > sy ? to.y : bottom(to)]];
    }
  }

  // Longer skips and feedback may need an outer lane. A dogleg in
  // the rank gap keeps even a middle sibling reachable without clipping.
  for (const side of [bottom, top]) {
    const sign = side === bottom ? 1 : -1;
    const local = sign * Math.max(sign * side(from), sign * side(to));
    for (const y of new Set([local + sign * 26, side(extent) + sign * 26])) {
      yield [[sx, side(from)], [sx, y], [tx, y], [tx, side(to)]];
      const x1 = start + dir * 12;
      const x2 = end - dir * 12;
      yield [[start, a], [x1, a], [x1, y], [x2, y], [x2, b], [end, b]];
    }
  }
}

function crossingCost(segment, drawn) {
  let score = 0;
  for (const other of drawn) {
    if (!intersects(segment, other, 5)) continue;
    const parallel = Boolean(segment.width) === Boolean(other.width);
    if (!parallel) score += 95;
    else if (segment.width ? other.x < right(segment) && right(other) > segment.x
                           : other.y < bottom(segment) && bottom(other) > segment.y) score += 500;
  }
  return score;
}

function placeLabel(label, path, obstacles, drawn) {
  let best = { cost: Infinity };
  for (const segment of path) {
    const horizontal = Boolean(segment.width);
    const length = segment.width + segment.height;
    const size = horizontal ? label.width : label.height;
    const x = centerX(segment) - label.width / 2;
    const y = centerY(segment) - label.height / 2;
    const delta = (horizontal ? label.height : label.width) / 2 + 4;
    const offsets = [[0, -delta], [0, delta]];
    if (length >= size + 28) {
      const shift = (length - size) / 2 - 12;
      offsets.push([0, 0], [shift, -delta], [-shift, -delta], [shift, delta], [-shift, delta]);
    }
    for (const [shift, offset] of offsets) {
      const box = { ...label, x: x + (horizontal ? shift : offset), y: y + (horizontal ? offset : shift) };
      let cost = Math.max(0, size - length) + (offset ? 0 : 30) + (shift ? 5 : 0) + 120 / length;
      if (path.some(part => part !== segment && intersects(part, box, 4))) cost += 10000;
      if (drawn.some(part => intersects(part, box, 4))) cost += 10000;
      if (obstacles.some(rect => intersects(rect, box, 5))) cost += 1e5;
      if (cost < best.cost) best = { box, cost };
    }
  }
  return best;
}

export function routeEdges(group, edges) {
  const obstacles = [...group];
  const drawn = [];
  // Route short paths before long ones. The score prioritizes keeping
  // nodes clear, then labels, then avoiding shared tracks and crossings.
  const priority = e => e.feedback ? group.length : e.to.rank - e.from.rank;
  for (const edge of edges.sort((a, b) => priority(a) - priority(b))) {
    const extent = bounds([...obstacles, ...drawn]);
    let best = { score: Infinity };
    for (const coords of paths(edge, extent)) {
      const points = coords.map(([x, y]) => ({ x, y }));
      const path = segments(points);
      let score = (path.length - 1) * 22;
      for (const [i, segment] of path.entries()) {
        const length = segment.width + segment.height;
        score += length + crossingCost(segment, drawn) + (length < 14 ? 5 : 0);
        for (const obstacle of obstacles) {
          if ((i === 0 && obstacle === edge.from) || (i === path.length - 1 && obstacle === edge.to)) continue;
          if (intersects(segment, obstacle, 5)) {
            if (obstacle.incoming) score += 1e8;
            else score += intersects(segment, obstacle, 0) ? 1e6 : 1000;
          }
        }
      }
      if (score >= best.score) continue;
      const label = edge.label && placeLabel(edge.label, path, obstacles, drawn);
      score += label?.cost ?? 0;
      if (score < best.score) best = { score, points, path, labelBox: label?.box };
    }
    edge.points = best.points;
    edge.path = best.path;
    edge.labelBox = best.labelBox;
    drawn.push(...best.path);
    if (edge.labelBox) obstacles.push(edge.labelBox);
  }
  // A later connector can run through an earlier label in a dense rank.
  // Move those labels to a clear segment once all paths are known.
  for (const edge of edges) {
    if (!edge.labelBox) continue;
    const other = drawn.filter(part => !edge.path.includes(part));
    if (!other.some(part => intersects(part, edge.labelBox, 4))) continue;
    obstacles.splice(obstacles.indexOf(edge.labelBox), 1);
    edge.labelBox = placeLabel(edge.label, edge.path, obstacles, other).box;
    obstacles.push(edge.labelBox);
  }
  return bounds([...obstacles, ...drawn]);
}

export function layoutArchitecture(graph, direction = 'LR') {
  return arrange(graph, direction, regular, false);
}

function arrange({ nodes, edges }, direction, profile, reverse, rows = 0) {
  const vertical = direction === 'TB';
  const boxes = nodes.map(node => ({ ...measure(node.label, vertical, false, profile), incoming: [], outgoing: [] }));
  const byId = new Map(nodes.map(({ id }, i) => [id, boxes[i]]));
  const routes = edges.map(edge => {
    const from = byId.get(edge.source);
    const to = byId.get(edge.target);
    const label = edge.label?.trim() ? measure(edge.label, vertical, true, profile) : undefined;
    const route = { from, to, label, feedback: edge.feedback };
    from.outgoing.push(route);
    to.incoming.push(route);
    return route;
  });

  const margin = 32;
  let width = 0;
  let height = 0;
  for (const group of components(boxes)) {
    const ranks = rankNodes(group);
    if (rows) {
      if (ranks.length !== nodes.length) return null;
      foldSequence(ranks, profile, rows);
    } else placeNodes(ranks, vertical, profile, reverse);
    const connections = group.flatMap(n => n.outgoing);
    const extent = routeEdges(group, connections);
    const shift = point => {
      point.x += margin - extent.x;
      point.y += margin + height - extent.y;
      if (vertical) [point.x, point.y] = [point.y, point.x];
      if (vertical && point.lines) [point.width, point.height] = [point.height, point.width];
    };
    group.forEach(shift);
    for (const edge of connections) {
      edge.points.forEach(shift);
      if (edge.labelBox) shift(edge.labelBox);
    }
    width = Math.max(width, extent.width);
    height += extent.height + 48;
  }
  width += 2 * margin;
  height = Math.max(0, height - 48) + 2 * margin;
  return {
    width: vertical ? height : width,
    height: vertical ? width : height,
    nodes: nodes.map((node, i) => {
      const { x, y, width, height, lines } = boxes[i];
      return { ...node, x, y, width, height, lines };
    }),
    edges: edges.map((edge, i) => {
      const { points, labelBox, feedback } = routes[i];
      return { ...edge, points, ...(labelBox && { labelBox }), ...(feedback && { feedback }) };
    }),
  };
}
