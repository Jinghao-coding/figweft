// Role vocabulary, independent of the paper, caption numbers and file paths.
// Longest phrase wins: GPU memory is a memory device, not a second GPU.
const roles = [];
function role(layer, kind, name, pattern, zh) {
  const key = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const regex = new RegExp(String.raw`\b(?:${pattern.source})\b` + (zh ? '|' + zh.source : ''), 'gi');
  roles.push({ key, label:name, kind, layer, regex });
}

role('access','client','Client',/clients?(?: process(?:es)?)?/,/客户端/);
role('access','client','User',/users?/,/用户/);
role('access','api','API',/(?:C|C\+\+|Python|Java|REST|public) API/,/应用程序接口/);
role('access','client','Driver',/drivers?(?: process(?:es)?)?/,/驱动进程/);
role('access','client','Application',/applications?/,/应用程序/);
role('access','api','Gateway',/(?:api )?gateways?/,/(?:接口)?网关/);
role('access','api','Frontend',/front[ -]?ends?/,/前端/);
role('access','api','Endpoint',/(?:api |http |rpc )?endpoints?/,/接入点/);
role('access','server','Web server',/web servers?/,/网页服务器/);
role('access','api','Proxy',/prox(?:y|ies)/,/代理服务器/);
role('control','router','Load balancer',/load balancers?/,/负载均衡器/);
role('control','controller','Controller',/controllers?/,/控制器/);
role('control','controller','Node monitor',/node monitors?/,/节点监控器/);
role('control','controller','Coordinator',/coordinators?/,/协调器|协调节点/);
role('control','controller','Server manager',/server managers?(?: nodes?)?/,/服务器管理器/);
role('control','controller','Master',/masters?(?: nodes?)?/,/主节点/);
role('control','controller','Leader',/leaders?/,/领导者/);
role('control','scheduler','Scheduler',/schedulers?(?: nodes?)?/,/调度器/);
role('control','scheduler','Global scheduler',/global schedulers?/,/全局调度器/);
role('control','scheduler','Local scheduler',/local schedulers?/,/本地调度器|局部调度器/);
role('control','scheduler','Distributed scheduler',/distributed schedulers?/,/分布式调度器/);
role('control','controller','Resource manager',/resource managers?/,/资源管理器/);
role('control','controller','Placement manager',/placement (?:modules?|managers?|controllers?)/,/放置模块|放置管理器/);
role('control','controller','Profiler',/profilers?/,/性能分析器/);
role('control','controller','Cache manager',/(?:kv )?cache managers?/,/(?:KV\s*)?缓存管理器/);
role('control','controller','Engine master',/engine masters?/,/引擎主节点/);
role('control','controller','Block manager',/(?:kv )?block managers?/,/块管理器/);
role('control','queue','Request pool',/request pools?/,/请求池/);
role('control','queue','Queue',/queues?/,/队列/);
role('control','queue','Request queue',/request queues?/,/请求队列/);
role('control','queue','Task queue',/(?:task|job) queues?/,/任务队列/);
role('control','router','Router',/routers?/,/路由器/);
role('execution','worker','Actor',/actors?/,/参与者进程/);
role('execution','worker','Worker',/workers?(?: process(?:es)?| nodes?| machines?)?/,/工作节点|工作进程/);
role('execution','worker','Executor',/(?:dataflow )?executors?/,/执行器/);
role('execution','worker','Job',/jobs?/,/作业/);
role('execution','worker','Container',/(?:docker |job )?containers?/,/容器/);
role('execution','worker','Execution engine',/execution engines?/,/执行引擎/);
role('execution','worker','Engine',/engines?/,/引擎/);
role('execution','worker','GPU worker',/gpu workers?/,/GPU 工作节点/);
role('execution','worker','CPU thread',/cpu threads?/,/CPU 线程/);
role('execution','worker','Prefill worker',/prefill workers?/,/预填充工作节点/);
role('execution','worker','Decode worker',/decod(?:e|ing) workers?/,/解码工作节点/);
role('execution','worker','Thread',/threads?/,/线程/);
role('execution','worker','Map worker',/map workers?/);
role('execution','worker','Reduce worker',/reduce workers?/);
role('execution','worker','Prefill instance',/prefill instances?/,/预填充实例/);
role('execution','worker','Decoding instance',/decod(?:ing|e) instances?/,/解码实例/);
role('execution','server','Server',/servers?(?: nodes?)?/,/服务器/);
role('execution','replica','Replica',/replicas?/,/副本/);
role('execution','replica','Model replica',/model replicas?/,/模型副本/);
role('execution','replica','Follower',/followers?/,/跟随者/);
role('execution','controller','Candidate',/candidates?/,/候选节点/);
role('execution','worker','State machine',/state machines?/,/状态机/);
role('execution','server','Parameter server',/parameter servers?/,/参数服务器/);
role('execution','expert','Expert',/experts?/,/专家网络/);
role('execution','model','Model',/models?/,/模型/);
role('execution','model','Model shard',/model shards?/,/模型分片/);
role('execution','tensor','Tensor',/tensors?/,/张量/);
role('execution','model','Encoder',/encoders?/,/编码器/);
role('execution','model','Decoder',/decoders?/,/解码器/);
role('execution','generic','Pipeline stage',/pipeline stages?/,/流水线阶段/);
role('devices','generic','Device',/devices?/,/计算设备/);
role('devices','network','Network',/networking layer|network interface/,/网络层/);
role('devices','gpu','GPU',/gpus?/,/图形处理器/);
role('devices','cpu','CPU',/cpus?/,/中央处理器/);
role('devices','network','Network switch',/(?:network|ethernet) switches|(?:network|ethernet) switch/,/交换机/);
role('devices','memory','GPU memory',/gpu (?:memory|dram|ram)|vram/,/显存/);
role('devices','memory','Host memory',/(?:host|main|cpu) (?:memory|ram)|ram/,/主存|主机内存/);
role('storage','table','Block table',/block tables?/,/块表/);
role('storage','table','Index',/(?:hash|lookup|routing|index) tables?/,/索引表|哈希表|路由表/);
role('storage','cache','KV cache',/kv[ -]?caches?/,/键值缓存/);
role('storage','cache','Cache',/caches?|memcached?/,/缓存/);
role('storage','cache','Cache server',/(?:cache|memcached) servers?/,/缓存服务器/);
role('storage','database','Global control store',/global control stores?/,/控制存储/);
role('storage','database','Object store',/(?:(?:local|distributed) )?object stores?/,/对象存储/);
role('storage','database','Key-value store',/key[ -]value stores?/,/键值存储/);
role('storage','database','Database',/databases?/,/数据库/);
role('storage','database','Storage',/storage (?:servers?|nodes?|clusters?)/,/存储服务器|存储节点|存储集群/);
role('storage','database','Chunkserver',/chunk[ -]?servers?/);
role('storage','disk','Disk',/disks?/,/磁盘/);
role('storage','disk','SSD',/ssds?/,/固态硬盘/);
role('storage','log','Log',/logs?/,/日志/);

