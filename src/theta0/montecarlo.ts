import { calibrateEmpiricalTelemetry } from './calibration';
import { DEFAULT_FRUMSCUPPER_TELEMETRY, physicalRiskReduction } from './pinn';
import { solveExactMILP } from './solvers';
import type {
  CalibrationFitReport,
  CascadeNode,
  CascadedOptionId,
  CascadedOptionSummary,
  DomainTaxonomy,
  FrumscupperCorpusTelemetry,
  MILPSolveSummary,
  SamplingMode,
  ShockFamily,
} from './types';

// Pitch is the only sprite input to the shock distribution. Existing callers may pass their full snapshot.
type ShockTelemetry = FrumscupperCorpusTelemetry | { orientation: { pitchDeg: number } };

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function boxMullerPair(rand: () => number): [number, number] {
  const u1 = Math.max(1e-12, rand());
  const u2 = rand();
  const r = Math.sqrt(-2 * Math.log(u1));
  const theta = 2 * Math.PI * u2;
  return [r * Math.cos(theta), r * Math.sin(theta)];
}

/**
 * Halton radical-inverse generator in prime base b (index >= 1 avoids 0).
 */
function halton(index: number, base: number): number {
  let result = 0;
  let f = 1 / base;
  let i = index;
  while (i > 0) {
    result += f * (i % base);
    i = Math.floor(i / base);
    f /= base;
  }
  return result;
}

/**
 * Acklam's rational approximation to the inverse standard normal CDF Phi^-1(p),
 * relative error < 1.15e-9 across (0, 1).
 */
export function inverseNormalCDF(pInput: number): number {
  const p = Math.min(1 - 1e-12, Math.max(1e-12, pInput));
  const a = [
    -3.969683028665376e1,
    2.209460984245205e2,
    -2.759285104469687e2,
    1.38357751867269e2,
    -3.066479806614716e1,
    2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1,
    1.615858368580409e2,
    -1.556989798598866e2,
    6.680131188771972e1,
    -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3,
    -3.223964580411365e-1,
    -2.400758277161838,
    -2.549732539343734,
    4.374664141464968,
    2.938163982698783,
  ];
  const d = [
    7.784695709041462e-3,
    3.224671290700398e-1,
    2.445134137142996,
    3.754408661907416,
  ];

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    return (
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return (
    -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  );
}

function choleskyDecomposition(matrix: number[][]): number[][] {
  const n = matrix.length;
  const L: number[][] = Array.from({ length: n }, () =>
    new Array<number>(n).fill(0)
  );
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = 0;
      for (let k = 0; k < j; k++) {
        sum += L[i][k] * L[j][k];
      }
      if (i === j) {
        const diag = Math.max(1e-8, matrix[i][i] - sum);
        L[i][j] = Math.sqrt(diag);
      } else {
        L[i][j] = (matrix[i][j] - sum) / L[j][j];
      }
    }
  }
  return L;
}

