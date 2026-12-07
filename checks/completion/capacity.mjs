import assert from 'node:assert/strict';
import {trainTheta0PINN,predictPINN,physicalFrumscupperResponse,analyticalOdeDerivative} from '../../src/theta0/pinn.ts';
import {execFileSync} from 'node:child_process';

const stage=process.argv[2];
assert.ok(['development','confirmation'].includes(stage));
function radical(index,base) {
  let result=0,place=1/base;
  while (index) {
    result+=(index%base)*place;
    index=Math.floor(index/base); place/=base;
  }
  return result;
}
const offset=stage==='development' ? 0 : 144;
const cases=Array.from({length:144},(_,i)=>{
  const u=[2,3,5,7,11].map(b=>radical(i+offset+1,b));
  return [.035+.93*u[0],.35+.55*u[1],.15+.6*u[2],.7+.25*u[3],.8*u[4]];
});
const runs=[];
for (const [hiddenUnits,interactionInputs] of [[12,false],[24,false],[24,true],[32,true]]) {
  for (let i=0;i<4;i++) {
    const seed=20261201+i+(stage==='development' ? 0 : 4);
    const start=performance.now();
    const model=trainTheta0PINN({hiddenUnits,interactionInputs,epochs:280,seed});
    const trainMs=performance.now()-start;
    let worst=0,sum=0,slopeSum=0,negativeSlopes=0,boundaryErrors=0;
    for (const [x,...state] of cases) {
      const y=s=>predictPINN(model.weights,s,...state).y;
      const err=Math.abs(y(x)-physicalFrumscupperResponse(x,...state))*100;
      const slope=(y(x+.0001)-y(x-.0001))/.0002;
      sum+=err; worst=Math.max(worst,err);
      slopeSum+=Math.abs(slope-analyticalOdeDerivative(x,...state));
      negativeSlopes+=Number(slope<0); boundaryErrors+=Number(y(0)!==0);
    }
    runs.push({seed,hiddenUnits,interactionInputs,parameters:model.metrics.parameterCount,
      responseMAE:sum/cases.length,worst,slopeMAE:slopeSum/cases.length,negativeSlopes,boundaryErrors,trainMs});
  }
}
console.log(JSON.stringify({stage,product:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),cases:cases.length,runs},null,2));
