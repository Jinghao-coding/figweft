import {interpret} from './evidence.mjs';
import {explain} from './trace.mjs';
import {diagnostics} from './figure.mjs';
import {iteration,pipeline,verify} from './execution.mjs';
import {route,tiles,partition,prefix} from './dataflow.mjs';
import {history,observations} from './observations.mjs';
import {applyTheme,writeScene} from '../paper-layer-render.mjs';

const draw={iteration,pipeline,verify,route,tiles,partition,prefix};

function candidate(plan,scene,direction,score,aspectRatio) {
  const {width,height}=scene;
  const {metrics,warnings}=diagnostics(scene);
  const id='mechanism-'+plan.operation+'-'+direction.toLowerCase();
  const aspect_error=Math.abs(Math.log((width/height)/aspectRatio));
  return {plan,scene,warnings,info:{id,direction,width,height,metrics:{...metrics,aspect_error},score}};
}

export async function planMechanism({source,passages,warnings,output,args,api}) {
  const manual=args.observations!==undefined;
  const aspectRatio=args.aspect_ratio ?? 16/9;
  const candidates=[];
  if(manual) {
    const plan=observations(args.observations,passages);
    for(const dir of args.direction?[args.direction]:['LR','TB'])
      candidates.push(candidate(plan,history(plan,dir),dir,0,aspectRatio));
  } else {
    const focus=args.focus_evidence ?? [];
    const valid=new Set(passages.map(p=>p.id));
    if(!Array.isArray(focus) || focus.some(id=>!valid.has(id))) throw new Error('Use existing passage IDs in focus_evidence.');
    for(const match of interpret(passages,[...new Set(focus)])) {
      if(!match.primary && match.score<18 && !focus.some(id=>match.facts.topic.includes(id))) continue;
      if(focus.length && !focus.some(id=>Object.values(match.facts).flat().includes(id))) continue;
      const plan=explain(match);
      const direction=match.operation==='verify'?'TB':'LR';
      if (args.direction && direction!==args.direction) continue;
      candidates.push(candidate(plan,draw[plan.operation](plan),direction,match.score,aspectRatio));
    }
  }
  if(!candidates.length) {
    if(args.view==='mechanism' || args.focus_evidence || args.layout_id?.startsWith?.('mechanism-'))
      throw new Error('Insufficient evidence for this mechanism or direction. Read paper_extract and supply cited observations, or use view auto without constraints.');
    return;
  }
  candidates.sort(({info:a},{info:b})=>b.score-a.score || a.metrics.text_issues-b.metrics.text_issues ||
    a.metrics.aspect_error-b.metrics.aspect_error);
  const pick=args.layout_id===undefined ? candidates[0] : candidates.find(c=>c.info.id===args.layout_id);
  if(!pick) throw new Error('Unknown layout_id. Available candidates: '+candidates.map(c=>c.info.id).join(', '));
  const {plan,scene,info}=pick;
  const claims=Object.entries(plan.facts).map(([claim,evidence])=>({claim,evidence,status:'review'}));
  const cited=new Set(claims.flatMap(c=>c.evidence));
  const evidence=passages.filter(p=>cited.has(p.id)).map(({text,...rest})=>rest);
  const notice='Review the inferred mechanism against its cited passages. Example identities, sizes and timings are schematic.';
  if(args.semantic_check==='strict') throw new Error('Strict semantic check stopped before writing. '+notice);
  const theme=args.theme??'auto';
  const file=output?await writeScene(output,applyTheme(scene,theme),api):{};
  const regions=scene.groups.map(({id,label,evidence})=>({id,label,evidence}));
  return {...source,...file,mode:manual?'provided_observations':'automatic',view:'mechanism',direction:info.direction,
    ...(output && {theme}),mechanism:plan,structure:{heading:plan.title,regions},evidence,
    semantics:{claims,summary:{supported:0,review:claims.length,conflict:0}},
    layout:{selected:info.id,recommended:candidates[0].info.id,aspect_ratio:aspectRatio,candidates:candidates.map(c=>c.info)},
    warnings:[...warnings,notice,...pick.warnings]};
}
