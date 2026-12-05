import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { makeIndex, inspectQuestion, retrieve, passageScore, founderRecipe, studyRecipe, CurriculumResident } from '../../src/curriculum/study.ts';

const [mode, corpusDir, dataDir] = process.argv.slice(2);
if (!['validation','test'].includes(mode) || !dataDir) throw Error('Pass validation|test, frozen curriculum directory, and data directory.');
const json = async path => JSON.parse(await readFile(path,'utf8'));
const corpusText = await readFile(join(corpusDir,'corpus.json'),'utf8');
if(createHash('sha256').update(corpusText).digest('hex')!=='916448fff56522d5d68854dccea454bf02fd7576bb08603b038ce8ddfdba14cf')throw Error('Unexpected corpus');
const index=makeIndex(JSON.parse(corpusText));
const ids=Object.keys(index.data.records).sort();
const labels=(await readFile(join(corpusDir,'evaluation.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
const accepted=labels.filter((_,i)=>i%2===(mode==='validation'?0:1));
const wiki=await json(join(dataDir,'wiki-'+mode+'.json'));
const prompts=[...accepted.map(q=>({id:q.id,prompt:q.query,kind:'curriculum'})),...wiki.map(({id,prompt})=>({id,prompt,kind:'wiki'}))];
let randomState=411;
const random=()=>{randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;return randomState/4294967296};
const specialists=[new CurriculumResident('text-founder',studyRecipe)];
for(let i=1;i<8;i++) specialists.push(specialists[Math.floor((i-1)/2)].reproduce('text-child-'+i,random));
function elected(evidence){
  const votes=new Map();
  for(const reader of specialists) reader.read(evidence,4).forEach((id,rank)=>votes.set(id,(votes.get(id)??0)+1/(rank+1)));
  return [...votes].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,4).map(x=>x[0]);
}
const start=performance.now(), cpu=process.cpuUsage();
const result={}, perPrompt=[];
for(const {id,prompt,kind} of prompts){
  const clock=performance.now();
  const evidence=inspectQuestion(index,prompt);
  const entry={ids:retrieve(evidence,studyRecipe,4),team_ids:elected(evidence)};
  if(kind==='curriculum'){
    const lookup=new Map(evidence.map(row=>[row.id,row]));
    for(const [name,recipe] of Object.entries({fuzzy:founderRecipe,study:studyRecipe})){
      entry[name]=ids.map(i=>lookup.has(i)?passageScore(lookup.get(i),recipe):0);
    }
  }
  result[id]=entry;perPrompt.push(performance.now()-clock);
}
const percentile=(sorted,q)=>sorted[Math.floor((sorted.length-1)*q)];
perPrompt.sort((a,b)=>a-b);
const cpuTime=process.cpuUsage(cpu);
await writeFile(join(dataDir,'routes-'+mode+'.json'),JSON.stringify({alphabet:ids,residents:specialists.map(r=>({id:r.id,parents:r.parents,recipe:r.recipe})),prompts:result})+'\n');
await writeFile(join(dataDir,'retrieval-resources-'+mode+'.json'),JSON.stringify({count:perPrompt.length,wall_ms:performance.now()-start,
  cpu_ms:(cpuTime.user+cpuTime.system)/1000,p50_ms:percentile(perPrompt,.5),p90_ms:percentile(perPrompt,.9),peak_rss_kib:process.resourceUsage().maxRSS})+'\n');
console.log(mode,perPrompt.length,'visible prompts routed');
