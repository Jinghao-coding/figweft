// Match operations on data, not products or file names. A topic alone
// is never enough. Each required predicate needs its own source witness.
const rules = {
  iteration: {
    topic: /iteration[- ](?:level|based|granularity) schedul|continuous batching|in[- ]flight batching|逐轮调度|迭代级调度|连续批处理/i,
    facts: {
      step: /(?:schedul|invok|execut|run|process)\w* .{0,100}(?:single|one|every|each) (?:model |decoding )?iteration|(?:at|after|for|in) (?:every|each) iteration.{0,110}(?:request|batch|schedul)|每(?:轮|次迭代).{0,40}(?:请求|调度|批次)/i,
      retire: /(?:finish|complet|remov)\w*.{0,55}requests?|requests?.{0,75}(?:finish|complet|leav|remov)|请求.{0,20}(?:结束|完成|移除)/i,
      admit: /(?:new(?:ly(?:[- ]arriv\w*)?)?|late[- ]joining|incoming|waiting) (?:inference |user )?requests?|requests?.{0,30}(?:join|arrive)|(?:新到|加入|新来).{0,12}请求/i,
    },
    extra: {
      separate: /(?:split|individually|separate|per.request).{0,130}\battention\d*\b|\battention\d*\b.{0,90}(?:individually|separately|per.request)|注意力.{0,20}(?:单独|逐请求)/i,
      batch: /(?:batch|concatenat|combin)\w*.{0,110}(?:other operations|linear|non.attention)|(?:linear|non.attention).{0,90}(?:batch|concatenat)|(?:其他算子|线性层).{0,20}(?:合批|批处理)/i,
      engine: /execution engine|执行引擎/i,
      endpoint: /\bendpoint\b|服务端点/i,
      pool: /request pool|请求池/i,
      token: /(?:iteration|step).{0,92}(?:single|one|next) (?:output )?token|(?:a single|one) (?:output )?token.{0,65}(?:request|iteration)|轮.{0,18}一个词元/i,
      projection: /\bQKV\b|query.{0,50}key.{0,50}value/i,
    },
  },
  pipeline: {
    topic: /pipelin\w* (?:model |training )?parallel|pipeline (?:training|schedul|execution)|pipelined? (?:neural|model|train)|流水线并行/i,
    facts: {
      split: /micro[- ]?batch|mini[- ]?batch.{0,80}(?:split|partit|divid|chunk)|微批/i,
      stages: /(?:split|partition|divid|assign|map)\w*.{0,120}(?:stages?|layers?|devices?|partitions?|accelerators?|GPUs?)|(?:pipeline stages|stages? of the pipeline)|(?:模型|层).{0,40}(?:分割|划分|阶段)/i,
      overlap: /pipelin\w*.{0,110}(?:micro[- ]?batch|mini[- ]?batch|different inputs|different batches)|(?:mini|micro)[- ]?batch.{0,130}(?:parallel|simultaneous|overlap|pipelin)|(?:overlap|concurrent).{0,120}(?:computation|stage|batches)|(?:微批|阶段).{0,30}(?:流水|重叠|并行)/i,
    },
    extra: {
      backward: /backward pass|backpropagation|反向传播/i,
      alternate: /1f1b|one forward.{0,16}one backward/i,
      remat: /(?:re-?comput|re-?materializ)\w*.{0,70}activations?|activations?.{0,64}re-?comput|激活重计算/i,
      activation: /(?:send|transfer|communicat|pass)\w*.{0,72}activations?|activations?.{0,88}(?:sent|transfer|communicat|pass)/i,
      flush: /(?:all|last) (?:the )?(?:forward|micro[- ]?batch).{0,160}(?:before|then|start|followed by).{0,80}(?:backward|backprop)|(?:backward|backprop)\w*.{0,60}(?:start|begin|after).{0,80}(?:last|all).{0,65}(?:forward|micro[- ]?batch)/i,
    },
  },
  verify: {
    topic: /speculative (?:sampling|execution|inference|decod|generat)|draft[- ](?:then[- ]|and[- ])?verif|投机(?:解码|采样|推理)|推测解码/i,
    facts: {
      propose: /(?:draft|small(?:er)?|approximation|proposal|assistant) (?:language )?(?:model|network).{0,145}(?:sampl|propos|predict|generat|token)|(?:draft|propos|guess|predict)\w* .{0,72}tokens?|(?:草稿|小模型).{0,40}(?:生成|预测|提出)/i,
      check: /(?:verif|evaluat|scor|comput|check|validat)\w*.{0,140}(?:parallel|simultaneous|single (?:forward )?pass|at once|one (?:forward )?pass)|(?:parallel|single (?:forward )?pass).{0,130}(?:verif|evaluat|check|probabilit|token)|并行.{0,24}(?:验证|检查)/i,
      accept: /(?:accept|reject|keep|discard)\w*.{0,75}(?:tokens?|prefix|samples?|guess|draft)|(?:tokens?|samples?|guesses|prefix).{0,70}(?:accept|reject|discard)|接受.{0,12}(?:前缀|词元|令牌)/i,
    },
    extra: {
      repair: /(?:resampl|re-sampl|correction|adjusted (?:probability )?distribution|replacement token|重新采样)/i,
      tree: /tree[- ](?:based |structured )?(?:attention|verification|decoding)|(?:token|draft|candidate) tree|树(?:形|状)?注意力/i,
      small: /(?:draft|small(?:er)?|approximation|proposal|assistant) (?:language |speculative )?model/i,
      onePass: /(?:single|one) (?:model |parallel |forward )?(?:pass|call|evaluation)|一次前向/i,
    },
  },
  route: {
    topic: /mixture[ -]of[ -]experts|sparsely[- ]gated|\bMoE\b|专家混合|混合专家/i,
    facts: {
      choose: /(?:gate|gating|rout|select|activat|assign|dispatch)\w*.{0,100}experts?|experts?.{0,75}(?:select|routed|activat|rout(?:er|ing))|(?:选|路由|激活).{0,20}专家/i,
      unit: /(?:each|per|every|given|an? input|individual) (?:input |training )?(?:token|example)|(?:token|example)s?.{0,80}(?:gate|rout|sent to|expert)|每个.{0,8}(?:词元|令牌|样本)/i,
      sparse: /top[- ]?(?:one|two|[1-9k])\b|(?:one|two|[1-9]|few|subset|fraction|single|k) (?:of (?:the )?|routed )?experts?|subset of (?:the |available )?experts|仅.{0,8}专家/i,
    },
    extra: {
      weighted: /weighted (?:linear )?(?:sum|combination|average)|(?:multiply|multiplied|scaled) .{0,80}(?:gating|gate|router|weight)|加权/i,
      token: /\btokens?\b|词元|令牌/i,
      shared: /shared experts?|共享专家/i,
      one: /(?:top[- ]?(?:1|one)|(?:single|one) expert)\b/i,
      two: /(?:top[- ]?(?:2|two)|two experts?)\b/i,
    },
  },
  tiles: {
    topic: /io[- ]aware|i\/o[- ]aware|memory[- ]efficient attention|(?:tiling|til[e]d|block[- ]?wise).{0,55}attention|attention.{0,75}(?:tiling|tiles|blocks|on[- ]chip)|分块注意力/i,
    facts: {
      memory: /(?:HBM|off[- ]chip|global memory).{0,150}(?:SRAM|on[- ]chip|shared memory)|(?:SRAM|on[- ]chip|shared memory).{0,150}(?:HBM|off[- ]chip|global memory)|片上.{0,20}显存/i,
      split: /(?:tile|tiling|blocks?|split|partition|divid)\w*.{0,140}(?:\bQ\b|\bK\b|keys|queries|values|attention)|(?:queries|keys|attention|\bQ\b|\bK\b).{0,110}(?:tile|tiling|blocks?)|(?:分块|切块).{0,25}注意力/i,
      reduce: /(?:online|incremental|partial|rescal|update|normaliz|statistics|block|tiling)\w*.{0,130}softmax|softmax.{0,140}(?:online|rescal|incremental|blocks?|statistic|normaliz|tiled)|在线.{0,8}归一化/i,
    },
    extra: {
      avoid: /(?:without|avoid|do(?:es)? not|never).{0,70}(?:materializ|stor|writ)\w*.{0,80}(?:attention|matrix|intermediate)|避免.{0,30}(?:物化|写回)/i,
      output: /(?:output|O ).{0,75}(?:update|rescal)|(?:rescal|updat)\w*.{0,60}(?:output|\bO\b)/i,
    },
  },
  partition: {
    topic: /(?:partition|shard|distribut)\w*.{0,75}(?:model states?|optimizer states?|gradients?|parameters?)|(?:model states?|optimizer states?|gradients?|parameters?).{0,75}(?:partition|shard)|(?:优化器状态|模型状态).{0,20}(?:分片|划分)/i,
    facts: {
      replicas: /(?:data[- ]parallel|replicat|redundanc)\w*.{0,135}(?:model|states?|memory|parameters?|optimizer)|(?:model|optimizer|states?).{0,105}(?:replicat|data parallel|redundan)|数据并行/i,
      state: /optimizer states?|momentum|优化器状态/i,
      owners: /(?:partition|shard|distribut)\w*.{0,140}(?:processes|devices?|GPUs?|workers|ranks|data parallel)|(?:GPUs?|devices?|processes|workers|ranks).{0,120}(?:partition|shard|subset|portion|slice)|分片.{0,28}(?:设备|进程)/i,
    },
    extra: {
      weights: /(?:partition|shard)\w* (?:of |the |model )*parameters?|parameters? (?:are |is )?(?:also )?(?:partition|shard)/i,
      gradients: /(?:partition|shard)\w* (?:of |the |model )*gradients?|gradients? (?:are |is )?(?:also )?(?:partition|shard)/i,
      gather: /all[- ]?gather|全收集/i,
    },
  },
  prefix: {
    topic: /(?:prefix|prompt|KV)[- ](?:cach|shar|reuse)|(?:cach|share|reus)\w*.{0,56}(?:prefix|prompt)|前缀(?:共享|复用|缓存)/i,
    facts: {
      tree: /(?:prefix|radix|compressed|token) tree|\btrie\b|前缀树|基数树/i,
      match: /(?:prefix|cache).{0,65}(?:match|lookup|search|hit)|(?:match|lookup|search|longest).{0,64}prefix|前缀匹配/i,
      reuse: /(?:reuse|share|cache)\w*.{0,85}(?:KV|key.value|computation|tokens?)|(?:KV|key.value|computation).{0,85}(?:reuse|share|cach)|复用.{0,20}缓存/i,
    },
    extra: {
      evict: /(?:leaf|leaves).{0,110}(?:evict|LRU)|(?:evict|LRU).{0,110}(?:leaf|leaves)/i,
    },
  },
};


