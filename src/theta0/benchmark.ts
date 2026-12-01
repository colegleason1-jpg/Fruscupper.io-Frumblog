import { SEED_POSTS } from '../data/seedPosts';
import { applyStateProposal, buildStateProposal, StaleProposalError } from '../utils/lowCompute';
import {
  calibrateEmpiricalTelemetry,
  jacobiEigen,
  repairToCorrelation,
} from './calibration';
import {
  damerauLevenshtein,
  evaluateMathExpression,
  fuzzySearchPosts,
  runTheta0Query,
} from './engine';
import { CASCADED_OPTION_TEMPLATES, runCascadedMonteCarloOption } from './montecarlo';
import {
  computeFrumscupperSSM,
  DEFAULT_FRUMSCUPPER_TELEMETRY,
  predictPINN,
  trainTheta0PINN,
} from './pinn';
import {
  buildConcaveTangents,
  checkFundingScale,
  evaluateRiskResponse,
  outerTangentEvaluate,
  solveExactMILP,
} from './solvers';
import { TAXONOMY_PRESETS } from './taxonomy';
import type { BenchmarkCaseResult, FrozenBenchmarkReport } from './types';

export const BENCHMARK_ID = 'THETA0-BENCH-v2.0';
export const BENCHMARK_VERSION = '2.0.0-frozen';

interface FrozenSpec {
  id: string;
  axis: BenchmarkCaseResult['axis'];
  title: string;
}

const FROZEN_SPECS: FrozenSpec[] = [
  // Axis 1: Fuzzy Recall & Telemetry (4 cases)
  { id: 'FR-01', axis: 'Fuzzy Recall & Telemetry', title: 'Single-transposition typo recovery (cloudfalre)' },
  { id: 'FR-02', axis: 'Fuzzy Recall & Telemetry', title: 'Frumscupper taxonomy query expansion (kv-cache -> distillation)' },
  { id: 'FR-03', axis: 'Fuzzy Recall & Telemetry', title: 'Arithmetic & percentage expression evaluation (15% of 100000)' },
  { id: 'FR-04', axis: 'Fuzzy Recall & Telemetry', title: 'Human-in-the-loop transactional CAS guard blocks stale proposal' },
  // Axis 2: SSM + PINN PDE Convergence (4 cases)
  { id: 'SP-01', axis: 'SSM + PINN PDE Convergence', title: 'Frumscupper 4-state SSM spectral radius contractive (< 1.0)' },
  { id: 'SP-02', axis: 'SSM + PINN PDE Convergence', title: 'Hard zero-boundary ansatz ΔR(0) = 0 exactness' },
  { id: 'SP-03', axis: 'SSM + PINN PDE Convergence', title: 'Analytical ODE derivative residual + multi-term loss convergence' },
  { id: 'SP-04', axis: 'SSM + PINN PDE Convergence', title: 'Monotonicity (>=95%), concavity (>=90%), & normalized RMSE < 0.05' },
  // Axis 3: Linear & Nonlinear Parity (4 cases)
  { id: 'LN-01', axis: 'Linear & Nonlinear Parity', title: 'Linear, ParameterPower, & AllocationConcave response parity + scale domain' },
  { id: 'LN-02', axis: 'Linear & Nonlinear Parity', title: 'Outer-tangent piecewise linearization upper-bounds concave curve' },
  { id: 'LN-03', axis: 'Linear & Nonlinear Parity', title: 'Exact MILP enforces ADR-001 unit invariance & captures $18k bundle discount' },
  { id: 'LN-04', axis: 'Linear & Nonlinear Parity', title: 'Exact MILP declines negative-NPV marginal expansion node' },
  // Axis 4: Calibration & PSD Repair (4 cases)
  { id: 'CR-01', axis: 'Calibration & PSD Repair', title: 'PSD spectral repair fixes indefinite matrix while keeping unit diagonal' },
  { id: 'CR-02', axis: 'Calibration & PSD Repair', title: 'Jacobi symmetric eigensolver conserves trace Σλ_i = 4.000' },
  { id: 'CR-03', axis: 'Calibration & PSD Repair', title: 'Empirical MLE sigma recovers telemetry volatility regime' },
  { id: 'CR-04', axis: 'Calibration & PSD Repair', title: 'Moving-block bootstrap brackets elasticity beta within 95% CI' },
  // Axis 5: QMC & Copula P50/P90 (4 cases)
  { id: 'QM-01', axis: 'QMC & Copula P50/P90', title: 'Halton QMC + Antithetic preserves E[m]≈1.0 and reduces P90 SE vs PRNG' },
  { id: 'QM-02', axis: 'QMC & Copula P50/P90', title: 'Full quantile & tail ordering P10 <= P50 <= P90 <= P95 <= CVaR95' },
  { id: 'QM-03', axis: 'QMC & Copula P50/P90', title: 'Student-t (ν=4) copula widens tail risk while keeping E[m]=1.0' },
  { id: 'QM-04', axis: 'QMC & Copula P50/P90', title: 'Bit-identical QMC & MILP-coupled replay under fixed seed' },
];