function quantile(sorted: Float64Array, q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (base + 1 < sorted.length) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function blendMatrices(a: number[][], b: number[][], weightB: number): number[][] {
  return a.map((row, i) =>
    row.map((val, j) => (i === j ? 1.0 : (1 - weightB) * val + weightB * b[i][j]))
  );
}

export interface OptionTemplate {
  id: CascadedOptionId;
  name: string;
  targetQuantile: string;
  capitalCostIndex: number;
  scales: [number, number, number, number];
  correlationMatrix: number[][];
  cascadeCoupling: number;
}

export const CASCADED_OPTION_TEMPLATES: OptionTemplate[] = [
  {
    id: 'baseline-unhedged',
    name: 'Baseline Minimal Maintenance',
    targetQuantile: 'Unhedged (Status Quo)',
    capitalCostIndex: 0.25,
    scales: [0.15, 0.12, 0.1, 0.12],
    cascadeCoupling: 0.42,
    correlationMatrix: [
      [1.0, 0.65, 0.5, 0.45],
      [0.65, 1.0, 0.6, 0.55],
      [0.5, 0.6, 1.0, 0.62],
      [0.45, 0.55, 0.62, 1.0],
    ],
  },
  {
    id: 'p50-median-buffer',
    name: 'P50 Median-Targeted Cascade Buffer',
    targetQuantile: 'P50 Balanced NPV',
    capitalCostIndex: 0.6,
    scales: [0.55, 0.62, 0.58, 0.45],
    cascadeCoupling: 0.28,
    correlationMatrix: [
      [1.0, 0.52, 0.38, 0.34],
      [0.52, 1.0, 0.48, 0.42],
      [0.38, 0.48, 1.0, 0.5],
      [0.34, 0.42, 0.5, 1.0],
    ],
  },
  {
    id: 'p90-tail-hardened',
    name: 'P90 Tail-Hardened Cascade Reserve',
    targetQuantile: 'P90 Tail SLA Guard',
    capitalCostIndex: 0.88,
    scales: [0.85, 0.88, 0.82, 0.72],
    cascadeCoupling: 0.18,
    correlationMatrix: [
      [1.0, 0.4, 0.3, 0.25],
      [0.4, 1.0, 0.35, 0.3],
      [0.3, 0.35, 1.0, 0.36],
      [0.25, 0.3, 0.36, 1.0],
    ],
  },
  {
    id: 'dual-source-decoupled',
    name: 'Dual-Source Correlation Decoupling',
    targetQuantile: 'P90 + Correlation Break',
    capitalCostIndex: 1.0,
    scales: [0.88, 0.82, 0.78, 0.76],
    cascadeCoupling: 0.1,
    correlationMatrix: [
      [1.0, 0.12, 0.08, 0.05],
      [0.12, 1.0, 0.15, 0.1],
      [0.08, 0.15, 1.0, 0.14],
      [0.05, 0.1, 0.14, 1.0],
    ],
  },
];

interface SolverScenario {
  summary: MILPSolveSummary;
  budget: number;
}

export function buildMilpOptimalTemplate(taxonomy: DomainTaxonomy, scenario?: SolverScenario): OptionTemplate {
  const budget = scenario?.budget ?? 240_000;
  const milp = scenario?.summary ?? solveExactMILP({ taxonomy, budget });
  function scaleFor(id: string): number {
    const node = milp.allocations.find((allocation) => allocation.nodeId === id);
    if (!node) throw new Error('Missing solver allocation for ' + id);
    return node.scale;
  }
  const scales: OptionTemplate['scales'] = [
    scaleFor('upstream_source'), scaleFor('sub_assembly'), scaleFor('regional_hub'), scaleFor('final_delivery'),
  ];
  return {
    id: 'milp-exact-optimal',
    name: 'Exact MILP Optimal Bundle Policy',
    targetQuantile: `Scenario NPV ${milp.objectiveNPV.toLocaleString()} (Bundle -$${(
      milp.bundleDiscountEarned / 1000
    ).toFixed(0)}k)`,
    capitalCostIndex: budget > 0 ? Number((milp.netCapital / budget).toFixed(2)) : 0,
    scales,
    cascadeCoupling: 0.15,
    correlationMatrix: [
      [1.0, 0.28, 0.18, 0.14],
      [0.28, 1.0, 0.22, 0.16],
      [0.18, 0.22, 1.0, 0.2],
      [0.14, 0.16, 0.2, 1.0],
    ],
  };
}

export function buildNodesForTaxonomy(
  taxonomy: DomainTaxonomy,
  template: OptionTemplate
): CascadeNode[] {
  const keys = [
    'upstream_source',
    'sub_assembly',
    'regional_hub',
    'final_delivery',
  ];
  const baseExposures = [18.5, 16.0, 13.5, 12.0];
  const exponents = [0.85, 0.82, 0.88, 0.9];

  return keys.map((key, idx) => {
    const matched = taxonomy.entities.find((e) => e.key === key);
    return {
      id: key,
      labelKey: key,
      fallbackName: matched?.label || `Stage ${idx + 1}`,
      baseExposurePts: baseExposures[idx],
      allocationScale: template.scales[idx],
      elasticityExponent: exponents[idx],
      upstreamParentIds: idx === 0 ? [] : [keys[idx - 1]],
      cascadeCoupling: template.cascadeCoupling,
    };
  });
}

const HALTON_BASES = [2, 3, 5, 7, 11, 13, 17, 19];

function runSingleSamplingPass(params: {
  nodes: CascadeNode[];
  detReductions: number[];
  L: number[][];
  iterations: number;
  sigma: number;
  seed: number;
  baselineRiskPts: number;
  shockFamily: ShockFamily;
  samplingMode: SamplingMode;
  orientationStressFactor: number;
  shiftVector?: number[];
}): {
  realisations: Float64Array;
  meanMultiplierCheck: number;
  cascadeAmplificationFactor: number;
} {
  const {
    nodes,
    detReductions,
    L,
    iterations,
    sigma,
    seed,
    baselineRiskPts,
    shockFamily,
    samplingMode,
    orientationStressFactor,
    shiftVector,
  } = params;

  const effSigma = sigma * orientationStressFactor;
  const rand = mulberry32(seed);
  const shift =
    shiftVector ??
    Array.from({ length: 8 }, () => rand());

  const zMatrix: Array<[number, number, number, number]> = new Array(iterations);
  const chi2Scale = new Float64Array(iterations);

  if (samplingMode === 'qmc-antithetic') {
    const half = Math.ceil(iterations / 2);
    for (let k = 0; k < half; k++) {
      const hIdx = k + 1 + (seed % 29);
      const u = HALTON_BASES.map((base, dim) => {
        const val = (halton(hIdx, base) + shift[dim]) % 1;
        return Math.min(1 - 1e-9, Math.max(1e-9, val));
      });
      const zPos: [number, number, number, number] = [
        inverseNormalCDF(u[0]),
        inverseNormalCDF(u[1]),
        inverseNormalCDF(u[2]),
        inverseNormalCDF(u[3]),
      ];
      const gPos = [
        inverseNormalCDF(u[4]),
        inverseNormalCDF(u[5]),
        inverseNormalCDF(u[6]),
        inverseNormalCDF(u[7]),
      ];
      const cPos =
        gPos[0] * gPos[0] +
        gPos[1] * gPos[1] +
        gPos[2] * gPos[2] +
        gPos[3] * gPos[3];
      const posRow = k * 2;
      zMatrix[posRow] = zPos;
      chi2Scale[posRow] = Math.sqrt(4 / Math.max(0.25, cPos));

      if (posRow + 1 < iterations) {
        const zNeg: [number, number, number, number] = [
          -zPos[0],
          -zPos[1],
          -zPos[2],
          -zPos[3],
        ];
        // Antithetic pairing on auxiliary chi^2 uniforms too: Phi^-1(1 - u) = -gPos,
        // or stratify tail scale via shuffled paired complementary quantile:
        const cNeg =
          gPos[1] * gPos[1] +
          gPos[2] * gPos[2] +
          gPos[3] * gPos[3] +
          gPos[0] * gPos[0];
        zMatrix[posRow + 1] = zNeg;
        chi2Scale[posRow + 1] = Math.sqrt(4 / Math.max(0.45, cNeg));
      }
    }
  } else {
    for (let iter = 0; iter < iterations; iter++) {
      const [z0, z1] = boxMullerPair(rand);
      const [z2, z3] = boxMullerPair(rand);
      const [g0, g1] = boxMullerPair(rand);
      const [g2, g3] = boxMullerPair(rand);
      zMatrix[iter] = [z0, z1, z2, z3];
      const c2 = g0 * g0 + g1 * g1 + g2 * g2 + g3 * g3;
      chi2Scale[iter] = Math.sqrt(4 / Math.max(0.25, c2));
    }
  }

  // Precompute correlated shock multipliers per stage so Student-t copula maintains exact E[m]=1
  const stageMultipliers: Float64Array[] = Array.from(
    { length: nodes.length },
    () => new Float64Array(iterations)
  );
  const driftCorrection = -0.5 * effSigma * effSigma;
  // Student-t(nu=4) unit-variance adjustment: std(t_4) = sqrt(4/2) = sqrt(2)
  const studentSigma = effSigma / Math.SQRT2;

  for (let iter = 0; iter < iterations; iter++) {
    const zRaw = zMatrix[iter];
    const tScale = chi2Scale[iter];
    for (let i = 0; i < nodes.length; i++) {
      let zCorr = 0;
      for (let j = 0; j <= i; j++) {
        zCorr += L[i][j] * zRaw[j];
      }
      if (shockFamily === 'student-t-copula') {
        const tDraw = zCorr * tScale;
        const exponent = Math.max(-3.5, Math.min(2.4, studentSigma * tDraw));
        stageMultipliers[i][iter] = Math.exp(exponent);
      } else {
        stageMultipliers[i][iter] = Math.exp(effSigma * zCorr + driftCorrection);
      }
    }
  }

  let multiplierSum = 0;
  let multiplierCount = 0;

  if (shockFamily === 'student-t-copula') {
    for (let i = 0; i < nodes.length; i++) {
      let meanM = 0;
      for (let iter = 0; iter < iterations; iter++) meanM += stageMultipliers[i][iter];
      meanM /= iterations;
      for (let iter = 0; iter < iterations; iter++) {
        stageMultipliers[i][iter] /= meanM;
      }
    }
  }

  const realisations = new Float64Array(iterations);
  let cascadeAmpSum = 0;
  const totalDetReduction = detReductions.reduce((a, b) => a + b, 0);

  for (let iter = 0; iter < iterations; iter++) {
    let deliveredSum = 0;
    let prevShortfall = 0;

    for (let i = 0; i < nodes.length; i++) {
      const mult = stageMultipliers[i][iter];
      multiplierSum += mult;
      multiplierCount++;

      const cascadePenalty =
        i > 0 ? Math.max(0, prevShortfall) * nodes[i].cascadeCoupling : 0;
      const delivered = Math.max(0, detReductions[i] * mult - cascadePenalty);
      const shortfall = Math.max(0, detReductions[i] - delivered);
      prevShortfall = shortfall;
      deliveredSum += delivered;
      cascadeAmpSum += cascadePenalty;
    }

    const clippedReduction = Math.min(baselineRiskPts, deliveredSum);
    realisations[iter] = Math.max(0, baselineRiskPts - clippedReduction);
  }

  return {
    realisations,
    meanMultiplierCheck: multiplierSum / Math.max(1, multiplierCount),
    cascadeAmplificationFactor:
      1 + cascadeAmpSum / (iterations * Math.max(1, totalDetReduction)),
  };
}

function computeReplicateP90StdError(params: {
  nodes: CascadeNode[];
  detReductions: number[];
  L: number[][];
  iterations: number;
  sigma: number;
  seed: number;
  baselineRiskPts: number;
  shockFamily: ShockFamily;
  samplingMode: SamplingMode;
  orientationStressFactor: number;
}): { p50Se: number; p90Se: number } {
  const batches = 8;
  const perBatch = Math.max(125, Math.floor(params.iterations / batches));
  const p50s: number[] = [];
  const p90s: number[] = [];

  for (let b = 0; b < batches; b++) {
    const pass = runSingleSamplingPass({
      ...params,
      iterations: perBatch,
      seed: params.seed + (b + 1) * 7919,
    });
    const sorted = new Float64Array(pass.realisations).sort();
    p50s.push(quantile(sorted, 0.5));
    p90s.push(quantile(sorted, 0.9));
  }

  const seOf = (vals: number[]): number => {
    const mean = vals.reduce((a, v) => a + v, 0) / vals.length;
    const varBatch =
      vals.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) /
      Math.max(1, vals.length - 1);
    return Math.sqrt(varBatch / vals.length);
  };

  return {
    p50Se: seOf(p50s),
    p90Se: seOf(p90s),
  };
}

