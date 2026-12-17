// Research-only adapter. The local arm uses the current production extractor.
// No paper IDs, endpoint inventory or reference answers enter either parser.
import { inferArchitecture } from '../../scripts/paper-relations.mjs';

export function namedFacts(graph) {
  const names = new Map(graph.nodes.map(n => [n.id, n.label]));
  return graph.edges.map(edge => ({
    source: names.get(edge.source), target: names.get(edge.target),
    // The stimulus stores the predicate without its If/When connective.
    // Preserve other qualifiers such as "only if" and "unless".
    payload: edge.label ?? '', when: edge.condition?.replace(/^(?:when|if)\s+/iu, '') ?? edge.when ?? '',
  }));
}

export function parse(text, arm) {
  const paper = { passages: [{ id: 'p1', section: 'System design', text }] };
  if (arm === 'local') return inferArchitecture(paper);
  if (arm !== 'clauses' && arm !== 'bound') throw new Error('Unknown arm');
  const nodes = new Map(), edges = [];
  const warnings = [];
  function node(label) {
    const key = label.toLowerCase();
    if (!nodes.has(key)) nodes.set(key, { id: 'n' + (nodes.size + 1), label, evidence: ['p1'] });
    return nodes.get(key).id;
  }
  for (const sentence of text.split(/\.\s+|\.$/u).filter(Boolean)) {
    const prefix = /^(?:when|if)\s+([^,]+),\s*(.+)$/iu.exec(sentence);
    const clause = prefix ? prefix[2] : sentence;
    // Keep multiword objects (including conjunctions) intact. A state or
    // action is a destination in these probes, never a network recipient.
    const transfer = /^(.+?) sends (.+?) to (.+)$/iu.exec(clause);
    const receive = /^(.+?) receives (.+?) from (.+)$/iu.exec(clause);
    const other = /^(.+?) (becomes|selects|triggers) (.+)$/iu.exec(clause);
    let source, target, label;
    if (transfer) [, source, label, target] = transfer;
    else if (receive) [, target, label, source] = receive;
    else if (other) [, source, label, target] = other;
    else {
      warnings.push('Unsupported clause: ' + clause);
      continue;
    }
    edges.push({ source: node(source), target: node(target), label, evidence: ['p1'],
      ...(prefix && arm === 'bound' && { when: prefix[1] }) });
  }
  return { nodes: [...nodes.values()], edges, warnings };
}

export function visibleGraph(graph) {
  return { nodes: graph.nodes, edges: graph.edges.map(({ condition, when, ...edge }) => {
    if (condition) return { ...edge, label: [condition, edge.label].filter(Boolean).join('\n') };
    if (!when) return edge;
    const action = ['triggers', 'becomes', 'selects'].includes(edge.label);
    return { ...edge, label: (action ? '' : edge.label + ' · ') + 'if ' + when };
  }) };
}

const normal = s => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
export function signature(facts, topology = false) {
  const fields = topology ? ['source', 'target'] : ['source', 'target', 'payload', 'when'];
  return JSON.stringify(facts.map(f => JSON.stringify(fields.map(k => normal(f[k])))).sort());
}

// Each reference edge is a question. A missing condition must not pass
// merely because both candidate endpoints occur somewhere in the graph.
export function matches(expected, predicted, topology = false) {
  const remaining = predicted.map(fact => signature([fact], topology));
  return expected.map(fact => {
    const index = remaining.indexOf(signature([fact], topology));
    if (index < 0) return false;
    remaining.splice(index, 1);
    return true;
  });
}
