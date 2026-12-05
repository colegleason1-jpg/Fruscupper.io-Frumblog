import { fuzzySearchPosts } from '../theta0/engine';
import { EvidenceLedger } from './evidenceExchange';
import { curriculumUrl } from './version';
import type { BlogPost } from '../types/blog';

export interface KnowledgeRecord {
  id: string; title: string; type: 'lesson' | 'inquiry'; disciplines: string[]; keywords: string;
  question?: string; explanation?: string; worked_example?: string; situation?: string; reasoning?: string;
  changed_observation?: string; revised_judgment?: string; boundary: string; content_sha256: string; source_ids: string[]; concept_ids?: string[]; case_bridges?: RelationEvidence[];
}
export interface RelationEvidence { from: string; to: string; rationale: string }
interface Relation extends RelationEvidence { relation: string }
export interface Curriculum {
  version: string; records: Record<string, KnowledgeRecord>; disciplines: Record<string, string>;
  branches: Record<string,{name:string; sequence:string[]; inquiry_ids:string[]; question:string}>;
  relationships: Relation[]; sources: Record<string, {title: string; url: string}>;
}
export interface Recipe { terminology: number; connections: number; examples: number }
export const founderRecipe: Recipe = { terminology: 0, connections: 0, examples: 0 };
export const studyRecipe: Recipe = { terminology: 2, connections: 0.3, examples: 0.5 };
const ignore = new Set('a about across all an and are as at be been but by can could did do does each for from has have how i if in into is it its me my of on once one or our over she should so some than that the their them then there these they this those to two us was we were what when where which who why will with would you your'.split(' '));
function terms(text: string): Set<string> {
  return new Set((text.toLowerCase().normalize('NFKD').match(/[a-z0-9]+/g) ?? []).filter(t => !ignore.has(t)));
}
export function makeIndex(data: Curriculum) {
  const entries = Object.values(data.records);
  const docs = entries.map(r => {
    const passage = [r.explanation, r.worked_example, r.reasoning, r.changed_observation, r.revised_judgment, r.boundary].filter(Boolean).join('\n\n');
    const post: BlogPost = { id: 'curriculum-' + r.id.toLowerCase(), slug: 'curriculum-' + r.id.toLowerCase(), title: r.title, date: '2026-12-04', category: 'Distillation', summary: r.question ?? r.situation!, body: passage, revision: r.content_sha256, externalRef: {label: data.sources[r.source_ids[0]].title, url: data.sources[r.source_ids[0]].url} };
    return { r, post, terms: terms(r.title + ' ' + r.keywords + ' ' + post.summary), example: terms(r.worked_example ?? r.reasoning ?? '') };
  });
  const postings = new Map<string, number>();
  for (const doc of docs) for (const t of doc.terms) postings.set(t, (postings.get(t) ?? 0) + 1);
  const edges = data.relationships.map(e => ({ ...e, terms: terms(e.rationale) }));
  const posts = docs.map(d => d.post);
  return { data, docs, postings, edges, posts };
}
export type CurriculumIndex = ReturnType<typeof makeIndex>;
export interface Evidence { id: string; fuzzy: number; terminology: number; example: number; connection: number }
export function inspectQuestion(index: CurriculumIndex, query: string): Evidence[] {
  const exact = index.data.records[query.trim().toUpperCase()];
  if (exact) return [{ id: exact.id, fuzzy: 1, terminology: 1, example: 1, connection: 1 }];
  const queryTerms = terms(query);
  if (!queryTerms.size) return [];
  const weights = [...queryTerms].map(t => [t, Math.log(1 + index.docs.length / (1 + (index.postings.get(t) ?? 0)))] as const);
  const total = weights.reduce((n,[,w]) => n+w,0);
  function overlap(vocabulary: Set<string>) { return weights.reduce((n,[t,w]) => n+(vocabulary.has(t)?w:0),0)/total; }
  const fuzzy = new Map(fuzzySearchPosts(index.posts, query).map(m => [m.post.id,m.score/100]));
  const signals = index.docs.map(doc => ({ id: doc.r.id, fuzzy: fuzzy.get(doc.post.id) ?? 0,
    terminology: overlap(doc.terms), example: overlap(doc.example), connection: 0 }));
  if (!signals.some(row => row.terminology > 0 || row.example > 0 || row.fuzzy >= 0.5)) return [];
  const ids = new Map(signals.map(row => [row.id,row]));
  for (const edge of index.edges) {
    const context = overlap(edge.terms);
    if (!context) continue;
    const left=ids.get(edge.from)!, right=ids.get(edge.to)!;
    left.connection=Math.max(left.connection,context * right.terminology);
    right.connection=Math.max(right.connection,context * left.terminology);
  }
  return signals;
}
export function passageScore(row: Evidence, recipe: Recipe): number {
  return row.fuzzy + recipe.terminology * row.terminology + recipe.connections * row.connection + recipe.examples * row.example;
}
export function retrieve(evidence: Evidence[], recipe: Recipe, limit=4): string[] {
  return evidence.map(row => ({id:row.id, score:passageScore(row, recipe)}))
    .filter(row=>row.score>0).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,limit).map(row=>row.id);
}
const settings: Record<keyof Recipe,readonly number[]> = { terminology:[0,0.5,1,1.5,2,3],connections:[0,0.15,0.3,0.6,1,2],examples:[0,0.25,0.5,1,1.5,2] };
const names = Object.keys(settings) as (keyof Recipe)[];
export class CurriculumResident {
  readonly recipe: Readonly<Recipe>;
  constructor(readonly id: string, recipe: Recipe = founderRecipe, readonly parents: readonly string[] = [], readonly generation=0) {
    this.recipe=Object.freeze({...recipe});
  }
  reproduce(id: string, random: ()=>number, partner?: CurriculumResident): CurriculumResident {
    const child = {...this.recipe};
    if (partner) for (const key of names) if (random()<0.5) child[key]=partner.recipe[key];
    const key=names[Math.floor(random()*names.length)];
    const other=settings[key].filter(value=>value!==child[key]);
    child[key]=other[Math.floor(random()*other.length)];
    return new CurriculumResident(id,child,partner?[this.id,partner.id]:[this.id],Math.max(this.generation,partner?.generation??0)+1);
  }
  openEvidenceCase(caseId: string, optionCount: number, citations: ReadonlySet<string>): EvidenceLedger {
    return new EvidenceLedger(caseId, optionCount, citations);
  }
  read(evidence: Evidence[],limit=4) { return retrieve(evidence,this.recipe,limit); }
}
let loading: Promise<CurriculumIndex>|undefined;
export function loadCurriculum(): Promise<CurriculumIndex> {
  if (!loading) loading=fetch(curriculumUrl,{signal:AbortSignal.timeout(20000)}).then(async response=>{
    if(!response.ok)throw Error('Curriculum HTTP '+response.status);
    const data: Curriculum = await response.json();
    if (data.version !== '1.1.0') throw Error('Unexpected curriculum edition');
    return makeIndex(data);
  }).catch(error=>{loading=undefined;throw error;});
  return loading;
}
