// Extract only relations with two explicit endpoints. Co-occurrence and the
// order of a paper's sections, lists or figure panels imply no directed edge.
const NON_DESIGN = /\b(?:references|bibliography|related work|prior work|evaluation|experiments?|results|performance|benchmarks?|future work|conclusions?|acknowledgments?)\b|参考文献|相关工作|研究现状|评估|实验|基准测试|性能分析|展望|致谢/i;
const DESIGN = /\b(?:design|architecture|overview|approach|method(?:ology|s)?|implementation|pipeline|workflow)\b|架构|设计|方法|实现|流程|概述|框架/i;
const UNCERTAIN = /\b(?:not|never|no|cannot|without|instead of|might|would|could|may|if|when|unless|unlike|baseline|previous work)\b|n't\b|不会|不能|不再|并未|未能|没有|如果|若|假设|无需|不向|不从|不将|不把|基线|可能/iu;
const MAX_NODES = 20;
const MAX_EDGES = 32;

const SEND = /sends?|forwards?|passes|pass|routes?|dispatch(?:es)?|submits?|assigns?|push(?:es)?|feeds?|writes?|reports?|returns?|transfers?|delivers?|transmits?|broadcasts?|streams?|emits?|propagates?|offloads?|redirects?|uploads?|outputs?/i;
const RECEIVE = /receives?|reads?|gets?|fetch(?:es)?|retrieves?|pulls?|loads?|downloads?|collects?|obtains?|consumes?|accepts?/i;
const DIRECT = /calls?|invokes?|quer(?:y|ies)|contacts?|triggers?|connects? to|wakes? up|notif(?:y|ies)|pings?|becomes?|selects?/i;
const VERBS = [SEND, RECEIVE, DIRECT].map(v => v.source).join('|');
const VERB = new RegExp('^(.{1,64}?)\\s+(?:(?:first|then|also|directly|periodically)\\s+)?(' + VERBS + ')\\s+(.+)$', 'i');
const CONTINUATION = new RegExp('^(?:' + VERBS + ')\\s+', 'i');
const INCOMING = new RegExp('^(?:' + RECEIVE.source + ')$', 'i');
const DIRECT_CALL = new RegExp('^(?:' + DIRECT.source + ')$', 'i');

function endpoint(raw) {
  const name = raw.trim().replace(/^(?:the|an?|our|each|every)\s+/i, '').replace(/^(?:该|本系统的)/u, '').trim();
  const [, label, acronym] = name.match(/^(.+?)\s*\(([A-Z][A-Z0-9-]{0,11})\)$/u) || [null, name];
  if (!/^\p{L}[\p{L}\p{N} ._/-]{0,41}$/u.test(label) || label.split(/\s+/).length > 5) return;
  if (/^\p{Ll}$/u.test(label) || /^(?:it|they|he|she|we|you|this|that|these|those|itself|them|us|which|who|each|one|other|__proto__|prototype|constructor)$/i.test(label)) return;
  if (/\b(?:thus|hence|otherwise|therefore|typically|indefinitely|simultaneously|concurrently|however|furthermore|previously|constantly)\b/i.test(label)) return;
  if (/\b(?:the|of|all|their|its|and|or|when|while|in|is|are|was|were|then|who|which|will|does|can|has|have|from|to|via|using|with|on|for|at|by|into|through|as|after|before|shown|figure|such|writing|reading|sending|receiving)\b/i.test(label)) return;
  if (/\p{Script=Han}/u.test(label) && (label.length > 18 || /(?:不|未|并且|以及|或者|然后|之后|之前|进行|通过|在|因为|我们|它|为了|用于|以便|其中|最终|首先|如图|分别|可以|需要|能够)/u.test(label))) return;
  return { label, acronym };
}

// Collapse singular/plural role mentions without stemming model or product names.
export function roleKey(label) {
  return label.toLowerCase().replace(/\b(user|agent|worker|executor|client|server|node|instance|replica|queue|scheduler|controller|router|gpu|cpu)s$/, '$1');
}

function edgeLabel(label) {
  if (!label || label.length > 40 || /^(?:it|them|this|these|that|those|它|其)$/i.test(label)) return;
  // A short scope qualifier such as "of this batch" does not make the
  // object itself more complex. Keep it in the displayed payload.
  const head = label.replace(/\s+of (?:this|that) \w+$/i, '');
  if (head.split(/\s+/).length > 4) return;
  return label;
}

