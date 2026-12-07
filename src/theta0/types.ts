export interface DomainLabelMapping {
  /** Machine key used across Theta-0 SSM, PINN, MILP, and Monte Carlo stages */
  key: string;
  /** Editable display label shown in UI & outputs */
  label: string;
  /** Editable search/classification tags for query expansion */
  tags: string[];
  /** Unit string for telemetry / monetary / latency display */
  unit: string;
}

export interface DomainTaxonomy {
  id: string;
  name: string;
  targetPlatform: string;
  version: string;
  description: string;
  entities: DomainLabelMapping[];
  updatedAt: string;
}

export interface Orientation3D {
  azimuthDeg: number; // 0..330 in 30° increments or continuous 0..359
  pitchDeg: number; // -45..45
  rollDeg: number; // -45..45
}

export interface FrumscupperCorpusTelemetry {
  dispatchCount: number;
  meanReadabilityGrade: number;
  meanLexicalDiversityPct: number;
  selectedCategory: string;
  searchQuery: string;
  activeSpriteId: string;
  orientation: Orientation3D;
}

export interface SSMStateSnapshot {
  knowledgeDensityK: number;
  queueLoadQ: number;
  tailLatencyMsL: number;
  operationalNpvV: number;
  spectralRadius: number;
  stepTrajectory: Array<{
    step: number;
    K: number;
    Q: number;
    L: number;
    V: number;
  }>;
}

export interface PINNTrainingConfig {
  hiddenUnits?: 12 | 24 | 32;
  interactionInputs?: boolean;
  epochs: number;
  learningRate: number;
  odeWeight: number;
  concavityWeight: number;
  npvWeight: number;
  seed: number;
}

export interface PINNMetrics {
  epochs: number;
  initialTotalLoss: number;
  finalTotalLoss: number;
  dataLoss: number;
  odeResidualLoss: number;
  concavityLoss: number;
  monotonicityLoss: number;
  npvConservationLoss: number;
  boundaryErrorAtZero: number;
  monotonicityPassRate: number;
  concavityPassRate: number;
  parameterCount: number;
  trainingTimeMs: number;
}

export interface PINNLossPoint {
  epoch: number;
  totalLoss: number;
  dataLoss: number;
  odeResidualLoss: number;
  concavityLoss: number;
  monotonicityLoss: number;
  npvConservationLoss: number;
  learningRate: number;
}

export type PINNConvergenceStatus = 'Converged' | 'Converging' | 'Underfitted';

export interface PINNConvergenceSummary {
  status: PINNConvergenceStatus;
  lossReductionPct: number;
  lossReductionFactor: number;
  lateEpochDelta: number;
  lateEpochRelativeDriftPct: number;
  plateauWindowEpochs: number;
  meanAbsoluteCurveResidualPts: number;
  maxAbsoluteCurveResidualPts: number;
  meanOdeSlopeError: number;
  gates: {
    boundaryExact: boolean;
    odeConverged: boolean;
    monotonicityCompliant: boolean;
    concavityCompliant: boolean;
    totalLossDropped: boolean;
  };
}

export interface PINNWeights {
  w1: number[][]; // [hidden][5 or 7]
  b1: number[]; // [hidden]
  w2: number[]; // [hidden]
  b2: number;
}

export interface PINNSamplePrediction {
  scale: number;
  physicsTargetPts: number;
  pinnPredictedPts: number;
  odeSlopeTarget: number;
  odeSlopePredicted: number;
  residualPts: number;
}

export interface PINNModelArtifact {
  config: PINNTrainingConfig;
  weights: PINNWeights;
  metrics: PINNMetrics;
  lossHistory: PINNLossPoint[];
  convergence: PINNConvergenceSummary;
  curve: PINNSamplePrediction[];
  ssm: SSMStateSnapshot;
}

export interface CorrelationRepairReport {
  repairApplied: boolean;
  minEigenvalueBefore: number;
  minEigenvalueAfter: number;
  frobeniusShift: number;
  maxDiagonalDeviation: number;
  repairedMatrix: number[][];
}

export interface CalibrationFitReport {
  sampleCount: number;
  mleVolatilitySigma: number;
  elasticityBeta: number;
  elasticityCiLow: number;
  elasticityCiHigh: number;
  empiricalCorrelation: number[][];
  repairReport: CorrelationRepairReport;
}

export type ResponseModelKind =
  | 'linear'
  | 'parameter-power'
  | 'allocation-concave';

export interface SolverNodeAllocation {
  nodeId: string;
  label: string;
  activated: boolean;
  scale: number;
  riskReductionPts: number;
  leadTimeSavedDays: number;
  capitalDeployed: number;
}

export interface MILPSolveSummary {
  responseKind: ResponseModelKind;
  objectiveNPV: number;
  totalCapital: number;
  bundleDiscountEarned: number;
  netCapital: number;
  totalRiskReductionPts: number;
  residualRiskPts: number;
  declinedZeroValueNodes: string[];
  allocations: SolverNodeAllocation[];
  tangentCountPerNode: number;
  solveTimeMs: number;
}

export type ShockFamily = 'lognormal' | 'student-t-copula';
export type SamplingMode = 'qmc-antithetic' | 'prng';

export interface CascadeNode {
  id: string;
  labelKey: string;
  fallbackName: string;
  baseExposurePts: number;
  allocationScale: number;
  elasticityExponent: number;
  upstreamParentIds: string[];
  cascadeCoupling: number;
}

export type CascadedOptionId =
  | 'baseline-unhedged'
  | 'p50-median-buffer'
  | 'p90-tail-hardened'
  | 'dual-source-decoupled'
  | 'milp-exact-optimal';

export interface CascadedOptionSummary {
  id: CascadedOptionId;
  name: string;
  targetQuantile: string;
  capitalCostIndex: number;
  iterations: number;
  seed: number;
  sigma: number;
  shockFamily: ShockFamily;
  samplingMode: SamplingMode;
  baselineRiskPts: number;
  deterministicRiskPts: number;
  meanRiskPts: number;
  stdDevPts: number;
  p10RiskPts: number;
  p50RiskPts: number;
  p90RiskPts: number;
  p95RiskPts: number;
  expectedShortfall90Pts: number;
  expectedShortfall95Pts: number;
  p50StandardErrorPts: number;
  p90StandardErrorPts: number;
  prngReferenceP90SePts: number;
  seReductionFactor: number;
  meanMultiplierCheck: number;
  cascadeAmplificationFactor: number;
  durationMs: number;
}

export interface BenchmarkCaseResult {
  id: string;
  axis:
    | 'Fuzzy Recall & Telemetry'
    | 'SSM + PINN PDE Convergence'
    | 'Linear & Nonlinear Parity'
    | 'Calibration & PSD Repair'
    | 'QMC & Copula P50/P90';
  title: string;
  passed: boolean;
  score: number;
  detail: string;
}

export interface FrozenBenchmarkReport {
  suiteId: string;
  version: string;
  frozenChecksum: string;
  totalCases: number;
  passedCases: number;
  overallScore: number;
  axisScores: Array<{ axis: string; passed: number; total: number; score: number }>;
  results: BenchmarkCaseResult[];
  runtimeMs: number;
}