export function mentions(text) {
  const hits = [];
  // Keep product-defined component names when they encode a role.
  for (const m of text.matchAll(/\b[A-Z][a-zA-Z0-9]{1,35}?(Sched(?:uler)?|Controller|Manager|Router|Agent|Worker|Executor|Server|Client|Cache|Store)\b/g)) {
    const suffix=m[1];
    const layer=/Sched|Controller|Manager|Router/.test(suffix)?'control':
      /Cache|Store/.test(suffix)?'storage':suffix==='Client'?'access':'execution';
    const kind=suffix.startsWith('Sched')?'scheduler':({Manager:'controller',Agent:'worker',Store:'database'})[suffix]||suffix.toLowerCase();
    hits.push({key:m[0].toLowerCase(),label:m[0],kind,layer,start:m.index,end:m.index+m[0].length});
  }
  for (const {regex, ...item} of roles) {
    for (const m of text.matchAll(regex)) {
      const start = m.index, end = start + m[0].length;
      const chinese = /[\u3400-\u9fff]/.test(m[0]);
      const label = chinese ? m[0] : item.label;
      hits.push({...item, label, start, end});
    }
  }
  hits.sort((a,b) => a.start-b.start || b.end-a.end);
  let last = 0;
  return hits.filter(hit => {
    if (hit.start < last) return false;
    last = hit.end;
    return true;
  });
}


