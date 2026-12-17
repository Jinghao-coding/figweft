import { mentions, paperMentions, learnedMentions } from './paper-roles.mjs';
import { interactions } from './paper-interactions.mjs';

const excluded = /(?:evaluation|related work|prior work|acknowledg|bibliography|references|experiments?|microbenchmarks?|conclusions?|future work|实验|评估|参考文献|相关工作|结论)/i;
const structural = /architecture|design|overview|implementation|system layer|application layer|runtime|scheduling|controller|execution engine|设计|架构|实现|调度器|概述/i;
const grouping = /(?:consists? of|compris(?:e|es)|composed of|includes?|contains?|made up of|components?|由.{1,60}组成|包含|包括)/i;
const caption = /^(?:fig(?:ure)?\.?\s*\d+[a-z]?[.:]|图\s*\d+)/i;
const contrast = /\b(?:existing systems|prior work|unlike|baseline|hypothetical|compared (?:to|with)|previous work)\b|现有系统|相比|基线|假设/i;
const layers = {
  access:['Access','接入层'], control:['Control','控制层'], execution:['Execution','执行层'],
  storage:['State & storage','状态与存储'], devices:['Hardware','硬件资源'],
};
const variants = {
  'scheduler':['distributed-scheduler','local-scheduler','global-scheduler'],
  'queue':['request-queue','task-queue'], 'worker':['map-worker','reduce-worker','gpu-worker','decode-worker','prefill-worker'],
  'engine':['execution-engine'], 'thread':['cpu-thread'], 'cache':['kv-cache','cache-server'],
  'user':['client'], 'server':['web-server','cache-server','parameter-server'],
};

function priority(p) {
  if (caption.test(p.text) && structural.test(p.text.slice(0,160))) return 12;
  if (structural.test(p.text.slice(0,180)) && grouping.test(p.text)) return 9;
  if (structural.test(p.section) || structural.test(p.text.slice(0,90))) return 5;
  if (/evaluation|introduction|abstract|background|背景|引言/i.test(p.section)) return 1;
  return 2;
}

function candidatePassages(passages) {
  const result = [];
  let previous;
  let appendix = false;
  for (const p of passages) {
    if (/^(?:(?:experimental )?evaluation|experiments|conclusions?|参考文献|实验评估)$/i.test(p.section)) appendix = true;
    if (/^(?:(?:system |distributed |proposed |our )?(?:architecture|design|implementation|method|overview)|系统架构|系统设计|方案设计|系统概述)$/i.test(p.section)) appendix = false;
    if (appendix || /^(?:table\s+\d+|表\s*\d+)/i.test(p.text)) continue;
    if (excluded.test(p.section)) continue;
    const text = p.text.normalize('NFKC').replace(/[\p{Cc}\p{Cs}\uFFFE\uFFFF]/gu,' ')
      .replace(/\b([A-Z]{2,})?Q\s+UEUE(S?)\b/g,'$1 QUEUE$2').replace(/ +/g,' ');
    let score = priority({text,section:p.section});
    if (previous?.score >= 9 && p.page != null && previous.page === p.page) score = Math.max(score,4);
    if (contrast.test(text.slice(0,100))) score = 1;
    previous = { ...p, text, score };
    result.push(previous);
  }
  return result;
}

