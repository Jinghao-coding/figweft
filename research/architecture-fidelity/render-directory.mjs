// Batch local inference or replay saved model designs. Never mix the two silently.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [input,output,designs] = process.argv.slice(2);
if (!input || !output) throw new Error('Supply an input directory and a fresh output directory.');
const cli = fileURLToPath(new URL('../../scripts/figweft.mjs',import.meta.url));
const files = (await readdir(input,{withFileTypes:true})).filter(f=>f.isFile() && /\.pdf$/i.test(f.name)).map(f=>f.name).sort();
if (!files.length) throw new Error('No PDF files found.');
await mkdir(output);
const rows = [];
for (const file of files) {
  const pdf = path.resolve(input,file);
  const prefix = path.resolve(output,path.parse(file).name);
  const sha256 = createHash('sha256').update(await readFile(pdf)).digest('hex');
  let first;
  try {
    for (const ext of ['svg','drawio','pptx']) {
      const command = [cli,'paper','architecture',pdf,'--output',prefix+'.'+ext,'--isolated','auto-'+process.pid];
      if (designs) command.push('--design',path.resolve(designs,path.parse(file).name+'.json'));
      const {result} = JSON.parse(execFileSync(process.execPath,command,{encoding:'utf8',stdio:['ignore','pipe','pipe']}));
      if (ext==='drawio') assert.equal(result.validation.valid,true);
      if (!first) {
        first = result;
        const {output_path,bytes,...record} = first;
        await writeFile(prefix+'.audit.json',JSON.stringify({file,sha256,...record},null,2)+'\n',{flag:'wx'});
      }
      assert.deepEqual(result.design,first.design);
      assert.deepEqual(result.graph,first.graph);
      assert.deepEqual(result.mechanism,first.mechanism);
      assert.deepEqual(result.evidence,first.evidence);
      assert.deepEqual(result.structure,first.structure);
      assert.deepEqual(result.layout,first.layout);
    }
    const best = first.layout.candidates[0].metrics;
    const details = first.design ?
      {mode:first.mode,regions:first.structure.regions.length,...best} : first.mechanism ?
      {operation:first.mechanism.operation,regions:first.structure.regions.length,text_issues:best.text_issues} :
      {layers:first.structure?.layers.length ?? 0,nodes:first.graph.nodes.length,edges:first.graph.edges.length,
        overlaps:best.overlaps,crossings:best.crossings,shared:best.shared_segments};
    rows.push({file,view:first.view,...details,layout:first.layout.selected,...first.semantics.summary});
  } catch (error) {
    rows.push({file,error:String(error.stderr || error.message).slice(0,600)});
    process.exitCode = 1;
  }
  console.log(JSON.stringify(rows.at(-1)));
}
await writeFile(path.join(output,'results.json'),JSON.stringify(rows,null,2)+'\n',{flag:'wx'});
