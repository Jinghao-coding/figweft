import assert from 'node:assert/strict';
import test from 'node:test';
import { auditSemantics } from '../scripts/paper-semantics.mjs';
import { inferArchitecture } from '../scripts/paper-relations.mjs';

function infer(...items) {
  return inferArchitecture({
    format: 'latex', title: 'Example',
    passages: items.map((item, i) => ({
      id: 'p' + (i + 1), section: 'System design', file: 'main.tex', line: i + 1,
      ...(typeof item === 'string' ? { text: item } : item),
    })),
  });
}

function flows(graph) {
  const labels = new Map(graph.nodes.map(node => [node.id, node.label]));
  return graph.edges.map(edge => [labels.get(edge.source), labels.get(edge.target), edge.label]);
}

test('sends and receives agree on the direction and share passage evidence', () => {
  const graph = infer(
    'The scheduler sends requests to the executor.',
    'The executor receives requests from the scheduler. The executor returns results to the scheduler.',
    'Requests are forwarded from Scheduler to Executor.',
  );
  assert.deepEqual(flows(graph), [['scheduler', 'executor', 'requests'], ['executor', 'scheduler', 'results']]);
  assert.deepEqual(graph.edges.map(edge => edge.evidence), [['p1', 'p2', 'p3'], ['p2']]);
  assert.deepEqual(graph.nodes.map(node => node.evidence), [['p1', 'p2', 'p3'], ['p1', 'p2', 'p3']]);
  assert.deepEqual(graph.warnings, []);
});

test('parallel transfers preserve separate payloads and do not duplicate bare arrows', () => {
  const graph = infer(
    'Scheduler → Worker.',
    'Scheduler sends tasks to Worker.',
    'Scheduler sends checkpoints to Worker.',
    'Worker receives Tasks from Scheduler.',
    'Scheduler → Worker.',
  );
  assert.deepEqual(flows(graph), [['Scheduler', 'Worker', 'tasks'], ['Scheduler', 'Worker', 'checkpoints']]);
  assert.deepEqual(graph.edges.map(edge => edge.evidence), [['p1', 'p2', 'p4'], ['p3']]);
});

test('two verbs can share one named actor and short names stay distinct', () => {
  const graph = infer(
    'The processor reads items from the input queue and writes results to the output queue.',
    'A forwards X to B. B receives X from A. B returns Y to A.',
    'C calls D.',
  );
  assert.deepEqual(flows(graph), [
    ['input queue', 'processor', 'items'], ['processor', 'output queue', 'results'],
    ['A', 'B', 'X'], ['B', 'A', 'Y'], ['C', 'D', 'calls'],
  ]);
});

test('explicit aliases resolve references even when the definition appears later', () => {
  const graph = infer('AC submits jobs to Worker.', 'The Admission Controller (AC) receives stats from the worker.');
  assert.deepEqual(flows(graph), [['Admission Controller', 'Worker', 'jobs'], ['Worker', 'Admission Controller', 'stats']]);
  assert.deepEqual(graph.edges.map(edge => edge.evidence), [['p1'], ['p2']]);
});

test('Chinese interactions include both noun orders and passive data flow', () => {
  const graph = infer(
    '调度器将请求转发给执行器。执行器向客户端返回结果。',
    '执行器从调度器接收请求。客户端收到来自执行器的结果。',
    '数据由客户端发送到调度器。调度器把数据写入数据库。',
  );
  assert.deepEqual(flows(graph), [
    ['调度器', '执行器', '请求'], ['执行器', '客户端', '结果'],
    ['客户端', '调度器', '数据'], ['调度器', '数据库', '数据'],
  ]);
  assert.deepEqual(graph.edges[0].evidence, ['p1', 'p2']);
  assert.deepEqual(graph.edges[1].evidence, ['p1', 'p2']);
});

test('indirect assignments, notifications and plural roles retain actor direction', () => {
  const graph = infer(
    '(1) These are executors that are assigned jobs by the controller.',
    'When a compute node is notified by the controller about work, the executor then sends status back to the controller.',
    'Jobs are assigned to the executors by the controller.',
    'The compute node forwards updates to the control plane.',
  );
  assert.deepEqual(flows(graph), [
    ['controller', 'executors', 'jobs'], ['controller', 'compute node', 'notification'],
    ['executors', 'controller', 'status'], ['compute node', 'control plane', 'updates'],
  ]);
  assert.deepEqual(graph.edges[0].evidence, ['p1', 'p3']);
});

test('supporting passages must relate to the design when a design exists', () => {
  const graph = infer(
    { section: 'Illustrative example', text: 'A client submits tasks to the coordinator.' },
    { section: 'Illustrative example', text: 'An application writes to a file.' },
    'The coordinator dispatches tasks to workers.',
    'The output of the pipeline is written to a local file. All of the writes finish 90 seconds into the job.',
    'Other jobs spend CPU time and network bandwidth sending intermediate output to storage.',
  );
  assert.deepEqual(flows(graph), [
    ['coordinator', 'workers', 'tasks'], ['client', 'coordinator', 'tasks'],
  ]);
});

