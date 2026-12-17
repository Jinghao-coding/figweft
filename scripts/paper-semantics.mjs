// Semantic checks operate on explicit clauses in the cited passages. A match
// concerns this particular direction, payload and guard, not a paper-wide
// entailment judgment. Never assemble a claim by joining unrelated mentions.
import { passageFacts, roleKey } from './paper-relations.mjs';

const normalize = value => (value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
const name = value => roleKey(normalize(value).replace(/^(?:the|an?)\s+/i, ''));
const payload = value => normalize(value).replace(/^(?:the|an?)\s+/i, '');

// Accept an unadorned predicate for ordinary if/when guards. Keep "only if",
// "unless", temporal order and negation distinct.
function guard(value) {
  const text = normalize(value);
  if (/^(?:如果|若|当)/u.test(text)) return text.replace(/^(?:如果|若|当)/u, '').replace(/时$/u, '');
  return text.replace(/^(?:if|when)\s+/i, '');
}

function matches(node, key) {
  return name(node.label) === key || (node.acronym && name(node.acronym) === key);
}

function check(edge, names, facts) {
  const from = names.get(edge.source);
  const to = names.get(edge.target);
  const label = payload(edge.label);
  const condition = guard(edge.condition);
  const issue = (status, code, reason, records = []) => ({
    status, code, reason, passages: [...new Set(records.map(r => r.id))],
    // Show the proposed corrections in context without returning whole pages.
    ...(records.length && status !== 'supported' ? { observed: records.slice(0, 3).map(f => ({
      passage: f.id, source: f.source.label, target: f.target.label,
      label: f.label, condition: f.condition, negative: f.negative,
    })) } : {}),
  });
  if (!from || !to || from === to) return issue('review', 'ambiguous_endpoints', 'Check the component names and aliases.');
  const forward = f => matches(f.source, from) && matches(f.target, to);
  const reverse = f => matches(f.source, to) && matches(f.target, from);
  const related = f => !f.negative && !forward(f) && [f.source, f.target].some(n => matches(n, from) || matches(n, to));
  const sameObject = f => payload(f.label) === label;
  const sameCondition = f => guard(f.condition) === condition;
  const directed = facts.filter(forward);
  const positive = directed.filter(f => !f.negative);
  const support = positive.filter(f => sameObject(f) && sameCondition(f));
  const denied = directed.filter(f => f.negative && (sameObject(f) || !f.label) && (sameCondition(f) || !f.condition));
  if (support.length && denied.length) {
    return issue('review', 'mixed_evidence', 'The citations both affirm and deny this transfer. Separate the contexts.', [...support, ...denied]);
  }
  if (denied.length) return issue('conflict', 'negated', 'The cited passage explicitly negates this transfer.', denied);
  if (support.length) return issue('supported', 'explicit_relation', 'A cited clause matches the directed relation and its stated fields.', support);

  // An unlabeled edge in a bidirectional exchange is ambiguous. The mere
  // presence of the return path does not prove the forward arrow is wrong.
  const reversed = facts.filter(f => !f.negative && reverse(f) &&
    (label ? sameObject(f) : !positive.length) && sameCondition(f));
  if (reversed.length) return issue('conflict', 'reversed', 'The matching transfer in the citations runs in the opposite direction.', reversed);

  const named = positive.filter(sameObject);
  if (named.length) {
    if (!condition) return issue('review', 'missing_condition', 'The transfer is conditional. Include its trigger or phase.', named);
    const elsewhere = facts.filter(f => related(f) && sameCondition(f));
    if (elsewhere.length || positive.some(sameCondition)) {
      return issue('conflict', 'condition_binding', 'This condition is attached to a different transfer in the citations.', [...named, ...elsewhere]);
    }
    return issue('review', 'condition_mismatch', 'The cited trigger or phase does not match the proposed condition.', named);
  }
  const sameRoute = positive.filter(sameCondition);
  if (sameRoute.length) {
    if (!label) return issue('review', 'missing_payload', 'The cited transfer names a payload or action. Check the missing label.', sameRoute);
    const elsewhere = facts.filter(f => related(f) && sameObject(f));
    if (elsewhere.length) return issue('conflict', 'payload_binding', 'The citations associate this label with another transfer.', [...sameRoute, ...elsewhere]);
    return issue('review', 'payload_mismatch', 'Check the payload or action against the cited transfer.', sameRoute);
  }
  return issue('review', 'no_explicit_match', 'No cited clause binds these endpoints and fields. Check aliases, direction and passage IDs.', positive);
}

export function auditSemantics(graph, passages) {
  const names = new Map(graph.nodes.map(n => [n.id, name(n.label)]));
  const cited = new Set(graph.edges.flatMap(e => e.evidence ?? []));
  const byId = new Map();
  for (const passage of passages) {
    if (cited.has(passage.id)) byId.set(passage.id, passageFacts(passage));
  }
  const summary = { supported: 0, conflict: 0, review: 0 };
  const edges = graph.edges.map((edge, index) => {
    const { source, target, evidence = [] } = edge;
    const result = evidence.length && evidence.every(id => byId.has(id))
      ? check(edge, names, evidence.flatMap(id => byId.get(id)))
      : { status: 'review', code: 'missing_evidence', reason: 'Cite existing passages for this transfer.', passages: [] };
    summary[result.status]++;
    return { index, source, target, evidence, ...result };
  });
  return { summary, edges };
}
