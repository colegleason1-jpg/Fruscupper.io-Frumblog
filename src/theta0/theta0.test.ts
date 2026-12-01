import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_POSTS } from '../data/seedPosts';
import { FROZEN_BENCHMARK_CHECKSUM, runFrozenBenchmark } from './benchmark';
import {
  calibrateEmpiricalTelemetry,
  jacobiEigen,
  repairToCorrelation,
} from './calibration';
import { evaluateMathExpression, fuzzySearchPosts, runTheta0Query } from './engine';
import { generateSanitizedHFModelCard } from './modelCard';
import {
  CASCADED_OPTION_TEMPLATES,
  runAllCascadedMonteCarloOptions,
  runCascadedMonteCarloOption,
} from './montecarlo';
import {
  computeFrumscupperSSM,
  DEFAULT_FRUMSCUPPER_TELEMETRY,
  evaluatePINNConvergence,
  physicalRiskReduction,
  predictPINN,
  trainTheta0PINN,
} from './pinn';
import {
  buildConcaveTangents,
  evaluateRiskResponse,
  outerTangentEvaluate,
  solveExactMILP,
} from './solvers';
import { TAXONOMY_PRESETS, validateTaxonomyPayload } from './taxonomy';

test('Frumscupper SSM is contractive and 5-input PINN minimizes data + ODE + concavity + NPV losses', () => {
  const ssm = computeFrumscupperSSM(DEFAULT_FRUMSCUPPER_TELEMETRY, 0.72);
  assert.ok(ssm.spectralRadius > 0 && ssm.spectralRadius < 1.0);
  assert.equal(ssm.stepTrajectory.length, 12);

  const artifact = trainTheta0PINN();
  assert.equal(artifact.metrics.boundaryErrorAtZero, 0);
  assert.ok(artifact.metrics.finalTotalLoss < artifact.metrics.initialTotalLoss);
  assert.ok(artifact.metrics.odeResidualLoss < 0.05);
  assert.ok(artifact.metrics.monotonicityPassRate >= 95);
  assert.ok(artifact.metrics.concavityPassRate >= 90);
  assert.equal(predictPINN(artifact.weights, 0, 0.7, 0.25, 0.85, 0.2).y, 0);
  assert.equal(physicalRiskReduction(-1, 0.7, 0.85, 0.2), 0);

  // Verify lossHistory & convergence telemetry
  assert.ok(artifact.lossHistory.length >= 25);
  assert.equal(artifact.lossHistory[0].epoch, 0);
  assert.equal(
    artifact.lossHistory[artifact.lossHistory.length - 1].epoch,
    artifact.config.epochs - 1
  );
  assert.ok(
    artifact.lossHistory[artifact.lossHistory.length - 1].totalLoss <
      artifact.lossHistory[0].totalLoss
  );
  assert.equal(artifact.convergence.status, 'Converged');
  assert.ok(artifact.convergence.lossReductionPct > 85);
  assert.equal(artifact.convergence.gates.boundaryExact, true);
  assert.equal(artifact.convergence.gates.odeConverged, true);

  const syntheticUnderfitted = evaluatePINNConvergence({
    metrics: {
      ...artifact.metrics,
      initialTotalLoss: 0.5,
      finalTotalLoss: 0.42,
      odeResidualLoss: 0.22,
      monotonicityPassRate: 60,
      concavityPassRate: 50,
    },
    lossHistory: [
      {
        epoch: 0,
        totalLoss: 0.5,
        dataLoss: 0.3,
        odeResidualLoss: 0.22,
        concavityLoss: 0.05,
        monotonicityLoss: 0.05,
        npvConservationLoss: 0.05,
        learningRate: 0.038,
      },
      {
        epoch: 20,
        totalLoss: 0.42,
        dataLoss: 0.25,
        odeResidualLoss: 0.22,
        concavityLoss: 0.04,
        monotonicityLoss: 0.04,
        npvConservationLoss: 0.04,
        learningRate: 0.02,
      },
    ],
    curve: artifact.curve,
  });
  assert.equal(syntheticUnderfitted.status, 'Underfitted');
});

test('Linear, ParameterPower, AllocationConcave tangents, and Exact MILP parity', () => {
  assert.equal(evaluateRiskResponse('linear', 20, 0.5, 0.85), 10);
  assert.equal(evaluateRiskResponse('parameter-power', 16, 0.5, 0.5), 2);
  assert.equal(evaluateRiskResponse('allocation-concave', 16, 0.25, 0.5), 8);

  const tangents = buildConcaveTangents(18.5, 0.85);
  for (const s of [0.05, 0.2, 0.5, 0.8, 1.0]) {
    assert.ok(
      outerTangentEvaluate(tangents, s) + 1e-4 >=
        evaluateRiskResponse('allocation-concave', 18.5, s, 0.85)
    );
  }

  const milp = solveExactMILP({
    taxonomy: TAXONOMY_PRESETS['frumscupper-ai'],
    budget: 240_000,
  });
  assert.equal(milp.bundleDiscountEarned, 18_000);
  assert.ok(milp.objectiveNPV > 0);
  const declinedFinal = milp.allocations.find((a) => a.nodeId === 'final_delivery');
  assert.equal(declinedFinal?.activated, false);
});

