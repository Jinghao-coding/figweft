import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseLayout, layoutArchitecture } from '../scripts/paper-layout.mjs';

const right = b => b.x + b.width;
const bottom = b => b.y + b.height;

function overlaps(a, b) {
  return a.x < right(b) && right(a) > b.x && a.y < bottom(b) && bottom(a) > b.y;
}

function onBoundary(point, box) {
  return point.x >= box.x && point.x <= right(box) && point.y >= box.y && point.y <= bottom(box) &&
    (point.x === box.x || point.x === right(box) || point.y === box.y || point.y === bottom(box));
}

function graph(labels, flows) {
  const nodes = labels.map((label, index) => ({ id: '文' + index, label, evidence: ['n' + index] }));
  const edges = flows.map(([from, to, label], index) => ({
    source: nodes[from].id, target: nodes[to].id, label, evidence: ['e' + index],
  }));
  return { nodes, edges };
}

function checkGeometry({ width, height, nodes, edges }) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const boxes = [...nodes, ...edges.flatMap(edge => edge.labelBox ? [edge.labelBox] : [])];
  for (const [index, box] of boxes.entries()) {
    assert.ok(box.x >= 32 && box.y >= 32 && right(box) <= width - 32 && bottom(box) <= height - 32);
    assert.ok(box.lines.length > 0 && box.lines.every(line => line.length));
    for (const other of boxes.slice(index + 1)) assert.ok(!overlaps(box, other), 'boxes overlap');
  }
  for (const edge of edges) {
    const points = edge.points;
    assert.equal(Boolean(edge.labelBox), Boolean(edge.label));
    assert.ok(onBoundary(points[0], byId.get(edge.source)));
    assert.ok(onBoundary(points.at(-1), byId.get(edge.target)));
    for (const [i, end] of points.entries()) {
      assert.ok(end.x >= 32 && end.x <= width - 32 && end.y >= 32 && end.y <= height - 32);
      if (!i) continue;
      const start = points[i - 1];
      const part = {
        x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
        width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y),
      };
      assert.notEqual(part.width === 0, part.height === 0, 'each segment is orthogonal and nonzero');
      for (const box of boxes) {
        if (box !== edge.labelBox) assert.ok(!overlaps(part, box), 'route intersects unrelated box');
      }
    }
  }
}

test('the default is a compact horizontal chain with unobstructed arrows', () => {
  const input = graph(['Client', 'Gateway', 'Queue'], [[0, 1, 'request'], [1, 2, 'jobs']]);
  const original = structuredClone(input);
  const diagram = layoutArchitecture(input);
  assert.deepEqual(input, original);
  assert.deepEqual(diagram, layoutArchitecture(input, 'LR'));
  assert.ok(diagram.width < 740 && diagram.height < 150);
  for (const [i, node] of diagram.nodes.entries()) assert.deepEqual(node.evidence, input.nodes[i].evidence);
  for (const [i, edge] of diagram.edges.entries()) {
    assert.deepEqual(edge.evidence, input.edges[i].evidence);
    assert.equal(edge.points.length, 2);
    assert.ok(edge.points[0].x < edge.points[1].x);
    assert.ok(bottom(edge.labelBox) < edge.points[0].y);
  }
  checkGeometry(diagram);
});