// Only an explicit membership list can override functional grouping. Mere
// mention of another component in a layer's section is not membership.
function memberships(passages, scan) {
  const explicit = new Map();
  let list;
  const ambiguous = new Set();
  function assign(key, info) {
    if (explicit.has(key) && explicit.get(key).layer !== info.layer) {
      explicit.delete(key);
      ambiguous.add(key);
    }
    if (!ambiguous.has(key)) explicit.set(key,info);
  }
  for (const p of passages) {
    if (list?.section !== p.section) list = null;
    if (list && /^[•●*-]\s*/.test(p.text)) {
      const [m] = scan(p.text.split(/[:：]/)[0]);
      if (m) assign(m.key,{...list,member:p.id});
    }
    for (const sentence of p.text.split(/[.;。；]/)) {
      const decl = /^\s*(?:the |an? )?([\w-]+(?: [\w-]+)? layer|[\u4e00-\u9fff]{1,7}层)\s*(?:consists? of|comprises?|includes?|contains?|is composed of|包括|包含|由)\s*(.*)/i.exec(sentence);
      if (!decl) continue;
      const label = decl[1].toLowerCase();
      list = {layer:'named-'+label,label:label[0].toUpperCase()+label.slice(1),id:p.id,section:p.section};
      const members = decl[2].split(/\b(?:that|which|who|where|to|for|using|but|without|except|excluding)\b|用于|负责|不包含|不包括|不含/iu)[0];
      if (!/\b(?:no|not)\b/i.test(members)) for (const m of scan(members)) assign(m.key,list);
      if (!/[:：]\s*$/.test(members)) list=null;
    }
  }
  return explicit;
}

