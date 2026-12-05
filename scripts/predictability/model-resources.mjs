import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { trainTheta0PINN } from '../../src/theta0/pinn.ts';
import { TAXONOMY_PRESETS } from '../../src/theta0/taxonomy.ts';
import { runAllCascadedMonteCarloOptions } from '../../src/theta0/montecarlo.ts';
const clock=performance.now();
const pinn=trainTheta0PINN();
const weightValues=[...pinn.weights.w1.flat(),...pinn.weights.b1,...pinn.weights.w2,pinn.weights.b2];
if(weightValues.length!==pinn.metrics.parameterCount)throw Error('Weight count disagrees with model');
const weightBytes=Buffer.alloc(8*weightValues.length);weightValues.forEach((v,i)=>weightBytes.writeDoubleLE(v,8*i));const rows=[];
for(const seed of [11,41,89])for(const samplingMode of ['qmc-antithetic','prng']){
  const trial=runAllCascadedMonteCarloOptions({taxonomy:TAXONOMY_PRESETS['frumscupper-ai'],iterations:2048,seed,samplingMode});
  for(const t of trial)rows.push({seed,sampling_mode:samplingMode,id:t.id,p50_risk_points:t.p50RiskPts,p90_risk_points:t.p90RiskPts,p90_standard_error_points:t.p90StandardErrorPts});
}
const result={pinn:{inputs:5,hidden_units:12,outputs:1,parameter_count:weightValues.length,numeric_weights_fp64_bytes:weightBytes.length,
  weights_sha256:createHash('sha256').update(weightBytes).digest('hex'),epochs:pinn.metrics.epochs,data_loss:pinn.metrics.dataLoss,output:'scalar risk response'},
  risk_simulation:{iterations_per_option:2048,rows,scope:'Synthetic risk units from the existing product scenarios, separately from text and decision probability.'}};
await writeFile(process.argv[2],JSON.stringify(result,null,2)+'\n');
console.log(result.pinn.parameter_count,'weights;',rows.length,'risk-scenario results;',Math.round(performance.now()-clock),'ms');