for (const direction of ['LR', 'TB']) {
  test(direction + ' aligns branches, separates ports, and preserves feedback direction', () => {
    const input = graph(['Requests', 'Profile', 'Predict', 'Placement'], [
      [0, 1, 'samples'], [0, 2, 'tasks'], [1, 3, 'costs'], [2, 3, 'runtime'], [3, 0, 'feedback'],
    ]);
    const diagram = layoutArchitecture(input, direction);
    checkGeometry(diagram);
    const { nodes, edges } = diagram;
    const coordinate = direction === 'LR' ? 'x' : 'y';
    assert.ok(nodes[0][coordinate] < nodes[1][coordinate]);
    assert.equal(nodes[1][coordinate], nodes[2][coordinate]);
    assert.ok(nodes[2][coordinate] < nodes[3][coordinate]);
    assert.notDeepEqual(edges[0].points[0], edges[1].points[0]);
    assert.notDeepEqual(edges[2].points.at(-1), edges[3].points.at(-1));
    assert.deepEqual(edges.filter(edge => edge.feedback).map(edge => edge.label), ['feedback']);
  });

  test(direction + ' routes a skip around an intermediate component and keeps subgraphs separate', () => {
    const diagram = layoutArchitecture(graph(['A', 'B', 'C', 'D', 'E', 'F'], [
      [0, 1], [1, 2], [0, 2, 'shortcut'], [3, 4, 'commands'], [3, 4, 'metrics'], [4, 3], [5, 1],
    ]), direction);
    checkGeometry(diagram);
    assert.ok(diagram.edges[2].points.length > 2);
    assert.notDeepEqual(diagram.edges[3].points, diagram.edges[4].points);
  });

  test(direction + ' fits long English and Chinese labels without altering the source', () => {
    const input = graph([
      'Distributed resource manager', '基于请求生命周期的吞吐量预测与决策模块',
      'LongUnbreakableComponentIdentifier123456789',
    ], [[0, 1, '资源利用率与预测结果'], [1, 2, 'Predicted execution times']]);
    const diagram = layoutArchitecture(input, direction);
    checkGeometry(diagram);
    const lengths = diagram.nodes[1].lines.map(line => line.length);
    assert.ok(Math.max(...lengths) - Math.min(...lengths) <= 1);
    for (const box of [...diagram.nodes, ...diagram.edges.map(edge => edge.labelBox)]) {
      assert.ok(box.lines.length > 1);
      assert.ok(box.width <= 196);
    }
    for (const [index, node] of diagram.nodes.entries()) {
      assert.equal(node.label, input.nodes[index].label);
      assert.equal(node.lines.join('').replaceAll(' ', ''), node.label.replaceAll(' ', ''));
      assert.ok(node.height >= node.lines.length * 22);
    }
  });
}

test('dense vertical routing leaves room for labels beside fan-out arrows', () => {
  const diagram = layoutArchitecture(graph([
    'A distributed resource service', 'Node 1', 'A distributed resource service',
    '请求生命周期分析', 'Node 4', 'A distributed resource service', '请求生命周期分析',
  ], [
    [0, 1], [0, 2, 'cache telemetry'], [0, 3, 'request'], [1, 4, 'cache telemetry'],
    [1, 5, 'cache telemetry'], [1, 6, 'cache telemetry'], [3, 4], [1, 2],
  ]), 'TB');
  checkGeometry(diagram);
});

test('automatic direction reduces label collisions but respects a forced reading order', () => {
  const input = graph(['Node 0', 'Node 1', 'Node 2'], [
    [0, 1, 'requests'], [1, 2, 'requests'], [2, 1, 'predicted throughput 0'],
    [2, 1, 'predicted throughput 1'], [2, 1, 'predicted throughput 2'],
    [0, 2, 'predicted throughput 4'], [0, 2, 'predicted throughput 5'], [0, 1, 'predicted throughput 7'],
  ]);
  const horizontal = chooseLayout(input, 'LR');
  assert.equal(horizontal.direction, 'LR');
  const original = horizontal.candidates.find(c => c.id === 'lr-regular');
  assert.ok(original.warnings.length > 0);
  assert.ok(horizontal.warnings.length < original.warnings.length);
  assert.ok(horizontal.candidates.every(c => c.direction === 'LR' && !c.id.includes('fold')));
  const result = chooseLayout(input);
  assert.equal(result.direction, 'TB');
  assert.deepEqual(result.warnings, []);
  checkGeometry(result.layout);
});

