# Theta-0 dialogue and pose replays

Run these blocks from a product checkout at `c4fc93b124a93a2d13da236f123a7aad675b22bb` with the locked dependencies installed. Both replays use the local seed corpus. The timings use a warm Node process and elapsed wall time. The [recorded output](2026-12-03-theta-results.json) preserves the values from the original run. Different machines will produce different timings.

## Conversation routing and batch timing

```sh
node --import tsx --input-type=module <<'JS'
import { performance } from 'node:perf_hooks';
import { SEED_POSTS } from './src/data/seedPosts.ts';
import { evaluateMathExpression, runTheta0Query } from './src/theta0/engine.ts';
import { trainTheta0PINN, predictPINN } from './src/theta0/pinn.ts';

const dialogues = [
  [['15% of 1', 0.15], ['And of 200?', 30], ['Why?', '15 / 100 × 200 = 30']],
  [['What’s 15% of 1', 0.15], ['No, use 10% instead', 0.1]],
  [['What is 12.5 percent of 80?', 10]],
  [['Can you calculate 0.04% of 1?', 0.0004]],
  [['0.04% of 1', 0.0004]],
  [['10% of 1', 0.1]],
  [['And of 200?', 'clarify']],
  [['Search dispatches about 15% of 1', 'search']],
  [['15% of 1', 0.15], ['Filter Architecture', 'filter'], ['And of 200?', 'clarify']],
];

function current(query) {
  const result = runTheta0Query(query, SEED_POSTS);
  if (result.intent === 'math') {
    return Number(result.reply.split(': ')[1].replaceAll(',', ''));
  }
  return result.intent;
}

const display = new Intl.NumberFormat('en-US', {useGrouping:false, maximumSignificantDigits:15});

function percentageConversation() {
  let last;
  return (query) => {
    const text = query.trim().replace(/[’‘]/g, "'").toLowerCase().replace(/[?!]+$/, '');
    const direct = /^(?:(?:what is|what's|can you calculate|calculate)\s+)?(-?\d+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+(-?\d+(?:\.\d+)?)$/.exec(text);
    const newBase = /^and of (-?\d+(?:\.\d+)?)$/.exec(text);
    const newRate = /^no,? use (-?\d+(?:\.\d+)?)\s*% instead$/.exec(text);
    if (direct) {
      last = { rate: Number(direct[1]), base: Number(direct[2]) };
    } else if (newBase || newRate) {
      if (!last) return 'clarify';
      if (newBase) last.base = Number(newBase[1]);
      if (newRate) last.rate = Number(newRate[1]);
    } else if (text === 'why' && last) {
      return last.rate + ' / 100 × ' + last.base + ' = ' + last.result;
    } else {
      last = undefined;
      return current(query);
    }
    last.result = evaluateMathExpression(last.rate + '% of ' + last.base);
    return Number(display.format(last.result));
  };
}

const rows = dialogues.flatMap((dialogue, index) => {
  const trial = percentageConversation();
  return dialogue.map(([input, expected]) => ({
    dialogue: index + 1, input, expected, current: current(input), trial: trial(input),
  }));
});

function medianBatch(run, samples) {
  run();
  const timings = [];
  for (let i = 0; i < samples; i++) {
    const start = performance.now();
    run();
    timings.push(performance.now() - start);
  }
  timings.sort((a, b) => a - b);
  return timings[Math.floor(timings.length / 2)];
}

const question = 'What’s 15% of 1';
const distinctReplies = new Set();
const repeatedRouterMs = medianBatch(() => {
  for (let i = 0; i < 128; i++) distinctReplies.add(runTheta0Query(question, SEED_POSTS).reply);
}, 7);
const fitted = trainTheta0PINN({epochs: 450, odeWeight: 0.65, npvWeight: 0.50, seed: 20261201});
let sum = 0;
const predictionBatchMs = medianBatch(() => {
  for (let i = 0; i < 128; i++) sum += predictPINN(fitted.weights, i / 127, 0.6, 0.4, 0.85, 0.35).y;
}, 101);
if (!Number.isFinite(sum)) throw new Error('Unexpected non-finite PINN prediction');

console.log(JSON.stringify({
  numericalAndRouterSource: 'c4fc93b124a93a2d13da236f123a7aad675b22bb', node: process.version,
  corpus: 'Five repository seed dispatches; no live inputs',
  method: 'Purpose-written diagnostic with nine dialogues. Reference labels are not supplied to either route. No train/test separation or population inference.',
  turns: rows.length, passed: Object.fromEntries(['current', 'trial'].map(name => [name, rows.filter(r => r[name] === r.expected).length])),
  diagnostics: rows,
  repeatedIdenticalQuery: {question, callsPerBatch: 128, warmBatches: 7, distinctReplies: [...distinctReplies], medianWallMs: repeatedRouterMs},
  numericalInference: {inputsPerBatch: 128, warmBatches: 101, oneFittedNetwork: true, parameters: fitted.metrics.parameterCount, medianWallMs: predictionBatchMs},
  externalModelCalls: 0, productionWrites: 0
}, null, 2));
JS
```

