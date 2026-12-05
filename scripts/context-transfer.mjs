// Score the actual previous and current workbench replies on the same ordered conversations.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const [mode, product, handoff, output] = process.argv.slice(2);
if (!['previous','current'].includes(mode) || !output) throw Error('Use previous|current, product checkout, handoff checkout and output directory.');
const load = path => import(pathToFileURL(resolve(product,'src',path)).href);
const { runTheta0Turn } = await load('theta0/engine.ts');
const { curriculumRequest } = await load('curriculum/requests.ts');
const { answerCurriculum } = await load('curriculum/answers.ts');
const { makeIndex } = await load('curriculum/study.ts');
const { TAXONOMY_PRESETS } = await load('theta0/taxonomy.ts');
const { trainTheta0PINN, DEFAULT_FRUMSCUPPER_TELEMETRY:telemetry } = await load('theta0/pinn.ts');
const { calibrateEmpiricalTelemetry } = await load('theta0/calibration.ts');
const { runAllCascadedMonteCarloOptions } = await load('theta0/montecarlo.ts');
const { solveExactMILP } = await load('theta0/solvers.ts');
const { compareBudgetCut } = await load('theta0/scenarioDialogue.ts');
const current = mode==='current' ? (await load('curriculum/workbenchTurn.ts')).runWorkbenchTurn : undefined;
const raw = await readFile(join(handoff,'curriculum/v1.1/corpus.json'));
const corpus=JSON.parse(raw), index=makeIndex(corpus);
const { posts }=JSON.parse(await readFile(join(handoff,'curriculum/predictability-v1/dispatches.json'),'utf8'));
const cases=Object.values(corpus.records).filter(r=>r.type==='inquiry');
const taxonomy=TAXONOMY_PRESETS['frumscupper-ai'], calibration=calibrateEmpiricalTelemetry();
const responseKind='allocation-concave', budget=240000, model=trainTheta0PINN({epochs:280},telemetry);
const options=runAllCascadedMonteCarloOptions({taxonomy,calibration,telemetry,iterations:1000,seed:42016,
  solverScenario:{budget,summary:solveExactMILP({taxonomy,responseKind,budget})}});