test('figure captions support pipelines, reverse and bidirectional arrows', () => {
  const graph = infer(
    { section: '', text: 'Figure 3. Data path: Gateway -> Queue → Worker ← Monitor.' },
    '图 4：Worker ↔ Storage。',
  );
  assert.deepEqual(flows(graph), [
    ['Worker', 'Storage', undefined], ['Storage', 'Worker', undefined],
    ['Gateway', 'Queue', undefined], ['Queue', 'Worker', undefined], ['Monitor', 'Worker', undefined],
  ]);
});

test('lists, unsupported claims and unrelated sections create no inferred interactions', () => {
  const graph = infer(
    'The system consists of a scheduler, a queue, and three executors.',
    'The scheduler does not forward data to the endpoint. Clients may pass requests to servers.',
    'We send the input to the network. It receives data from the gateway.',
    'The sender sends requests to improve throughput. The controller sends a message to notify workers.',
    '架构包含输入模块、调度器和输出模块。处理器不向队列发送任务。',
    'A → A. x → y. A → __proto__. constructor → toString.',
    { section: 'Related work', text: 'The master sends tasks to workers.' },
    { section: '实验结果', text: '调度器将任务分配给执行器。' },
  );
  assert.deepEqual(graph.nodes, []);
  assert.deepEqual(graph.edges, []);
  assert.match(graph.warnings.join(' '), /No explicit/);
});

test('single transfer yields a review warning and drops unwieldy payloads', () => {
  const graph = infer('The client submits the full set of pending requests to the router for processing.');
  assert.deepEqual(flows(graph), [['client', 'router', undefined]]);
  assert.equal(graph.warnings.length, 1);
});

test('limits favor design passages and never leave orphaned nodes or edges', () => {
  const graph = infer(
    ...Array.from({ length: 24 }, (_, i) => ({ section: 'Introduction', text: 'Client' + i + ' sends tasks to Executor.' })),
    'Controller invokes Executor.',
  );
  assert.equal(graph.nodes.length, 20);
  assert.deepEqual(flows(graph)[0], ['Controller', 'Executor', 'invokes']);
  assert.deepEqual(new Set(graph.nodes.map(n => n.id)), new Set(graph.edges.flatMap(e => [e.source, e.target])));
  const dense = infer(...Array.from({ length: 40 }, (_, i) => 'Client' + i % 5 + ' → Worker' + Math.floor(i / 5)));
  assert.equal(dense.edges.length, 32);
  assert.match(dense.warnings.join(' '), /omitted/);
});

test('conditional flows keep parallel guards and preserve conjunctions inside one payload', () => {
  const graph = infer(
    'If capacity is low, Router sends keys and values to Worker.',
    'Worker receives keys and values from Router only if capacity is high.',
    'When capacity is sufficient, Router sends keys and values to Worker.',
    'If capacity is low, Router sends keys and values to Worker.',
  );
  assert.deepEqual(flows(graph), Array(3).fill(['Router', 'Worker', 'keys and values']));
  assert.deepEqual(graph.edges.map(e => e.condition), ['If capacity is low', 'only if capacity is high', 'When capacity is sufficient']);
  assert.deepEqual(graph.edges.map(e => e.evidence), [['p1', 'p4'], ['p2'], ['p3']]);
});

test('Chinese trigger and negated predicate stay with the right clause', () => {
  const passages = [{ id: 'p1', text: '仅当缓存命中时，路由器才向客户端发送结果。若缓存未命中，路由器将请求转发给执行器。路由器不向客户端发送请求。' }];
  const graph = inferArchitecture({ passages });
  assert.deepEqual(flows(graph), [['路由器','客户端','结果'], ['路由器','执行器','请求']]);
  assert.deepEqual(graph.edges.map(e => e.condition), ['仅当缓存命中时', '若缓存未命中']);
  assert.equal(auditSemantics(graph, passages).summary.supported, 2);
  delete graph.edges[0].condition;
  graph.edges[0].label = '请求';
  assert.equal(auditSemantics(graph, passages).edges[0].code, 'negated');
});

function audit(text, changes, additional = []) {
  const passages = [text, ...additional].map((text, i) => ({ id: 'p' + (i + 1), text }));
  const nodes = ['Client', 'Worker', 'Store'].map(label => ({ id: label, label }));
  const edge = { source: 'Client', target: 'Worker', label: 'tokens', evidence: ['p1'], ...changes };
  return auditSemantics({ nodes, edges: [edge] }, passages).edges[0];
}

test('check direction, endpoints, payload and condition on the same fact, including return paths', () => {
  const text = 'When busy, Client sends tokens to Worker. If idle, Worker sends tokens to Client. When busy, Worker sends results to Client.';
  assert.equal(audit(text, { condition: 'busy' }).status, 'supported');
  assert.equal(audit(text, { condition: 'idle' }).code, 'reversed');
  assert.equal(audit(text, { condition: 'busy', label: 'results' }).code, 'reversed');
  assert.equal(audit(text, {}).code, 'missing_condition');
  assert.equal(audit(text, { condition: 'only if busy' }).status, 'review');
  assert.equal(audit('Client sends tokens to Worker. Worker sends results to Client.', { label: undefined }).code, 'missing_payload');
  assert.equal(audit('Client sends tokens to Worker. Worker → Client.', { label: undefined }).code, 'missing_payload');
  assert.equal(audit('Client sends tokens to Worker. Worker sends results to Client.', { source: 'Worker', target: 'Client' }).code, 'reversed');
});