function english(clause, add) {
  // A named data item may be the subject, rather than a component.
  const flow = clause.match(/^(.+?)\s+(?:(?:is|are)\s+(?:sent|passed|transferred|forwarded|routed|delivered|streamed|propagated)|flows?|travels?|moves?)\s+from\s+(.+?)\s+(?:to|into)\s+(.+)$/i);
  if (flow) return add(flow[2], flow[3], flow[1]);
  const passive = clause.match(/^(.+?)\s+(?:is|are)\s+(?:sent|passed|transferred|forwarded|routed|delivered|streamed|assigned)\s+to\s+(.+?)\s+by\s+(.+)$/i);
  if (passive) return add(passive[3], passive[2], passive[1]);
  const assignment = clause.match(/^(.+?)\s+(?:is|are)\s+(?:assigned|given)\s+(.+?)\s+by\s+(.+)$/i);
  if (assignment) {
    // Handle a relative clause such as "These are workers that are assigned jobs by the scheduler".
    const target = assignment[1].replace(/^.+\s+(?:are|is)\s+(.+?)\s+(?:that|which|who)$/i, '$1');
    return add(assignment[3], target, assignment[2]);
  }
  const action = clause.match(/^(.+?)\s+(?:is|are)\s+(notified|triggered|invoked|called|contacted|queried)\s+by\s+(.+?)(?:\s+about\s+.+)?$/i);
  if (action) return add(action[3], action[1], action[2] === 'notified' ? 'notification' : undefined);

  // Carry a subject across a second verb only within a coordination.
  let subject;
  // "sends keys and values" names one payload. Split only when another
  // action follows, e.g. "receives keys and sends values".
  const parts = clause.split(/\s+and\s+/i);
  for (let i = 0; i < parts.length; i++) {
    let part = parts[i];
    while (i + 1 < parts.length && !CONTINUATION.test(parts[i + 1]) && !VERB.test(parts[i + 1])) {
      part += ' and ' + parts[++i];
    }
    const match = (subject && CONTINUATION.test(part) ? subject + ' ' + part : part).match(VERB);
    if (!match) continue;
    const [, actor, verb, rest] = match;
    subject = actor;
    if (DIRECT_CALL.test(verb)) {
      // Only recognize an explicit state transition. "X becomes important"
      // and "X becomes a bottleneck" do not describe architecture edges.
      if (/^becomes?$/i.test(verb) &&
          !/^(?:(?:an?|the) )?(?:leader|follower|candidate|primary|secondary|replica|(?:\w+ ){0,2}state)$/i.test(rest)) continue;
      add(actor, rest.replace(/\s+periodically$/i, ''), verb);
      continue;
    }
    const reverse = INCOMING.test(verb);
    const transfer = rest.match(reverse ? /^(?:(.+?)\s+)?from\s+(.+)$/i : /^(?:(.+?)\s+)?(?:to|into|onto)\s+(.+)$/i);
    if (!transfer) continue;
    const [, data, destination] = transfer;
    if (data && /^(?:that|which|who)\b|^(?:simultaneously|concurrently)$/i.test(data)) continue;
    // "sends requests to improve throughput" has a purpose, not a destination.
    if (!reverse && /^(?:reduce|improve|enable|avoid|ensure|allow|optimize|perform|obtain|execute|run|provide|notify|generate|train)\s+/i.test(destination) &&
        !/^reduce (?:workers?|tasks?|nodes?|executors?)$/i.test(destination)) continue;
    const peer = destination.split(/\s+(?:for|to|after|before|when|using|via|where)\s+/i, 1)[0];
    if (reverse) add(peer, actor, data);
    else add(actor, peer, data);
  }
}

const ZH_SEND = '发送|发出|传递|转发|提交|分配|下发|调度(?!器)|路由(?!器)|传输|传送|推送|报告|上报|返回|写入|交付|传给|交给|送入|输入|输出|传入|传到|发给|提供';
const ZH_FROM = /^(.+?)从(.+?)(?:接收|读取|获取|拉取|收集|提取|加载|收到|下载)(.*)$/u;
const ZH_TO = new RegExp('^(.+?)(?:向|给)(.+?)(?:' + ZH_SEND + ')(.*)$', 'u');
const ZH_OBJECT = new RegExp('^(.+?)(?:将|把)(.+?)(?:' + ZH_SEND + ')(?:给|至|到)?(.+)$', 'u');
const ZH_TARGET = new RegExp('^(.+?)(?:' + ZH_SEND + ')(.*?)(?:给|至|到)(.+)$', 'u');

function chinese(clause, add) {
  let match = clause.match(/^(.+?)(?:(?<!路)由|从)(.+?)(?:流向|流入|(?:传输|传递|发送|转发)(?:给|到|至))(.+)$/u);
  if (match) return add(match[2], match[3], match[1]);
  match = clause.match(ZH_FROM);
  if (match) return add(match[2], match[1], match[3]);
  match = clause.match(/^(.+?)(?:接收|收到|获取|读取)来自(.+?)的(.+)$/u);
  if (match) return add(match[2], match[1], match[3]);
  match = clause.match(ZH_OBJECT) || clause.match(ZH_TARGET);
  if (match) return add(match[1], match[3], match[2]);
  match = clause.match(ZH_TO);
  if (match) return add(match[1], match[2], match[3]);
  match = clause.match(/^(.+?)(调用|查询|触发|连接到|访问|成为|选择)(.+)$/u);
  if (match) return add(match[1], match[3], match[2]);
}

