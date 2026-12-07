import { annuityFactor, DEFAULT_PRICE_BOOK } from './solvers';
import type {
  FrumscupperCorpusTelemetry,
  PINNConvergenceSummary,
  PINNLossPoint,
  PINNMetrics,
  PINNModelArtifact,
  PINNSamplePrediction,
  PINNTrainingConfig,
  PINNWeights,
  SSMStateSnapshot,
} from './types';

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

function softplus(z: number): number {
  if (z > 20) return z;
  if (z < -20) return Math.exp(z);
  return Math.log1p(Math.exp(z));
}

function sigmoid(z: number): number {
  if (z >= 0) {
    const e = Math.exp(-z);
    return 1 / (1 + e);
  }
  const e = Math.exp(z);
  return e / (1 + e);
}

export const DEFAULT_FRUMSCUPPER_TELEMETRY: FrumscupperCorpusTelemetry = {
  dispatchCount: 5,
  meanReadabilityGrade: 11.4,
  meanLexicalDiversityPct: 68,
  selectedCategory: 'All',
  searchQuery: '',
  activeSpriteId: 'theta0-gyro',
  orientation: {
    azimuthDeg: 0,
    pitchDeg: 0,
    rollDeg: 0,
  },
};

/**
 * Computes the coupled Frumscupper AI-Scale discrete-time State-Space Model (SSM)
 * across 4 domain state variables:
 *   K(t): Corpus distillation density (frumscupper.io knowledge entropy)
 *   Q(t): Telegram-gated ingress cluster saturation (www.frumscupper.com)
 *   L(t): Cloudflare Edge + HF worker tail latency (ms)
 *   V(t): 5-year unit-invariant operational NPV index
 * Uses strictly contractive transition eigenvalues (spectralRadius < 1.0).
 */
export function computeFrumscupperSSM(
  telemetry: FrumscupperCorpusTelemetry = DEFAULT_FRUMSCUPPER_TELEMETRY,
  allocationScale = 0.72
): SSMStateSnapshot {
  const x = Math.min(1, Math.max(0, allocationScale));
  const azRad = (telemetry.orientation.azimuthDeg * Math.PI) / 180;
  const pitchNorm = Math.max(-1, Math.min(1, telemetry.orientation.pitchDeg / 45));
  const rollNorm = Math.max(-1, Math.min(1, telemetry.orientation.rollDeg / 45));

  const corpusFactor = Math.min(1, Math.max(0.2, telemetry.dispatchCount / 10));
  const diversityFactor = Math.min(
    1,
    Math.max(0.2, telemetry.meanLexicalDiversityPct / 100)
  );
  const readabilityFactor = Math.min(
    1,
    Math.max(0.3, 1 - Math.abs(telemetry.meanReadabilityGrade - 11) / 15)
  );

  let K = Math.min(
    0.95,
    Math.max(0.25, 0.35 + 0.32 * corpusFactor + 0.25 * diversityFactor)
  );
  let Q = Math.min(
    0.9,
    Math.max(0.12, 0.56 - 0.28 * x + 0.08 * Math.max(0, pitchNorm) - 0.06 * readabilityFactor)
  );
  let L = 42 - 14 * K + 26 * Q - 8 * x;
  const af = annuityFactor(
    DEFAULT_PRICE_BOOK.benefitHorizonYears,
    DEFAULT_PRICE_BOOK.discountRate
  );
  let V = af * (18 * K * x - 9 * Q + 4 * readabilityFactor);

  // Contractive state decay weights in (0, 1) guaranteeing spectralRadius < 1
  const lambdaK = 0.78 + 0.04 * Math.cos(azRad);
  const lambdaQ = 0.64 - 0.08 * x + 0.03 * Math.abs(rollNorm);
  const lambdaL = 0.71 - 0.05 * x;
  const lambdaV = 0.82;
  const spectralRadius = Number(
    Math.max(lambdaK, lambdaQ, lambdaL, lambdaV).toFixed(4)
  );

  const stepTrajectory: SSMStateSnapshot['stepTrajectory'] = [];
  for (let step = 0; step < 12; step++) {
    const driveK = 0.16 * corpusFactor + 0.12 * diversityFactor + 0.08 * x;
    const driveQ = Math.max(0.02, 0.19 - 0.11 * x + 0.03 * Math.max(0, pitchNorm));
    K = Math.min(0.98, Math.max(0.1, lambdaK * K + (1 - lambdaK) * Math.min(0.95, 0.48 + driveK)));
    Q = Math.min(0.95, Math.max(0.05, lambdaQ * Q + (1 - lambdaQ) * driveQ));
    L = Math.max(6.5, lambdaL * L + (1 - lambdaL) * (14 + 28 * Q - 6 * K));
    V = af * (42 * x * K - 16 * Q) + 0.15 * V;

    stepTrajectory.push({
      step,
      K: Number(K.toFixed(4)),
      Q: Number(Q.toFixed(4)),
      L: Number(L.toFixed(2)),
      V: Number(V.toFixed(2)),
    });
  }

  return {
    knowledgeDensityK: Number(K.toFixed(4)),
    queueLoadQ: Number(Q.toFixed(4)),
    tailLatencyMsL: Number(L.toFixed(2)),
    operationalNpvV: Number(V.toFixed(2)),
    spectralRadius,
    stepTrajectory,
  };
}