test('Empirical calibration, Jacobi eigensolver, and PSD spectral correlation repair', () => {
  const broken = [
    [1.0, 0.9, 0.9, -0.8],
    [0.9, 1.0, 0.9, 0.9],
    [0.9, 0.9, 1.0, 0.9],
    [-0.8, 0.9, 0.9, 1.0],
  ];
  const rep = repairToCorrelation(broken);
  assert.equal(rep.repairApplied, true);
  assert.ok(rep.minEigenvalueBefore < 0);
  assert.ok(rep.minEigenvalueAfter >= 1e-8);
  assert.ok(rep.maxDiagonalDeviation < 1e-7);

  const cal = calibrateEmpiricalTelemetry();
  assert.ok(cal.mleVolatilitySigma > 0.12 && cal.mleVolatilitySigma < 0.35);
  assert.ok(cal.elasticityCiLow <= cal.elasticityBeta);
  assert.ok(cal.elasticityBeta <= cal.elasticityCiHigh);
  const trace = jacobiEigen(cal.empiricalCorrelation).eigenvalues.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(trace - 4) < 1e-4);
});

test('Quantum-grade Halton QMC + Student-t copula reduces P90 SE and preserves E[m]=1', () => {
  const options = runAllCascadedMonteCarloOptions({
    taxonomy: TAXONOMY_PRESETS['frumscupper-ai'],
    iterations: 2000,
    sigma: 0.24,
    seed: 12345,
    shockFamily: 'lognormal',
    samplingMode: 'qmc-antithetic',
  });

  assert.equal(options.length, 5);
  for (const opt of options) {
    assert.ok(opt.iterations >= 1000);
    assert.ok(Math.abs(opt.meanMultiplierCheck - 1.0) < 0.03);
    assert.ok(opt.p10RiskPts <= opt.p50RiskPts);
    assert.ok(opt.p50RiskPts <= opt.p90RiskPts);
    assert.ok(opt.p90RiskPts <= opt.p95RiskPts);
    assert.ok(opt.p95RiskPts <= opt.expectedShortfall95Pts);
    assert.ok(opt.seReductionFactor > 1.0);
  }

  const stud = runCascadedMonteCarloOption({
    template: CASCADED_OPTION_TEMPLATES[2],
    taxonomy: TAXONOMY_PRESETS['frumscupper-ai'],
    iterations: 2000,
    sigma: 0.24,
    seed: 12345,
    shockFamily: 'student-t-copula',
    samplingMode: 'qmc-antithetic',
  });
  assert.ok(Math.abs(stud.meanMultiplierCheck - 1.0) < 0.005);
});

test('Frozen unbiased benchmark THETA0-BENCH-v2.0 passes 20/20 without adversarial LLM safety', () => {
  const report = runFrozenBenchmark();
  assert.equal(report.frozenChecksum, FROZEN_BENCHMARK_CHECKSUM);
  assert.equal(report.totalCases, 20);
  assert.equal(report.passedCases, 20);
  assert.equal(report.overallScore, 100);
  assert.equal(
    report.axisScores.some((a) => /adversarial/i.test(a.axis)),
    false
  );
});

test('Editable taxonomy swaps labels/tags cleanly and generates clean-room HF Model Card', () => {
  const custom = validateTaxonomyPayload({
    id: 'custom-ai',
    name: 'Custom Platform Taxonomy',
    targetPlatform: 'www.frumscupper.com',
    entities: [
      {
        key: 'upstream_source',
        label: 'Edge Gateway',
        tags: ['gateway', 'telegram'],
        unit: 'req/s',
      },
    ],
  });
  assert.ok(custom.taxonomy);
  assert.equal(custom.taxonomy?.entities[0].label, 'Edge Gateway');

  const queryRes = runTheta0Query('taxonomy', SEED_POSTS, custom.taxonomy);
  assert.equal(queryRes.intent, 'taxonomy');
  assert.match(queryRes.reply, /Edge Gateway/);

  assert.equal(evaluateMathExpression('15% of 100000'), 15000);
  assert.ok(fuzzySearchPosts(SEED_POSTS, 'cloudfalre').length > 0);

  const pinn = trainTheta0PINN();
  const benchmark = runFrozenBenchmark();
  const cal = calibrateEmpiricalTelemetry();
  const milp = solveExactMILP({ taxonomy: custom.taxonomy! });
  const mc = runAllCascadedMonteCarloOptions({
    taxonomy: custom.taxonomy!,
    iterations: 1500,
  });
  const card = generateSanitizedHFModelCard({
    pinn,
    benchmark,
    monteCarloOptions: mc,
    taxonomy: custom.taxonomy!,
    calibration: cal,
    milpSummary: milp,
  });
  assert.match(card, /license: apache-2\.0/);
  assert.match(card, /THETA0-BENCH-v2\.0/);
  assert.match(card, /IP & Clean-Room Boundary Statement/);
});
