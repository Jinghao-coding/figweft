import test from 'node:test';
import assert from 'node:assert/strict';
import { cases, field, question } from './papers.mjs';
import { score, stimulus, summarize } from './pilot.mjs';
import { parse, namedFacts, signature, matches, visibleGraph } from './probe.mjs';
import { auditSemantics } from '../../scripts/paper-semantics.mjs';

test('interventions change bindings while preserving endpoints and vocabulary', () => {
  assert.equal(new Set(cases.map(c=>c.id)).size,10);
  for (const c of cases) {
    assert.equal(c.facts.length,2);
    const swap = stimulus(c,'flip').expected;
    assert.equal(signature(c.facts,true),signature(swap,true));
    assert.notEqual(signature(c.facts),signature(swap));
    assert.deepEqual(swap.map(f=>f[field(c)]).sort(),c.facts.map(f=>f[field(c)]).sort());
    assert.equal(signature(c.facts),signature(stimulus(c,'rewrite').expected));
    assert.deepEqual(matches(c.facts,swap),[false,false]);
    const {query,answer}=question(c,c.id);
    const expected = c.facts.find(f=>f.source===query.source && f.target===query.target);
    assert.equal(query[answer],expected[query.field]);
  }
  assert.equal(cases.filter(c=>question(c,c.id).answer==='B').length,5);
});

test('the counterfactual score distinguishes a collision from two empty outputs', () => {
  const graph = {id:'x',type:'condition',facts:[
    {source:'Controller',target:'Queue',payload:'jobs',when:'capacity is low'},
    {source:'Controller',target:'Worker',payload:'jobs',when:'capacity is high'}]};
  const ablated = score(graph,'clauses');
  const measured = summarize([ablated]);
  assert.equal(measured.topology,2);
  assert.equal(measured.complete,0);
  assert.equal(measured.identicalNonempty,2);
  const missing = score({...graph,facts:graph.facts.map(f=>({...f,source:''}))},'bound');
  assert.equal(missing.rewritten.bothEmpty,true);
  assert.equal(missing.rewritten.identicalNonempty,false);
  assert.ok(score(graph,'bound').robust);
  assert.deepEqual(namedFacts(parse('No communication described.', 'bound')),[]);
});

test('matching is order independent but sensitive to roles and repeated edges', () => {
  const facts=cases[0].facts;
  assert.equal(signature(facts),signature([...facts].reverse()));
  assert.deepEqual(matches([facts[0],facts[0]],facts),[true,false]);
  const reversed=facts.map(f=>({...f,source:f.target,target:f.source}));
  assert.deepEqual(matches(facts,reversed,true),[false,false]);
});

test('local audit distinguishes correct and swapped fields against fixed cited text', () => {
  for (const c of cases) {
    for (const [original, changed] of [['base', 'flip'], ['rewrite', 'rewrite-flip']]) {
      const { text, expected } = stimulus(c, original);
      const passages = [{ id: 'p1', section: 'System design', text }];
      const cited = parse(text, 'local');
      const swap = parse(stimulus(c, changed).text, 'local');
      const check = c.id + ' ' + original;
      // Both interpretations have to be complete before testing the audit.
      assert.equal(signature(namedFacts(cited)), signature(expected), check);
      assert.equal(signature(namedFacts(swap)), signature(stimulus(c, changed).expected), check);
      assert.notEqual(signature(namedFacts(visibleGraph(cited))), signature(namedFacts(visibleGraph(swap))), check);
      assert.equal(auditSemantics(cited, passages).summary.supported, expected.length, check);
      const audit = auditSemantics(swap, passages);
      assert.deepEqual(audit.edges.map(e => e.code), expected.map(() => field(c) === 'when' ? 'condition_binding' : 'payload_binding'), check);
      assert.equal(audit.summary.conflict, expected.length, check);
    }
  }
});