/**
 * Exact governing physical risk/latency reduction law derived from SCRCAE & Frumscupper AI scale:
 *   dR(x) = alpha * x^beta * (1 - 0.18 * cascadeDepth * (1 - x))
 */
export function physicalRiskReduction(
  scale: number,
  alpha: number,
  exponent: number,
  cascadeDepth: number
): number {
  if (scale <= 0) return 0;
  const x = Math.min(1, Math.max(0, scale));
  const beta = Math.min(1, Math.max(0.5, exponent));
  const attenuation =
    1 - 0.18 * Math.min(1, Math.max(0, cascadeDepth)) * (1 - x);
  return alpha * Math.pow(x, beta) * attenuation;
}

/**
 * Frumscupper-derived effective coupling coefficient alpha(K, Q) mapping
 * corpus knowledge density K and cluster queue saturation Q onto normalized risk/latency gain.
 */
export function effectiveAlphaFromState(
  kNorm: number,
  qNorm: number
): number {
  const k = Math.min(1, Math.max(0, kNorm));
  const q = Math.min(1, Math.max(0, qNorm));
  return Math.min(0.95, Math.max(0.28, 0.45 + 0.36 * k - 0.14 * q));
}

export function physicalFrumscupperResponse(
  scale: number,
  kNorm: number,
  qNorm: number,
  exponent: number,
  cascadeDepth: number
): number {
  const alpha = effectiveAlphaFromState(kNorm, qNorm);
  return physicalRiskReduction(scale, alpha, exponent, cascadeDepth);
}

/**
 * Analytical spatial ODE derivative d/dx [alpha * x^beta * (1 - 0.18 * d * (1 - x))]
 */
export function analyticalOdeDerivative(
  scale: number,
  kNorm: number,
  qNorm: number,
  exponent: number,
  cascadeDepth: number
): number {
  const x = Math.min(1, Math.max(0.02, scale));
  const beta = Math.min(1, Math.max(0.5, exponent));
  const d = Math.min(1, Math.max(0, cascadeDepth));
  const alpha = effectiveAlphaFromState(kNorm, qNorm);
  const term1 = beta * Math.pow(x, beta - 1) * (1 - 0.18 * d * (1 - x));
  const term2 = 0.18 * d * Math.pow(x, beta);
  return alpha * (term1 + term2);
}

function coordinates(x: number, k: number, q: number, beta: number, depth: number, inputs: number) {
  const v = [x,k,q,beta,depth];
  if (inputs===7) v.push((1-beta)*Math.log(x+0.025),depth*(1-x));
  return v;
}

function initWeights(seed: number, width: number, inputs: number): PINNWeights {
  const rand = mulberry32(seed);
  const w1: number[][] = [];
  const b1: number[] = [];
  const w2: number[] = [];
  for (let h = 0; h < width; h++) {
    const row: number[] = [];
    for (let i = 0; i < inputs; i++) {
      row.push((rand() * 2 - 1) * 0.42);
    }
    w1.push(row);
    b1.push((rand() * 2 - 1) * 0.15);
    w2.push((rand() * 2 - 1) * 0.32);
  }
  return { w1, b1, w2, b2: 0.25 };
}

const curveKnowledge = (ssm: SSMStateSnapshot) => Math.min(0.9, Math.max(0.35, ssm.knowledgeDensityK));
const curveQueue = (ssm: SSMStateSnapshot) => Math.min(0.85, Math.max(0.15, ssm.queueLoadQ));