// Learn only unambiguous abbreviations defined in this document. Cache the
// resulting scanner for both extraction and the subsequent evidence pass.
export function paperMentions(passages) {
  const aliases = new Map();
  // Treat a group as a runtime component only when it has explicit duties.
  const runtimeGroup = passages.some(p=>/\bgroup (?:hosts|manages|executes|receives|serves)\b/i.test(p.text));
  for (const {text} of passages) {
    if (!text.includes('(')) continue;
    for (const hit of mentions(text)) {
      const m = /^\s*\(([A-Z][A-Z0-9]{1,7})\)/.exec(text.slice(hit.end,hit.end+12));
      if (!m || m[1] !== hit.label.split(/[ -]/).map(w=>w[0]).join('').toUpperCase()) continue;
      const prev = aliases.get(m[1]);
      aliases.set(m[1], prev === undefined || prev?.key === hit.key ? hit : null);
    }
  }
  const keys = [...aliases.keys()].filter(k=>aliases.get(k) && !mentions(k).length);
  if (!keys.length && !runtimeGroup) return mentions;
  const abbrev = keys.length && new RegExp('\\b(?:'+keys.join('|')+')\\b','g');
  return text => {
    const hits = mentions(text);
    if (runtimeGroup) for (const m of text.matchAll(/\bgroups?\b/gi)) {
      hits.push({key:'group',kind:'server',layer:'execution',label:'Group',start:m.index,end:m.index+m[0].length});
    }
    if (abbrev) for (const m of text.matchAll(abbrev)) {
      hits.push({...aliases.get(m[0]), start:m.index, end:m.index+m[0].length});
    }
    return hits.sort((a,b)=>a.start-b.start);
  };
}

// Derive recurrent component names from the document itself. Only use the
// extension on sparse drafts. A modifier needs independent passages and an
// attestation as a noun phrase before it can replace a generic head.
export function learnedMentions(passages, base) {
  const words = new Map();
  const heads = {
    server:['execution','server'], worker:['execution','worker'], service:['execution','api'],
    manager:['control','controller'], scheduler:['control','scheduler'], layer:['execution','generic'],
    queue:['control','queue'], cache:['storage','cache'], container:['execution','worker'],
    controller:['control','controller'], monitor:['control','controller'],
  };
  const pattern = /\b([a-z][a-z-]{2,24}) (servers?|workers?|services?|managers?|schedulers?|layers?|queues?|caches?|containers?|controllers?|monitors?)\b/gi;
  const articles = /^(?:all|same|only|can|many|multiple|several|most|some|other|the|one|two|three|first|second|local|remote|every|each|from|remaining|any|for|such|these|those|its|using|per|has|with|our|that|and|their|new|more|than|which|this|single|master|available|individual|appropriate|assigned|different|selected|active|are|dedicated)$/i;
  function record(label, head, p) {
    if (!words.has(label)) words.set(label,{head,refs:new Set()});
    words.get(label).refs.add(p.id);
  }
  for (const p of passages) {
    for(const m of p.text.matchAll(pattern)) {
      if (articles.test(m[1])) continue;
      const head=m[2].toLowerCase().replace(/s$/,'');
      const term=m[1].toLowerCase()+' '+head;
      const before=p.text.slice(Math.max(0,m.index-38),m.index);
      const adjective = /(?:^|the |an? |each )([a-z]{3,18}) $/i.exec(before)?.[1];
      if (head==='layer' && adjective && !articles.test(adjective)) record(adjective.toLowerCase()+' '+term,head,p);
      record(term,head,p);
    }
  }
  const phrases = [...words.keys()].filter(k=>words.get(k).refs.size>=3 &&
    !base(k).some(m=>m.start===0 && m.end===k.length)).sort((a,b)=>b.length-a.length).slice(0,64);
  const matcher = phrases.length ? new RegExp('\\b('+phrases.join('|')+')s?\\b','gi') : null;
  return text=>{
    const hits = base(text);
    for (const m of text.matchAll(/\bnodes?\b/gi)) {
      hits.push({key:'node',label:'Node',kind:'server',layer:'execution',start:m.index,end:m.index+m[0].length});
    }
    if (matcher) for(const m of text.matchAll(matcher)) {
      const name=m[1].toLowerCase();
      const [layer,kind]=heads[words.get(name).head];
      hits.push({key:name.replaceAll(' ','-'),label:name[0].toUpperCase()+name.slice(1),kind,layer,start:m.index,end:m.index+m[0].length});
    }
    let last = 0;
    return hits.sort((a,b)=>a.start-b.start||b.end-a.end).filter(m=>{
      if (m.start<last) return false;
      last=m.end;
      return true;
    });
  };
}