test('exchanging a condition or payload yields conflict even with identical vocabulary', () => {
  const guarded = 'If busy, Client sends tokens to Worker. If idle, Client sends tokens to Store.';
  const moved = audit(guarded, { condition: 'If idle' });
  assert.equal(moved.status, 'conflict');
  assert.equal(moved.code, 'condition_binding');
  assert.equal(audit('Client sends tokens to Store. Client sends keys to Worker.', {}).code, 'payload_binding');
  const shared = 'If busy, Client sends tokens to Worker. If idle, Client sends keys to Worker.';
  assert.equal(audit(shared, { condition: 'If idle' }).code, 'condition_binding');
});

test('check only cited passages, handle negation, uncertain statements and contradictory evidence', () => {
  const trueFlow = 'Client sends tokens to Worker.';
  const negative = 'Client does not send tokens to Worker.';
  for (const text of [negative, 'Worker never receives tokens from Client.', 'Tokens are not sent to Worker by Client.']) {
    assert.equal(audit(text, {}).code, 'negated');
    assert.equal(infer(text).edges.length, 0);
  }
  assert.equal(audit(trueFlow, { evidence: ['p1', 'p2'] }, [negative]).code, 'mixed_evidence');
  assert.equal(audit(trueFlow, { evidence: ['p3'] }).code, 'missing_evidence');
  for (const text of ['Client, Worker and tokens.', 'Client may send tokens to Worker.', 'Client sends tokens to Store.']) {
    assert.equal(audit(text, {}, [trueFlow]).status, 'review');
    assert.deepEqual(audit(text, { evidence: ['p1', 'p2'] }, [trueFlow]).passages, ['p2']);
  }
});

test('exclude grammatical false endpoints and keep explicit state changes and broadcasts', () => {
  const graph = infer(
    'The master becomes a bottleneck. Parallel execution becomes advantageous. A server becomes unavailable.',
    'Clients read simultaneously from the store. The process often waits, sequential writes that append data to files.',
    'When a quorum votes for it, Candidate becomes Leader.',
    'Thus Controller broadcasts a control message to the workers.',
  );
  assert.deepEqual(flows(graph), [['Candidate', 'Leader', 'becomes'], ['Controller', 'workers', 'control message']]);
});

test('a dash can introduce an independent conditional pull without losing direction or modality', () => {
  for (const dash of [' – ', '—']) {
    const claim = 'Readers fetch pages from Writers as needed';
    const graph = infer('The runtime uses a pull strategy' + dash + claim + ', using a small cache.');
    assert.deepEqual(flows(graph), [['Writers', 'Readers', 'pages']]);
    assert.equal(graph.edges[0].condition, 'as needed');
    assert.deepEqual(infer('This strategy might apply' + dash + claim).edges, []);
    assert.deepEqual(infer('The runtime rejects the baseline' + dash + claim).edges, []);
    assert.deepEqual(infer('The runtime uses a pull strategy' + dash + 'Readers do not fetch pages from Writers as needed.').edges, []);
    assert.deepEqual(infer('The runtime uses a pull strategy' + dash + 'Readers may fetch pages from Writers as needed.').edges, []);
  }
});

test('bidirectional broadcasts and replies preserve scoped payloads, omitting only grammatical markers', () => {
  const text = 'Next, the coordinator broadcasts this request to the agents. In the end, agents send the final tokens of this batch back to the coordinator.';
  const graph = infer(text);
  assert.deepEqual(flows(graph), [['coordinator', 'agents', 'request'], ['agents', 'coordinator', 'final tokens of this batch']]);
  assert.deepEqual(auditSemantics(graph, [{ id: 'p1', text }]).summary, { supported: 2, conflict: 0, review: 0 });
});

test('the audit handles singular diagram roles and shows the cited reverse relation', () => {
  const passages = [{id: 'p1', text: 'Decoding instances fetch KV cache from prefill instances as needed.'}];
  const graph = {nodes: [{id: 'p', label: 'Prefill instance'}, {id: 'd', label: 'Decoding instance'}],
    edges: [{source: 'p', target: 'd', condition: 'As needed', label: 'KV cache', evidence: ['p1']}]};
  assert.equal(auditSemantics(graph, passages).summary.supported, 1);
  Object.assign(graph.edges[0], {source: 'd', target: 'p'});
  const [reversed] = auditSemantics(graph, passages).edges;
  assert.equal(reversed.code, 'reversed');
  assert.equal(reversed.observed[0].source, 'prefill instances');
  assert.equal(reversed.observed[0].target, 'Decoding instances');
});