// Preserve the connective as well as its argument. In particular, "only
// if" expresses a different restriction than "if". Reject ambiguous scope
// rather than silently reporting an unconditional transfer.
const GUARD = /^(?:(?:(?:only )?(?:when|if)|unless|once|as long as|after|before)\s+.|(?:仅当|只有|当(?!前)|若|如果).|.+时$)/iu;
const NEGATIVE = /\b(?:(?:do(?:es)? not|did not|do(?:es)?n't|never|cannot)\s+|(is |are )(?:not|never) )/i;
const ZH_NEGATIVE = new RegExp('(?:并未|没有|不会|不能|不再|不|未)(?=向|从|将|把|给|调用|查询|触发|访问|接收|读取|' + ZH_SEND + ')', 'u');

function clauses(sentence) {
  const parts = sentence.split(/,|\s+(?=(?:and|but)\s+(?:if|when)\s)/i)
    .map(p => p.trim().replace(/^(?:and|but)\s+(?=(?:if|when)\s)/i, ''));
  const result = [];
  let prefix;
  for (const part of parts) {
    const inline = part.match(/^((?:仅当|只有|当(?!前)|若|如果).+?时)(.+)$/u);
    if (!inline && GUARD.test(part)) {
      prefix = part;
      continue;
    }
    let clause = inline?.[2] ?? part;
    let condition = inline?.[1] ?? prefix;
    prefix = undefined;
    if (condition) {
      clause = clause.replace(/^(?:then\s+|则)/i, '').replace(/(?:才|就|则)会?(?=向|从|将|把|给|调用|查询|触发|访问|接收|读取|发送)/u, '');
    } else {
      const tail = part.match(/^(.+?)\s+((?:(?:only )?(?:if|when)|unless|before|after)\s+.+|as (?:needed|required|necessary)|on demand)$/i);
      if (tail) [, clause, condition] = tail;
    }
    if (condition && condition.length > 100) continue;
    // An event such as "When B is notified by A, ..." also names the
    // transfer that triggers the next action.
    if (/^when\s/i.test(condition) && !NEGATIVE.test(condition) &&
        /\b(?:notified|invoked|calls?|contacted|triggered)\b/i.test(condition)) {
      result.push({ clause: condition.slice(5) });
    }
    result.push({ clause, condition });
  }
  return result;
}

// A dash often introduces an independent explanation after a long lead-in.
// Do not turn a hypothetical, rejected or baseline explanation into a fact.
function* sentenceClauses(sentence) {
  for (const segment of sentence.split(/(?:^|\s)–\s+|—/u)) {
    const text = segment.trim();
    yield* clauses(text);
    if (UNCERTAIN.test(text) || GUARD.test(text) || /\b(?:should|possible|possibly|hypothetical|example of what)\b/i.test(text)) break;
  }
}

// Retain individual facts before graph filtering, label shortening or
// deduplication. Negative facts are used only to challenge a proposed edge.
export function passageFacts({ id, text, section = '' }) {
  const facts = [];
  if (NON_DESIGN.test(section)) return facts;
  for (const sentence of text.normalize('NFKC').split(/[;。!?]+|\.(?=\s|$)/u)) {
    const clean = sentence.replace(/\s+/gu, ' ').trim().replace(/^\(\d+\)\s*/, '');
    for (const item of sentenceClauses(clean)) {
      let clause = item.clause.slice(item.clause.lastIndexOf(':') + 1).trim()
        .replace(/^(?:(?:first|next|finally|then|thus|hence|therefore|typically|initially|periodically)\s+|首先|然后|随后|接着|最后)/i, '')
        .replace(/\s*\[\d+(?:[-–]\d+)?\]$/u, '');
      if (!clause || clause.length > 320) continue;
      const negative = NEGATIVE.test(clause) || ZH_NEGATIVE.test(clause);
      if (negative) {
        // Do not distribute negation over a compound predicate.
        if (/\band\b|并且|同时/iu.test(clause)) continue;
        clause = clause.replace(NEGATIVE, '$1').replace(ZH_NEGATIVE, '');
      }
      if (UNCERTAIN.test(clause)) continue;
      function add(from, to, data) {
        const source = endpoint(from);
        const target = endpoint(to);
        if (!source || !target) return;
        const label = data?.trim().replace(/^(?:the|an?|its|their|this|these)\s+/i, '').replace(/\s+back$/i, '');
        facts.push({ source, target, label, id, negative, condition: item.condition });
      }
      const chain = clause.split(/\s*(<->|->|<-|=>|→|←|↔|⇒|⟶)\s*/u);
      if (chain.length > 1) {
        for (let i = 1; i < chain.length; i += 2) {
          const direction = chain[i];
          if (!['<-', '←'].includes(direction)) add(chain[i - 1], chain[i + 1]);
          if (['<-', '←', '<->', '↔'].includes(direction)) add(chain[i + 1], chain[i - 1]);
        }
      } else if (/\p{Script=Han}/u.test(clause)) chinese(clause, add);
      else english(clause, add);
    }
  }
  return facts;
}

export function inferArchitecture(paper) {
  const candidates = [];
  const aliases = new Map();
  for (const { id, text, section = '' } of paper.passages) {
    const priority = DESIGN.test(section) ? 2 : /^(?:fig(?:ure)?\.?\s*\d+|图\s*\d+)/i.test(text) ? 1 : 0;
    for (const fact of passageFacts({ id, text, section })) {
      if (fact.negative) continue;
      const { source, target } = fact;
      for (const node of [source, target]) {
        if (!node.acronym) continue;
        const key = node.acronym.toLowerCase();
        const existing = aliases.get(key);
        aliases.set(key, existing === undefined || existing?.toLowerCase() === node.label.toLowerCase() ? node.label : null);
      }
      candidates.push({ ...fact, label: edgeLabel(fact.label), priority });
    }
  }

  // Follow the design across subsections. A worker can be introduced by a
  // late paragraph even if its output was described first.
  const adjacent = new Map();
  const connected = new Set();
  for (const candidate of candidates) {
    const { source, target } = candidate;
    candidate.left = aliases.get(source.label.toLowerCase()) || source.label;
    candidate.right = aliases.get(target.label.toLowerCase()) || target.label;
    const from = roleKey(candidate.left);
    const to = roleKey(candidate.right);
    if (from === to) continue;
    if (!adjacent.has(from)) adjacent.set(from, new Set());
    if (!adjacent.has(to)) adjacent.set(to, new Set());
    adjacent.get(from).add(to);
    adjacent.get(to).add(from);
    if (candidate.priority === 2) connected.add(from);
  }
  for (const key of connected) {
    for (const neighbor of adjacent.get(key)) connected.add(neighbor);
  }

  const nodes = new Map();
  const edges = [];
  const warnings = [];
  let omitted = 0;
  function recordNode(key, label, evidence) {
    if (!nodes.has(key)) nodes.set(key, { id: 'n' + (nodes.size + 1), label, evidence: new Set() });
    const node = nodes.get(key);
    node.evidence.add(evidence);
    return node.id;
  }
  for (const candidate of candidates.sort((a, b) => b.priority - a.priority)) {
    const { left, right, label, id, condition } = candidate;
    const from = roleKey(left);
    const to = roleKey(right);
    if (from === to) continue;
    if (!candidate.priority && connected.size && !connected.has(from)) continue;
    const start = nodes.get(from);
    const end = nodes.get(to);
    const parallel = start && end ? edges.filter(e => e.source === start.id && e.target === end.id && e.condition === condition) : [];
    // A bare arrow can stand in for a single transfer. With several objects
    // flowing between the same actors, it cannot identify any particular one.
    if (!label && parallel.length > 1) continue;
    let edge = parallel.find(e => !label || !e.label || e.label.toLowerCase() === label.toLowerCase());
    const added = (start ? 0 : 1) + (end ? 0 : 1);
    if ((!edge && edges.length >= MAX_EDGES) || nodes.size + added > MAX_NODES) {
      omitted++;
      continue;
    }
    const sourceId = recordNode(from, left, id);
    const targetId = recordNode(to, right, id);
    if (!edge) {
      edge = { source: sourceId, target: targetId, ...(condition && { condition }), evidence: new Set() };
      edges.push(edge);
    }
    if (label && !edge.label) edge.label = label;
    edge.evidence.add(id);
  }
  if (!edges.length) warnings.push('No explicit component interactions found. Supply a graph grounded in the paper passages.');
  else if (edges.length === 1 || !candidates.some(c => c.priority)) warnings.push('Limited architecture evidence. Check the inferred connections against the cited passages.');
  if (omitted) warnings.push('Diagram limited to ' + MAX_NODES + ' components and ' + MAX_EDGES + ' connections. Additional interactions were omitted.');
  const items = collection => Array.from(collection.values(), item => ({ ...item, evidence: [...item.evidence] }));
  return { nodes: items(nodes), edges: items(edges), warnings };
}
