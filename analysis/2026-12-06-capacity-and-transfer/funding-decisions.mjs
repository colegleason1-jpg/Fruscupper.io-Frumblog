// Compare the resolver's actual displayed allocation against the smallest 0.1% step satisfying the governing law.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const dir=process.argv[2],load=p=>import(pathToFileURL(resolve(dir,p)).href);
const {trainTheta0PINN,physicalFrumscupperResponse}=await load('src/theta0/pinn.ts');
const {exploreFunding}=await load('src/theta0/scenarioDialogue.ts');
const rows=[];
for (const [hiddenUnits,interactionInputs] of [[12,false],[32,true]]) {
  for(let seed=20261205;seed<=20261208;seed++) {
    const model=trainTheta0PINN({hiddenUnits,interactionInputs,seed,epochs:280});
    const k=Math.max(.35,Math.min(.9,model.ssm.knowledgeDensityK));
    const q=Math.max(.15,Math.min(.85,model.ssm.queueLoadQ));
    const curve=Array.from({length:1001},(_,i)=>physicalFrumscupperResponse(i/1000,k,q,.85,.35));
    for(let j=1;j<=36;j++) {
      const target=100*j/37,expected=curve.findIndex(y=>y>=curve[1000]*target/100)/1000;
      const actual=exploreFunding(model,target,128);
      assert.ok('scale' in actual && actual.response>=actual.goal);
      rows.push({seed,parameters:model.metrics.parameterCount,target,expected,actual:actual.scale,
        errorInFundingPoints:100*Math.abs(expected-actual.scale)});
    }
  }
}
console.log(JSON.stringify(rows));
