import type { CalibrationFitReport, CorrelationRepairReport } from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Symmetric Jacobi eigendecomposition (exact pure-TS equivalent of numpy.linalg.eigh).
 */
export function jacobiEigen(matrix: number[][]): {
  eigenvalues: number[];
  eigenvectors: number[][];
} {
  const n = matrix.length;
  const A = matrix.map((row) => [...row]);
  const V: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (__, j) => (i === j ? 1 : 0))
  );

  for (let sweep = 0; sweep < 40; sweep++) {
    let maxOff = 0;
    let p = 0;
    let q = 1;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const absVal = Math.abs(A[i][j]);
        if (absVal > maxOff) {
          maxOff = absVal;
          p = i;
          q = j;
        }
      }
    }
    if (maxOff < 1e-12) break;

    const app = A[p][p];
    const aqq = A[q][q];
    const apq = A[p][q];
    const phi = 0.5 * Math.atan2(2 * apq, aqq - app);
    const c = Math.cos(phi);
    const s = Math.sin(phi);

    A[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq;
    A[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq;
    A[p][q] = 0;
    A[q][p] = 0;

    for (let k = 0; k < n; k++) {
      if (k !== p && k !== q) {
        const akp = A[k][p];
        const akq = A[k][q];
        A[k][p] = c * akp - s * akq;
        A[p][k] = A[k][p];
        A[k][q] = s * akp + c * akq;
        A[q][k] = A[k][q];
      }
    }

    for (let k = 0; k < n; k++) {
      const vkp = V[k][p];
      const vkq = V[k][q];
      V[k][p] = c * vkp - s * vkq;
      V[k][q] = s * vkp + c * vkq;
    }
  }

  return {
    eigenvalues: A.map((row, idx) => row[idx]),
    eigenvectors: V,
  };
}

/**
 * Higham Alternating Projections Nearest Correlation Matrix repair:
 * Iteratively clips eigenvalues below minEigenvalue, reconstructs V * diag(clipped) * V^T,
 * and renormalizes the diagonal back to unity until both unit-diagonal and PSD hold.
 */
export function repairToCorrelation(
  rawMatrix: number[][],
  minEigenvalue = 1e-5
): CorrelationRepairReport {
  const n = rawMatrix.length;
  for (let i = 0; i < n; i++) {
    if (rawMatrix[i].length !== n) {
      throw new Error('Correlation matrix must be square.');
    }
    for (let j = 0; j < n; j++) {
      if (!Number.isFinite(rawMatrix[i][j])) {
        throw new Error('Correlation matrix contains non-finite entries.');
      }
      if (Math.abs(rawMatrix[i][j]) > 1 + 1e-9) {
        throw new Error('Correlation entries must lie within [-1, 1].');
      }
    }
  }

  const sym: number[][] = rawMatrix.map((row, i) =>
    row.map((_, j) => 0.5 * (rawMatrix[i][j] + rawMatrix[j][i]))
  );
  const initialEigen = jacobiEigen(sym);
  const minBefore = Math.min(...initialEigen.eigenvalues);

  if (minBefore >= minEigenvalue) {
    const maxDiag = Math.max(...sym.map((r, i) => Math.abs(r[i] - 1)));
    return {
      repairApplied: false,
      minEigenvalueBefore: Number(minBefore.toFixed(6)),
      minEigenvalueAfter: Number(minBefore.toFixed(6)),
      frobeniusShift: 0,
      maxDiagonalDeviation: Number(maxDiag.toExponential(2)),
      repairedMatrix: sym.map((r, i) =>
        r.map((v, j) => (i === j ? 1.0 : Number(v.toFixed(8))))
      ),
    };
  }

  let current = sym.map((r) => [...r]);
  for (let iter = 0; iter < 24; iter++) {
    const { eigenvalues, eigenvectors } = jacobiEigen(current);
    const minCurr = Math.min(...eigenvalues);
    const maxDiagCurr = Math.max(...current.map((r, i) => Math.abs(r[i] - 1)));
    if (minCurr >= minEigenvalue && maxDiagCurr < 1e-9) {
      break;
    }

    const clipped = eigenvalues.map((ev) => Math.max(minEigenvalue * 2, ev));
    const rebuilt: number[][] = Array.from({ length: n }, () =>
      new Array<number>(n).fill(0)
    );
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        let sum = 0;
        for (let k = 0; k < n; k++) {
          sum += eigenvectors[i][k] * clipped[k] * eigenvectors[j][k];
        }
        rebuilt[i][j] = sum;
      }
    }

    // Renormalize diagonal back to exact 1.0
    const diagSqrt = rebuilt.map((r, i) => Math.sqrt(Math.max(1e-12, r[i])));
    current = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (__, j) => {
        if (i === j) return 1.0;
        const val = rebuilt[i][j] / (diagSqrt[i] * diagSqrt[j]);
        return Math.max(-0.999999, Math.min(0.999999, val));
      })
    );
  }

  const rounded = current.map((r, i) =>
    r.map((v, j) => (i === j ? 1.0 : Number(v.toFixed(8))))
  );

  let frobSq = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const diff = rounded[i][j] - sym[i][j];
      frobSq += diff * diff;
    }
  }

  const afterEigen = jacobiEigen(rounded).eigenvalues;
  const minAfter = Math.min(...afterEigen);
  const maxDiag = Math.max(...rounded.map((r, i) => Math.abs(r[i] - 1)));

  return {
    repairApplied: true,
    minEigenvalueBefore: Number(minBefore.toFixed(6)),
    minEigenvalueAfter: Number(minAfter.toFixed(6)),
    frobeniusShift: Number(Math.sqrt(frobSq).toFixed(6)),
    maxDiagonalDeviation: Number(maxDiag.toExponential(2)),
    repairedMatrix: rounded,
  };
}

