import { passageFacts } from './paper-relations.mjs';

// A role mention identifies a noun, not a relation. Match explicit predicates
// on both sides of the verb; never use the ordering of actors in a figure.
const unrelated = /\b(?:related work|prior work|references|evaluation|experiments?|benchmarks?|conclusions?|future work|acknowledgments?)\b|相关工作|参考文献|评估|实验|基准测试|展望|致谢/i;
const comparison = /\b(?:baseline|unlike|instead of|hypothetical|compared (?:to|with)|(?:existing|prior|other|traditional|previous) (?:systems?|approaches?|implementations?|work|frameworks?))\b|不同于|现有系统|已有工作|基线|假设|相比/i;
const uncertain = /\b(?:never|not|cannot|without|could|should|might|would|may|hypothetically|possibly|no)\b|n't\b|不会|不能|可能|没有|并未|无需/i;
const guard = /^(?:only (?:when|if)|when|whenever|unless|once|after|before|if|as|on|upon|for|since)\s/i;
const action = /\b(sends?|transmits?|forwards?|passes|pass|push(?:es)?|delivers?|dispatch(?:es)?|submits?|assigns?|routes?|streams?|issues?|gives?|grants?|reports?|returns?|writes?|stores?|copies|copy|loads?|pre-loads?|moves?|transfers?|broadcasts?|places?|schedules?|feeds?|executes?|reads?|pulls?|fetch(?:es)?|receives?|retrieves?|collects?|gets?|obtains?|calls?|invokes?|quer(?:y|ies)|instructs?|contacts?|access(?:es)?|notif(?:y|ies)|monitors?|manages?|controls?|triggers?|provides?|populates?|asks?|requests?|puts?|redirects?|appends?|applies|apply|replicates?)\s+/i;
const inbound = /^(?:reads?|pulls?|fetch(?:es)?|receives?|retrieves?|collects?|gets?|obtains?)$/i;
const direct = /^(?:calls?|invokes?|quer(?:y|ies)|instructs?|contacts?|access(?:es)?|notif(?:y|ies)|monitors?|manages?|controls?|triggers?|asks?)$/i;
const passive = /^(?:is|are) (monitored|contacted|queried|managed|called|invoked|controlled|triggered|scheduled|notified) by /i;
const peerPrefix = /^(?:(?:a|an|the|their|its|our|one of|all|every|each|each of|one or more|one or more of|appropriate|[0-9]+|least loaded|either|other|available|first|last|next|closest|assigned|target|respective|selected|associated|corresponding|specified|chosen|dedicated|new|same|training|centralized|distributed|local|secondary|primary)\s+){0,5}$/i;

// A recognized name followed by another noun (e.g. "the worker queue
// length") is not on its own evidence of the endpoint of a transfer.
function peer(text, roles, start) {
  const r = roles.find(r => r.start >= start);
  if (!r) return;
  const prefix=text.slice(start,r.start);
  if (!/^(?:the )?[A-Z0-9]+ (?:highest-ranked |lowest-ranked |available |reachable |healthy ){1,3}$/.test(prefix) &&
      !peerPrefix.test(prefix.replace(/^(each of the |the first |the last |the )([a-z]{1,2}) $/,'$1'))) return;
  if (!/^(?:$|[,.:;]|\s+(?:and|or|that|which|who|to|as|when|with|by|using|from|for|via|in|on|over|before|after|at|through|during|where|every|each|until|about|whenever|so|if|once|only|upon|without|dedicated|it is|they are|nodes?|servers?)\b)/i.test(text.slice(r.end))) return;
  return r;
}

function payload(value, fallback) {
  const s = value.trim().replace(/^(?:a|an|the|its|their|these|this|that|each)\s+/i, '')
    .replace(/\s+(?:back|first|directly|immediately|periodically|again|only)$/i, '')
    .replace(/^(?:received )?information about (?:the )?(.+)$/i, '$1 info');
  if (!s || s.length > 42 || s.split(' ').length > 6 || /^(?:it|them|one|this|that|these|those)$/i.test(s) ||
      /\b(?:which|that|for|to|from|during|by|in|where|on|when|via|until|while|or|before|after)\b/i.test(s)) return fallback;
  return s;
}

// Labels on reversed read edges describe the returned data. A finite verb
// like "gets" would make the supplier look like the reader.
function incomingLabel(object) {
  const item = object.split(/,\s+and\s+/i).at(-1);
  return payload(item) || payload(item.split(/\s+of\s+/i)[0], 'data');
}

