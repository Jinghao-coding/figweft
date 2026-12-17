// A portable side-by-side lab notebook. All diagram thumbnails come from
// the run being reported, using the same SVG that was rasterized for review.
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { cases } from './papers.mjs';

const [out,figs] = process.argv.slice(2);
const get = async name => JSON.parse(await readFile(path.join(out,name),'utf8'));
const {details,plans,controlled,prior,source} = await get('results.json');
const cards = await get('card-key.json');
const followup = JSON.parse(await readFile(new URL('observations/followup.json',import.meta.url),'utf8'));
const cost = ((plans.j.canvasArea / plans.m.canvasArea - 1)*100).toFixed(1);
const insights = {
  ray:'常规图省掉了转交全局调度器的分支，也没有写清本地队列阈值。显式标注的图给出了阈值两侧的去向。',
  memcache:'两张图都能读出未命中后的去向。只有显式标注的图回答了命中后使用什么。',
  vllm:'两张图都用具体样本和物理块编号，原题问的是新块和原块。用图中的实例名再问，读者能说出复制前与直接写入时的引用计数。',
  switch:'原题把专家选择和专家计算合在一起。两张图都把路由选择与容量判定拆开。直接问执行计算的条件时，两张图均能读出。'
};
const casesById = Object.fromEntries(cases.map(c=>[c.id,c]));
const e = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const labels = {mapreduce:'MapReduce',gfs:'GFS',ray:'Ray',distserve:'DistServe',orca:'Orca',memcache:'Memcache',raft:'Raft',vllm:'vLLM',clockwork:'Clockwork',switch:'Switch'};
const groups = {condition:'触发条件',phase:'执行阶段',payload:'传递内容'};
const image = async (dir,id,alt) => {
  if (!id) return '<p class="empty">规则没有提取出连线，未生成图。</p>';
  const data = await readFile(path.join(dir,id+'.svg'));
  return '<img alt="'+e(alt)+'" src="data:image/svg+xml;base64,'+data.toString('base64')+'">';
};
const intro = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>FigWeft · 读图能否判断系统行为</title><style>
*{box-sizing:border-box}body{margin:0;background:#f3f6f9;color:#162f49;font:15px/1.62 system-ui,"PingFang SC",sans-serif}
main{max-width:1320px;margin:auto;padding:32px}a{color:#12606c;text-underline-offset:3px}small,.sub{color:#516779}
h1{font-size:clamp(24px,3.3vw,38px);line-height:1.2;margin:10px 0}h2,h3,p{margin:8px 0}h3{font-size:16px}
.kicker{font-size:12px;letter-spacing:2px;font-weight:750;color:#006e63}.compare,.stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
section,article,.results{padding:20px;background:white;border:1px solid #dbe4ed;border-radius:12px}
.stats{margin:22px 0}.stats article{border-top:4px solid #396899}.stats article+article{border-color:#068374}
strong{color:#17477b}.num{font-size:26px;font-weight:750;line-height:1.2;margin-right:8px}
.tabs{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:16px}
button{border:1px solid #c7d5e1;background:white;border-radius:7px;font:inherit;font-weight:560;color:inherit;padding:6px 13px;cursor:pointer}
button[aria-pressed="true"]{background:#14395e;color:white;border-color:#14395e}
button:hover{border-color:#1c687b}section[hidden]{display:none}section article{border-radius:8px;padding:15px}
.caption{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap}
.photo{height:clamp(215px,24vw,330px);display:grid;place-items:center}img{max-height:100%;width:100%;height:100%;object-fit:contain;min-height:0}
.photo img{cursor:zoom-in}.good,.bad{font-weight:650}.good{color:#047563}.bad{color:#a24719}
.scores{margin:10px 0;font-size:14px}.scores div{border-top:1px solid #e1e8ef;padding:7px 0}.scores small{display:block}
details{margin-top:14px}summary{font-weight:620;cursor:pointer}details .compare{margin-top:12px}
.results{margin-top:20px}table{width:100%;border-collapse:collapse}td,th{padding:9px;text-align:right;border-bottom:1px solid #dce4e9}
td:first-child,th:first-child{text-align:left}.scroll{overflow:auto}table{min-width:550px}dialog{width:94vw;border:none;padding:20px;border-radius:10px}
dialog img{display:block;max-height:80vh}dialog::backdrop{background:#082440a8}
@media(max-width:800px){main{padding:13px}.stats,.compare{grid-template-columns:1fr}section,article,.results{padding:13px}.photo{height:auto;min-height:90px}.photo img{max-height:55vh}button{padding:5px 10px}}
</style><main><div class="kicker">FIGWEFT　/　预实验 01　·　2026.12.13</div>
<h1>从一张架构图，能否判断系统如何执行？</h1>
<p class="sub">同一组论文页，两种绘图提示。每篇挑两条关键关系，模型读者只能看图。正反两种选项顺序下都答对，才记为稳定读出。</p>
<div class="stats">${['m','j'].map((arm,i)=>{
  const a=plans[arm];
  return `<article><h3>${i?'显式标注条件和传递内容':'常规提示，连线标签自由填写'}</h3><span class="num">${a.robustPapers} / 10</span>张图两题均稳定答对
    <p class="sub">${a.robustFacts} / 20 条关系稳定读出　·　${a.edges} 条边　·　标签共 ${a.labelCharacters} 字符</p></article>`;
}).join('')}</div>
<p class="sub">两篇新增通过的论文为 Ray 和 Memcache。显式标注组的 SVG 总画布面积增加 ${cost}%，两组均无布局警告。点击图形可放大。</p>
<nav class="tabs" aria-label="选择论文">${Object.keys(labels).map(id=>`<button data-id="${id}">${labels[id]}</button>`).join('')}</nav>`;
const sections = [];
for (const id of Object.keys(labels)) {
  const c = casesById[id];
  const pair = [];
  for (const [i,arm] of ['m','j'].entries()) {
    const r=details.find(r=>r.id===id && r.arm===arm);
    const extra = followup.questions[id]?.map((q,index)=>`<div>${e(q)}<small>补测回答　${e(followup.answers[r.card][index])}</small></div>`).join('');
    const scores=r.scores.map(q=>`<div>
      <span class="${q.robust?'good':'bad'}">${q.robust?'两次均答对':q.correct==='unreadable'&&q.repeat==='unreadable'?'两次均未判定':'未稳定答对'}</span>　${e(q.source)} → ${e(q.target)}
      <small>参考答案　${e(q.expected)}</small></div>`).join('');
    pair.push(`<article><div class="caption"><b>${i?'显式标注':'常规提示'}</b><small>${r.edges} 条边 · ${r.chars} 字符</small></div>
      <div class="photo">${await image(figs,r.card,c.id + ' 原文生成图')}</div><div class="scores">${scores}${extra ? '<b>事后补测，单独计列</b>'+extra : ''}</div></article>`);
  }
  const twins=[];
  for(const variant of ['base','flip']){
    const r=cards.find(r=>r.id===id&&r.variant===variant&&r.arm==='bound');
    twins.push(`<article><b class="${variant==='base'?'good':'bad'}">${variant==='base'?'与论文机制一致':'人为交换的反例，不能作为论文图使用'}</b>
      <div class="photo">${await image(path.join(out,'cards'),r.card,variant==='base'?'对照图':'反事实错误示例')}</div></article>`);
  }
  sections.push(`<section id="${id}" hidden><div class="caption"><h2>${labels[id]}　<small>${groups[c.type]}</small></h2>
    <a href="${e(c.url)}#page=${c.pages[0]}" target="_blank" rel="noreferrer">${c.venue} · PDF 第 ${c.pages.join('–')} 页 ↗</a></div>
    <p class="sub">${e(c.note)}</p><div class="compare">${pair.join('')}</div>
    ${insights[id]?`<p><strong>读图观察　</strong>${insights[id]}</p>`:''}
    <details><summary>对调${groups[c.type]}后，图里有什么变化？</summary>
    <p>下面两图来自人工整理的两条陈述。右图故意保留端点并交换${groups[c.type]}，用于检验读者会不会受常识影响。</p>
    <div class="compare">${twins.join('')}</div></details></section>`);
}
const footer=`<div class="results"><h2>控制实验　<small>同样的箭头可以表达相反的机制</small></h2>
<p>每篇构造一对只交换条件、阶段或载荷的描述，再各改写一次，共 20 对。一对中的两张图都符合各自的描述才算通过。表中各项以对为单位，拓扑与语义两列存在包含关系。</p>
<div class="scroll"><table><thead><tr><th>提取方法</th><th>端点正确</th><th>全部绑定正确</th><th>输出相同且非空</th><th>两份均无图</th></tr></thead><tbody>
${['local','clauses','bound'].map((arm,i)=>{
  const r=controlled[arm].overall;
  return `<tr><td>${['原始本地规则','识别分句，删除条件','识别分句，保留条件'][i]}</td><td>${r.topology} / 20</td><td>${r.complete} / 20</td><td>${r.identicalNonempty}</td><td>${r.bothEmpty}</td></tr>`;
}).join('')}</tbody></table></div>
<h3>如何解释这些结果</h3>
<p>十篇论文按机制选取，每种提示各生成一次，使用同一模型的独立上下文读图。第二题和选项倒序复测在初测后增加。没有人工盲评或跨模型复现。每张图的两题只覆盖选定机制。</p>
<p>只看系统名、端点和选项的模型答对 ${prior.noText.correct}/10，有原文时也是 ${prior.withText.correct}/10。vLLM 和 Switch 的补测沿用了原图，换用了图上的名称、开放题和另一位模型读者，无法单独归因于名称变化。受控规则针对固定句式开发，分数仅检验这些句式。</p>
<p>另测本地规则直接读完整 PDF，${source.full.nonempty}/10 篇至少提取到一条边。目标端点按字面命中 ${source.full.literalPairs}/20，别名和不同抽象层次均会漏计。上方对照使用指定页面和 Agent 提炼的关系。显式标注还包含交换条件后的自检，当前结果无法分离各项改动的效果。</p>
</div>
<dialog><form method="dialog"><button>关闭大图</button></form><img alt="图形放大"></dialog></main>
<script>
const buttons=document.querySelectorAll('[data-id]'), sections=document.querySelectorAll('section');
function select(){const id=Array.from(buttons).find(b=>b.dataset.id===location.hash.slice(1))?.dataset.id||'ray';
buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.id===id)));sections.forEach(s=>s.hidden=s.id!==id)}
buttons.forEach(b=>b.onclick=()=>{history.replaceState(null,'','#'+b.dataset.id);select()});select();
const dlg=document.querySelector('dialog');document.querySelectorAll('.photo img').forEach(node=>node.onclick=()=>{dlg.querySelector('img').src=node.src;dlg.showModal()});
</script></html>`;
await writeFile(path.join(out,'report.html'),intro+sections.join('')+footer,{flag:'wx'});