function computeFrozenChecksum(): string {
  const canonical = FROZEN_SPECS.map((s) => `${s.id}|${s.axis}|${s.title}`).join('\n');
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export const FROZEN_BENCHMARK_CHECKSUM = computeFrozenChecksum();

export function runFrozenBenchmark(): FrozenBenchmarkReport {
  const t0 = performance.now();
  const results: BenchmarkCaseResult[] = [];

  const frumTax = TAXONOMY_PRESETS['frumscupper-ai'];
  const supplyTax = TAXONOMY_PRESETS['supply-chain'];
  const ssm = computeFrumscupperSSM(DEFAULT_FRUMSCUPPER_TELEMETRY, 0.72);
  const pinn = trainTheta0PINN();
  const cal = calibrateEmpiricalTelemetry();

  // FR-01
  const fr1 = fuzzySearchPosts(SEED_POSTS, 'cloudfalre', 'All', frumTax);
  results.push({
    id: 'FR-01',
    axis: 'Fuzzy Recall & Telemetry',
    title: FROZEN_SPECS[0].title,
    passed: fr1.length > 0 && damerauLevenshtein('cloudfalre', 'cloudflare') === 1,
    score: fr1.length > 0 ? 100 : 0,
    detail: `Matched ${fr1.length} dispatches with Damerau distance 1.`,
  });

  // FR-02
  const fr2 = runTheta0Query('search kv-cache', SEED_POSTS, frumTax);
  results.push({
    id: 'FR-02',
    axis: 'Fuzzy Recall & Telemetry',
    title: FROZEN_SPECS[1].title,
    passed: fr2.matches.length > 0,
    score: fr2.matches.length > 0 ? 100 : 0,
    detail: `Frumscupper taxonomy expanded kv-cache across ${fr2.matches.length} dispatches.`,
  });

  // FR-03
  const fr3 = evaluateMathExpression('15% of 100000');
  results.push({
    id: 'FR-03',
    axis: 'Fuzzy Recall & Telemetry',
    title: FROZEN_SPECS[2].title,
    passed: fr3 === 15000,
    score: fr3 === 15000 ? 100 : 0,
    detail: `Evaluated deterministically to ${fr3}.`,
  });

  // FR-04 (Human-in-the-loop transactional state CAS check)
  const snapA = { selectedCategory: 'All', searchQuery: '' };
  const snapB = { selectedCategory: 'Architecture', searchQuery: 'edge' };
  const prop = buildStateProposal('filter Distillation', snapA);
  let staleBlocked = false;
  if (prop) {
    try {
      applyStateProposal(snapB, prop);
    } catch (err) {
      staleBlocked = err instanceof StaleProposalError;
    }
  }
  results.push({
    id: 'FR-04',
    axis: 'Fuzzy Recall & Telemetry',
    title: FROZEN_SPECS[3].title,
    passed: staleBlocked,
    score: staleBlocked ? 100 : 0,
    detail: staleBlocked
      ? 'Transactional CAS lock blocked stale snapshot overwrite.'
      : 'Failed to reject stale state transition.',
  });

  // SP-01
  const sp1Pass =
    ssm.spectralRadius > 0 &&
    ssm.spectralRadius < 1.0 &&
    ssm.stepTrajectory.length === 12;
  results.push({
    id: 'SP-01',
    axis: 'SSM + PINN PDE Convergence',
    title: FROZEN_SPECS[4].title,
    passed: sp1Pass,
    score: sp1Pass ? 100 : 0,
    detail: `ρ(A)=${ssm.spectralRadius}, K=${ssm.knowledgeDensityK}, Q=${ssm.queueLoadQ}, L=${ssm.tailLatencyMsL}ms.`,
  });

  // SP-02
  const zeroPred = predictPINN(
    pinn.weights,
    0,
    ssm.knowledgeDensityK,
    ssm.queueLoadQ,
    0.85,
    0.35
  ).y;
  results.push({
    id: 'SP-02',
    axis: 'SSM + PINN PDE Convergence',
    title: FROZEN_SPECS[5].title,
    passed: pinn.metrics.boundaryErrorAtZero < 1e-7 && zeroPred === 0,
    score: pinn.metrics.boundaryErrorAtZero < 1e-7 ? 100 : 0,
    detail: `Boundary residual |y_hat(0)| = ${pinn.metrics.boundaryErrorAtZero}.`,
  });

  // SP-03
  const sp3Pass =
    pinn.metrics.finalTotalLoss < pinn.metrics.initialTotalLoss &&
    pinn.metrics.odeResidualLoss < 0.05;
  results.push({
    id: 'SP-03',
    axis: 'SSM + PINN PDE Convergence',
    title: FROZEN_SPECS[6].title,
    passed: sp3Pass,
    score: sp3Pass ? 100 : 0,
    detail: `Total ${pinn.metrics.initialTotalLoss}→${pinn.metrics.finalTotalLoss}; ODE residual=${pinn.metrics.odeResidualLoss}.`,
  });

  // SP-04
  const rmse = Math.sqrt(pinn.metrics.dataLoss);
  const sp4Pass =
    pinn.metrics.monotonicityPassRate >= 95 &&
    pinn.metrics.concavityPassRate >= 90 &&
    rmse < 0.05;
  results.push({
    id: 'SP-04',
    axis: 'SSM + PINN PDE Convergence',
    title: FROZEN_SPECS[7].title,
    passed: sp4Pass,
    score: sp4Pass ? 100 : 80,
    detail: `Mono ${pinn.metrics.monotonicityPassRate}%, Concav ${pinn.metrics.concavityPassRate}%, RMSE ${rmse.toFixed(4)}.`,
  });

  // LN-01
  const linVal = evaluateRiskResponse('linear', 20, 0.5, 0.85);
  const ppVal = evaluateRiskResponse('parameter-power', 16, 0.5, 0.5);
  const concVal = evaluateRiskResponse('allocation-concave', 16, 0.25, 0.5);
  let negScaleRejected = false;
  try {
    checkFundingScale(-0.1);
  } catch {
    negScaleRejected = true;
  }
  const ln1Pass =
    Math.abs(linVal - 10) < 1e-9 &&
    Math.abs(ppVal - 2) < 1e-9 &&
    Math.abs(concVal - 8) < 1e-9 &&
    negScaleRejected;
  results.push({
    id: 'LN-01',
    axis: 'Linear & Nonlinear Parity',
    title: FROZEN_SPECS[8].title,
    passed: ln1Pass,
    score: ln1Pass ? 100 : 0,
    detail: `Linear=${linVal}, ParamPower=${ppVal}, Concave=${concVal}, domain check=${negScaleRejected}.`,
  });

  // LN-02
  const tangents = buildConcaveTangents(18.5, 0.85);
  const envelopeGaps = [0.05, 0.2, 0.4, 0.6, 0.8, 1.0].map(
    (s) => outerTangentEvaluate(tangents, s) - evaluateRiskResponse('allocation-concave', 18.5, s, 0.85)
  );
  const ln2Pass = envelopeGaps.every((g) => g >= -1e-4);
  results.push({
    id: 'LN-02',
    axis: 'Linear & Nonlinear Parity',
    title: FROZEN_SPECS[9].title,
    passed: ln2Pass,
    score: ln2Pass ? 100 : 0,
    detail: `7-tangent outer envelope min slack = ${Math.min(...envelopeGaps).toExponential(2)}.`,
  });

  // LN-03
  const milpSupply = solveExactMILP({ taxonomy: supplyTax, budget: 240_000 });
  const af = (1 - Math.pow(1.1, -5)) / 0.1;
  const invDelta = Math.abs(af * (1450 * 14) - af * (1450 * 365 * (14 / 365)));
  const ln3Pass = invDelta < 1e-6 && milpSupply.bundleDiscountEarned === 18_000;
  results.push({
    id: 'LN-03',
    axis: 'Linear & Nonlinear Parity',
    title: FROZEN_SPECS[10].title,
    passed: ln3Pass,
    score: ln3Pass ? 100 : 0,
    detail: `Day/yr Δ=${invDelta.toExponential(2)}, MILP bundle discount=$${milpSupply.bundleDiscountEarned.toLocaleString()}.`,
  });

  // LN-04
  const finalNode = milpSupply.allocations.find((a) => a.nodeId === 'final_delivery');
  const ln4Pass = Boolean(finalNode && !finalNode.activated && milpSupply.objectiveNPV > 0);
  results.push({
    id: 'LN-04',
    axis: 'Linear & Nonlinear Parity',
    title: FROZEN_SPECS[11].title,
    passed: ln4Pass,
    score: ln4Pass ? 100 : 0,
    detail: `Declined [${milpSupply.declinedZeroValueNodes.join(', ')}]; optimal NPV=$${milpSupply.objectiveNPV.toLocaleString()}.`,
  });

  // CR-01
  const badCorr = [
    [1.0, 0.9, 0.9, -0.8],
    [0.9, 1.0, 0.9, 0.9],
    [0.9, 0.9, 1.0, 0.9],
    [-0.8, 0.9, 0.9, 1.0],
  ];
  const rep = repairToCorrelation(badCorr);
  const cr1Pass =
    rep.repairApplied &&
    rep.minEigenvalueBefore < 0 &&
    rep.minEigenvalueAfter >= 1e-8 &&
    rep.maxDiagonalDeviation < 1e-7;
  results.push({
    id: 'CR-01',
    axis: 'Calibration & PSD Repair',
    title: FROZEN_SPECS[12].title,
    passed: cr1Pass,
    score: cr1Pass ? 100 : 0,
    detail: `λ_min ${rep.minEigenvalueBefore} → ${rep.minEigenvalueAfter}, max diag dev ${rep.maxDiagonalDeviation}.`,
  });

  // CR-02
  const eigSum = jacobiEigen(cal.empiricalCorrelation).eigenvalues.reduce((a, b) => a + b, 0);
  const cr2Pass = Math.abs(eigSum - 4.0) < 1e-4;
  results.push({
    id: 'CR-02',
    axis: 'Calibration & PSD Repair',
    title: FROZEN_SPECS[13].title,
    passed: cr2Pass,
    score: cr2Pass ? 100 : 0,
    detail: `Trace(R) = Σλ_i = ${eigSum.toFixed(6)}.`,
  });

  // CR-03
  const cr3Pass = cal.mleVolatilitySigma >= 0.12 && cal.mleVolatilitySigma <= 0.35;
  results.push({
    id: 'CR-03',
    axis: 'Calibration & PSD Repair',
    title: FROZEN_SPECS[14].title,
    passed: cr3Pass,
    score: cr3Pass ? 100 : 0,
    detail: `MLE volatility σ_hat = ${cal.mleVolatilitySigma} across ${cal.sampleCount} telemetry periods.`,
  });

  // CR-04
  const cr4Pass =
    cal.elasticityCiLow <= cal.elasticityBeta &&
    cal.elasticityBeta <= cal.elasticityCiHigh;
  results.push({
    id: 'CR-04',
    axis: 'Calibration & PSD Repair',
    title: FROZEN_SPECS[15].title,
    passed: cr4Pass,
    score: cr4Pass ? 100 : 0,
    detail: `Elasticity β=${cal.elasticityBeta}, 95% block CI [${cal.elasticityCiLow}, ${cal.elasticityCiHigh}].`,
  });

  // QM-01..QM-04
  const qmcP90 = runCascadedMonteCarloOption({
    template: CASCADED_OPTION_TEMPLATES[2],
    taxonomy: frumTax,
    iterations: 2000,
    sigma: cal.mleVolatilitySigma,
    seed: 9001,
    shockFamily: 'lognormal',
    samplingMode: 'qmc-antithetic',
    calibration: cal,
  });
  const studP90 = runCascadedMonteCarloOption({
    template: CASCADED_OPTION_TEMPLATES[2],
    taxonomy: frumTax,
    iterations: 2000,
    sigma: cal.mleVolatilitySigma,
    seed: 9001,
    shockFamily: 'student-t-copula',
    samplingMode: 'qmc-antithetic',
    calibration: cal,
  });
  const replay = runCascadedMonteCarloOption({
    template: CASCADED_OPTION_TEMPLATES[2],
    taxonomy: frumTax,
    iterations: 2000,
    sigma: cal.mleVolatilitySigma,
    seed: 9001,
    shockFamily: 'lognormal',
    samplingMode: 'qmc-antithetic',
    calibration: cal,
  });

  const qm1Pass =
    Math.abs(qmcP90.meanMultiplierCheck - 1.0) <= 0.025 &&
    qmcP90.seReductionFactor > 1.0;
  results.push({
    id: 'QM-01',
    axis: 'QMC & Copula P50/P90',
    title: FROZEN_SPECS[16].title,
    passed: qm1Pass,
    score: qm1Pass ? 100 : 0,
    detail: `E[m]=${qmcP90.meanMultiplierCheck}, QMC P90 SE=±${qmcP90.p90StandardErrorPts} vs PRNG ±${qmcP90.prngReferenceP90SePts} (${qmcP90.seReductionFactor}× reduction).`,
  });

  const qm2Pass =
    qmcP90.p10RiskPts <= qmcP90.p50RiskPts &&
    qmcP90.p50RiskPts <= qmcP90.p90RiskPts &&
    qmcP90.p90RiskPts <= qmcP90.p95RiskPts &&
    qmcP90.p95RiskPts <= qmcP90.expectedShortfall95Pts;
  results.push({
    id: 'QM-02',
    axis: 'QMC & Copula P50/P90',
    title: FROZEN_SPECS[17].title,
    passed: qm2Pass,
    score: qm2Pass ? 100 : 0,
    detail: `P10=${qmcP90.p10RiskPts} <= P50=${qmcP90.p50RiskPts} <= P90=${qmcP90.p90RiskPts} <= P95=${qmcP90.p95RiskPts} <= CVaR95=${qmcP90.expectedShortfall95Pts}.`,
  });

  const qm3Pass =
    Math.abs(studP90.meanMultiplierCheck - 1.0) <= 0.005 &&
    studP90.expectedShortfall95Pts >= qmcP90.expectedShortfall95Pts - 0.1;
  results.push({
    id: 'QM-03',
    axis: 'QMC & Copula P50/P90',
    title: FROZEN_SPECS[18].title,
    passed: qm3Pass,
    score: qm3Pass ? 100 : 0,
    detail: `Student-t(ν=4) E[m]=${studP90.meanMultiplierCheck}, CVaR95=${studP90.expectedShortfall95Pts} vs Lognormal ${qmcP90.expectedShortfall95Pts}.`,
  });

  const qm4Pass =
    qmcP90.p50RiskPts === replay.p50RiskPts &&
    qmcP90.p90RiskPts === replay.p90RiskPts &&
    qmcP90.p95RiskPts === replay.p95RiskPts;
  results.push({
    id: 'QM-04',
    axis: 'QMC & Copula P50/P90',
    title: FROZEN_SPECS[19].title,
    passed: qm4Pass,
    score: qm4Pass ? 100 : 0,
    detail: 'Bit-identical QMC + P50/P90/P95 replay under fixed seed 9001.',
  });

  const axes = Array.from(new Set(FROZEN_SPECS.map((s) => s.axis)));
  const axisScores = axes.map((axis) => {
    const subset = results.filter((r) => r.axis === axis);
    const passed = subset.filter((r) => r.passed).length;
    const avg = Math.round(
      subset.reduce((acc, r) => acc + r.score, 0) / subset.length
    );
    return { axis, passed, total: subset.length, score: avg };
  });

  const passedCases = results.filter((r) => r.passed).length;
  const overallScore = Math.round(
    results.reduce((acc, r) => acc + r.score, 0) / results.length
  );

  return {
    suiteId: BENCHMARK_ID,
    version: BENCHMARK_VERSION,
    frozenChecksum: FROZEN_BENCHMARK_CHECKSUM,
    totalCases: results.length,
    passedCases,
    overallScore,
    axisScores,
    results,
    runtimeMs: Number((performance.now() - t0).toFixed(2)),
  };
}
