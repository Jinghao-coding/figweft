import assert from 'node:assert/strict';
import test from 'node:test';
import { interactions } from '../scripts/paper-interactions.mjs';
import { mentions } from '../scripts/paper-roles.mjs';

function extract(...sentences) {
  return interactions(sentences.map((sentence, i) => ({
    id: 'p' + (i + 1), section: 'Design',
    ...(typeof sentence === 'string' ? {text: sentence} : sentence),
  })), mentions);
}

test('explicit sender, receiver and passive data movement agree and combine evidence', () => {
  assert.deepEqual(extract(
    'The scheduler sends batches to the workers.',
    'Workers receive batches from the scheduler.',
    'Batches are sent to workers by the scheduler.',
  ), [{source:'scheduler', target:'worker', label:'batches', evidence:['p1','p2','p3']}]);
  assert.deepEqual(extract('The engine copies parameters from main memory into GPU memory.'), [
    {source:'host-memory', target:'gpu-memory', label:'parameters', evidence:['p1']},
  ]);
});

test('commands, reads and replies retain distinct directions and triggering conditions', () => {
  const edges = extract(
    'On a miss, the client retrieves results from the database and populates the cache with the results.',
    'For writes, the client issues updates to the database and then sends invalidations to the cache.',
    'The endpoint is notified by the controller.',
  );
  assert.deepEqual(edges.map(e=>[e.source,e.target,e.label,e.condition]), [
    ['database','client','results','On a miss'],
    ['client','cache','results','On a miss'],
    ['client','database','updates','For writes'],
    ['client','cache','invalidations','For writes'],
    ['controller','endpoint','notified',undefined],
  ]);
});

test('a coordinated passive names two sources and a conditional second hop stays separate', () => {
  const [first, second, third] = extract(
    'Jobs are submitted from drivers and workers to a local scheduler and forwarded to a global scheduler only if necessary.',
    'If the local scheduler is overloaded, it forwards jobs to the global scheduler.',
  );
  assert.equal(first.source,'driver');
  assert.equal(second.source,'worker');
  for(const edge of [first,second]) {
    assert.equal(edge.target,'local-scheduler');
    assert.equal(edge.condition,undefined);
  }
  assert.equal(third.source,'local-scheduler');
  assert.equal(third.target,'global-scheduler');
  assert.equal(third.condition,'If the local scheduler is overloaded');
});

test('recognizes nested execution responsibilities without attributing devices to the wrong subject', () => {
  const links = extract(
    'Each worker manages one or more CPU threads dedicated to controlling a GPU.',
    'The scheduler invokes the worker.',
    'The controller handles data, where each thread parses input and sends instructions to a GPU.',
  );
  assert.deepEqual(links.map(e=>[e.source,e.target]), [
    ['cpu-thread','gpu'], ['worker','cpu-thread'], ['scheduler','worker'], ['thread','gpu'],
  ]);
});

test('a duty list and coordinated actions can describe multiple transfers per pair', () => {
  const edges = extract(
    'The controller is responsible for: receiving statistics from workers, sending instructions to workers.',
    'The controller sends input to workers and sends parameters to workers.',
    'The worker sends a warning to the controller (only when capacity is low).',
  );
  assert.deepEqual(edges.map(e=>[e.source,e.target,e.label,e.condition]), [
    ['worker','controller','statistics',undefined],
    ['controller','worker','instructions',undefined],
    ['controller','worker','input',undefined],
    ['controller','worker','parameters',undefined],
    ['worker','controller','warning','only when capacity is low'],
  ]);
});

test('a contrast can be followed by a separate pull, with its condition intact', () => {
  const edges = extract(
    'We use pulling rather than pushing — workers fetch parameters from servers as needed, using a local buffer.',
    'We may use pulling rather than pushing — clients fetch tokens from servers.',
  );
  assert.deepEqual(edges, [
    {source:'server', target:'worker', label:'parameters', evidence:['p1'], condition:'as needed'},
  ]);
});

test('Chinese transfer verbs use the same role identifiers and evidence rules', () => {
  const links = extract('控制器向执行器发送任务。执行器从控制器接收任务。执行器将结果写入数据库。');
  assert.deepEqual(links.map(e=>[e.source,e.target,e.label]), [
    ['controller','executor','任务'], ['executor','database','结果'],
  ]);
});

test('co-occurrence, negatives, infinitives, comparison and measurement do not imply transfers', () => {
  assert.deepEqual(extract(
    'The system has clients and schedulers, then workers and GPUs.',
    'The controller never instructs workers. The client could read data from storage nodes.',
    'The scheduler sends a signal to improve worker utilization.',
    'Existing systems use a scheduler that sends tasks to workers.',
    '客户端不会向服务器发送令牌。',
    {section:'Evaluation',text:'The client sends requests to the server.'},
    'The controller tracks a worker queue length.',
    'A client request received, specifying a model. A client request was received from the worker.',
  ), []);
});
