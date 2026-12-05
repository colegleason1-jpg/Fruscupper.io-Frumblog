import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { CurriculumResident, studyRecipe } from '../../src/curriculum/study.ts';
import { leadingEvidence } from '../../src/curriculum/evidenceExchange.ts';

const [split, corpusDirectory, out, lockFile] = process.argv.slice(2);
assert.ok(['development','test'].includes(split) && out,'Pass development|test, corpus folder and results folder.');
const raw=await readFile(new URL('environments.json',import.meta.url),'utf8');
const spec=JSON.parse(raw);
if(split==='test'){
  const lock=JSON.parse(await readFile(lockFile,'utf8'));
  const hash=text=>createHash('sha256').update(text).digest('hex');
  assert.equal(lock.source_sha256['environments.json'],hash(raw));
  assert.equal(lock.source_sha256['cooperation.mjs'],hash(await readFile(new URL(import.meta.url))));
}
const corpusText=await readFile(join(corpusDirectory,'corpus.json'),'utf8');
const corpusHash=createHash('sha256').update(corpusText).digest('hex');
assert.equal(corpusHash,'916448fff56522d5d68854dccea454bf02fd7576bb08603b038ce8ddfdba14cf');
const corpus=JSON.parse(corpusText), citations=new Set(Object.keys(corpus.records));
function rng(label){
  let state=createHash('sha256').update(label).digest().readUInt32LE();
  return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
}
function shuffle(values,random){
  const a=[...values];
  for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
function episode(world,number) {
  const caseId=world.id+'/'+number; const random=rng(split+':'+spec[split+'_seed']+':'+caseId);
  const truth=Math.floor(world.options.length*random()), ledger=spec.ledger;
  const signs=world.checks.map(([name,id,pattern])=>{
    assert.ok(citations.has(id) && pattern.length===world.options.length);
    return {name,id, expected:[...pattern].map(c=>c==='1')};
  });
  function observe(source,version){
    const check=signs[source%signs.length];
    const reliability=(version===1 && source<ledger.initial_sources?ledger.initial_reliabilities:ledger.new_reliabilities)[source%4];
    const expected=check.expected[truth], observed=random()<reliability?expected:!expected;
    return {caseId,source:'measurement-'+String(source).padStart(3,'0'),version,check:check.name,record:check.id,observed,reliability,expected:check.expected};
  }
  const first=Array.from({length:ledger.initial_sources},(_,i)=>observe(i,1));
  const repaired=shuffle(first.map((_,i)=>i),random).slice(0,ledger.corrected_sources).map(i=>observe(i,2));
  const extra=Array.from({length:ledger.new_sources},(_,i)=>observe(ledger.initial_sources+i,1));
  return {caseId,truth,first,second:shuffle([...repaired,...extra],random)};
}
// Independent serial oracle over the same evidence. It receives observations, never the hidden truth.
function serial(packets,n){
  const current=new Map();
  for(const p of packets){if((current.get(p.source)?.version??0)<p.version)current.set(p.source,p);}
  const weights=Array(n).fill(1);
  for(const p of current.values())for(let h=0;h<n;h++)weights[h]*=p.expected[h]===p.observed?p.reliability:1-p.reliability;
  const total=weights.reduce((a,b)=>a+b);return weights.map(a=>a/total);
}
function leader(p){return p.indexOf(Math.max(...p))}
function assertClose(a,b){assert.equal(a.length,b.length);a.forEach((x,i)=>assert.ok(Math.abs(x-b[i])<2e-12,'posterior differs'))}
function compact(p,target){return [leader(p),p[target]]}
function makeResidents(width){
  const random=rng('residents:'+width);const residents=[new CurriculumResident('founder',studyRecipe)];
  for(let i=1;i<width;i++)residents.push(residents[Math.floor((i-1)/2)].reproduce('resident-'+i,random));
  return residents;
}
const residents=new Map(spec.widths.map(n=>[n,makeResidents(n)]));
function localOpinion(ledgers,n){
  const output=Array(n).fill(0);
  for(const l of ledgers) l.probabilities().forEach((p,i)=>output[i]+=p/ledgers.length);
  return output;
}
function distributed(episode,world,width,refs,traceThis){
  const {caseId,first,second,truth}=episode,n=world.options.length,people=residents.get(width);
  const ledgers=people.map(r=>r.openEvidenceCase(caseId,n,citations));
  const coordinator=people[0].openEvidenceCase(caseId,n,citations);
  const owner=p=>Number(p.source.split('-')[1])%width;
  for(const packet of first)ledgers[owner(packet)].receive(packet);
  const localFirst=localOpinion(ledgers,n), oneFirst=ledgers[0].probabilities();
  const firstMessages=ledgers.flatMap(l=>l.messages());
  for(const p of firstMessages)coordinator.receive(p);
  const start=coordinator.probabilities();
  assertClose(start,refs[0]);
  const active=ledgers.filter(l=>l.messages().length).length; assert.equal(active,width);
  const before=coordinator.messages();
  const outgoing=[];
  for(const p of second){
    // Preserve each source's local history; only the source-owning specialist sends its corrected reading.
    ledgers[owner(p)].receive(p);
    outgoing.push(p);
  }
  const localSecond=localOpinion(ledgers,n),oneSecond=ledgers[0].probabilities();
  for(const p of outgoing)coordinator.receive(p);
  const finish=coordinator.probabilities(),after=coordinator.messages();
  assert.equal(after.length,120);assertClose(finish,refs[1]);
  // A separate descendant receives the same messages in reverse order with duplicates.
  const next=people.at(-1).reproduce('replay-lineage',rng('replay:'+caseId)).openEvidenceCase(caseId,n,citations);
  for(const p of [...outgoing,...firstMessages,...outgoing].reverse())next.receive(p);
  assert.deepEqual(next.probabilities(),finish);
  const earlier=leader(start),later=leader(finish),alternative=earlier!==later?earlier:finish.map((p,i)=>[p,i]).filter(([,i])=>i!==later).sort((a,b)=>b[0]-a[0])[0][1];
  const why=leadingEvidence(before,after,later,alternative);
  assert.ok(why.length && why.every(e=>citations.has(e.record)));
  const change=Math.log(finish[later]/finish[alternative])-Math.log(start[later]/start[alternative]);
  assert.ok(Math.abs(why.reduce((v,e)=>v+e.change_in_log_odds,0)-change)<1.e-10);
  const trace=traceThis && earlier!==later?{case:caseId,width,options:world.options,truth,initial_probabilities:start,final_probabilities:finish,
    initial_selected:world.options[earlier],final_selected:world.options[later],active_residents:active,
    prior_source_count:before.length,final_source_count:after.length,forwarded_readings:firstMessages.length+outgoing.length,top_changes:why.slice(0,5),
    replay_recipient:'replay-lineage',replay_parent:people.at(-1).id,replayed_probabilities:next.probabilities()}:null;
  return {pairs:{['isolated_'+width]:[localFirst,localSecond],['shared_'+width]:[start,finish],['one_shard_'+width]:[oneFirst,oneSecond]},trace};
}
const rows=[],times=[];
let trace,pairedReplays=0;
const start=performance.now(),cpu=process.cpuUsage();
for(const world of spec[split]) {
  for(let i=0;i<spec[split+'_episodes_per_family'];i++){
    const clock=performance.now(),e=episode(world,i);
    const refs=[serial(e.first,4),serial([...e.first,...e.second],4)];
    const p={serial:refs,uniform:[Array(4).fill(.25),Array(4).fill(.25)]};
    for(const width of spec.widths){
      const result=distributed(e,world,width,refs,!trace&&width===100);
      Object.assign(p,result.pairs);trace??=result.trace;pairedReplays++;
    }
    const row={family:world.id,id:e.caseId,truth:e.truth};
    for(const [name,pair] of Object.entries(p))row[name]=pair.flatMap(v=>compact(v,e.truth));
    rows.push(row);times.push(performance.now()-clock);
  }
}
const cpuUsed=process.cpuUsage(cpu);times.sort((a,b)=>a-b);
await mkdir(out,{recursive:true});
await writeFile(join(out,'decision-'+split+'.jsonl'),rows.map(row=>JSON.stringify(row)).join('\n')+'\n');
await writeFile(join(out,'lineage-'+split+'.json'),JSON.stringify({example_selection:'First changed decision at width 100 in fixed episode order.',trace,paired_replays:pairedReplays,
  episodes:rows.length,families:spec[split].length,observations_per_episode:[100,50],schema:'Each arm stores [initial winner, initial p(true), final winner, final p(true)].',
  source_spec_sha256:createHash('sha256').update(raw).digest('hex'),corpus_sha256:corpusHash},null,2)+'\n');
await writeFile(join(out,'decision-resources-'+split+'.json'),JSON.stringify({cpu_ms:(cpuUsed.user+cpuUsed.system)/1000,wall_ms:performance.now()-start,
  episode_p50_ms:times[Math.floor((times.length-1)*.5)],episode_p90_ms:times[Math.floor((times.length-1)*.9)],max_rss_kib:process.resourceUsage().maxRSS,
  timing_scope:'All arms, evidence generation, verification and descendant replays per episode.'})+'\n');
console.log(split,rows.length,'episodes;',pairedReplays,'lineage replays');