function positive(text, hit) {
  const before = text.slice(Math.max(0,hit.start-50),hit.start);
  const after = text.slice(hit.end,hit.end+32);
  if (/\b(?:no|not|never|without|rather than|instead of|unlike|replaces?|removes?|eliminates?)\s+(?:(?:a|an|the|using|any|use|have|require|need|centralized)\s+){0,4}$|(?:不使用|不需要|没有|避免|无需|不包含|不包括|未使用|去除|排除|不采用)\s*$/i.test(before)) return false;
  if (/^\s+(?:is|are) (?:not used|absent|unnecessary|removed|eliminated)/i.test(after)) return false;
  if (hit.key === 'model' && (/(?:performance|cost|prediction|programming|execution|computation|analytical|statistical|communication|consistency|failure|data|threat|system) $/i.test(before) ||
    /^ (?:of|for|parallelism)\b/i.test(after))) return false;
  if (hit.key === 'log' && (/^\s*\(/.test(after) || /(?:O\(|natural )$/.test(before))) return false;
  if (hit.key === 'candidate' && /^ \w+/.test(after) && !/^ (?:is|can|receives?|becomes?|starts?|sends?)\b/i.test(after)) return false;
  return true;
}

function rankRoles(passages, scan, explicit) {
  const byKey = new Map();
  for (const p of passages) {
    const seen = new Set();
    for (const m of scan(p.text)) {
      if (seen.has(m.key) || !positive(p.text,m)) continue;
      seen.add(m.key);
      const {key, kind, layer, label} = m;
      if (!byKey.has(key)) byKey.set(key,{id:key,kind,layer,label,sources:[]});
      const role = byKey.get(key);
      const bonus = p.text.length < 6 || p.text.length > 50 ? 0 : 1;
      role.sources.push({id:p.id,score:p.score + bonus});
    }
  }
  for (const item of byKey.values()) {
    const sources = item.sources.sort((a,b)=>b.score-a.score);
    item.evidence = sources.slice(0,3).map(r=>r.id);
    item.score = sources.slice(0,6).reduce((v,s)=>v+s.score,0) + Math.log2(sources.length);
    if (explicit.has(item.id)) item.score += 25;
    if (['model','application','user','candidate','thread','server','tensor'].includes(item.id)) item.score *= 0.58;
    if (item.id === 'model' && !passages.some(p=>/\b(?:DNN|neural|transformer|parameters|model weights|training|inference|LLMs?)\b|神经网络|大模型|推理/i.test(p.text))) item.score = 0;
    if (item.id === 'candidate' && !byKey.has('leader')) item.score = 0;
  }
  return byKey;
}

function selectEdges(passages, scan, roles) {
  const byId = new Map(passages.map(p=>[p.id,p]));
  const seen = new Set();
  const ranked = [];
  for (const e of interactions(passages,scan)) {
    if (!roles.get(e.source)?.score || !roles.get(e.target)?.score || e.source === e.target) continue;
    if (e.label?.length > 65 || e.condition?.length > 100) continue;
    const refs = e.evidence.map(id=>byId.get(id));
    // Contrast is checked per sentence in interactions. A paragraph can
    // start with a baseline and continue with the actual design.
    const score = Math.max(...refs.map(p=>p.score)) + (e.label?.includes(' ') ? 1 : 0) +
      Math.min(roles.get(e.source).score,roles.get(e.target).score)/12;
    // Keep a worked example as evidence for a missing link. When the
    // design already describes the same transfer, prefer that description.
    const example = refs.every(p=>/\b(?:simple|worked|running) example\b|示例|举例/i.test(p.text));
    const generic = !e.label || /^(?:controls?|issues?|instructs?|contacts?|sends?|returns?)$/i.test(e.label);
    ranked.push({score,edge:e,secondary:example || generic,
      background:refs.every(p=>/background|related work|背景/i.test(p.section) && !/system (?:overview|architecture)|runtime|implementation|系统架构/i.test(p.text))});
  }
  const selected = [];
  const core = ranked.filter(r=>!r.background);
  const endpoints = new Set(core.flatMap(r=>[r.edge.source,r.edge.target]));
  for (const {edge,secondary,background} of ranked.sort((a,b)=>a.secondary-b.secondary || b.score-a.score)) {
    if (background && core.length>=2 && !endpoints.has(edge.source) && !endpoints.has(edge.target)) continue;
    const verb = {monitored:'monitors',contacted:'contacts',queried:'queries',managed:'manages',
      invoked:'invokes',controlled:'controls',triggered:'triggers',scheduled:'schedules',notified:'notifies'};
    if (Object.hasOwn(verb,edge.label)) edge.label=verb[edge.label];
    const key = JSON.stringify([edge.source,edge.target,edge.label?.toLowerCase(),edge.condition]);
    if (secondary && selected.some(r=>r.source===edge.source && r.target===edge.target &&
        r.condition===edge.condition)) continue;
    if (seen.has(key) || (edge.condition && selected.some(r=>!r.condition && r.source===edge.source &&
        r.target===edge.target && r.label===edge.label))) continue;
    if (edge.condition && /\b(?:would|might|could)\b/i.test(edge.condition)) continue;
    if (new Set([...selected,edge].flatMap(e=>[e.source,e.target])).size > 9) continue;
    selected.push(edge);
    seen.add(key);
    if (selected.length === 8) break;
  }
  return selected;
}

function assemble(nodes, edges, named, zh) {
  const groups = new Map();
  const records = nodes.map(({id,label,kind,layer,evidence,details})=>{
    const attr = named.get(id);
    const key = attr?.layer || layer;
    if (!groups.has(key)) groups.set(key,{id:key, label:attr?.label || layers[key][+zh],
      basis:attr?'explicit':'functional', evidence:[], members:[]});
    const group = groups.get(key);
    group.members.push(id);
    if (attr?.refined) (group.inferred_members??=[]).push(id);
    const refs = [...new Set(attr?[attr.id,attr.member || attr.id,...evidence]:evidence)];
    group.evidence = [...new Set([...group.evidence,attr?.id || refs[0]])];
    return {id,label,kind,layer:key,evidence:refs,...(details && {details})};
  });
  const order = Object.keys(layers);
  for (const info of named.values()) if (!order.includes(info.layer)) order.push(info.layer);
  return {nodes:records,edges,layers:[...groups.values()].sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id))};
}

// Poppler often emits diagram labels as short paragraphs just before the
// caption. A label is evidence for a component, never for a directed flow.
function figureLabels(passages, scan) {
  const labels = new Map();
  for (const [i,p] of passages.entries()) {
    if (!caption.test(p.text) || !/architecture|system overview|components and their interactions|系统架构|架构图/i.test(p.text.slice(0,92))) continue;
    const nearby = new Map();
    for (let j=i-1; j>=0 && i-j<=25; j--) {
      const entry = passages[j];
      if (entry.page == null || p.page !== entry.page || entry.text.length>60 ||
          caption.test(entry.text) || /[.;。]$/.test(entry.text.replace(/\.{3}$/,''))) break;
      for (const hit of scan(entry.text)) {
        if (hit.kind==='queue' && hit.start>0 && !/^(?:request|work|task|job) /i.test(entry.text)) continue;
        if (positive(entry.text,hit)) nearby.set(hit.key,[entry.id,p.id]);
      }
    }
    if (nearby.size>=3) for (const [key,refs] of nearby) labels.set(key,refs);
  }
  return labels;
}

