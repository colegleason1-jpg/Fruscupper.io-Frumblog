import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { CurriculumResident, founderRecipe, inspectQuestion, makeIndex, studyRecipe } from '../src/curriculum/study.ts';
import { answerCurriculum } from '../src/curriculum/answers.ts';
import { curriculumRequest } from '../src/curriculum/requests.ts';
import { runTheta0Turn } from '../src/theta0/engine.ts';
import { TAXONOMY_PRESETS } from '../src/theta0/taxonomy.ts';
import { curriculumRevision, curriculumUrl, evaluationUrl } from '../src/curriculum/version.ts';

const folder = process.argv[2];
async function input(name, url) {
  if (folder) return readFile(resolve(folder,name),'utf8');
  const response=await fetch(url,{signal:AbortSignal.timeout(45000)});
  if(!response.ok) throw Error('HTTP '+response.status+' for '+name);
  return response.text();
}
const [contents,questions] = await Promise.all([input('corpus.json',curriculumUrl),input('evaluation.jsonl',evaluationUrl)]);
const sha = s=>createHash('sha256').update(s).digest('hex');
const index = makeIndex(JSON.parse(contents));
const probes=questions.trim().split('\n').map(s=>JSON.parse(s));
const evidence=new Map(probes.map(p=>[p.id,inspectQuestion(index,p.query)]));
const calibration=probes.filter((_,i)=>i%2===0);
const holdout=probes.filter((_,i)=>i%2===1);
const sizes=[8,40,100],seeds=[11,41,89],budget=400,limit=4;
const taxonomy=TAXONOMY_PRESETS['frumscupper-ai'];
const profile=r=>[r.terminology,r.connections,r.examples].join('/');
function rng(seed){
  let state=seed>>>0;
  return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
}
const calibrationCache=new Map();
function evaluate(resident,items,details=false){
  let top1=0,top4=0,mrr=0;
  const rows=[];
  for(const p of items){
    const ids=resident.read(evidence.get(p.id),limit);
    const rank=ids.findIndex(id=>p.relevant_ids.includes(id))+1;
    if(rank){top4++;mrr+=1/rank;if(rank===1)top1++;}
    if(details) rows.push({id:p.id,returned:ids,accepted:p.relevant_ids,rank});
  }
  return {questions:items.length,top1,top4,mean_reciprocal_rank:Number((mrr/items.length).toFixed(6)),...(details?{rows}:{})};
}
function fitness(resident){
  const k=profile(resident.recipe);
  if(!calibrationCache.has(k)) calibrationCache.set(k,evaluate(resident,calibration));
  return calibrationCache.get(k);
}
function order(a,b){
  const left=fitness(a),right=fitness(b);
  return right.mean_reciprocal_rank-left.mean_reciprocal_rank || right.top1-left.top1 || right.top4-left.top4 || a.id.localeCompare(b.id);
}
const choose=(pool,random)=>pool[Math.floor(random()*pool.length)];
const settings=[[0,.5,1,1.5,2,3],[0,.15,.3,.6,1,2],[0,.25,.5,1,1.5,2]];
function readTrace(person,probe){
  const ranked=person.read(evidence.get(probe.id),limit);
  const first=answerCurriculum(index,{operation:'summary',query:probe.query},taxonomy.name,person.recipe);
  const more=runTheta0Turn('Continue',index.posts,taxonomy,first);
  if (!more.response.sources?.[0] || more.response.sources[0].id!==first.response.sources[0].id) throw Error('Continuation lost its cited record');
  return {id:person.id,parents:person.parents,generation:person.generation,recipe:person.recipe,returned:ranked,summary:first.response.reply,continued:more.response.reply,cited:more.response.sources?.[0]?.id};
}
let lineageTrace;
function run(size,seed){
  const random=rng(seed), founder=new CurriculumResident('ancestor',founderRecipe);
  let population=Array.from({length:size},(_,i)=>i===0?founder:founder.reproduce('g0-'+i,random));
  const seen=new Set(), byGeneration=[], generations=budget/size;
  let descendants=size-1,paired=0,ever=founder,traceFallback;
  const illustrative=calibration.find(q=>q.id==='Q43');
  for(let g=0;g<generations;g++){
    for(const r of population)seen.add(profile(r.recipe));
    population.sort(order);
    if(order(population[0],ever)<0)ever=population[0];
    byGeneration.push({round:g+1,distinct:new Set(population.map(r=>profile(r.recipe))).size,leader:population[0].id,calibration:fitness(population[0]).mean_reciprocal_rank});
    if(g+1===generations)break;
    const survivors=population.slice(0,Math.max(2,Math.ceil(size/4)));
    const next=[];
    for(let i=0;i<size;i++){
      const p=choose(survivors,random);
      const alternatives=survivors.filter(q=>q!==p);
      const partner=i%2===1?choose(alternatives,random):undefined;
      const child=p.reproduce('g'+(g+1)+'-'+i,random,partner);
      if(!lineageTrace && size===100 && seed===11){
        traceFallback??=[p,child];
        if(p.read(evidence.get(illustrative.id))[0]!==child.read(evidence.get(illustrative.id))[0]){
          lineageTrace={size,seed,probe:illustrative.id,query:illustrative.query,parent:readTrace(p,illustrative),child:readTrace(child,illustrative)};
        }
      }
      next.push(child);descendants++;if(partner)paired++;
    }
    population=next;
  }
  if(!lineageTrace&&size===100&&seed===11&&traceFallback){
    const [p,c]=traceFallback;lineageTrace={size,seed,probe:illustrative.id,query:illustrative.query,parent:readTrace(p,illustrative),child:readTrace(c,illustrative)};
  }
  const without=new CurriculumResident('no-edges',{...ever.recipe,connections:0});
  return {size,seed,candidate_evaluations:budget,rounds:generations,descendants,two_parent_descendants:paired,distinct_recipes:seen.size,
    champion:{id:ever.id,parents:ever.parents,generation:ever.generation,recipe:ever.recipe},calibration:fitness(ever),held_out:evaluate(ever,holdout),
    frozen_recipe_without_edges:evaluate(without,holdout),by_generation:byGeneration};
}
function randomControl(seed){
  const random=rng(seed);
  const candidates=Array.from({length:budget},(_,i)=>new CurriculumResident('random-'+i,{terminology:choose(settings[0],random),connections:choose(settings[1],random),examples:choose(settings[2],random)}));
  const best=candidates.sort(order)[0];
  return {seed,candidate_evaluations:budget,distinct_recipes:new Set(candidates.map(a=>profile(a.recipe))).size,recipe:best.recipe,calibration:fitness(best),held_out:evaluate(best,holdout)};
}
const runs=sizes.flatMap(size=>seeds.map(seed=>run(size,seed)));
const controls=seeds.map(randomControl);
const toolChecks=[];
for (const row of Object.values(index.data.records).filter(r=>r.type==='inquiry')){
  const turns=[];
  let previous;
  for (const query of ['Summarize '+row.id,'Explain that','What changed?','Show connections','Where does it break?','Show sources']){
    const req=curriculumRequest(query,previous);
    if(!req) throw Error('Unrouted '+query);
    const turn=answerCurriculum(index,req,'Foundational curriculum');
    const value=req.operation==='revision'?row.revised_judgment:req.operation==='limits'?row.boundary:req.operation==='sources'?index.data.sources[row.source_ids[0]].url:req.operation==='connections'?row.case_bridges.at(-1).rationale:req.operation==='explanation'?row.case_bridges[0].rationale:row.reasoning.split(/(?<=[.!?])\s+/)[0];
    const passed=turn.response.reply.includes(value)&&turn.response.sources[0].id.endsWith(row.id.toLowerCase());
    if(!passed)throw Error('Source binding failed for '+query+' in '+row.id);
    turns.push({operation:req.operation,passed});
    previous=turn;
  }
  toolChecks.push({case:row.id,turns});
}
const freshPair=answerCurriculum(index,curriculumRequest('Connect MUS11 and AST14'),'Foundational curriculum');
const unknown=answerCurriculum(index,curriculumRequest('Explain X99'),'Foundational curriculum');
if(unknown.response.intent!=='clarify'||freshPair.response.sources.length<2)throw Error('Path or abstention failure');
const applications=[
  ['MUS01','bpm=120','0.5 seconds','bpm=80','0.75 seconds'],
  ['GYM11','mass_kg=50 reaction_n=540','1 m/s²','reaction_n=440','-1 m/s²'],
  ['NUM10','base=0.05 sensitivity=0.8 false_positive=0.1','29.62963%','base=0.1','47.05882%'],
  ['PLN12','angle_deg=32','64°','angle_deg=-20','-40°'],
  ['SOL12','faces=20 boundary_edges=0','30 edges','faces=19 boundary_edges=3','30 edges'],
  ['AST12','rest_nm=600 observed_nm=600.12','60 km/s','observed_nm=599.94','-30 km/s'],
  ['HAR11','rate_hz=8000 samples=4000','2 Hz','samples=8000','1 Hz'],
  ['LAN11','final_sound=sibilant','extra syllable','final_sound=voiceless_nonsibilant','predict /s/'],
  ['DIA12','hours=10 weight_a=3 weight_b=2','6 and 4 hours','weight_a=2','5 and 5 hours']
];
const applied=applications.map(([id,inputs,expected,changed,secondExpected])=>{
  const first=answerCurriculum(index,curriculumRequest('Apply '+id+' '+inputs),taxonomy.name);
  const second=answerCurriculum(index,curriculumRequest('Now '+changed,first),taxonomy.name);
  if(!first.response.reply.includes(expected)||!second.response.reply.includes(secondExpected))throw Error('Application or revision failed for '+id);
  if(![first,second].every(t=>t.response.sources[0]?.id==='curriculum-'+id.toLowerCase()))throw Error('Application lost citation for '+id);
  return {id,inputs,changed,first:first.response.reply,second:second.response.reply};
});
const receipt={edition:index.data.version,curriculum_revision:curriculumRevision,corpus_sha256:sha(contents),evaluation_sha256:sha(questions),
  protocol:{sizes,seeds,candidate_evaluations_per_arm:budget,scoring:'Calibration mean reciprocal rank; top-one and top-four break ties; record IDs break remaining ties. Global champion retained for reporting.',calibration_ids:calibration.map(p=>p.id),held_out_ids:holdout.map(p=>p.id),passages_per_question:limit,scope:'In-process residents inherit and recombine retrieval recipes. Open, author-written questions. Shared computation of query features and cached calibration scores. No model training or independent test authors.'},
  controls:{fuzzy_founder:evaluate(new CurriculumResident('fuzzy',founderRecipe),holdout,true),fixed_study:evaluate(new CurriculumResident('study',studyRecipe),holdout,true),independent_random_search:controls},
  runs,lineage_trace:lineageTrace,
  tools:{cases:toolChecks.length,turns:toolChecks.reduce((n,c)=>n+c.turns.length,0),purpose:'Source binding and conversation routing, including the authored changed evidence; these checks do not grade original reasoning.',checks:toolChecks,applied_rules:applied,applied_turns:applied.length*2,
    unlisted_record_abstention:unknown.response.reply,new_path:{query:'Connect MUS11 and AST14',response:freshPair.response.reply,ids:freshPair.response.sources.map(p=>p.id)}}};
process.stdout.write(JSON.stringify(receipt,null,2)+'\n');
