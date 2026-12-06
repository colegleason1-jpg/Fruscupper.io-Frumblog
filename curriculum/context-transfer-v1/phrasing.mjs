// Open, hand-written challenges across unrelated tasks. Reference each reported value to its generating source.
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const [product,handoff,out]=process.argv.slice(2);
const load=p=>import(pathToFileURL(resolve(product,'src',p)).href);
const {runWorkbenchTurn}=await load('curriculum/workbenchTurn.ts');
const {makeIndex}=await load('curriculum/study.ts');
const {TAXONOMY_PRESETS}=await load('theta0/taxonomy.ts');
const {DEFAULT_FRUMSCUPPER_TELEMETRY:telemetry,trainTheta0PINN}=await load('theta0/pinn.ts');
const {calibrateEmpiricalTelemetry}=await load('theta0/calibration.ts');
const {solveExactMILP}=await load('theta0/solvers.ts');
const {runAllCascadedMonteCarloOptions}=await load('theta0/montecarlo.ts');
const {posts}=JSON.parse(await readFile(join(handoff,'curriculum/predictability-v1/dispatches.json')));
const data=JSON.parse(await readFile(join(handoff,'curriculum/v1.1/corpus.json'))),index=makeIndex(data);
const taxonomy=TAXONOMY_PRESETS['frumscupper-ai'], calibration=calibrateEmpiricalTelemetry(),responseKind='allocation-concave';
const simulate=(budget)=>runAllCascadedMonteCarloOptions({taxonomy,calibration,telemetry,iterations:1000,seed:42016,solverScenario:{budget,summary:solveExactMILP({taxonomy,responseKind,budget})}});
const scenario={budget:240000,model:trainTheta0PINN({epochs:280},telemetry),orientation:telemetry.orientation,options:simulate(240000),solver:{taxonomy,responseKind,calibration,telemetry}};
const has = re => t=>re.test(t.response.reply);
const abstains=t=>t.response.intent==='clarify' && !t.response.sources?.length;
const canQuote=t=>t.response.sources?.length>0 && t.response.intent!=='clarify';
function checkCut(budget){
 const reference=simulate(budget).find(o=>o.id==='milp-exact-optimal');
 return t=>t.response.reply.includes(budget.toLocaleString('en-US')) && t.response.reply.includes(reference.p50RiskPts.toFixed(2)+' points at P50') && t.response.reply.includes(reference.p90RiskPts.toFixed(2)+' at P90');
}
const threads=[
 ['missing action then new topic', [['Draft a note to my team about the field report',has(/would you like your team/i)],['I want them to review the field report',has(/would you review the field report/i)],['What is 7% of 90?',has(/6\.3/)],['Return to the message',has(/would you review the field report/i)]]],
 ['same shocks after two corrections',[['Calculate 12% of 250',has(/30/)],['Give me a fact about the cave',canQuote],['Go back to the calculation. Cut the budget by that rate and compare P90',checkCut(211200)],['Actually, make it 25% instead',checkCut(180000)],['Change the cut to 0%',checkCut(240000)]]],
 ['incomplete author claim',[['Give me a fact about Plato’s mobile phone number',abstains]]],
 ['unknown pronoun after reset',[['Tell me a fact about Plato',canQuote],['Forget that',has(/start fresh/)],['A fact',abstains]]],
 ['remember name through geometry',[['Call me River',has(/River/)],['Tell me a fact about the cave',canQuote],['What’s my name?',has(/River/)]]],
 ['silhouette in natural words',[['Tell me about the identical silhouettes',t=>t.response.sources?.some(s=>s.id==='curriculum-x03')],['Suppose the side view changes. What do you revise?',t=>t.response.reply.includes(data.records.X03.revised_judgment)]]],
 ['mixed source and short draft',[['Compose a note to my colleague about the experiment',has(/colleague/)],['I want them to repeat the experiment',has(/would you repeat the experiment/i)],['Give me a fact about stellar spectroscopy',canQuote],['Work that finding into my note',t=>canQuote(t)&&/repeat the experiment/i.test(t.response.reply)]]],
 ['informal reference to earlier inputs',[['Apply AST12 rest_nm=600 observed_nm=600.12',has(/60 km\/s/)],['What is 3% of 900?',has(/27/)],['Use 599.94 nm for the observation instead',t=>t.response.reply.includes('-30 km/s')]]],
 ['unavailable evidence',[['Explain X99',abstains],['Put that fact in the message',abstains]]],
];
const result=[];
for(const [id,steps] of threads){
 const history=[],turns=[];
 for(const [query,accept] of steps){
  const turn=await runWorkbenchTurn(query,posts,taxonomy,history,scenario,async()=>index);
  history.push({...turn,query});
  turns.push({query,passed:!!accept(turn),reply:turn.response.reply,sources:(turn.response.sources??[]).map(s=>s.id)});
 }
 result.push({id,passed:turns.every(t=>t.passed),turns});
}
const summary={families:result.length,fully_completed:result.filter(x=>x.passed).length,turns:result.flatMap(x=>x.turns).length,correct_turns:result.flatMap(x=>x.turns).filter(t=>t.passed).length,results:result};
await writeFile(out,JSON.stringify(summary,null,2)+'\n');
console.log(summary.fully_completed,'of',summary.families,'conversations;',summary.correct_turns,'of',summary.turns,'turns');