export function predictScenarioCurve(weights: PINNWeights, ssm: SSMStateSnapshot, scale: number): number {
  return predictPINN(weights, scale, curveKnowledge(ssm), curveQueue(ssm), 0.85, 0.35).y;
}

export function traceFunding(model: PINNModelArtifact, percent: number) {
  const {weights,ssm}=model, scale=percent/100;
  const k=curveKnowledge(ssm), q=curveQueue(ssm);
  const prediction=predictPINN(weights,scale,k,q,0.85,0.35);
  const inputs=coordinates(scale,k,q,0.85,0.35,weights.w1[0].length);
  const names=['funding','knowledge','queue','exponent','cascade depth','exponent × log funding','depth × unfunded fraction'];
  const units=prediction.hAct.map((activation,i)=>({
    unit:i+1,activation,outputWeight:weights.w2[i],contribution:activation*weights.w2[i]
  }));
  return {inputs:inputs.map((value,i)=>({name:names[i],value})),units,bias:weights.b2,
    raw:prediction.rawOut,response:prediction.y,parameters:model.metrics.parameterCount};
}

/**
 * Hard-boundary 5-input PINN trial ansatz:
 *   y_hat(x, K, Q, beta, depth) = x * softplus(MLP([x, K, Q, beta, depth]))
 * Enforces y_hat(0) = 0 strictly across the entire [K, Q, beta, depth] envelope.
 */
export function predictPINN(
  weights: PINNWeights,
  scale: number,
  kNorm: number,
  qNormOrBeta: number,
  exponentOrDepth: number,
  cascadeDepth?: number
): { y: number; rawOut: number; hAct: number[] } {
  const x = Math.min(1, Math.max(0, scale));
  // Support both 5-arg explicit call and legacy 4-arg convenience cleanly
  const k = Math.min(1, Math.max(0, kNorm));
  const q = cascadeDepth === undefined ? 0.25 : Math.min(1, Math.max(0, qNormOrBeta));
  const beta = cascadeDepth === undefined ? qNormOrBeta : exponentOrDepth;
  const depth = cascadeDepth === undefined ? exponentOrDepth : cascadeDepth;

  const width = weights.w1.length, inputs = weights.w1[0].length;
  const features = coordinates(x,k,q,beta,depth,inputs);
  const hAct = new Array<number>(width);
  let rawOut = weights.b2;

  for (let h = 0; h < width; h++) {
    let z = weights.b1[h];
    const row = weights.w1[h];
    for (let i = 0; i < inputs; i++) {
      z += row[i] * features[i];
    }
    const act = Math.tanh(z);
    hAct[h] = act;
    rawOut += weights.w2[h] * act;
  }

  return {
    y: x * softplus(rawOut),
    rawOut,
    hAct,
  };
}

function accumulateGradients(
  weights: PINNWeights,
  features: [number, number, number, number, number],
  dLossDy: number,
  gradW1: number[][],
  gradB1: number[],
  gradW2: number[],
  state: { gradB2: number }
): void {
  const width = weights.w1.length, inputs = weights.w1[0].length;
  const projected = coordinates(...features,inputs);
  const x = features[0];
  const { rawOut, hAct } = predictPINN(
    weights,
    x,
    features[1],
    features[2],
    features[3],
    features[4]
  );
  const dYdRaw = x * sigmoid(rawOut);
  const dLossDRaw = dLossDy * dYdRaw;

  state.gradB2 += dLossDRaw;
  for (let h = 0; h < width; h++) {
    gradW2[h] += dLossDRaw * hAct[h];
    const dZ = dLossDRaw * weights.w2[h] * (1 - hAct[h] * hAct[h]);
    gradB1[h] += dZ;
    for (let i = 0; i < inputs; i++) {
      gradW1[h][i] += dZ * projected[i];
    }
  }
}

export const DEFAULT_PINN_CONFIG: PINNTrainingConfig = {
  hiddenUnits: 32,
  interactionInputs: true,
  epochs: 280,
  learningRate: 0.038,
  odeWeight: 0.32,
  concavityWeight: 0.55,
  npvWeight: 0.28,
  seed: 20261201,
};

/**
 * Pure convergence evaluator classifying PINN optimization state across
 * boundary exactness, multi-term ODE/shape residuals, and late-epoch plateau stability.
 */