test('deterministic candidates keep branch labels and evidence while scoring the final geometry', () => {
  const input = graph(['Input', 'Short', 'Distributed scheduling policy', 'Result'], [
    [0, 1, 'requests'], [0, 2, 'weights'], [1, 3, 'latency'], [2, 3, 'resources'], [3, 0, 'update'],
  ]);
  const original = structuredClone(input);
  const { candidates, layout } = chooseLayout(input);
  assert.deepEqual(input, original);
  assert.deepEqual(candidates, chooseLayout(input).candidates);
  assert.equal(new Set(candidates.map(c => c.id)).size, candidates.length);
  assert.equal(new Set(candidates.map(c => JSON.stringify(c.layout))).size, candidates.length);
  assert.ok(candidates.some(c => c.id.endsWith('-reverse')));
  assert.deepEqual(candidates[0].layout, layout);
  checkGeometry(layout);
  for (const [i, candidate] of candidates.entries()) {
    const { layout, metrics } = candidate;
    assert.equal(metrics.area, layout.width * layout.height);
    assert.equal(metrics.overlaps, candidate.warnings.length);
    assert.ok(Object.values(metrics).every(Number.isFinite));
    assert.deepEqual(layout.edges.map(({ source, target, label, evidence }) =>
      ({ source, target, label, evidence })), input.edges);
    if (i) {
      const previous = candidates[i - 1].metrics;
      const key = ['overlaps', 'shared_segments', 'crossings', 'cost'].find(k => previous[k] !== metrics[k]);
      if (key) assert.ok(previous[key] < metrics[key]);
    }
  }
});

test('automatic folding keeps shortcut direction and avoids a wide one-row chain', () => {
  const input = graph(['Input split', 'Map worker', 'Master', 'Reduce worker', 'Output file'], [
    [0, 1, 'Input records'], [1, 2, 'Partition locations'], [2, 3, 'Partition locations'],
    [1, 3, 'After notification\nIntermediate pairs'], [3, 4, 'Reduced records'],
  ]);
  const { layout, candidates } = chooseLayout(input);
  assert.match(candidates[0].id, /-fold/);
  assert.equal(candidates[0].metrics.crossings, 0);
  assert.equal(candidates[0].metrics.shared_segments, 0);
  assert.ok(layout.width < layoutArchitecture(input).width);
  checkGeometry(layout);
  assert.deepEqual(layout.edges[3].labelBox.lines, ['After notification', 'Intermediate pairs']);
});

test('canvas ratio selects different orientations and decoration is included in the score', () => {
  const input = graph(['Client', 'Worker'], [[0, 1, 'request']]);
  assert.equal(chooseLayout(input, undefined, { aspectRatio: 4 }).direction, 'LR');
  assert.equal(chooseLayout(input, undefined, { aspectRatio: 0.5 }).direction, 'TB');
  assert.throws(() => chooseLayout(input, undefined, { aspectRatio: 0 }), /positive/);
  const result = chooseLayout(input, 'LR', { decorate(layout) { layout.height += 30; } });
  for (const { layout, metrics } of result.candidates) {
    assert.equal(layout.height, 148);
    assert.equal(metrics.area, layout.width * layout.height);
  }
});

test('long chains can use several rows without changing arrow order or adding crossings', () => {
  const input = graph(Array.from({ length: 20 }, (_, i) => 'Module ' + i),
    Array.from({ length: 19 }, (_, i) => [i, i + 1, 'item ' + i]));
  const { layout, candidates } = chooseLayout(input);
  checkGeometry(layout);
  assert.equal(candidates[0].metrics.crossings, 0);
  assert.equal(candidates[0].metrics.shared_segments, 0);
  assert.ok(layout.width / layout.height > 1 && layout.width / layout.height < 3);
  assert.deepEqual(layout.nodes.map(node => node.id), input.nodes.map(node => node.id));
  assert.deepEqual(layout.edges.map(edge => edge.label), input.edges.map(edge => edge.label));
});

test('folded opposite-direction ports leave room for arrowheads at both shared nodes', () => {
  const input = graph(['Client', 'Controller', 'Prefill instance', 'Decoding instance'], [
    [0, 1, 'Request'], [1, 2, 'On arrival\nShortest queue'],
    [1, 3, 'After prefill\nLowest load'], [2, 3, 'Pulled on demand\nKV cache'],
  ]);
  const folded = chooseLayout(input).candidates.filter(c => c.id.endsWith('-fold'));
  assert.equal(new Set(folded.map(c => c.direction)).size, 2);
  for (const { layout, metrics } of folded) {
    checkGeometry(layout);
    assert.equal(metrics.crossings, 0);
    assert.equal(metrics.shared_segments, 0);
    const [inlet, , shortcut, transfer] = layout.edges.map(e => e.points);
    const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    assert.ok(gap(inlet.at(-1), shortcut[0]) >= 14);
    assert.ok(gap(transfer.at(-1), shortcut.at(-1)) >= 14);
  }
});
