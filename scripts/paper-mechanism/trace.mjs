// A small, reproducible execution witness, separate from the source facts.
// Counts, identities, timing slots and data values never stand for measurements.
const outputs={
  iteration: ['Iteration-level scheduling','An active set changes at an iteration boundary.'],
  pipeline: ['Pipeline parallelism','Successive microbatches occupy different stages at the same time.'],
  verify: ['Speculative decoding','One parallel verification determines which proposed tokens can be committed.'],
  route: ['Sparse expert routing','A router assigns one input to a subset of experts.'],
  tiles: ['Blockwise attention','Tiles move through fast memory while normalization and output state are updated.'],
  partition: ['Distributed model state','Partitioning gives each rank ownership of a distinct subset of state.'],
  prefix: ['Prefix reuse','A path lookup separates reusable state from new computation.'],
};

function simulate(operation,f,parameters) {
  switch (operation) {
    case 'iteration': {
      const active=['A','B'], waiting=['C'], finished=['A'];
      const continuing=active.filter(r=>!finished.includes(r));
      const next=[...continuing,...waiting.slice(0,active.length-continuing.length)];
      return {active,finished,waiting,next,splitAttention:Boolean(f.batch && f.separate)};
    }
    case 'pipeline': {
      const stages=parameters.stages ?? 3, inputs=[...'abcdef'].slice(0,parameters.batches ?? 4);
      const ticks=stages+inputs.length-1;
      const schedule=Array.from({length:stages},(_,i)=>
        Array.from({length:ticks},(_,t)=>inputs[t-i] ?? null));
      const backward=f.flush && !f.alternate && f.backward;
      // In a flushed schedule the reverse sweep only starts after the
      // last forward microbatch. Use a single sweep for interleaved runs.
      if (backward) for(const [i,row] of schedule.entries()) {
        for(let t=0;t<ticks;t++) row.push(inputs[t-(stages-1-i)] ?? null);
      }
      return {inputs,schedule,phase:backward?'forward-backward':'forward',ticks};
    }
    case 'verify': {
      const proposed=['a','b','c','d'];
      // One possible outcome of verification. A rejected token invalidates
      // the whole dependent suffix even if later proposals might match.
      const firstRejected=2, accepted=proposed.slice(0,firstRejected);
      return {proposed,accepted,discarded:proposed.slice(firstRejected),committed:[...accepted,'x']};
    }
    case 'route': {
      const scores=[0.56,0.04,0.31,0.09];
      const k=f.one && !f.two ? 1 : 2;
      const selected=scores.map((_,i)=>i).sort((i,j)=>scores[j]-scores[i]).slice(0,k);
      return {k,scores,selected,shared:Boolean(f.shared),unit:f.token?'Token':'Input'};
    }
    case 'tiles': {
      const tiles=4,row=1,col=2;
      return {tiles,row,col,prior:Array.from({length:col},(_,j)=>j),
        consumed:Array.from({length:col+1},(_,j)=>j)};
    }
    case 'partition': {
      const ranks=4;
      const states=['Optimizer state',...(f.gradients?['Gradients']:[]),...(f.weights?['Parameters']:[])];
      return {states,ranks,owners:Array.from({length:ranks},(_,i)=>i)};
    }
    case 'prefix': {
      const paths=[['a','b','c','d'],['a','b','e','f']];
      const request=['a','b','c','g','h'];
      let length=0;
      for(const path of paths) {
        let i=0;
        while (i<path.length && path[i]===request[i]) i++;
        length=Math.max(length,i);
      }
      return {paths,request,reused:request.slice(0,length),suffix:request.slice(length)};
    }
  }
}

export function explain({operation,facts,parameters={}}) {
  const [title,description]=outputs[operation];
  return {operation,title,description,facts,illustration:simulate(operation,facts,parameters)};
}
