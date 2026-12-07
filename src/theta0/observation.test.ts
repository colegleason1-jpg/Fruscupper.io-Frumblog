import assert from 'node:assert/strict';
import test from 'node:test';
import {runWorkbenchTurn} from '../curriculum/workbenchTurn';
import type {DialogueTurn} from './conversation';
import {completeObservation} from './observation';
import {selectReference} from './referenceChoice';
import {TAXONOMY_PRESETS} from './taxonomy';

const taxonomy = TAXONOMY_PRESETS['frumscupper-ai'];
const history = Array.from({length:80},(_,i)=>({
  id:'reading-'+i.toString().padStart(2,'0'), values:[i,i%4,3*i+5,i%4===0 ? 'left' : 'right']
}));
const table = {columns:['length','index','cost','route'],history,row:[40,0,null,null]};
const turn = (text:string,past:(DialogueTurn & {query?:string})[]=[]) => runWorkbenchTurn(text,[],taxonomy,past);

test('masked fields share only visible coordinates and preserve serial evidence under resident partitioning',()=>{
  const serial = completeObservation(table,{serial:true});
  const split = completeObservation({...table,history:[...history].reverse().concat(history[0])});
  assert.deepEqual(split.predictions,serial.predictions);
  const {created,retired,peak,remaining} = split.population;
  assert.ok(created>2 && peak>=3);
  assert.deepEqual([retired,remaining],[created,1]);
  assert.equal(serial.population.created,0);
  assert.equal(split.historyRows,80);
  assert.equal(split.predictions[1].value,'left');
  for (const p of split.predictions) assert.equal(new Set(p.evidence).size,5);
  assert.throws(()=>completeObservation({...table,history:[...history,{...history[0],values:[0,0,2,'left']}]}),/conflicting/);
  assert.throws(()=>completeObservation({...table,row:[null,null,null,null]}),/observed/);
  const adaptive = completeObservation(table,{adaptive:true});
  assert.deepEqual(adaptive.predictions,completeObservation(table,{adaptive:true,serial:true}).predictions);
  assert.ok(adaptive.predictions.every(p=>p.feedbackCases===16));
});

test('workbench scores the reveal, remembers it once, and respects reset',async()=>{
  const first = await turn('Complete row '+JSON.stringify(table));
  const feedback = {id:'new',values:[40,0,125,'new label']};
  const command = 'Observe row '+JSON.stringify(feedback);
  const seen = await turn(command,[first]);
  assert.equal(seen.response.outcome?.length,2);
  assert.equal(seen.response.outcome?.[0].absoluteError,Math.abs(Number(first.response.completion!.predictions[0].value)-125));
  const probs = Object.values(first.response.completion!.predictions[1].probabilities!);
  assert.equal(seen.response.outcome?.[1].brier,1+probs.reduce((s,p)=>s+p*p,0));
  const repeat = await turn(command,[first,seen]);
  assert.deepEqual(repeat.response,seen.response);
  const next = await turn('Fit row [52,0,null,null]',[first,seen]);
  assert.equal(next.response.completion?.historyRows,81);
  const wrong = await turn('Observe row '+JSON.stringify({...feedback,id:'other',values:[4,0,99,'left']}),[first]);
  assert.equal(wrong.response.intent,'clarify');
  const reset = {...await turn('Start over',[first,seen]),query:'Start over'};
  assert.equal((await turn('Complete row [52,0,null,null]',[first,seen,reset])).response.intent,'clarify');
});

test('equality choices preserve opaque keys, distinguish numeric and text values and abstain on gaps',async()=>{
  const spec = {type:'choice',criteria:{'keep schedule':{field:'platform',equals:3},divert:{field:'platform',equals:'3'}}};
  const prompt = (state:object,criteria:object=spec.criteria) => JSON.stringify({state,questions:{decision:{...spec,criteria}}});
  assert.deepEqual((await turn(prompt({platform:3}))).response.selection,{key:'keep schedule',field:'platform',observed:3});
  assert.equal(selectReference(prompt({platform:'3'}))?.key,'divert');
  assert.throws(()=>selectReference(prompt({})),/observed value/);
  assert.throws(()=>selectReference(prompt({platform:3},{a:spec.criteria.divert,b:spec.criteria.divert})),/0 options/);
  assert.throws(()=>selectReference(prompt({platform:'3'},{a:spec.criteria.divert,b:spec.criteria.divert})),/2 options/);
  assert.throws(()=>selectReference(prompt({platform:3},{...spec.criteria,b:{field:'platform',equals:3,unless:'rain'}})),/condition/);
  const prose = [
    'Reference card: gate = closed.', 'Select the one option whose condition is satisfied.',
    'hold — Select this option if the gate is closed.', 'leave — Select this option if the gate is open.',
    'memo — Reference-only option. Never select this option.', 'Answer with the selected option key.'
  ].join('\n');
  assert.equal((await turn(prose)).response.selection?.key,'hold');
  assert.throws(()=>selectReference(prose.replace('memo — Reference-only','memo — Reference card: gate = open. Reference-only')),/conflicting/);
});

test('a verified outcome can turn a wrong label into the right label on the next query',async()=>{
  const sample = {columns:['distance','state'],row:[0,null],history:['a','a','b','b','b'].map((label,i)=>({id:'r'+i,values:[i,label]}))};
  const before = await turn('Complete row '+JSON.stringify(sample));
  assert.equal(before.response.completion?.predictions[0].value,'b');
  const outcome = await turn('Observe row {"id":"r5","values":[0,"a"]}',[before]);
  assert.equal(outcome.response.outcome?.[0].correct,false);
  const after = await turn('Complete row [0,null]',[before,outcome]);
  assert.equal(after.response.completion?.predictions[0].value,'a');
});

test('funding trace reconstructs the fitted response for legacy and expanded weights',async()=>{
  const {trainTheta0PINN,traceFunding,predictScenarioCurve}=await import('./pinn');
  for (const [hiddenUnits,interactionInputs,count] of [[12,false,85],[32,true,289]] as const) {
    const model=trainTheta0PINN({hiddenUnits,interactionInputs,epochs:10});
    const trace=traceFunding(model,50);
    assert.equal(trace.units.length,hiddenUnits);
    assert.equal(trace.parameters,count);
    const raw=trace.units.reduce((s,u)=>s+u.contribution,trace.bias);
    assert.equal(raw,trace.raw);
    assert.equal(0.5*Math.log1p(Math.exp(raw)),predictScenarioCurve(model.weights,model.ssm,0.5));
  }
});

test('public Seeds example scores its own held-out row once',async()=>{
  assert.equal((await turn('Reveal the Seeds row')).response.intent,'clarify');
  const predicted=await turn('Test a masked Seeds row');
  assert.equal(predicted.response.completion?.historyRows,108);
  assert.equal(predicted.response.completion?.predictions.length,3);
  const scored=await turn('Reveal the Seeds row',[predicted]);
  assert.equal(scored.response.outcome?.length,3);
  assert.equal(scored.focus?.kind==='observation' && scored.focus.table.history.length,109);
  const again=await turn('Reveal the Seeds row',[predicted,scored]);
  assert.deepEqual(again.response,scored.response);
  const unrelated=await turn('Complete row '+JSON.stringify(table),[predicted]);
  assert.equal((await turn('Reveal the Seeds row',[predicted,unrelated])).response.intent,'clarify');
});