export function evaluatePINNConvergence(params: {
  metrics: PINNMetrics;
  lossHistory: PINNLossPoint[];
  curve: PINNSamplePrediction[];
}): PINNConvergenceSummary {
  const { metrics, lossHistory, curve } = params;
  const initLoss = Math.max(1e-9, metrics.initialTotalLoss);
  const reductionRatio = Math.max(
    0,
    (initLoss - metrics.finalTotalLoss) / initLoss
  );
  const lossReductionPct = Number((reductionRatio * 100).toFixed(2));
  const lossReductionFactor = Number(
    (initLoss / Math.max(1e-6, metrics.finalTotalLoss)).toFixed(2)
  );

  // Evaluate late-epoch plateau drift across the trailing 20% of recorded checkpoints
  const tailCount = Math.max(2, Math.ceil(lossHistory.length * 0.2));
  const tailSlice = lossHistory.slice(-tailCount);
  const tailStart = tailSlice[0]?.totalLoss ?? metrics.finalTotalLoss;
  const tailEnd = tailSlice[tailSlice.length - 1]?.totalLoss ?? metrics.finalTotalLoss;
  const lateEpochDelta = Number((tailEnd - tailStart).toFixed(6));
  const lateEpochRelativeDriftPct = Number(
    ((Math.abs(tailEnd - tailStart) / Math.max(1e-6, tailStart)) * 100).toFixed(2)
  );
  const plateauWindowEpochs =
    tailSlice.length >= 2
      ? (tailSlice[tailSlice.length - 1].epoch - tailSlice[0].epoch)
      : 0;

  const nonZeroCurve = curve.filter((pt) => pt.scale > 0);
  const absResiduals = curve.map((pt) => Math.abs(pt.residualPts));
  const meanAbsoluteCurveResidualPts = Number(
    (
      absResiduals.reduce((a, b) => a + b, 0) / Math.max(1, absResiduals.length)
    ).toFixed(3)
  );
  const maxAbsoluteCurveResidualPts = Number(
    Math.max(0, ...absResiduals).toFixed(3)
  );
  const meanOdeSlopeError = Number(
    (
      nonZeroCurve.reduce(
        (acc, pt) => acc + Math.abs(pt.odeSlopePredicted - pt.odeSlopeTarget),
        0
      ) / Math.max(1, nonZeroCurve.length)
    ).toFixed(4)
  );

  const gates = {
    boundaryExact: metrics.boundaryErrorAtZero <= 1e-6,
    odeConverged: metrics.odeResidualLoss < 0.05,
    monotonicityCompliant: metrics.monotonicityPassRate >= 95,
    concavityCompliant: metrics.concavityPassRate >= 90,
    totalLossDropped: lossReductionPct >= 85 && metrics.finalTotalLoss < 0.05,
  };

  const passedGateCount = Object.values(gates).filter(Boolean).length;
  const status =
    passedGateCount === 5
      ? 'Converged'
      : passedGateCount >= 3 || lossReductionPct >= 60
        ? 'Converging'
        : 'Underfitted';

  return {
    status,
    lossReductionPct,
    lossReductionFactor,
    lateEpochDelta,
    lateEpochRelativeDriftPct,
    plateauWindowEpochs,
    meanAbsoluteCurveResidualPts,
    maxAbsoluteCurveResidualPts,
    meanOdeSlopeError,
    gates,
  };
}