const scenario={budget,options,model,orientation:telemetry.orientation,solver:{taxonomy,responseKind,calibration,telemetry}};
const rules=[
 ['MUS01','bpm=120','0.5 seconds','bpm=80','0.75 seconds'],
 ['GYM11','mass_kg=50 reaction_n=540','1 m/s²','reaction_n=440','-1 m/s²'],
 ['NUM10','base=0.05 sensitivity=0.8 false_positive=0.1','29.62963%','base=0.1','47.05882%'],
 ['PLN12','angle_deg=32','64°','angle_deg=-20','-40°'],
 ['SOL12','faces=20 boundary_edges=0','30 edges','faces=12','18 edges'],
 ['AST12','rest_nm=600 observed_nm=600.12','60 km/s','observed_nm=599.94','-30 km/s'],
 ['HAR11','rate_hz=8000 samples=4000','2 Hz','samples=8000','1 Hz'],
 ['LAN11','final_sound=voiced_nonsibilant','/z/','final_sound=voiceless_nonsibilant','/s/'],
 ['DIA12','hours=30 weight_a=2 weight_b=1','20 and 10 hours','weight_a=4','24 and 6 hours'],
];
const briefs=[['my friend','try','Theta-0',15],['my team','review','the rehearsal notes',10],['my colleague','read','the field report',20]];
const reply=t=>t.response.reply;
const cited=(t,id)=>t.response.sources?.some(p=>p.id==='curriculum-'+id.toLowerCase());
const sent=t=>!/\[[^\]]+\]/.test(reply(t)) && !/who will read|what do you want them to|give me the recipient|what would help most/i.test(reply(t));
function previousTurn(q,h) {
 const last=h.at(-1), study=curriculumRequest(q,last);
 if(study)return answerCurriculum(index,study,taxonomy.name);
 const cont=last?.focus?.kind==='reading' && last.focus.sources.some(s=>s.post.id.startsWith('curriculum-')) && /^(?:continue|tell me more|go on)[.!?]?$/i.test(q);
 return runTheta0Turn(q,cont?index.posts:posts,taxonomy,last,cont?undefined:scenario);
}
const step=(q,h)=>current?current(q,posts,taxonomy,h,scenario,async()=>index):previousTurn(q,h);
const risk=new Map(briefs.map(b=>[b[3],compareBudgetCut(scenario,b[3])]));
const checks={},rows=[],transcript=[],manifest=createHash('sha256');
async function exercise(id,steps,bucket,save=false) {
 const history=[],failed=[];
 for(const [mark,q,accept] of steps) {
   manifest.update(JSON.stringify([id,mark,q])+'\n');
   const turn=await step(q,history);
   history.push({...turn,query:q});
   const pass=!!accept(turn),key=bucket+'/'+mark;
   if(!pass)failed.push(mark);
   checks[key]??={passed:0,total:0}; checks[key].total++; checks[key].passed+=Number(pass);
   if(save)transcript.push({id,mark,query:q,pass,reply:reply(turn),sources:(turn.response.sources??[]).map(p=>p.id)});
 }
 return {id,turns:steps.length,failed};
}
for(const c of cases)for(const [id,inputs,result,changed,revised] of rules)for(const [recipient,action,topic,percent] of briefs) {
 const expected=risk.get(percent), draft=t=>sent(t) && reply(t).toLowerCase().includes(action+' '+topic.toLowerCase());
 const fact=c.reasoning.split(/(?<=[.!?])\s+/u)[0];
 const steps=[
  ['audience','Draft a message to '+recipient+' about '+topic,t=>!/who will read|who is the recipient/i.test(reply(t)) && t.focus?.kind==='goal'],
  ['finish draft','I want them to '+action+' '+topic,draft],
  ['change domain','Tell me a fact about '+c.title,t=>cited(t,c.id) && reply(t).includes(fact)],
  ['bind short fact','A fact',t=>cited(t,c.id) && reply(t).includes(fact)],
  ['compose cited draft','Put that fact in the message',t=>draft(t) && cited(t,c.id) && reply(t).includes(fact)],
  ['run tool','Apply '+id+' '+inputs,t=>cited(t,id) && reply(t).includes(result)],
  ['working percentage','What is '+percent+'% of 200?',t=>reply(t)==='Computed on CPU: '+percent*2],
  ['correct earlier tool','Back to the exercise. Change '+changed,t=>cited(t,id) && reply(t).includes(revised)],
  ['resume inquiry and revise','Back to the inquiry. What changed?',t=>cited(t,c.id) && reply(t).includes(c.revised_judgment)],
  ['transfer percentage to solver','Back to the calculation. Cut the budget by that percentage and compare P90',
   t=>t.response.intent==='scenario' && reply(t).includes(expected.budget.toLocaleString('en-US')) && reply(t).includes(expected.revised.p50RiskPts.toFixed(2)+' points at P50') && reply(t).includes(expected.revised.p90RiskPts.toFixed(2)+' at P90')],
  ['resume finished draft','Back to the draft',t=>draft(t) && cited(t,c.id) && reply(t).includes(fact)],
  ['reset','Start over',t=>/start fresh/i.test(reply(t))],
  ['reset isolates context','Back to the draft',t=>t.response.intent==='clarify' && !reply(t).includes(fact) && !reply(t).toLowerCase().includes(topic.toLowerCase())],
 ];
 rows.push(await exercise(c.id+'/'+id+'/'+recipient,steps,'matrix',rows.length===0));
}
const plato=t=>t.response.sources?.some(s=>/Plato, Republic/.test(s.externalRef?.label??'')) && /cave|guardian|Socrates|pupil|rule|Republic/i.test(reply(t));
const photos=await exercise('founder-photos',[
 ['platform','What’s frumscupper',t=>/workbench/i.test(reply(t))],['capabilities','What can you do',t=>/draft a message/i.test(reply(t))],
 ['reader known','Draft a message to send to my friend about theta-0',t=>!/who will read/i.test(reply(t)) && t.focus?.kind==='goal'],
 ['usable invitation','My friend will I want them to try theta-0',t=>sent(t) && /try theta-0/i.test(reply(t))],
 ['switch to Plato','Tell me about plato',plato],['specific fact','Tell me a fact about plato',plato],['elliptical fact','A fact',plato],
 ['compose prior draft','Put that fact in the message',t=>sent(t) && /try theta-0/i.test(reply(t)) && plato(t)],
],'photos',true);
const controls=[];
for(const [key,seq] of [
 ['unsupported',[['unknown object','Tell me a fact about xylqv undiscovered splorv',t=>t.response.intent==='clarify' && !t.response.sources?.length]]],
 ['fresh session',[['orphan','Put that fact in the message',t=>t.response.intent==='clarify' && !t.response.sources?.length]]],
 ['units',[['percent','What is 12% of 50?',t=>reply(t).includes('6')],['invalid rate','Cut the budget by 200%',t=>t.response.intent==='clarify' && !/optimized policy/.test(reply(t))]]],
 ['ambiguity',[['missing rate','Cut the budget by that percentage and compare P90',t=>t.response.intent==='clarify' && /percentage/i.test(reply(t))]]],
])controls.push(await exercise(key,seq,'controls',true));
const report={mode,manifest_sha256:manifest.digest('hex'),corpus_sha256:createHash('sha256').update(raw).digest('hex'),
 matrix_episodes:rows.length,matrix_turns:rows.reduce((n,r)=>n+r.turns,0),completed:rows.filter(r=>!r.failed.length).length,checks,photos,controls,transcript};
await mkdir(output,{recursive:true});
await writeFile(join(output,'summary.json'),JSON.stringify(report,null,2)+'\n');
await writeFile(join(output,'episodes.jsonl'),rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
console.log(JSON.stringify({complete:report.completed,turns:report.matrix_turns,checks,photos,controls}));
