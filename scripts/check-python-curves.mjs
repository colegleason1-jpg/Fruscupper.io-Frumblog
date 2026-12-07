import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { evaluateRiskResponse } from '../src/theta0/solvers.ts';

const engine = process.argv[2];
if (!engine) throw new Error('Pass the path to a checkout of supply-chain-resilience-engine.');
const script = `
import json, sys
sys.path.insert(0, sys.argv[1])
from response import LinearResponse, ParameterPowerResponse, AllocationConcaveResponse
models = {"linear": LinearResponse(), "parameter-power": ParameterPowerResponse(), "allocation-concave": AllocationConcaveResponse()}
print(json.dumps([[kind, r, x, m, model.evaluate(r, x, m)]
    for kind, model in models.items() for r in (3.1, 13.5, 18.5)
    for x in (0, .25, .45, .85, 1) for m in (.8, 1, 1.2)]))
`;
const result = spawnSync('python3', ['-c', script, resolve(engine, 'engine/src/scrcae/risk')], { encoding: 'utf8' });
if (result.status !== 0) throw new Error(result.stderr || 'Python could not run.');
const cases = JSON.parse(result.stdout);
let maxAbsoluteError = 0;
for (const [kind, risk, scale, macro, expected] of cases) {
  const actual = evaluateRiskResponse(kind, risk, scale, .85, macro);
  const error = Math.abs(actual - expected);
  maxAbsoluteError = Math.max(maxAbsoluteError, error);
  // Binary64 pow/multiplication can round last bits differently across math libraries.
  assert.ok(error <= 8 * Number.EPSILON * Math.max(1, Math.abs(expected)), JSON.stringify({ kind, risk, scale, macro, expected, actual }));
}
assert.equal(cases.length, 135);
console.log(JSON.stringify({ cases: cases.length, maxAbsoluteError }));
