import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpus } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { buildMilpOptimalTemplate, runCascadedMonteCarloOption } from '../src/theta0/montecarlo.ts';
import { DEFAULT_PRICE_BOOK, solveExactMILP } from '../src/theta0/solvers.ts';
import { TAXONOMY_PRESETS } from '../src/theta0/taxonomy.ts';

const taxonomy = TAXONOMY_PRESETS['frumscupper-ai'];
const responseKinds = ['linear', 'parameter-power', 'allocation-concave'];
const nodes = ['upstream_source', 'sub_assembly', 'regional_hub', 'final_delivery'];
const exposure = { baselineRiskPts: 64, iterations: 10_000, seed: 12345, sigma: 0.24,
  shockFamily: 'student-t-copula', samplingMode: 'qmc-antithetic' };

function median(samples) {
  const sorted = samples.toSorted((a, b) => a - b);
  return Number(sorted[Math.floor(sorted.length / 2)].toFixed(3));
}

export function measureCortex({ solveSamples = 21, simulationSamples = 5 } = {}) {
  const stress = buildMilpOptimalTemplate(taxonomy);
  const cases = [];
  // 240k is the product default. 76k buys the entire sub-assembly intervention before prerequisites.
  for (const budget of [240_000, 76_000]) {
    for (const responseKind of responseKinds) {
      const solve = () => solveExactMILP({ taxonomy, budget, responseKind, exponent: 0.85, baselineRiskPts: 64 });
      const allocation = solve();
      const scales = nodes.map((id) => {
        const node = allocation.allocations.find((entry) => entry.nodeId === id);
        assert.ok(node, 'Missing optimizer node ' + id);
        return node.scale;
      });
      const solveMs = [];
      for (let i = 0; i < solveSamples; i++) {
        const start = performance.now();
        solve();
        solveMs.push(performance.now() - start);
      }
      const template = buildMilpOptimalTemplate(taxonomy, { summary: allocation, budget });
      assert.deepEqual(template.scales, scales);
      const simulate = () => runCascadedMonteCarloOption({ ...exposure, taxonomy, template });
      const { durationMs: warmupMs, ...expected } = simulate();
      const simulationMs = [];
      for (let i = 0; i < simulationSamples; i++) {
        const start = performance.now();
        const { durationMs, ...replay } = simulate();
        simulationMs.push(performance.now() - start);
        assert.deepEqual(replay, expected, 'Every modeled field must replay at the fixed seed.');
      }
      cases.push({ budget, responseKind, scales, grossCapital: allocation.totalCapital,
        discount: allocation.bundleDiscountEarned, netCapital: allocation.netCapital,
        objectiveNPV: allocation.objectiveNPV, optimizerResidualPts: allocation.residualRiskPts,
        simulatorCenterPts: expected.deterministicRiskPts, p50: expected.p50RiskPts, p90: expected.p90RiskPts,
        p95: expected.p95RiskPts, expectedShortfall95: expected.expectedShortfall95Pts,
        solveMedianMs: median(solveMs), simulationMedianMs: median(simulationMs) });
    }
  }
  return { fixture: 'frum-cortex-v1', nodes, priceBook: DEFAULT_PRICE_BOOK, exponent: 0.85,
    ...exposure, cascadeCoupling: stress.cascadeCoupling, correlation: stress.correlationMatrix,
    solveSamples, simulationSamples, cases };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const productCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const dirty = Boolean(execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], { encoding: 'utf8' }).trim());
  console.log(JSON.stringify({ productCommit, dirty, measuredAt: new Date().toISOString(),
    node: process.version, cpu: cpus()[0]?.model, ...measureCortex() }, null, 2));
}
