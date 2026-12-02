import assert from 'node:assert/strict';
import test from 'node:test';
import { measureCortex } from '../scripts/backtest.mjs';
import { runFrozenBenchmark } from '../src/theta0/benchmark.ts';
import { runAllCascadedMonteCarloOptions } from '../src/theta0/montecarlo.ts';
import { solveExactMILP } from '../src/theta0/solvers.ts';
import { TAXONOMY_PRESETS } from '../src/theta0/taxonomy.ts';

const capital = [82_000, 76_000, 68_000, 98_000];
const risk = [18.5, 16, 13.5, 3.1];
const days = [6.5, 9, 5.5, 1.2];
const carbon = [12, 9, 7, 18];
const levels = [0, .25, .45, .65, .85, 1];
const annuity = [1, 2, 3, 4, 5].reduce((total, year) => total + 1 / 1.1 ** year, 0);

// Independent whole-grid oracle using the original four-node price book.
function enumerateBest(budget, kind) {
  let best = -Infinity;
  for (let code = 0; code < levels.length ** 4; code++) {
    const s = capital.map((_, i) => levels[Math.floor(code / levels.length ** i) % levels.length]);
    if (s[1] > s[0] || s[3] > s[2] || (s[3] > 0 && s[3] < .35)) continue;
    const cost = capital.reduce((sum, dollars, i) => sum + dollars * s[i], 0) - (s[0] && s[1] ? 18_000 : 0);
    if (cost > budget) continue;
    const benefit = s.reduce((total, x, i) => {
      let points = risk[i] * x;
      if (kind === 'parameter-power') points = risk[i] ** .85 * x;
      if (kind === 'allocation-concave') points = risk[i] * x ** .85;
      return total + 4200 * points + x * (1450 * days[i] - 95 * carbon[i]);
    }, 0);
    best = Math.max(best, benefit * annuity - cost);
  }
  return Math.round(best);
}

test('ALLOCATION: selected policies fit the budget and attain the best feasible modeled value', () => {
  const { cases } = measureCortex({ solveSamples: 1, simulationSamples: 1 });
  for (const row of cases) {
    assert.equal(row.objectiveNPV, enumerateBest(row.budget, row.responseKind));
    assert.equal(row.grossCapital, row.scales.reduce((sum, x, i) => sum + x * capital[i], 0));
    assert.equal(row.discount, row.scales[0] && row.scales[1] ? 18_000 : 0);
    assert.equal(row.netCapital, row.grossCapital - row.discount);
    assert.ok(row.netCapital <= row.budget && row.scales[1] <= row.scales[0] && row.scales[3] <= row.scales[2]);
    assert.ok(row.p50 <= row.p90 && row.p90 <= row.p95 && row.p95 <= row.expectedShortfall95);
    const expected = row.budget === 240_000 ? [17.14, 25.54] :
      row.responseKind === 'allocation-concave' ? [43.47, 47.34] : [43.53, 48.08];
    assert.deepEqual([row.p50, row.p90], expected, 'Frozen v1 seed and displayed risk-point precision.');
  }
});

test('COUPLING: the simulation consumes the selected optimizer policy', () => {
  const taxonomy = TAXONOMY_PRESETS['frumscupper-ai'];
  const run = (budget) => {
    const summary = solveExactMILP({ taxonomy, budget });
    const options = runAllCascadedMonteCarloOptions({ taxonomy, solverScenario: { budget, summary }, iterations: 1000 });
    return options.find((option) => option.id === 'milp-exact-optimal');
  };
  const unfunded = run(0);
  assert.equal(unfunded.p50RiskPts, 64);
  assert.equal(unfunded.p90RiskPts, 64);
  assert.equal(unfunded.capitalCostIndex, 0);
  assert.ok(run(240_000).p90RiskPts < unfunded.p90RiskPts);
});

test('BENCHMARK: all cases in the recorded specification pass on this edition', () => {
  const result = runFrozenBenchmark();
  assert.equal(result.frozenChecksum, 'fnv1a-82d3c4de');
  assert.equal(result.totalCases, 20);
  assert.equal(result.passedCases, 20);
});
