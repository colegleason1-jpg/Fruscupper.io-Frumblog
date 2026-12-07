import type { BlogPost } from '../types/blog';
import type { DialogueTurn } from '../theta0/conversation';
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
  const command = /^(complete row|fit row|observe row)(?:\s+([\s\S]+))?$/i.exec(input.trim());
  if (command) {
    const earlier = activeTurns(history,taxonomy.name).find(t => t.focus?.kind==='observation');
    const previous = earlier?.focus?.kind==='observation' ? earlier.focus.table : undefined;
    try {
      const {completeObservation,readObservation} = await import('../theta0/observation');
      const payload = JSON.parse(command[2] ?? '');
      if (command[1].toLowerCase()==='observe row') {
        if (!previous) return clarify('Complete a partial row first so I can compare its predictions with the outcome.');
        const table = readObservation({...previous,history:[...previous.history,payload]});
        if (previous.row.some((v,i) => v!==null && v!==payload.values[i]))
          return clarify('The outcome differs from the visible coordinates of the earlier query. Supply its matching observation.');
        const predictions = earlier?.response.completion?.predictions;
        if (!predictions) {
          if (earlier?.focus?.kind==='observation' && earlier.focus.outcomeId===payload.id) return {...earlier!,name:last?.name};
          return clarify('Complete the next partial row before recording another outcome.');
        }
        const trace = predictions.map(p => {
          const actual = payload.values[table.columns.indexOf(p.column)];
          return p.column+': predicted '+p.value+', observed '+actual;
        });
        return {name:last?.name, label:'Observed outcome', focus:{kind:'observation',table,outcomeId:payload.id}, alternatives:[], trace,
          response:{intent:'math',reply:trace.join('\n')+'\nHistory now contains '+table.history.length+' distinct rows.',
            sources:[],actions:[],corrections:[],matches:[],taxonomyUsed:taxonomy.name}};
      }
      if (Array.isArray(payload) && !previous) return clarify('Supply the complete table history before using a row alone.');
      const table = readObservation(Array.isArray(payload) ? {...previous,row:payload} : payload);
      const completion = completeObservation(table,{adaptive:command[1].toLowerCase()==='fit row'});
      const reply = completion.predictions.map(p => p.column+' = '+p.value).join('\n');
      return {name:last?.name, label:'Completed row', focus:{kind:'observation',table}, alternatives:[], response:{
        intent:'math', reply, completion, sources:[], actions:[], corrections:[], matches:[], taxonomyUsed:taxonomy.name},
        trace:completion.predictions.map(p => p.column+' used '+p.geometry+' with '+completion.historyRows+' historical rows. Evidence: '+
          (p.geometry==='linear' ? 'all history rows' : p.evidence.join(', ')))};
    } catch (error) {
      return clarify(error instanceof SyntaxError ? 'Supply valid JSON after the row command.' :
        error instanceof Error ? error.message : 'The row could not be completed.');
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
