import { applyRule } from './rules';
import type { DialogueTurn } from '../theta0/conversation';
import { startReading } from '../theta0/reading';
import { inspectQuestion, retrieve, studyRecipe, type CurriculumIndex, type KnowledgeRecord, type Recipe, type RelationEvidence } from './study';

import type { Request } from './requests';

const firstSentence = (text: string) => text.match(/^.*?[.!?](?=\s|$)/u)?.[0] ?? text;
const idPattern = /\b(?:AST|DIA|GYM|HAR|LAN|MUS|NUM|PLN|SOL|X)\d{2}\b/gi;

const contentWords = (text:string) => (text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? [])
  .filter(word => !['a','an','the','at','in','on','of','and','or','to','its','s'].includes(word));

function groundedFact(index:CurriculumIndex, query:string): KnowledgeRecord | undefined {
  const direct=index.data.records[query.toUpperCase()];
  if (direct) return direct;
  const title=query.trim().toLowerCase();
  const topics=contentWords(query);
  if (!topics.length) return;
  let best:KnowledgeRecord|undefined, bestScore=0;
  for (const {r} of index.docs) {
    if (r.title.toLowerCase()===title) return r;
    const tags=new Set(contentWords(r.title+' '+r.keywords));
    const text=new Set(contentWords(r.explanation??r.reasoning??''));
    const primary=new Set(contentWords(index.data.sources[r.source_ids[0]].title));
    if (!topics.every(word=>tags.has(word)||text.has(word)||primary.has(word))) continue;
    const score=topics.reduce((sum,w)=>sum+3*Number(tags.has(w))+2*Number(primary.has(w))+Number(text.has(w)),0);
    if(score>bestScore){bestScore=score;best=r;}
  }
  return best;
}

function evidencePath(index: CurriculumIndex, left:string, right:string) {
  const records=index.data.records;
  if (!records[left] || !records[right] || left===right) return [];
  const queue:{node:string;path:RelationEvidence[]}[]=[{node:left,path:[]}];
  const seen=new Set([left]);
  for (let i=0;i<queue.length;i++) {
    const {node,path}=queue[i];
    for (const edge of index.edges) {
      const next=edge.from===node?edge.to:edge.to===node?edge.from:undefined;
      if (!next || seen.has(next)) continue;
      const step={from:node,to:next,rationale:edge.rationale};
      const route=[...path,step];
      if (next===right) return route;
      seen.add(next);
      queue.push({node:next,path:route});
    }
  }
  return [];
}

export function answerCurriculum(index:CurriculumIndex, request:Request, taxonomy:string, recipe:Recipe=studyRecipe):DialogueTurn {
  const {records,sources}=index.data;
  const cite=(id:string)=>id+' · '+records[id].title;
  function turn(reply:string,ids:string[],segments:string[],abstain=false):DialogueTurn {
    const docs=[...new Set(ids)].map(id=>index.docs.find(d=>d.r.id===id)!).filter(Boolean);
    return {label:'Curriculum',alternatives:[],trace:['Curriculum '+index.data.version,request.operation,...segments],
      focus: docs.length?startReading(docs.map(d=>({post:d.post,snippet:d.r.explanation??d.r.reasoning!}))):undefined,
      response:{intent:abstain?'clarify':'explain',reply,sources:docs.map(d=>d.post),matches:[],corrections:[],actions:[],taxonomyUsed:taxonomy}};
  }
  if (request.operation==='fact') {
    const r=groundedFact(index,request.query);
    if(!r)return turn('I could not find a sourced fact about “'+request.query+'” in this curriculum.',[],[],true);
    const field=r.type==='inquiry'?'reasoning':'explanation';
    const claim=firstSentence(r[field]!);
    return turn(claim+'\n\nSource: '+index.data.sources[r.source_ids[0]].title+'.',[r.id],[field,r.source_ids[0]]);
  }
  if (request.operation==='apply') {
    const result=applyRule(request.query,request.inputs??'',request.priorValues);
    return turn(result.reply,records[request.query]?[request.query]:[],['inputs '+JSON.stringify(result.values)],!records[request.query]);
  }
  if (request.operation==='path') {
    const [left,right]=request.query.toUpperCase().split(/\s+/);
    const path=evidencePath(index,left,right);
    if (!path.length) return turn('I need two different record IDs with an evidenced connection in this edition.',[],[],true);
    const ids=[left,...path.map(e=>e.to)];
    const body=path.map(e=>cite(e.from)+' → '+cite(e.to)+'. '+e.rationale).join('\n\n');
    return turn(body,ids,ids);
  }
  const explicit=request.query.match(idPattern)?.[0]?.toUpperCase();
  if (explicit && !records[explicit]) return turn('There is no '+explicit+' in this edition. Give me a record ID or a topic.',[],[],true);
  const ids=explicit?[explicit]:retrieve(inspectQuestion(index,request.query),recipe);
  const first=records[ids[0]];
  if (!first) return turn('I could not ground that topic in this curriculum. Give me a subject, concept, or record ID.',[],[],true);
  const used=[first.id], sections:string[]=[];
  const add=(field:keyof KnowledgeRecord)=>{
    const value=first[field];if(typeof value==='string'){sections.push(String(field));return value}return '';
  };
  const relation=first.case_bridges?.[0]??index.edges.find(e=>e.from===first.id||e.to===first.id);
  function describeBridge(edge:RelationEvidence) {
    used.push(edge.from,edge.to);
    sections.push('relationship '+edge.from+' '+edge.to);
    return cite(edge.from)+' ↔ '+cite(edge.to)+'. '+edge.rationale;
  }
  let blocks:string[];
  switch(request.operation) {
    case 'summary':
      blocks=first.type==='inquiry'?[firstSentence(add('situation')),firstSentence(add('reasoning')),firstSentence(add('revised_judgment'))]:[firstSentence(add('explanation')),firstSentence(add('worked_example'))];
      blocks.push(firstSentence(add('boundary')));break;
    case 'explanation':
      blocks=[add(first.type==='inquiry'?'reasoning':'explanation'),add(first.type==='inquiry'?'changed_observation':'worked_example')];
      if(first.type==='inquiry')blocks.push(add('revised_judgment'));
      if(relation)blocks.push(describeBridge(relation));
      blocks.push(add('boundary'));break;
    case 'revision':
      blocks=first.type==='inquiry'?[add('changed_observation'),add('revised_judgment'),add('boundary')]:
        ['This lesson states a general principle. Its limit is given here.',add('boundary')];
      break;
    case 'limits':blocks=[add('boundary')];break;
    case 'sources':
      blocks=first.source_ids.map(id=>sources[id].title+' — '+sources[id].url);
      sections.push(...first.source_ids);break;
    case 'connections': {
      const connections=first.case_bridges??index.edges.filter(e=>e.from===first.id||e.to===first.id).slice(0,4);
      blocks=connections.map(describeBridge);break;
    }
  }
  return turn(blocks.filter(Boolean).join('\n\n'),used,sections);
}
