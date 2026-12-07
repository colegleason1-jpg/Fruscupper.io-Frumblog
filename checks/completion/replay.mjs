// Run from the candidate with node --import tsx checks/completion/replay.mjs DATASET DATA_FILE PRODUCT.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';


const [name, file, product, mode = 'default', foldArg] = process.argv.slice(2);
const config = {
  iris: ['0fed2a99db77ec533a62dc66894d3ec6df3b58b6a8f3cf4a6b47e4086b7f97dc','sepal length,sepal width,petal length,petal width'],
  glass: ['dd67373f4baf2807345df02cbfef2093d342e61ad0d82a4fb79af43ef8ce449d','refractive index,sodium,magnesium,aluminum,silicon,potassium,calcium,barium,iron'],
  seeds: ['1f3f83c0d8485ae9148061389d19628607e3f5660e3d6f40ec9102fb398bb12f','area,perimeter,compactness,length,width,asymmetry,groove length'],
  wine: ['6be6b1203f3d51df0b553a70e57b8a723cd405683958204f96d23d7cd6aea659','alcohol,malic acid,ash,alcalinity,magnesium,total phenols,flavanoids,nonflavanoid phenols,proanthocyanins,color intensity,hue,OD280/OD315,proline']
};
const [digest, features] = config[name];
const hash = v => createHash('sha256').update(v).digest('hex');
const raw = await readFile(file);
assert.equal(hash(raw),digest);
const columns = [...features.split(','),'class'];
const load = path => import(pathToFileURL(resolve(product,path)).href);
const {runWorkbenchTurn} = await load('src/curriculum/workbenchTurn.ts');
const {TAXONOMY_PRESETS} = await load('src/theta0/taxonomy.ts');
const lines = raw.toString().trim().split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
const observations = name==='glass' ? lines.map(s=>s.slice(s.indexOf(',')+1)) : lines;
const rows = [...new Set(observations)].map(line=>{
  const parts = name==='seeds' ? line.split(/\s+/) : line.split(',');
  const label = name==='wine' ? parts.shift() : parts.pop();
  return {id:hash(line),values:[...parts.map(Number),label]};
});
const fold = foldArg===undefined ? null : Number(foldArg);
if (fold!==null) assert.ok(Number.isInteger(fold) && fold>=0 && fold<4);
const balanced = [...rows].sort((a,b)=>a.id.localeCompare(b.id)).slice(0,144);
if (fold!==null) assert.equal(balanced.length,144);
const sample = fold===null ? rows : balanced;
const foldIds = new Set(fold===null ? [] : balanced.slice(fold*36,(fold+1)*36).map(r=>r.id));
const isTest = r => fold===null ? parseInt(r.id.slice(0,2),16)<64 : foldIds.has(r.id);
const history = sample.filter(r=>!isTest(r)).sort((a,b)=>a.id.localeCompare(b.id));
const testRows = sample.filter(isTest), d = columns.length-1;
const avg = v=>v.reduce((a,b)=>a+b,0)/v.length;
const means = columns.slice(0,d).map((_,i)=>avg(history.map(h=>h.values[i])));
const scales = means.map((m,i)=>Math.sqrt(avg(history.map(h=>(h.values[i]-m)**2))));
const labels = [...new Set(history.map(h=>h.values[d]))].sort();
const priors = labels.map(l=>avg(history.map(h=>Number(h.values[d]===l))));
const candidateSha = execFileSync('git',['-C',product,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
const report = {name,fold,mode,product:candidateSha,digest,history:history.length,test:testRows.length,arms:{},serialMismatches:0,geometries:{},cases:[]};
function score(arm, output, actual, hidden) {
  const s = report.arms[arm] ??= {returned:0,correct:0,brierSum:0,errorSum:0,numericCells:0};
  if (!output) return;
  const {value,probabilities} = output.find(p=>p.column==='class');
  s.returned++; s.correct += Number(value===actual[d]);
  s.brierSum += labels.reduce((sum,l)=>sum+(probabilities[l]-Number(l===actual[d]))**2,0);
  for (const i of hidden) {
    const predicted = output.find(p=>p.column===columns[i]).value;
    s.errorSum += Math.abs(actual[i]-predicted)/scales[i]; s.numericCells++;
  }
}
const past = [];
const stream = mode==='feedback';
if (stream) testRows.sort((a,b)=>a.id.localeCompare(b.id));
for (const {id,values:actual} of testRows) {
  const order = means.map((_,i)=>i).sort((a,b)=>hash(id+'/'+a).localeCompare(hash(id+'/'+b)));
  const cut = fold===null ? Math.ceil(d/2) : d-2, visible = order.slice(0,cut), hidden = order.slice(cut);
  visible.sort((a,b)=>a-b);
  const row = actual.map((v,i)=>visible.includes(i) ? v : null);
  const table = {columns,row,history};
  const query = (mode==='adaptive' ? 'Fit row ' : 'Complete row ')+JSON.stringify(stream && past.length ? row : table);
  const answer = await runWorkbenchTurn(query,[],TAXONOMY_PRESETS['frumscupper-ai'],past);
  const output = answer.response.completion?.predictions;
  score('workbench',output,actual,hidden);
  // Independently compute both controls without using the candidate's fitting or ranking code.
  const distances = history.map(h=>({h,dist:visible.reduce((s,i)=>s+((row[i]-h.values[i])/scales[i])**2,0)}));
  distances.sort((a,b)=>a.dist-b.dist || a.h.id.localeCompare(b.h.id));
  const near = distances.slice(0,5).map(item=>item.h);
  for (const arm of ['history','fiveNeighbors']) {
    const p = labels.map((label,i)=>arm==='history' ? priors[i] : (near.filter(h=>h.values[d]===label).length+priors[i])/6);
    const predictions = hidden.map(i=>({column:columns[i],value:arm==='history' ? means[i] : avg(near.map(h=>h.values[i]))}));
    predictions.push({column:'class',value:labels[p.indexOf(Math.max(...p))],probabilities:Object.fromEntries(labels.map((l,i)=>[l,p[i]]))});
    if (mode==='default' && output && arm==='fiveNeighbors') {
      for (const reference of predictions) {
        const decision = output.find(p=>p.column===reference.column);
        assert.equal(decision.value,reference.value);
        if (reference.probabilities) assert.deepEqual(decision.probabilities,reference.probabilities);
      }
    }
    score(arm,predictions,actual,hidden);
  }
  if (output) {
    const {completeObservation} = await load('src/theta0/observation.ts');
    const serial = completeObservation(answer.focus.table,{serial:true,adaptive:mode==='adaptive'}).predictions;
    report.serialMismatches += Number(JSON.stringify(output)!==JSON.stringify(serial));
    for (const p of output) report.geometries[p.geometry] = (report.geometries[p.geometry]??0)+1;
  }
  if (stream) {
    assert.ok(output);
    const observed = await runWorkbenchTurn('Observe row '+JSON.stringify({id,values:actual}),[],TAXONOMY_PRESETS['frumscupper-ai'],[answer]);
    assert.equal(observed.focus.table.history.length,history.length+report.cases.length+1);
    assert.equal(observed.response.outcome.length,hidden.length+1);
    for (const metric of observed.response.outcome) {
      const expected = actual[columns.indexOf(metric.column)];
      assert.equal(metric.observed,expected);
      if (typeof expected==='number') assert.equal(metric.absoluteError,Math.abs(metric.predicted-expected));
      else {
        const p = output.find(v=>v.column===metric.column).probabilities;
        assert.equal(metric.correct,expected===metric.predicted);
        assert.ok(Math.abs(metric.brier-labels.reduce((s,l)=>s+(p[l]-Number(l===expected))**2,0))<1e-12);
      }
    }
    past.splice(0,past.length,observed);
  }
  report.cases.push({id,visible,actual:hidden.concat(d).map(i=>actual[i]),fields:hidden.concat(d).map(i=>columns[i]),
    predicted:output ? hidden.concat(d).map(i=>output.find(p=>p.column===columns[i]).value) : null,
    classProbabilities:output?.find(p=>p.column==='class').probabilities});
}
for (const s of Object.values(report.arms)) {
  s.brier=s.returned ? s.brierSum/s.returned : null;
  s.normalizedMAE=s.numericCells ? s.errorSum/s.numericCells : null;
  delete s.brierSum; delete s.errorSum;
}
console.log(JSON.stringify(report,null,2));
