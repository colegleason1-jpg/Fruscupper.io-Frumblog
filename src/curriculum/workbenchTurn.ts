import type { BlogPost } from '../types/blog';
import type { DialogueTurn } from '../theta0/conversation';
import { traceFunding } from '../theta0/pinn';
import { runTheta0Turn } from '../theta0/engine';
import type { DialogueScenario } from '../theta0/scenarioDialogue';
import type { DomainTaxonomy } from '../theta0/types';
import { curriculumRequest } from './requests';
import { correctedQuantity } from './rules';
import type { CurriculumIndex } from './study';

type PastTurn = DialogueTurn & { query?: string };
const restore = /^(?:(?:go|come|get|switch|return)\s+)?(?:back|return)\s+to\s+(?:(?:the|my|our|that|earlier|previous)\s+)*(draft|message|invitation|exercise|tool|inquiry|case|calculation|budget|policy|funding)(?:\s*[.,:!?–—-]\s*|\s+and\s+|$)(.*)$/i;
const includeResult = /^(?:put|add|include|work|use)\s+(?:that|this|the|your)\s+(?:fact|result|finding|number|explanation|answer)\s+(?:in|into)\s+(?:(?:my|the|our|that)\s+)?(?:draft|message|invitation|note|email|letter)[.!?]*$/i;
const naturalTopic = /^tell (?:me|us) about (.+?)[?!.]*$/i;
const reset = /^(?:start over|reset conversation|new topic|forget that)[?!.]*$/i;
const clean = (input:string) => input.replace(/[’‘]/g,"'").trim();

function activeTurns(history:readonly PastTurn[], taxonomy:string):PastTurn[] {
  const active:PastTurn[]=[];
  for(let i=history.length-1;i>=0;i--) {
    const item=history[i];
    if(item.response.taxonomyUsed!==taxonomy || reset.test(item.query??''))break;
    active.push(item);
  }
  return active;
}

function belongs(turn:PastTurn, thread:string):boolean {
  const focus=turn.focus;
  switch(thread) {
    case 'draft': case 'message': case 'invitation': return focus?.kind==='goal' && focus.task==='draft';
    case 'exercise': case 'tool': return turn.trace[1]==='apply' && !!turn.response.sources?.length;
    case 'inquiry': case 'case': return !!turn.response.sources?.some(p=>/^curriculum-x\d{2}$/i.test(p.id)) && focus?.kind==='reading';
    case 'calculation': return focus?.kind==='math';
    default: return focus?.kind===thread;
  }
}