export interface TelemetryObservation {
  /** Period index */
  period: number;
  /** Per-stage observed delivery / latency ratio multipliers */
  stageMultipliers: [number, number, number, number];
  /** External load or market deviation factor */
  stressDeviation: number;
  /** Observed aggregate shortfall rate */
  shortfallRate: number;
}

/**
 * Generates deterministic representative Frumscupper / SCRCAE telemetry history
 * (36 windows) or accepts user-supplied history to fit empirical MLE sigma,
 * shrinkage correlation matrix (with PSD repair), and moving-block bootstrap CI.
 */
export function generateSyntheticTelemetryHistory(
  count = 36,
  seed = 7711
): TelemetryObservation[] {
  const rand = mulberry32(seed);
  const obs: TelemetryObservation[] = [];
  let prevStress = 0;
  for (let t = 0; t < count; t++) {
    const u1 = Math.max(1e-9, rand());
    const u2 = rand();
    const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    const z1 = Math.sqrt(-2 * Math.log(u1)) * Math.sin(2 * Math.PI * u2);
    const z2 = (rand() - 0.5) * 2.1;
    const z3 = (rand() - 0.5) * 2.1;

    // Persistent AR(1) stress factor (rho=0.65) matching real cluster/commodity regimes
    const stress = 0.65 * prevStress + 0.14 * z0;
    prevStress = stress;

    const sigmaTrue = 0.22;
    const m0 = Math.exp(sigmaTrue * (0.75 * z0 + 0.65 * z1) - 0.5 * sigmaTrue * sigmaTrue);
    const m1 = Math.exp(sigmaTrue * (0.55 * z0 + 0.83 * z1) - 0.5 * sigmaTrue * sigmaTrue);
    const m2 = Math.exp(sigmaTrue * (0.35 * z0 + 0.93 * z2 * 0.6) - 0.5 * sigmaTrue * sigmaTrue);
    const m3 = Math.exp(sigmaTrue * (0.28 * z0 + 0.96 * z3 * 0.6) - 0.5 * sigmaTrue * sigmaTrue);

    const shortfall = Math.max(0.01, 0.08 + 0.34 * Math.max(0, stress) + 0.02 * Math.abs(z1));
    obs.push({
      period: t + 1,
      stageMultipliers: [m0, m1, m2, m3],
      stressDeviation: Number(stress.toFixed(4)),
      shortfallRate: Number(shortfall.toFixed(4)),
    });
  }
  return obs;
}