// A relative clause may give a second component its own responsibility.
// "A manages B dedicated to controlling C" implies B controls C, not A.
function responsibilities(text, roles, add) {
  for (const [i, src] of roles.entries()) {
    const rest = text.slice(src.end);
    const controls = /^(?: (?:each )?dedicated (?:to|for) controlling | (?:that |which )?(?:each )?(?:controls?|handles?) )/i.exec(rest);
    const runs = /^ runs? (?:a |one )?dedicated /i.exec(rest);
    const control = /^ (?:has|have|maintains?|manages?) (?:exclusive )?control over /i.exec(rest);
    const hosts = /^ (?:runs?|is started) (?:together )?(?:with|on) /i.exec(rest);
    const match = controls || runs || control || hosts;
    if (!match) continue;
    const dst = peer(text, roles.slice(i + 1), src.end + match[0].length);
    if (dst) add(src, dst, hosts ? (hosts[0].includes('with') ? 'runs with' : 'runs on') :
      runs ? 'runs' : /handle/i.test(match[0]) ? 'handles' : 'controls');
  }
}

function english(text, mentions, add) {
  const roles = mentions(text);
  if (roles.length < 2) return;
  responsibilities(text, roles, add);
  // "A handles requests from B" describes B as the sender.
  const [first,second]=roles;
  const predicate=text.slice(first.end,second.start).trim();
  // Execution topology can be stated entirely in terms of hosting,
  // scheduling and delegation, without a send/receive verb.
  for (const [index, a] of roles.entries()) {
    const b=roles[index+1];
    if (!b) break;
    const rel=text.slice(a.end,b.start).trim();
    const hosting=/^hosts?(?: (?:a|an|the|several|multiple|one or more))?$/i.test(rel);
    if (hosting && peer(text,[b],b.start)) add(a,b,'hosts');
    if (/^(?:is|are) (?:encapsulated|packaged|deployed|run|executed) (?:as|in|on)(?: an?)?$/i.test(rel) &&
        peer(text,[b],b.start)) add(a,b,/\bon\b/.test(rel)?'runs on':'runs in');
    if (/^(?:component )?(?:that |which )?is part of (?:every|each|the|a)(?: [A-Z]{2,6})?$/.test(rel))
      add(a,b,'part of');
    if (/^(?:manages?|controls?|handles?) the (?:scheduling|execution|placement) of(?: (?:the|all|[A-Z]{2,6}))?$/.test(rel))
      add(a,b,rel.split(' ')[2]);
    if (/^(?:periodically )?schedules?$/i.test(rel) && b.key==='job' && roles[index+2]?.kind==='queue' &&
        /^ from (?:the |a )?(?:[A-Z]+ )?$/i.test(text.slice(b.end,roles[index+2].start))) {
      add(roles[index+2],a,'jobs');
    }
    if (/^(?:relies? on|delegates? to|uses?) (?:a|an|the)$/i.test(rel)) {
      const duty=/^ to (allocate|assign|schedule|manage|dispatch|place|route|select)\b/i.exec(text.slice(b.end));
      if (duty) {
        add(a,b,'delegates');
        const resource = roles[index+2];
        if (resource && /^ to (?:allocate|assign|schedule|manage|place) (?:its |the |their )?$/i.test(text.slice(b.end,resource.start)))
          add(b,resource,duty[1]+'s');
      }
    }
  }
  if (/^communicates? (?:directly )?with(?: the)?$/i.test(predicate) &&
      !/^(?:for example|in contrast)\b/i.test(text)) {
    const purpose=/^ for ([a-z -]{2,36})$/i.exec(text.slice(second.end));
    if (purpose) add(first,second,purpose[1]);
  }
  if (/^(?:first )?checks? (?:the|a)$/i.test(predicate) && peerPrefix.test(text.slice(0,first.start)))
    add(first,second,'checks');
  for (let i=1;i<roles.length;i++) {
    const rel = text.slice(roles[i-1].end,roles[i].start).trim();
    const relative=/^(?:library |process )?that (?:sends?|routes?|forwards?) ([a-z -]{2,28}?) (?:directly )?to(?: the)?(?: appropriate)?$/i.exec(rel);
    if (relative) add(roles[i-1],roles[i],payload(relative[1]));
  }

  const clause=text.slice(first.end,second.start);
  const receives=/^(?: in each [\w-]+)? (?:handles?|process(?:es)?|services?) ((?:[\w-]+ ){0,2}(?:requests?|updates?|messages?)) from (?:the |a )?$/i.exec(clause);
  if (receives && peerPrefix.test(text.slice(0,first.start))) add(second,first,receives[1]);
  if (/^ communicate(?:s)? (?:only )?with (?:the )?$/i.test(clause) && peerPrefix.test(text.slice(0,first.start))) {
    const both = /^,? (?:pushing|updating|sending|writing) and (?:pulling|retrieving|receiving|reading) (?:the )?([\w -]{1,38})$/i.exec(text.slice(second.end));
    if (both) {
      add(first,second,'update '+both[1]);
      add(second,first,both[1]);
    }
  }
  // A movement names both ends even when neither of them is the grammatical
  // subject, for example "the weights are copied from A into B".
  const move = /(?:^| )(?:(?:is|are) (?:sent|assigned|dispatched|forwarded|transferred|copied|written|moved|passed|loaded|submitted)|moves?|flows?|travels?) (?:directly |[\w-]+, )?from /i.exec(text);
  const verb = action.exec(text);
  if (move || verb && /^(?:copy|copies|loads?|pre-loads?|moves?|transfers?)$/i.test(verb[1])) {
    const start = move ? move.index + move[0].length : verb.index + verb[0].length;
    const from = move ? start : text.indexOf(' from ', start) + 6;
    const src = (move || from >= start + 6) && roles.find(r => r.start >= from);
    if (src && peerPrefix.test(text.slice(from, src.start))) {
      const senders = [src];
      const second = roles.find(r => r.start > src.end);
      if (second && /^ and (?:the )?$/.test(text.slice(src.end, second.start))) senders.push(second);
      const end = senders.at(-1).end;
      const to = /^ (?:to|into|onto) /i.exec(text.slice(end));
      const dst = to && peer(text, roles, end + to[0].length);
      if (dst) {
        const subject = move ? text.slice(0, move.index).split(', ').at(-1) : text.slice(start, from - 6);
        const label = payload(subject, 'transfer');
        for (const sender of senders) add(sender, dst, label);
        return;
      }
    }
  }
  const subject = roles[0];
  const prefix = text.slice(0, subject.start);
  // A lone possessive or product name may qualify the actor.
  if (!peerPrefix.test(prefix) && !/^(?:the )?[A-Z][\w-]*(?:['’]s)? $/.test(prefix)) return;
  const head = text.slice(subject.end).match(/^\s+(?:(?:directly|only|then|also|immediately|periodically|explicitly|first|simultaneously|subsequently|always|asynchronously|typically|usually|next|each|concurrently|effectively)\s+)*/i);
  if (!head) return;
  const after = subject.end + head[0].length;
  const by = passive.exec(text.slice(after));
  if (by) {
    const src = peer(text, roles, after + by[0].length);
    if (src) return add(src, subject, by[1].toLowerCase());
  }
  // Resource ownership may be stated through an allocation decision.
  const allocation = /^(?:re-?)?allocates? (?:the |more |available )?((?:compute |cluster )?resources|GPUs?|CPUs?) (?:to|for) /i.exec(text.slice(after));
  if (allocation) {
    const target = peer(text,roles,after + allocation[0].length);
    if (target) return add(subject,target,allocation[1]);
  }
  const lookup = /^looks? up .+? (?:in|via) /i.exec(text.slice(after));
  if (lookup) {
    const dst = peer(text, roles, after + lookup[0].length);
    if (dst) return add(subject, dst, 'lookup');
  }
  const active = action.exec(text.slice(after));
  if (!active || active.index !== 0) return;
  const name = active[1].toLowerCase();
  const start = after + active[0].length;
  const dst = peer(text, roles, start);
  if (direct.test(name)) {
    if (dst) return add(subject, dst, name);
    if (/^invokes?$/i.test(name)) {
      const at = /^[\w.]+ (?:on|at) /i.exec(text.slice(start));
      if (at) add(subject, peer(text, roles, start + at[0].length), 'invokes');
    }
    return;
  }
  if (dst && /^(?:provides?|populates?)$/i.test(name)) {
    const withData = /^ with (.+)$/i.exec(text.slice(dst.end));
    if (withData) return add(subject, dst, payload(withData[1].split(' of ')[0], name));
  }

  const reverse = inbound.test(name);
  const preposition = reverse || /^requests?$/i.test(name)
    ? /(?:^| )from /i
    : /^(?:places?|puts?|stores?|executes?|schedules?|writes?|replicates?)$/.test(name)
      ? /(?:^| )(?:to|into|onto|in|on) /i
      : /(?:^| )(?:to|into|onto) /i;
  const rest = text.slice(start);
  const prep = preposition.exec(rest);
  if (!prep) return;
  const object = rest.slice(0, prep.index).trim();
  if (object.includes(',') && (!reverse || !/, and /i.test(object))) return;
  if (/\b(?:which|and then|to|by|from|after|before|where|when|if|while)\b/i.test(object)) return;
  if (/^requests?$/i.test(name) && /\b(?:received|sent|given|written|is|are|was|were)\b/i.test(object)) return;
  const recipient = peer(text, roles, start + prep.index + prep[0].length);
  if (!recipient) return;
  const policy = /^ with (?:the )?(?:shortest|longest|highest|lowest|most|fewest|least|smallest|largest) [a-z -]{2,44}$/i.exec(text.slice(recipient.end));
  if (policy && !reverse) return add(subject,recipient,payload(object,name),recipient.label+policy[0]);
  if (reverse) add(recipient, subject, incomingLabel(object));
  else add(subject, recipient, /^requests?$/.test(name) ? 'request' : payload(object.replace(/^proper /i,''), name));
}

// A responsibility list may give one actor multiple coordinated predicates.
// Derive the actor only from a direct subject or an adjacent relative clause.
function duties(text, mentions, add) {
  const list = /(?:, (?:who|which))? (?:is|are) responsible for:?\s+/i.exec(text);
  if (!list) return;
  const head = text.slice(0,list.index);
  const actor = mentions(head).at(-1);
  if (!actor || actor.end !== head.length) return;
  const verbs = {
    sending:'sends', transmitting:'transmits', submitting:'submits', writing:'writes',
    receiving:'receives', retrieving:'retrieves', reading:'reads', fetching:'fetches',
    invoking:'invokes', calling:'calls', managing:'manages', monitoring:'monitors',
    dispatching:'dispatches', assigning:'assigns', forwarding:'forwards',
  };
  for (const phrase of text.slice(list.index + list[0].length).split(/,\s*(?:and )?/)) {
    const m = /^([a-z]+ing) (.+)$/i.exec(phrase);
    const verb = m && verbs[m[1].toLowerCase()];
    if (verb) english(head.slice(actor.start) + ' ' + verb + ' ' + m[2], mentions, add);
  }
}

function clauses(sentence, mentions, add) {
  // Keep the paper's guard with the event it qualifies, not with a second
  // unrelated sentence. A negative condition is not a negative assertion.
  const chunks = sentence.split(/,\s*/);
  const condition = chunks.length > 1 && guard.test(chunks[0]) ? chunks.shift().trim() : undefined;
  if (guard.test(chunks[0]) || condition?.length > 100) return;
  let text = chunks.join(', ');
  if (condition && /^(?:it|they) /i.test(text)) {
    const antecedents = mentions(condition);
    if (antecedents.length !== 1) return;
    const [r] = antecedents;
    text = text.replace(/^(?:it|they)/i, condition.slice(r.start, r.end));
  }
  if (uncertain.test(text)) return;
  // "Submitted from A to B and forwarded to C only if needed" does
  // not make the first transfer conditional or identify C's sender.
  text = text.split(/ and (?:sent|forwarded|transferred|returned|routed|submitted) to /i, 1)[0];
  // A second, non-transfer predicate can have an independent condition.
  const independent = text.split(/,? and (?:then )?(?:waits?|runs?|performs?|computes?)\s/i);
  if (independent.length===2 && mentions(independent[0]).length>=2) text=independent[0];
  const tail = text.match(/ ((?:only )?(?:if|when|unless|after|before|as soon as) .+$|(?:on demand|as needed)(?=,|$))/i);
  if (tail && (condition || tail[1].length > 100 || /[,;]/.test(tail[1]))) return;
  if (tail) text = text.slice(0, tail.index);
  const emit = (from, to, label, policy) => add(from, to, label, condition ?? tail?.[1] ?? policy);
  duties(text, mentions, emit);
  // Resolve a conjunction only when the second verb has the same explicit
  // subject. An 'and' joining two items in a payload stays in the payload.
  const parts = text.split(/(, then |,? and (?:then )?)(?=\w+ )/i);
  let part = parts[0];
  for (let i = 1; i < parts.length; i += 2) {
    const next = parts[i+1];
    if (action.exec(next)?.index !== 0) {
      part += parts[i] + next;
      continue;
    }
    english(part, mentions, emit);
    const clause = part.split(/, where /i).at(-1);
    const actor = mentions(clause)[0];
    if (!actor || !peerPrefix.test(clause.slice(0, actor.start)) || /,|\b(?:which|that|where|who)\b/i.test(clause)) return;
    part = clause.slice(0, actor.end) + ' ' + next;
  }
  english(part, mentions, emit);
}

export function interactions(passages, mentions) {
  const edges = new Map();
  for (const {id, section = '', text} of passages) {
    if (unrelated.test(section)) continue;
    const clean = text.normalize('NFKC')
      .replace(/\(([^()]*)\)/g, (_, note) =>
        !note.includes(',') && /^(?:(?:only )?(?:if|when)|unless|after|before|never|not(?! (?:among|between) ))\b/i.test(note) ? ' ' + note : ' ')
      .replace(/\s+/gu, ' ').replace(/ ,/g, ',');
    let introduced;
    for (const raw of clean.split(/[;。!?]+|\.(?=\s|$)/u)) {
      let sentence = raw.trim().replace(/^[†‡•]\s*/u, '').replace(/^(?:first|then|more precisely|also|next|similarly|finally|typically|thus|in particular|for example|in the end|therefore|however)[, ]+/i, '');
      // Limit anaphora to the immediately preceding singular introduction.
      if (introduced && /^It /.test(sentence)) sentence = introduced + sentence.slice(2);
      introduced = undefined;
      if (!sentence || sentence.length > 450 || comparison.test(sentence)) continue;
      const intro=/^There is (?:a|an) ([\w -]+?)(?: for | per | in |$)/i.exec(sentence);
      if (intro && mentions(intro[1]).some(r=>r.start===0 && r.end===intro[1].length)) introduced=intro[1];
      if (/\brather than\b/i.test(sentence)) {
        const pieces = sentence.split(/\s+–\s+|—/);
        if (pieces.length !== 2 || uncertain.test(pieces[0]) || !/\brather than\b/i.test(pieces[0])) continue;
        sentence = pieces[1].trim();
      }
      const matched = new Set();
      let fallback = false;
      function add(from, to, label, condition) {
        if (!from || !to || from.key === to.key || condition?.length > 100) return;
        const pair = JSON.stringify([from.key, to.key]);
        if (fallback && matched.has(pair)) return;
        if (!fallback) matched.add(pair);
        const key = JSON.stringify([pair, label?.toLowerCase(), condition?.toLowerCase()]);
        if (!edges.has(key)) edges.set(key, {source:from.key, target:to.key, label, evidence:[], ...(condition && {condition})});
        const edge = edges.get(key);
        if (!edge.evidence.includes(id)) edge.evidence.push(id);
      }
      if (!/\p{Script=Han}/u.test(sentence)) {
        clauses(sentence, mentions, add);
        // A trailing event can introduce an object before a pronoun refers
        // back to it. Resolve only a single explicitly introduced object.
        const event = /(?:^|,? and,? )((?:when|whenever|once) (?:a|an) [\w -]+? is (?:submitted|received|created)), (.+?) (assigns?|routes?|dispatches?) it to (.+)$/i.exec(sentence);
        if (event && !guard.test(event[2]) && !uncertain.test(event[4])) {
          const objects=mentions(event[1]);
          if (objects.length===1) clauses(event[1]+', '+event[2]+' '+event[3]+' '+objects[0].label.toLowerCase()+' to '+event[4],mentions,add);
        }
        // After an independent colon the second subject can affirm a
        // relationship while the first clause explicitly denies another.
        const tail = /: ([^:,]+)$/.exec(sentence)?.[1];
        if (tail && (!guard.test(sentence) || /^as with /i.test(sentence)) && mentions(tail).some(r=>r.start===0)) clauses(tail,mentions,add);
      }
      // Retain the shared grammar for arrows, Chinese word order, and
      // passives. Do not reinterpret a noun inside an arbitrary phrase.
      function resolve(label) {
        const [r] = mentions(label);
        if (r?.start === 0 && r.end === label.length) return r;
      }
      fallback = true;
      for (const fact of passageFacts({id, section, text:sentence})) {
        if (!fact.negative) add(resolve(fact.source.label), resolve(fact.target.label),
          fact.label && payload(fact.label), fact.condition);
      }
    }
  }
  return [...edges.values()];
}