export async function runWorkbenchTurn(input:string, posts:BlogPost[], taxonomy:DomainTaxonomy, history:readonly PastTurn[],
  scenario?:DialogueScenario, getIndex:()=>Promise<CurriculumIndex>=async()=>(await import('./study')).loadCurriculum()):Promise<DialogueTurn> {
  let query=clean(input), last:PastTurn|undefined=history.at(-1);
  if(last && (last.response.taxonomyUsed!==taxonomy.name || reset.test(last.query??'')))last=undefined;
  const clarify=(message:string):DialogueTurn=>({label:'Conversation',alternatives:[],trace:[],response:{
    intent:'clarify',reply:message,sources:[],actions:[],corrections:[],matches:[],taxonomyUsed:taxonomy.name}});
  const fundingTrace = /^trace funding at (\d+(?:\.\d+)?)\s*%[.!?]?$/i.exec(query);
  if (fundingTrace) {
    const percent=Number(fundingTrace[1]);
    if (!scenario || percent>100) return clarify('Supply a funding percentage from 0 to 100 in the scenario workbench.');
    const result=traceFunding(scenario.model,percent);
    const reply=result.parameters+' learned parameters. At '+percent+'% funding the predicted response is '+
      (100*result.response).toFixed(3)+' response points. The trace shows every hidden unit’s contribution.';
    const trace=[...result.inputs.map(i=>i.name+' = '+i.value),
      ...result.units.map(u=>'Unit '+u.unit+': activation '+u.activation+' × output weight '+u.outputWeight+' = '+u.contribution),
      'Contributions plus output bias '+result.bias+' = '+result.raw,
      'Funding × softplus('+result.raw+') = '+result.response];
    return {name:last?.name,label:'Funding model trace',alternatives:[],trace,
      response:{intent:'pinn',reply,sources:[],actions:[],corrections:[],matches:[],taxonomyUsed:taxonomy.name}};
  }
  const seedsExample = /^test a masked seeds row[.!?]?$/i.test(query);
  const revealSeeds = /^reveal the seeds row[.!?]?$/i.test(query);
  if (seedsExample || revealSeeds) {
    const {observationTurn}=await import('./observationTurn');
    if (seedsExample) {
      const {default:sample}=await import('./fixtures/seeds-example.json');
      const result=observationTurn('fit row',JSON.stringify(sample),undefined,undefined,taxonomy.name,last?.name);
      if (result.focus?.kind==='observation') {
        result.focus.example='seeds';
        result.response.reply='UCI Seeds · 108 historical rows. Predictions:\n'+result.response.reply+
          '\nEnter “Reveal the Seeds row” to score the hidden measurements and label.';
        result.trace.unshift('Source: UCI Seeds (Charytanowicz et al., CC BY 4.0), doi:10.24432/S5H30K. First held-out row from matched fold 1.',
          'Visible measurements: '+sample.columns.flatMap((c,i)=>sample.row[i]===null ? [] : [c+' = '+sample.row[i]]).join(', '));
      }
      return result;
    }
    const earlier=activeTurns(history,taxonomy.name).find(t=>t.focus?.kind==='observation');
    if (earlier?.focus?.kind!=='observation' || earlier.focus.example!=='seeds')
      return clarify('Run “Test a masked Seeds row” first so the outcome can be scored against its prediction.');
    const {default:outcome}=await import('./fixtures/seeds-outcome.json');
    const result=observationTurn('observe row',JSON.stringify(outcome),earlier,earlier.focus.table,taxonomy.name,last?.name);
    if (result.focus?.kind==='observation') result.focus.example='seeds';
    return result;
  }
  const command = /^(complete row|fit row|observe row)(?:\s+([\s\S]+))?$/i.exec(input.trim());
  if (command) {
    const earlier = activeTurns(history,taxonomy.name).find(t => t.focus?.kind==='observation');
    const previous = earlier?.focus?.kind==='observation' ? earlier.focus.table : undefined;
    const {observationTurn} = await import('./observationTurn');
    return observationTurn(command[1].toLowerCase(),command[2],earlier,previous,taxonomy.name,last?.name);
  }
  if (input.trimStart().startsWith('{') || /answer with the selected option key\.?$/i.test(query)) {
    try {
      const {selectReference} = await import('../theta0/referenceChoice');
      const selection = selectReference(input);
      if (selection) return {name:last?.name,label:'Selected option',alternatives:[],
        trace:[selection.field+' = '+JSON.stringify(selection.observed)],
        response:{intent:'explain',reply:selection.key,selection,sources:[],actions:[],corrections:[],matches:[],taxonomyUsed:taxonomy.name}};
    } catch (error) {
      return clarify(error instanceof Error ? error.message : 'Supply the decision and its reference facts.');
    }
  }
  const resume=restore.exec(query);
  if(resume) {
    const thread=resume[1].toLowerCase();
    last=activeTurns(history,taxonomy.name).find(t=>belongs(t,thread));
    if(!last)return clarify('Which '+thread+' should I return to? Give me its topic or starting values.');
    query=resume[2].trim();
    if(!query) {
      const {label,focus,response,trace,alternatives}=last;
      return {label,focus,response,trace,alternatives,name:history.at(-1)?.name};
    }
  }
  try {
    const correction=/^(?:use|try)\s+([+-]?\d+(?:\.\d+)?)\s*([a-z°]+)\s+for\s+(?:the\s+)?(.+?)(?:\s+instead)?[.!?]*$/i.exec(query);
    if(correction) {
      const matches=new Map<string,{turn:PastTurn;input:string}>();
      for(const turn of activeTurns(history,taxonomy.name)) {
        if(!belongs(turn,'tool'))continue;
        const id=turn.response.sources![0].id.slice(11).toUpperCase();
        const change=correctedQuantity(id,correction[1],correction[2].toLowerCase(),correction[3].toLowerCase());
        if(change && !matches.has(id))matches.set(id,{turn,input:change});
      }
      if(matches.size!==1)return clarify('Which exercise and input should use that measurement? Include the quantity and its unit.');
      const match=[...matches.values()][0]; last=match.turn; query='Change '+match.input;
    }
    if(includeResult.test(query)) {
      const draft=activeTurns(history,taxonomy.name).find(t=>belongs(t,'draft'));
      if(!draft || !last)return clarify('Which draft and which earlier finding should I use?');
      const sources=last.response.sources??[];
      const toolOutput=last.response.intent==='math' || last.response.intent==='scenario';
      if((!sources.length && !toolOutput) || last.response.intent==='clarify' || last.focus?.kind==='goal')
        return clarify('Which sourced fact or calculated result should go in the message?');
      if(sources.some(s=>s.id.startsWith('curriculum-'))) {
        const index=await getIndex();
        if(sources.some(s=>s.id.startsWith('curriculum-') && index.data.records[s.id.slice(11).toUpperCase()]?.content_sha256!==s.revision))
          return clarify('The cited lesson changed. Ask for a fresh fact before adding it to the draft.');
      } else if(sources.some(s=>!posts.some(p=>p.id===s.id && p.revision===s.revision && p.body===s.body)))
        return clarify('The source changed. Ask for a fresh reading before adding it to the draft.');
      const base=runTheta0Turn('Tell me more',posts,taxonomy,draft,scenario);
      if(!base.focus || base.focus.kind!=='goal' || !base.focus.draft?.action || !base.focus.draft?.audience)
        return clarify('The draft still needs its audience and requested action.');
      const statement=last.response.reply.split('\n\n')[0];
      return {...base,response:{...base.response,reply:base.response.reply+' '+statement,sources},
        trace:[...last.trace,'Added the preceding verified finding to the active draft.']};
    }
    const budgetRate=last?.focus?.kind==='budget' && /^(?:(?:actually|instead|no)[, ]+)?(?:use|make it|change (?:it|the cut) to|try)\s+(-?\d+(?:\.\d+)?)\s*(?:%|percent)(?:\s+instead)?[.?!]*$/i.exec(query);
    if(budgetRate) query='Cut the budget by '+budgetRate[1]+'% and compare P90';
    const subject=naturalTopic.exec(query)?.[1];
    let study=curriculumRequest(query,last);
    if(!study && /^(?:a|one|the) fact[.!?]*$/i.test(query))return clarify('What topic would you like a sourced fact about?');
    if(!study && last && belongs(last,'inquiry') && /^(?:suppose|what if|if)\b.+\b(?:revise|change your (?:answer|judgment))\b/i.test(query)) {
      const {answerCurriculum}=await import('./answers');
      const id=last.response.sources![0].id.slice(11).toUpperCase();
      const conditional=answerCurriculum(await getIndex(),{operation:'revision',query:id},taxonomy.name);
      return {...conditional,name:last.name,response:{...conditional.response,reply:'The recorded comparison assumes this observation. '+conditional.response.reply+' If your observation differs, describe what you saw so we can distinguish the cases.'}};
    }
    const tryTopic=subject && !/^(?:you|yourself|frumscupper(?:\.io)?|theta[- ]?(?:0|zero))$/i.test(subject);
    const continuing=last?.focus?.kind==='reading' && last.focus.sources.some(s=>s.post.id.startsWith('curriculum-')) && /^(?:continue|tell me more|go on)[.!?]?$/i.test(query);
    if(study || tryTopic || continuing) {
      const index=await getIndex();
      if(!study && tryTopic)study={operation:'fact',query:subject};
      if(study) {
        const {answerCurriculum}=await import('./answers');
        const answer=answerCurriculum(index,study,taxonomy.name);
        if(!tryTopic || answer.response.intent!=='clarify')return {...answer,name:last?.name};
      }
      if(continuing)return runTheta0Turn(query,index.posts,taxonomy,last,scenario);
    }
  } catch(error) {
    if(!naturalTopic.test(query))return clarify('The curriculum could not be read. Try the question again.');
  }
  return runTheta0Turn(query,posts,taxonomy,last,scenario);
}