export function trainTheta0PINN(
  partialConfig: Partial<PINNTrainingConfig> = {},
  telemetry: FrumscupperCorpusTelemetry = DEFAULT_FRUMSCUPPER_TELEMETRY
): PINNModelArtifact {
  const t0 = performance.now();
  const config: PINNTrainingConfig = {
    ...DEFAULT_PINN_CONFIG,
    ...partialConfig,
  };

  const ssm = computeFrumscupperSSM(telemetry, 0.72);
  const width = config.hiddenUnits ?? 12, inputs = config.interactionInputs ? 7 : 5;
  const weights = initWeights(config.seed,width,inputs);
  const rand = mulberry32(config.seed + 99);

  // Adam momentum buffers
  const mW1 = Array.from({ length: width }, () =>
    new Array<number>(inputs).fill(0)
  );
  const vW1 = Array.from({ length: width }, () =>
    new Array<number>(inputs).fill(0)
  );
  const mB1 = new Array<number>(width).fill(0);
  const vB1 = new Array<number>(width).fill(0);
  const mW2 = new Array<number>(width).fill(0);
  const vW2 = new Array<number>(width).fill(0);
  let mB2 = 0;
  let vB2 = 0;
  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;

  const samples: Array<{
    x: number;
    k: number;
    q: number;
    beta: number;
    depth: number;
    target: number;
  }> = [];

  const scaleGrid = [0.0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1.0];
  const kGrid = [0.4, Math.min(0.9, Math.max(0.35, ssm.knowledgeDensityK))];
  const qGrid = [0.2, Math.min(0.85, Math.max(0.15, ssm.queueLoadQ))];
  const betaGrid = [0.75, 0.85, 0.95];
  const depthGrid = [0.15, 0.55];

  for (const x of scaleGrid) {
    for (const k of kGrid) {
      for (const q of qGrid) {
        for (const beta of betaGrid) {
          for (const depth of depthGrid) {
            samples.push({
              x,
              k,
              q,
              beta,
              depth,
              target: physicalFrumscupperResponse(x, k, q, beta, depth),
            });
          }
        }
      }
    }
  }

  const collocation: Array<{
    x: number;
    k: number;
    q: number;
    beta: number;
    depth: number;
  }> = [];
  for (let i = 0; i < 28; i++) {
    collocation.push({
      x: 0.08 + 0.84 * rand(),
      k: 0.35 + 0.55 * rand(),
      q: 0.15 + 0.6 * rand(),
      beta: 0.7 + 0.25 * rand(),
      depth: rand() * 0.8,
    });
  }

  const afDay = annuityFactor(
    DEFAULT_PRICE_BOOK.benefitHorizonYears,
    DEFAULT_PRICE_BOOK.discountRate
  );
  // Normalized NPV value coefficient (~0.38 per unit normalized gain)
  const npvNormFactor = afDay / 10;

  let initialTotalLoss = 0;
  let finalTotalLoss = 0;
  let finalDataLoss = 0;
  let finalOdeResidualLoss = 0;
  let finalConcavityLoss = 0;
  let finalMonotonicityLoss = 0;
  let finalNpvLoss = 0;

  const dx = 0.025;
  const lossHistory: PINNLossPoint[] = [];
  const sampleStep = Math.max(1, Math.floor(config.epochs / 28));

  for (let epoch = 0; epoch < config.epochs; epoch++) {
    const gradW1 = Array.from({ length: width }, () =>
      new Array<number>(inputs).fill(0)
    );
    const gradB1 = new Array<number>(width).fill(0);
    const gradW2 = new Array<number>(width).fill(0);
    const state = { gradB2: 0 };

    // 1. Data MSE + NPV Conservation Residual
    let dataLossSum = 0;
    let npvLossSum = 0;
    for (const s of samples) {
      const { y } = predictPINN(weights, s.x, s.k, s.q, s.beta, s.depth);
      const err = y - s.target;
      dataLossSum += err * err;

      // Unit-invariant NPV conservation loss comparing normalized 5-year annuity value
      const npvPred = npvNormFactor * y;
      const npvTarget = npvNormFactor * s.target;
      const npvErr = npvPred - npvTarget;
      npvLossSum += npvErr * npvErr;

      const dLossDy =
        (2 / samples.length) * err +
        config.npvWeight * (2 / samples.length) * npvNormFactor * npvErr;
      accumulateGradients(
        weights,
        [s.x, s.k, s.q, s.beta, s.depth],
        dLossDy,
        gradW1,
        gradB1,
        gradW2,
        state
      );
    }

    // 2. Spatial ODE residual + Monotonicity + Concavity on collocation envelope
    let odeLossSum = 0;
    let concavLossSum = 0;
    let monoLossSum = 0;
    const invN = 1 / collocation.length;

    for (const c of collocation) {
      const xMinus = Math.max(0.01, c.x - dx);
      const xPlus = Math.min(1.0, c.x + dx);
      const span = xPlus - xMinus;
      const y0 = predictPINN(weights, c.x, c.k, c.q, c.beta, c.depth).y;
      const ym = predictPINN(weights, xMinus, c.k, c.q, c.beta, c.depth).y;
      const yp = predictPINN(weights, xPlus, c.k, c.q, c.beta, c.depth).y;

      const fdSlope = (yp - ym) / span;
      const targetSlope = analyticalOdeDerivative(c.x, c.k, c.q, c.beta, c.depth);
      const odeErr = fdSlope - targetSlope;
      odeLossSum += odeErr * odeErr;

      const gOde = (2 * config.odeWeight * invN * odeErr) / span;
      accumulateGradients(
        weights,
        [xPlus, c.k, c.q, c.beta, c.depth],
        gOde,
        gradW1,
        gradB1,
        gradW2,
        state
      );
      accumulateGradients(
        weights,
        [xMinus, c.k, c.q, c.beta, c.depth],
        -gOde,
        gradW1,
        gradB1,
        gradW2,
        state
      );

      // Monotonicity penalty (fdSlope < 0)
      if (fdSlope < 0) {
        monoLossSum += fdSlope * fdSlope;
        const gMono = (2 * config.concavityWeight * invN * fdSlope) / span;
        accumulateGradients(
          weights,
          [xPlus, c.k, c.q, c.beta, c.depth],
          gMono,
          gradW1,
          gradB1,
          gradW2,
          state
        );
        accumulateGradients(
          weights,
          [xMinus, c.k, c.q, c.beta, c.depth],
          -gMono,
          gradW1,
          gradB1,
          gradW2,
          state
        );
      }

      // Concavity penalty (yp - 2*y0 + ym > 0)
      const secondDiff = yp - 2 * y0 + ym;
      if (secondDiff > 0) {
        concavLossSum += secondDiff * secondDiff;
        const g2 = 2 * config.concavityWeight * invN * secondDiff;
        accumulateGradients(
          weights,
          [xPlus, c.k, c.q, c.beta, c.depth],
          g2,
          gradW1,
          gradB1,
          gradW2,
          state
        );
        accumulateGradients(
          weights,
          [c.x, c.k, c.q, c.beta, c.depth],
          -2 * g2,
          gradW1,
          gradB1,
          gradW2,
          state
        );
        accumulateGradients(
          weights,
          [xMinus, c.k, c.q, c.beta, c.depth],
          g2,
          gradW1,
          gradB1,
          gradW2,
          state
        );
      }
    }

    const dataLoss = dataLossSum / samples.length;
    const npvConservationLoss = npvLossSum / samples.length;
    const odeResidualLoss = odeLossSum / collocation.length;
    const concavityLoss = concavLossSum / collocation.length;
    const monotonicityLoss = monoLossSum / collocation.length;

    const totalLoss =
      dataLoss +
      config.odeWeight * odeResidualLoss +
      config.concavityWeight * (concavityLoss + monotonicityLoss) +
      config.npvWeight * npvConservationLoss;

    if (epoch === 0) initialTotalLoss = totalLoss;
    finalTotalLoss = totalLoss;
    finalDataLoss = dataLoss;
    finalOdeResidualLoss = odeResidualLoss;
    finalConcavityLoss = concavityLoss;
    finalMonotonicityLoss = monotonicityLoss;
    finalNpvLoss = npvConservationLoss;

    const t = epoch + 1;
    const lr =
      config.learningRate *
      (0.2 + 0.8 * 0.5 * (1 + Math.cos((Math.PI * epoch) / config.epochs)));

    if (
      epoch === 0 ||
      epoch === config.epochs - 1 ||
      epoch % sampleStep === 0
    ) {
      lossHistory.push({
        epoch,
        totalLoss: Number(totalLoss.toFixed(6)),
        dataLoss: Number(dataLoss.toFixed(6)),
        odeResidualLoss: Number(odeResidualLoss.toFixed(6)),
        concavityLoss: Number(concavityLoss.toFixed(6)),
        monotonicityLoss: Number(monotonicityLoss.toFixed(6)),
        npvConservationLoss: Number(npvConservationLoss.toFixed(6)),
        learningRate: Number(lr.toFixed(5)),
      });
    }

    const b1Corr = 1 - Math.pow(beta1, t);
    const b2Corr = 1 - Math.pow(beta2, t);

    mB2 = beta1 * mB2 + (1 - beta1) * state.gradB2;
    vB2 = beta2 * vB2 + (1 - beta2) * state.gradB2 * state.gradB2;
    weights.b2 -= (lr * (mB2 / b1Corr)) / (Math.sqrt(vB2 / b2Corr) + eps);

    for (let h = 0; h < width; h++) {
      mW2[h] = beta1 * mW2[h] + (1 - beta1) * gradW2[h];
      vW2[h] = beta2 * vW2[h] + (1 - beta2) * gradW2[h] * gradW2[h];
      weights.w2[h] -=
        (lr * (mW2[h] / b1Corr)) / (Math.sqrt(vW2[h] / b2Corr) + eps);

      mB1[h] = beta1 * mB1[h] + (1 - beta1) * gradB1[h];
      vB1[h] = beta2 * vB1[h] + (1 - beta2) * gradB1[h] * gradB1[h];
      weights.b1[h] -=
        (lr * (mB1[h] / b1Corr)) / (Math.sqrt(vB1[h] / b2Corr) + eps);

      for (let i = 0; i < inputs; i++) {
        mW1[h][i] = beta1 * mW1[h][i] + (1 - beta1) * gradW1[h][i];
        vW1[h][i] =
          beta2 * vW1[h][i] + (1 - beta2) * gradW1[h][i] * gradW1[h][i];
        weights.w1[h][i] -=
          (lr * (mW1[h][i] / b1Corr)) / (Math.sqrt(vW1[h][i] / b2Corr) + eps);
      }
    }
  }

  const evalK = curveKnowledge(ssm);
  const evalQ = curveQueue(ssm);

  let monoPass = 0;
  let concavPass = 0;
  const probes = 50;
  for (let p = 1; p < probes - 1; p++) {
    const x = p / probes;
    const ym = predictPINN(weights, x - 0.015, evalK, evalQ, 0.85, 0.35).y;
    const y0 = predictPINN(weights, x, evalK, evalQ, 0.85, 0.35).y;
    const yp = predictPINN(weights, x + 0.015, evalK, evalQ, 0.85, 0.35).y;
    if (yp >= ym - 1e-6) monoPass++;
    if (yp - 2 * y0 + ym <= 1.2e-4) concavPass++;
  }

  const curve: PINNSamplePrediction[] = [0, 0.2, 0.4, 0.6, 0.8, 1.0].map((s) => {
    const physicsTargetPts =
      physicalFrumscupperResponse(s, evalK, evalQ, 0.85, 0.35) * 100;
    const pinnPredictedPts =
      predictScenarioCurve(weights, ssm, s) * 100;
    const odeSlopeTarget =
      s === 0 ? 0 : analyticalOdeDerivative(s, evalK, evalQ, 0.85, 0.35);
    const xm = Math.max(0, s - 0.015);
    const xp = Math.min(1, s + 0.015);
    const odeSlopePredicted =
      s === 0
        ? 0
        : (predictPINN(weights, xp, evalK, evalQ, 0.85, 0.35).y -
            predictPINN(weights, xm, evalK, evalQ, 0.85, 0.35).y) /
          (xp - xm);

    return {
      scale: s,
      physicsTargetPts: Number(physicsTargetPts.toFixed(2)),
      pinnPredictedPts: Number(pinnPredictedPts.toFixed(2)),
      odeSlopeTarget: Number(odeSlopeTarget.toFixed(3)),
      odeSlopePredicted: Number(odeSlopePredicted.toFixed(3)),
      residualPts: Number((pinnPredictedPts - physicsTargetPts).toFixed(2)),
    };
  });

  const boundaryErrorAtZero = Math.abs(
    predictPINN(weights, 0, evalK, evalQ, 0.85, 0.35).y
  );

  const metrics: PINNMetrics = {
    epochs: config.epochs,
    initialTotalLoss: Number(initialTotalLoss.toFixed(6)),
    finalTotalLoss: Number(finalTotalLoss.toFixed(6)),
    dataLoss: Number(finalDataLoss.toFixed(6)),
    odeResidualLoss: Number(finalOdeResidualLoss.toFixed(6)),
    concavityLoss: Number(finalConcavityLoss.toFixed(6)),
    monotonicityLoss: Number(finalMonotonicityLoss.toFixed(6)),
    npvConservationLoss: Number(finalNpvLoss.toFixed(6)),
    boundaryErrorAtZero: Number(boundaryErrorAtZero.toFixed(8)),
    monotonicityPassRate: Number(
      ((monoPass / (probes - 2)) * 100).toFixed(1)
    ),
    concavityPassRate: Number(
      ((concavPass / (probes - 2)) * 100).toFixed(1)
    ),
    parameterCount: width * (inputs+2) + 1,
    trainingTimeMs: Number((performance.now() - t0).toFixed(2)),
  };

  const convergence = evaluatePINNConvergence({
    metrics,
    lossHistory,
    curve,
  });

  return {
    config,
    weights,
    metrics,
    lossHistory,
    convergence,
    curve,
    ssm,
  };
}