const related = /\b(?:related work|bibliography|references|prior work|limitations?|benchmarks?|evaluation|experiments?|results|future work|appendix|ablation)\b|参考文献|相关工作|实验|评估|附录/i;
const contrast = /(?:\b(?:unlike|previous work|compared (?:with|to)|baselines?|does not|do not|never uses?|instead of using|we (?:exclude|avoid|omit|disable|replace))\b|不同于|对比|已有工作|未采用|不使用|不支持)/i;
const intent = /\b(?:we (?:introduce|design|develop|propose|present|implement|show|adopt|use|leverage|partition|shard|schedule|overlap|split)|our (?:method|approach|system|design|algorithm)|key (?:idea|insight)|this (?:paper|work))\b|本文|我们(?:提出|设计|使用)|核心思想/i;
const method = /design|approach|implementation|algorithm|overview|method|architecture|mechanism|设计|方法|实现|架构/i;

function sentences(passages) {
  const result = [];
  for (const p of passages) {
    if (related.test(p.section)) continue;
    const normalized = p.text.normalize('NFKC').replace(/[−‐‑–]/g,'-').replace(/\s+/g,' ');
    const abstract = /^(?:abstract|摘要)$/i.test(p.section);
    const lead = abstract || /introduction|引言/i.test(p.section) || (p.page && p.page<=2);
    for (const s of normalized.split(/(?<=[.!?])\s+|[。！？]/u)) {
      if (s.length<10 || s.length>900 || contrast.test(s) || /^\s*\[\d+\]/.test(s)) continue;
      const contribution = intent.test(s);
      if (/\b(?:previous|other|prior|existing) (?:work|systems|studies|approaches)\b/i.test(s) && !contribution) continue;
      const background = /background|preliminar|motivation|背景|预备知识/i.test(p.section);
      const cited = /\[\d+(?:[,\s]*\d+)*\]/.test(s);
      const score = 2 + (abstract?4:lead?2:method.test(p.section)?2:0) + (contribution?4:0)
        - (cited && !contribution ? 3 : 0) - (background && !contribution ? 1 : 0);
      result.push({id:p.id,s,score,primary:contribution || (lead && !cited && !background),cited});
    }
  }
  return result.sort((a,b)=>b.score-a.score);
}