export function inferStructure(input) {
  const passages = candidatePassages(input);
  const extract = paperMentions(passages);
  const basic = build(passages,extract);
  if (basic.adequate || passages.length < 3) return basic;
  const extended = build(passages,learnedMentions(passages,extract));
  return extended.adequate || extended.edges.length > basic.edges.length ? extended : basic;
}

function build(passages,extract) {
  const named = memberships(passages,extract);
  const terms = new Set(passages.flatMap(p=>extract(p.text).map(r=>r.key)));
  const shortForms = new Map();
  for (const key of ['engine','thread']) {
    const qualified = [...terms].filter(k=>k.endsWith('-'+key));
    if (qualified.length===1) shortForms.set(key,qualified[0]);
  }
  const scan = text => extract(text).map(hit => {
    if (shortForms.has(hit.key) && /^[a-z]/i.test(hit.label)) {
      const key=shortForms.get(hit.key);
      return {...hit,key,label:mentions(key.replaceAll('-',' '))[0].label};
    }
    return hit;
  });
  const roles = rankRoles(passages,scan,named);
  const diagram = figureLabels(passages,scan);
  if (terms.has('request-pool')) {
    for (const p of passages) if (/request pool/i.test(p.text) && !/\b(?!request\b)\w+ pool\b/i.test(p.text.replace(/the pool/ig,''))) {
      p.text = p.text.replace(/\bthe pool\b/gi,'the request pool');
    }
  }
  // Refine collectively declared components with their named subtypes.
  for (const family of Object.values(variants)) {
    const parent = family.find(k=>named.has(k));
    if (parent) for (const key of family) {
      if (!named.has(key) && roles.has(key)) named.set(key,{...named.get(parent),refined:true});
    }
  }
  const edges = selectEdges(passages,scan,roles);
  // "A within B" explicitly identifies a parent, even if the author
  // describes A's own transfers separately.
  for(const p of passages) {
    if (!/\bwithin\b/i.test(p.text)) continue;
    const hits=scan(p.text);
    for (let i=1;i<hits.length;i++) {
      const a=hits[i-1],b=hits[i];
      if (!/^ within (?:the |a )?(?:centralized |local )?$/i.test(p.text.slice(a.end,b.start))) continue;
      if (!positive(p.text,a) || !roles.has(a.key) || !roles.has(b.key) || a.key===b.key) continue;
      if (edges.length<8 && edges.some(e=>[e.source,e.target].includes(b.key)) &&
          !edges.some(e=>e.source===b.key && e.target===a.key))
        edges.push({source:b.key,target:a.key,label:'contains',evidence:[p.id]});
    }
  }
  const incident = new Set(edges.flatMap(e=>[e.source,e.target]));
  const ranked = [...roles.values()].sort((a,b)=>b.score-a.score);
  const nodes = ranked.filter(r=>incident.has(r.id));
  const shown = new Set(nodes.map(n=>n.id));
  const device = nodes.find(n=>n.id==='device');
  if (device) for(const r of ranked.filter(r=>['gpu','cpu'].includes(r.kind))) {
    if (!diagram.has(r.id) || shown.has(r.id)) continue;
    const evidence=diagram.get(r.id);
    (device.details??=[]).push({label:r.label,kind:r.kind,evidence});
    device.evidence=[...new Set([...device.evidence,...evidence])];
    shown.add(r.id);
  }
  const rich = passages.some(p=>p.score >= 5 && (grouping.test(p.text) || structural.test(p.text)));
  for (const r of ranked) {
    if (shown.has(r.id) || nodes.length >= 10) continue;
    if (!named.has(r.id) && (!diagram.has(r.id) || (edges.length>=4 && !named.size))) continue;
    if (diagram.has(r.id)) r.evidence=diagram.get(r.id);
    if (variants[r.id]?.some(k=>named.has(k))) continue;
    if (Object.values(variants).some(family=>family.includes(r.id) &&
        family.some(key=>named.get(key)?.refined && incident.has(key)))) continue;
    if (nodes.filter(n=>n.layer===r.layer).length >= 4) continue;
    nodes.push(r);
  }
  const zh = nodes.some(n=>/[\u3400-\u9fff]/.test(n.label));
  const graph = assemble(nodes,edges,named,zh);
  addDetails(graph,passages,scan);
  const adequate = graph.layers.length >= 2 && (nodes.length >= 3 || nodes.some(n=>n.details)) &&
    (edges.length >= 2 || (edges.length && (named.size>=3 || diagram.size>=3)));
  return {...graph,zh,adequate:Boolean(adequate),rich};
}

