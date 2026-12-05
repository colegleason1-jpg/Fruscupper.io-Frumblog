import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { EvidenceLedger, leadingEvidence, type Observation } from '../curriculum/evidenceExchange';

const citations=new Set(['AST11','AST12']);
const initial:Observation={caseId:'spectra',source:'lamp',version:1,check:'Reference lamp',record:'AST12',observed:false,reliability:.8,expected:[false,true]};
const newer:Observation={...initial,version:2,observed:true};
function setup(){return new EvidenceLedger('spectra',2,citations)}

test('Only the latest version contributes, independent of transport order and duplicate observers',()=>{
  const left=setup(),right=setup();
  for(const p of [initial,newer,newer])left.receive(p);
  for(const p of [newer,initial])right.receive(p);
  assert.deepEqual(left.probabilities(),right.probabilities());
  assert.equal(left.messages().length,1);
  assert.ok(Math.abs(left.probabilities()[1]-.8)<1e-12);
});
test('Conflicting revisions, invalid likelihoods and unknown citations cannot corrupt an existing decision',()=>{
  const l=setup();l.receive(initial);
  for(const packet of [{...initial,observed:true},{...initial,record:'X99'}, {...initial,reliability:1},
    {...initial,caseId:'other'},{...initial,expected:[true]}]) assert.throws(()=>l.receive(packet));
  assert.equal(l.messages()[0].observed,false);
});
test('A revision identifies the changed premise and accounts for its log-odds contribution',()=>{
  const l=setup();l.receive(initial);const before=l.messages();l.receive(newer);
  const why=leadingEvidence(before,l.messages(),1,0);
  assert.equal(why[0].record,'AST12');assert.equal(why[0].before_version,1);assert.equal(why[0].after_version,2);
  assert.ok(Math.abs(why[0].change_in_log_odds-2*Math.log(4))<1e-12);
});