// Return only passage references and matched predicates. Never send paper
// text to another service or treat the order of sentences as execution order.
export function interpret(passages, emphasis=[]) {
  const rows=sentences(passages);
  const ranked=[];
  for (const [operation,rule] of Object.entries(rules)) {
    const topics=rows.filter(r=>rule.topic.test(r.s));
    if (!topics.length) continue;
    const focus = new Set(topics.map(r=>r.id));
    const primary = topics.some(r=>r.primary);
    if (!primary && (focus.size<2 || !topics.some(t=>!t.cited))) continue;
    const facts={};
    let merit=0;
    for (const [name,rx] of Object.entries({topic:rule.topic,...rule.facts,...rule.extra})) {
      const hits = name==='topic' ? topics : rows.filter(r=>rx.test(r.s) && (!r.cited || r.primary || focus.has(r.id)));
      // Prefer direct descriptions that bind the action to the contribution.
      if(name!=='topic') hits.sort((a,b)=>Number(focus.has(b.id))-Number(focus.has(a.id)));
      const keys = new Set(hits.map(v=>v.id));
      if (!keys.size) continue;
      facts[name]=[...keys].slice(0,3);
      if (name in rule.facts) merit += (hits.some(r=>focus.has(r.id)) ? 3 : 0) + Math.min(keys.size,3);
    }
    if (Object.keys(rule.facts).some(k=>!facts[k])) continue;
    const ids=new Set(Object.values(facts).flat());
    if (ids.size<2 && !topics.some(t=>t.primary && t.s.length>=70)) continue;
    const priority = emphasis.filter(id=>focus.has(id)).length;
    const score = (primary?12:0) + Math.min(focus.size,10) + topics[0].score +
      Math.round(merit / Object.keys(rule.facts).length) + 10*Math.min(2,priority);
    const parameters={};
    if (operation==='pipeline') {
      // Resolve a single worked example within the same sentence. Ignore
      // hardware specifications, variable counts and mixed experiments.
      const units={two:2,three:3,four:4,five:5,six:6};
      const count=x=>units[x.toLowerCase()] || Number(x);
      for (const r of rows) {
        if (!/example|illustrat|consider|suppose|示例/i.test(r.s)) continue;
        const stages=/\b(two|three|four|five|[2-5]) (?:pipeline )?(?:stages|partitions)\b/i.exec(r.s);
        const batches=/\b(two|three|four|five|six|[2-6]) micro[- ]?batches\b/i.exec(r.s);
        if(stages && batches) {
          Object.assign(parameters,{stages:count(stages[1]),batches:count(batches[1])});
          facts.dimensions=[r.id];
          break;
        }
      }
    }
    ranked.push({operation,score,facts,primary,parameters});
  }
  return ranked.sort((a,b)=>b.score-a.score);
}