export function groupedGraph(graph) {
  const nodes = graph.nodes.map(n=>{
    const [m] = mentions(n.label);
    return {...n,kind:m?.kind || 'generic', layer:m?.layer || 'execution'};
  });
  return assemble(nodes,graph.edges,new Map(),nodes.some(n=>/[\u3400-\u9fff]/.test(n.label)));
}

// A resource pictured *inside* a component must have an ownership or
// placement statement. Co-occurrence in a paragraph is not sufficient.
function addDetails(graph, passages, scan) {
  const nodes = new Map(graph.nodes.map(n=>[n.id,n]));
  const put = (key,child,id) => {
    const n=nodes.get(key);
    if (!n || nodes.has(child.key) || n.details?.some(d=>d.kind===child.kind) || n.details?.length>=2) return;
    (n.details??=[]).push({kind:child.kind,label:child.label,evidence:[id]});
    if (!n.evidence.includes(id)) n.evidence.push(id);
  };
  for(const p of [...passages].sort((a,b)=>b.score-a.score)) {
    if (p.score<4 && !/\b(?:queue|queued|cache|owns?|maintains?|memory)\b|队列|缓存|内存/i.test(p.text)) continue;
    for (const sentence of p.text.split(/[.;。]/)) {
      if (/\b(?:never|unlike|would|without|might|may|proposed alternative)\b|不含|不使用|没有/i.test(sentence)) continue;
      if (/\b(?:not|no)\b/i.test(sentence) && !/ and instead /i.test(sentence)) continue;
      const hits=scan(sentence);
      for (let i=0;i<hits.length;i++) {
        const a=hits[i], b=hits[i+1];
        if (/\b(?:requests?|tasks?)\b.{0,24}\bqueued (?:and scheduled )?(?:centrally )?(?:at|on|by) (?:the |[\w-]+['’]s )?$/i.test(sentence.slice(0,a.start))) {
          put(a.key,{key:'queue',kind:'queue',label:'Queue'},p.id);
        }
        if (!b) continue;
        const verb=sentence.slice(a.end,b.start);
        const resource = r=>['queue','cache','model','table','memory','log','gpu','cpu','disk'].includes(r.kind);
        if (b.kind==='queue' && /\b(?:enqueue|place|append|put|add)s?\b.{0,64}\b(?:in|into|of|to) (?:an? |the )?(?:internal |local |its own )(?:work )?$/i.test(verb))
          put(a.key,b,p.id);
        if (resource(b) && /^(?: (?:has|have|maintains?|includes?|contains?|manages?|stores?) (?:a |an |its |the |a set of |one or more )?(?:DNN |local |FIFO |priority |first-come-first-served? )?|(?:维护|持有|包含|存储)(?:一个)?)$/i.test(verb)) put(a.key,b,p.id);
        if (resource(a) && /^ (?:\(\s*\) )?(?:resides?|is stored|are stored|is kept|are kept) (?:in|on|at) (?:the |a )?$/i.test(verb)) put(b.key,a,p.id);
      }
    }
  }
}