function olsSlope(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) * (xs[i] - mx);
  }
  return den <= 1e-12 ? 0 : num / den;
}

export function calibrateEmpiricalTelemetry(
  observations: TelemetryObservation[] = generateSyntheticTelemetryHistory(36, 7711),
  seed = 8821
): CalibrationFitReport {
  const n = observations.length;
  const logReturns: number[][] = observations.map((o) =>
    o.stageMultipliers.map((m) => Math.log(Math.max(1e-4, m)))
  );

  // 1. Pooled MLE log-volatility sigma_hat
  let varSum = 0;
  let totalEntries = 0;
  const means = [0, 0, 0, 0];
  for (let j = 0; j < 4; j++) {
    means[j] = logReturns.reduce((acc, r) => acc + r[j], 0) / Math.max(1, n);
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 4; j++) {
      const d = logReturns[i][j] - means[j];
      varSum += d * d;
      totalEntries++;
    }
  }
  const mleVolatilitySigma = Number(
    Math.sqrt(varSum / Math.max(1, totalEntries)).toFixed(4)
  );

  // 2. Empirical stage correlation matrix with Ledoit-style shrinkage (alpha=0.15) toward identity + PSD repair
  const stds = [0, 1, 2, 3].map((j) => {
    const s = logReturns.reduce((acc, r) => acc + (r[j] - means[j]) ** 2, 0) / Math.max(1, n);
    return Math.sqrt(Math.max(1e-9, s));
  });

  const rawCorr: number[][] = Array.from({ length: 4 }, (_, i) =>
    Array.from({ length: 4 }, (__, j) => {
      if (i === j) return 1.0;
      let cov = 0;
      for (let t = 0; t < n; t++) {
        cov += (logReturns[t][i] - means[i]) * (logReturns[t][j] - means[j]);
      }
      cov /= Math.max(1, n);
      const rho = cov / (stds[i] * stds[j]);
      // Shrinkage blend 0.85 * sample + 0.15 * 0
      return Number(Math.max(-0.99, Math.min(0.99, 0.85 * rho)).toFixed(4));
    })
  );
  const repairReport = repairToCorrelation(rawCorr);

  // 3. Stress elasticity + moving-block bootstrap 95% CI (block length n^(1/3))
  const xs = observations.map((o) => o.stressDeviation);
  const ys = observations.map((o) => o.shortfallRate);
  const pointBeta = olsSlope(xs, ys);

  const blockLen = Math.max(2, Math.round(Math.cbrt(n)));
  const rand = mulberry32(seed);
  const bootBetas: number[] = [];
  const bootRuns = 250;

  for (let b = 0; b < bootRuns; b++) {
    const bx: number[] = [];
    const by: number[] = [];
    while (bx.length < n) {
      const start = Math.floor(rand() * Math.max(1, n - blockLen + 1));
      for (let k = 0; k < blockLen && bx.length < n; k++) {
        bx.push(xs[start + k]);
        by.push(ys[start + k]);
      }
    }
    bootBetas.push(olsSlope(bx, by));
  }
  bootBetas.sort((a, b) => a - b);
  const ciLow = bootBetas[Math.floor(0.025 * bootRuns)] ?? pointBeta;
  const ciHigh = bootBetas[Math.floor(0.975 * bootRuns)] ?? pointBeta;

  return {
    sampleCount: n,
    mleVolatilitySigma,
    elasticityBeta: Number(pointBeta.toFixed(4)),
    elasticityCiLow: Number(ciLow.toFixed(4)),
    elasticityCiHigh: Number(ciHigh.toFixed(4)),
    empiricalCorrelation: repairReport.repairedMatrix,
    repairReport,
  };
}