## Yaw sweep and pitch control

```sh
node --import tsx --input-type=module <<'JS'
import { createHash } from 'node:crypto';
import { DEFAULT_FRUMSCUPPER_TELEMETRY, computeFrumscupperSSM, trainTheta0PINN, predictPINN } from './src/theta0/pinn.ts';
import { solveExactMILP } from './src/theta0/solvers.ts';
import { runAllCascadedMonteCarloOptions } from './src/theta0/montecarlo.ts';
import { calibrateEmpiricalTelemetry } from './src/theta0/calibration.ts';
import { TAXONOMY_PRESETS } from './src/theta0/taxonomy.ts';

const taxonomy = TAXONOMY_PRESETS['frumscupper-ai'];
const calibration = calibrateEmpiricalTelemetry();
const budget = 240000;
const solverScenario = {budget, summary: solveExactMILP({taxonomy,budget,responseKind:'allocation-concave'})};
const qmc = {taxonomy,calibration,solverScenario,iterations:5000,seed:42016,shockFamily:'lognormal',samplingMode:'qmc-antithetic',sigma:0.24};
const settings = {epochs:450, odeWeight:0.65, npvWeight:0.50, seed:20261201};
function run(yaw, pitch) {
  const telemetry = {...DEFAULT_FRUMSCUPPER_TELEMETRY, orientation:{azimuthDeg:yaw, pitchDeg:pitch, rollDeg:0}};
  const state = computeFrumscupperSSM(telemetry,0.72);
  const fit = trainTheta0PINN(settings,telemetry);
  const policies = runAllCascadedMonteCarloOptions({...qmc,telemetry})
    .map(p=>({name:p.name,p50:p.p50RiskPts,p90:p.p90RiskPts}));
  return {yaw,pitch,knowledgeDensity:state.knowledgeDensityK, modeledQueue:state.queueLoadQ,
    modeledLatencyMs:state.tailLatencyMsL, pinnTotalLoss:fit.metrics.finalTotalLoss, weightFingerprint:createHash('sha256').update(JSON.stringify(fit.weights)).digest('hex'),
    numericPrediction:predictPINN(fit.weights,0.72,state.knowledgeDensityK,state.queueLoadQ,0.85,0.35).y, policies};
}
const rows=[0,60,120,180,240,300].map(yaw=>run(yaw,20));
const control=run(0,45);
console.log(JSON.stringify({source:'c4fc93b124a93a2d13da236f123a7aad675b22bb',inputs:'Frozen default corpus telemetry; allocation scale 0.72; roll zero; seed 42016; UI-default QMC with 5,000 draws per policy; PINN seed 20261201 at 450 epochs, ODE weight 0.65, NPV weight 0.50',rows,control,allYawsAgreeOnP50AndP90:rows.every(r=>JSON.stringify(r.policies)===JSON.stringify(rows[0].policies)),pitchChangedSomeQuantiles:JSON.stringify(rows[0].policies)!==JSON.stringify(control.policies)},null,2));
JS
```
