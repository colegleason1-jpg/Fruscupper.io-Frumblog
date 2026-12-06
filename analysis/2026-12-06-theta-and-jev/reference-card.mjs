// Compare public choice traces to the ordinary THETA conversation interface.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [product,handoff,trialsFile,destination] = process.argv.slice(2);
const raw=await readFile(trialsFile);
const digest=createHash('sha256').update(raw).digest('hex');
if(digest!=='e60dadf8411d5d7a5e245256138ef281140f000f66a4dd7c7dfe4957c7b38045')throw Error('Unexpected public trace revision');
const moduleAt=path=>import(pathToFileURL(resolve(product,path)).href);
const {runWorkbenchTurn}=await moduleAt('src/curriculum/workbenchTurn.ts');
const {makeIndex}=await moduleAt('src/curriculum/study.ts');
const {TAXONOMY_PRESETS}=await moduleAt('src/theta0/taxonomy.ts');
const {posts}=JSON.parse(await readFile(join(handoff,'curriculum/predictability-v1/dispatches.json'),'utf8'));
const index=makeIndex(JSON.parse(await readFile(join(handoff,'curriculum/v1.1/corpus.json'),'utf8')));
const cases=JSON.parse(raw).trials.filter(t=>t.experiment==='relational_order');
const totals={},rows=[];
function count(placement,arm,correct,decision) {
 const key=placement+'/'+arm,s=totals[key]??={trials:0,choices:0,correct:0};
 s.trials++;s.choices+=Number(!!decision);s.correct+=Number(correct);
}
for(const t of cases) {
 const spec=t.payload.questions.decision;
 const jev=t.response.answers.decision.choice;
 const row={index:t.index,task:t.task,placement:t.placement,expected:t.expected,jev};
 count(t.placement,'archived Jev 1.13',jev===t.expected,jev);
 const prompts={
  prose:[t.payload.state,spec.instructions,...Object.entries(spec.criteria).map(([label,definition])=>label+' — '+definition),'Answer with the selected option key.'].join('\n'),
  json:JSON.stringify({state:t.payload.state,questions:t.payload.questions}),
 };
 for(const [format,prompt] of Object.entries(prompts)) {
  const turn=await runWorkbenchTurn(prompt,posts,TAXONOMY_PRESETS['frumscupper-ai'],[],undefined,async()=>index);
  const text=turn.response.reply.trim();
  // Require an explicit choice. An echoed input containing every label has not chosen an answer.
  const choice=/^(?:(?:I (?:choose|select)|(?:the )?(?:selected|correct) (?:choice|option)(?: (?:is|would be))?|(?:choice|answer))\s*[:=]?\s*)?["'“\x60*]*(alpha|beta|gamma)\b/i.exec(text)?.[1]?.toLowerCase();
  const answer=turn.response.intent==='clarify'?undefined:choice;
  row[format]={intent:turn.response.intent,choice:answer??null};
  count(t.placement,'THETA '+format,answer===t.expected,answer);
 }
 rows.push(row);
}
const output={source:'https://archerhume.com/research/jev/followup-trials.json',source_sha256:digest,theta_product:'c95ce34907c9f3a97e9465d198aff0465c94fb0e',families:2,repeats:2,totals,rows};
await writeFile(destination,JSON.stringify(output,null,2)+'\n');console.log(JSON.stringify(totals));