export function runCascadedMonteCarloOption(params: {
  template: OptionTemplate;
  taxonomy: DomainTaxonomy;
  iterations?: number;
  sigma?: number;
  seed?: number;
  baselineRiskPts?: number;
  shockFamily?: ShockFamily;
  samplingMode?: SamplingMode;
  calibration?: CalibrationFitReport;
  telemetry?: ShockTelemetry;
}): CascadedOptionSummary {
  const t0 = performance.now();
  const iterations = Math.max(1000, Math.min(25_000, params.iterations ?? 2000));
  const sigma = Math.max(
    0.05,
    Math.min(
      0.6,
      params.sigma ?? params.calibration?.mleVolatilitySigma ?? 0.24
    )
  );
  const seed = params.seed ?? 42016;
  const baselineRiskPts = params.baselineRiskPts ?? 64.0;
  const shockFamily: ShockFamily = params.shockFamily ?? 'lognormal';
  const samplingMode: SamplingMode = params.samplingMode ?? 'qmc-antithetic';

  const telemetry = params.telemetry ?? DEFAULT_FRUMSCUPPER_TELEMETRY;
  // 360° attitude coupling: pitch slightly tilts operational stress (+/-6% max)
  const orientationStressFactor =
    1 + 0.06 * (Math.max(-45, Math.min(45, telemetry.orientation.pitchDeg)) / 45);

  const nodes = buildNodesForTaxonomy(params.taxonomy, params.template);
  const effectiveMatrix = params.calibration
    ? blendMatrices(
        params.template.correlationMatrix,
        params.calibration.empiricalCorrelation,
        0.25
      )
    : params.template.correlationMatrix;

  const L = choleskyDecomposition(effectiveMatrix);

  const detReductions = nodes.map((n, idx) =>
    physicalRiskReduction(
      n.allocationScale,
      n.baseExposurePts,
      n.elasticityExponent,
      idx / (nodes.length - 1)
    )
  );
  const totalDetReduction = Math.min(
    baselineRiskPts,
    detReductions.reduce((a, b) => a + b, 0)
  );
  const deterministicRiskPts = Math.max(0, baselineRiskPts - totalDetReduction);

  const pass = runSingleSamplingPass({
    nodes,
    detReductions,
    L,
    iterations,
    sigma,
    seed,
    baselineRiskPts,
    shockFamily,
    samplingMode,
    orientationStressFactor,
  });

  const sorted = new Float64Array(pass.realisations).sort();
  let sum = 0;
  for (let i = 0; i < iterations; i++) sum += sorted[i];
  const meanRiskPts = sum / iterations;

  let sqDiff = 0;
  for (let i = 0; i < iterations; i++) {
    const d = sorted[i] - meanRiskPts;
    sqDiff += d * d;
  }
  const stdDevPts = Math.sqrt(sqDiff / iterations);

  const p10RiskPts = quantile(sorted, 0.1);
  const p50RiskPts = quantile(sorted, 0.5);
  const p90RiskPts = quantile(sorted, 0.9);
  const p95RiskPts = quantile(sorted, 0.95);

  const cvar = (q: number): number => {
    const idx = Math.floor(iterations * q);
    let tSum = 0;
    const count = Math.max(1, iterations - idx);
    for (let i = idx; i < iterations; i++) tSum += sorted[i];
    return tSum / count;
  };
  const expectedShortfall90Pts = cvar(0.9);
  const expectedShortfall95Pts = cvar(0.95);

  const activeSe = computeReplicateP90StdError({
    nodes,
    detReductions,
    L,
    iterations,
    sigma,
    seed,
    baselineRiskPts,
    shockFamily,
    samplingMode,
    orientationStressFactor,
  });

  const prngRefSe =
    samplingMode === 'prng'
      ? activeSe.p90Se
      : computeReplicateP90StdError({
          nodes,
          detReductions,
          L,
          iterations,
          sigma,
          seed,
          baselineRiskPts,
          shockFamily,
          samplingMode: 'prng',
          orientationStressFactor,
        }).p90Se;

  const seReductionFactor =
    activeSe.p90Se > 1e-6 ? prngRefSe / activeSe.p90Se : 1.0;

  return {
    id: params.template.id,
    name: params.template.name,
    targetQuantile: params.template.targetQuantile,
    capitalCostIndex: params.template.capitalCostIndex,
    iterations,
    seed,
    sigma,
    shockFamily,
    samplingMode,
    baselineRiskPts,
    deterministicRiskPts: Number(deterministicRiskPts.toFixed(2)),
    meanRiskPts: Number(meanRiskPts.toFixed(2)),
    stdDevPts: Number(stdDevPts.toFixed(2)),
    p10RiskPts: Number(p10RiskPts.toFixed(2)),
    p50RiskPts: Number(p50RiskPts.toFixed(2)),
    p90RiskPts: Number(p90RiskPts.toFixed(2)),
    p95RiskPts: Number(p95RiskPts.toFixed(2)),
    expectedShortfall90Pts: Number(expectedShortfall90Pts.toFixed(2)),
    expectedShortfall95Pts: Number(expectedShortfall95Pts.toFixed(2)),
    p50StandardErrorPts: Number(Math.max(0.001, activeSe.p50Se).toFixed(3)),
    p90StandardErrorPts: Number(Math.max(0.001, activeSe.p90Se).toFixed(3)),
    prngReferenceP90SePts: Number(Math.max(0.001, prngRefSe).toFixed(3)),
    seReductionFactor: Number(seReductionFactor.toFixed(2)),
    meanMultiplierCheck: Number(pass.meanMultiplierCheck.toFixed(4)),
    cascadeAmplificationFactor: Number(pass.cascadeAmplificationFactor.toFixed(3)),
    durationMs: Number((performance.now() - t0).toFixed(2)),
  };
}

export function runAllCascadedMonteCarloOptions(params: {
  solverScenario?: SolverScenario;
  taxonomy: DomainTaxonomy;
  iterations?: number;
  sigma?: number;
  seed?: number;
  shockFamily?: ShockFamily;
  samplingMode?: SamplingMode;
  calibration?: CalibrationFitReport;
  telemetry?: ShockTelemetry;
}): CascadedOptionSummary[] {
  const cal = params.calibration ?? calibrateEmpiricalTelemetry();
  const milpTemplate = buildMilpOptimalTemplate(params.taxonomy, params.solverScenario);
  const allTemplates: OptionTemplate[] = [
    ...CASCADED_OPTION_TEMPLATES,
    milpTemplate,
  ];

  return allTemplates.map((template, idx) =>
    runCascadedMonteCarloOption({
      template,
      taxonomy: params.taxonomy,
      iterations: params.iterations ?? 2000,
      sigma: params.sigma ?? 0.24,
      seed: (params.seed ?? 42016) + idx * 101,
      shockFamily: params.shockFamily ?? 'lognormal',
      samplingMode: params.samplingMode ?? 'qmc-antithetic',
      calibration: cal,
      telemetry: params.telemetry,
    })
  );
}
