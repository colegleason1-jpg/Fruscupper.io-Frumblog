import type {
  CalibrationFitReport,
  CascadedOptionSummary,
  DomainTaxonomy,
  FrozenBenchmarkReport,
  MILPSolveSummary,
  PINNModelArtifact,
} from './types';

export function generateSanitizedHFModelCard(params: {
  pinn: PINNModelArtifact;
  benchmark: FrozenBenchmarkReport;
  monteCarloOptions: CascadedOptionSummary[];
  taxonomy: DomainTaxonomy;
  calibration?: CalibrationFitReport;
  milpSummary?: MILPSolveSummary;
}): string {
  const { pinn, benchmark, monteCarloOptions, taxonomy, calibration, milpSummary } =
    params;
  const baseline = monteCarloOptions.find((o) => o.id === 'baseline-unhedged');
  const p50Opt = monteCarloOptions.find((o) => o.id === 'p50-median-buffer');
  const p90Opt = monteCarloOptions.find((o) => o.id === 'p90-tail-hardened');
  const decoupledOpt = monteCarloOptions.find(
    (o) => o.id === 'dual-source-decoupled'
  );
  const milpOpt = monteCarloOptions.find((o) => o.id === 'milp-exact-optimal');

  return `---
language:
- en
license: apache-2.0
library_name: theta0-ssm-pinn-cpu
tags:
- physics-informed
- pinn
- state-space-model
- quasi-monte-carlo
- student-t-copula
- milp
- cpu-only
- clean-room
metrics:
- accuracy
- mse
- p90_standard_error
model-index:
- name: Theta-0
  results:
  - task:
      type: tabular-regression
      name: AI-Scale SSM + PINN Risk Surrogate & Quantum-Grade QMC Tail Estimation
    dataset:
      type: synthetic-clean-room
      name: ${benchmark.suiteId} (${benchmark.frozenChecksum})
    metrics:
    - type: overall_score
      value: ${benchmark.overallScore}
      name: ${benchmark.suiteId} Overall Score (%)
    - type: data_mse
      value: ${pinn.metrics.dataLoss}
      name: PINN Normalized Data Loss
    - type: ode_residual
      value: ${pinn.metrics.odeResidualLoss}
      name: PINN Analytical ODE Derivative Residual
---

# Theta-0 (θ₀) — Clean-Room SSM + Physics-Informed CPU Management Engine

**Theta-0** is a deterministic, CPU-only control, optimization, and tail-risk quantification engine built for managing distributed AI workloads across scale without non-deterministic guesswork or LLM runtime dependencies. All state changes pass through an explicit human-in-the-loop transactional state-locking gate (\`Proposal → Review → Apply/Undo\`).

## Core Architecture

1. **Frumscupper AI-Scale Discrete SSM ($\\rho(A) = ${pinn.ssm.spectralRadius} < 1$)**: Couples knowledge/distillation entropy $K(t)$, cluster queue load $Q(t)$, edge latency attenuation $L(t)$, and 5-year unit-invariant operational NPV $V(t)$ across 12 discrete evolution steps.
2. **Hard-Boundary Distilled PINN** (${pinn.weights.w1[0].length} input coordinates, ${pinn.weights.w1.length} hidden units). Enforces $\\Delta R(0) = 0$ identically via $\\hat{y}(x) = x \\cdot \\operatorname{softplus}(\\operatorname{MLP}(x, K, Q, \\beta, d))$ and trains with explicit multi-term loss functions:
   $$\\mathcal{L} = \\mathcal{L}_{\\text{data}} + \\lambda_{\\text{ode}}\\mathcal{L}_{\\text{ODE}} + \\lambda_{\\text{concav}}(\\mathcal{L}_{\\text{concavity}} + \\mathcal{L}_{\\text{mono}}) + \\lambda_{\\text{npv}}\\mathcal{L}_{\\text{NPV}}$$
3. **Four-node allocation model**: Exact discrete mixed-integer optimization with prerequisite cascade capping, bundle synergy discounts, and marginal negative-NPV node rejection.
4. **Empirical Calibration & Higham PSD Spectral Repair**: Jacobi eigensolver + negative eigenvalue clipping with unit diagonal renormalization so marginal variances remain undisturbed.
5. **Halton QMC + Antithetic + Student-$t$ ($\\nu=4$) Tail Copula**: Low-discrepancy Sobol/Halton sequences paired with Acklam inverse-normal CDF and antithetic pairing achieving **${p90Opt?.seReductionFactor ?? '-'}× P90 standard-error reduction** over naive PRNG at equal draw counts.
6. **Hot-Swappable Taxonomy**: Live JSON/UI label, tag, and metric unit swapping between AI-Scale Operations and Industrial Supply-Chain Resilience.

---

## IP & Clean-Room Boundary Statement

This public Hugging Face model card and artifact specification intentionally **omits all proprietary operational data**:
- No private partner rosters, facility coordinates, internal \`PriceBook\` pricing, or private Hugging Face checkpoint weights are included.
- No authenticated routing secrets or Telegram OAuth session state behind \`www.frumscupper.com\` are exposed.
- Dollar figures use the four-node example price book. The router has its own evaluation and the ledger accounts in FRUM.
- All training collocation envelopes, covariance repairs, MILP formulations, and Monte Carlo stress trajectories operate on normalized synthetic parameters ($[0, 1]$ allocation scale, percentage-point exposure).

---

## Governing Physical Losses & SSM Convergence

| Metric | Value |
| --- | --- |
| SSM Contractive Spectral Radius $\\rho(A)$ | ${pinn.ssm.spectralRadius} |
| Epochs / Parameters | ${pinn.metrics.epochs} epochs / ${pinn.metrics.parameterCount} params |
| Total Loss (Initial → Final) | ${pinn.metrics.initialTotalLoss} → ${pinn.metrics.finalTotalLoss} |
| Data MSE $\\mathcal{L}_{\\text{data}}$ | ${pinn.metrics.dataLoss} |
| Analytical ODE Residual $\\mathcal{L}_{\\text{ODE}}$ | ${pinn.metrics.odeResidualLoss} |
| Concavity / Monotonicity Residuals | ${pinn.metrics.concavityLoss} / ${pinn.metrics.monotonicityLoss} |
| Unit-Invariant NPV Conservation $\\mathcal{L}_{\\text{NPV}}$ | ${pinn.metrics.npvConservationLoss} |
| Boundary $|\\hat{y}(0)|$ / Mono / Concav | ${pinn.metrics.boundaryErrorAtZero} / ${pinn.metrics.monotonicityPassRate}% / ${pinn.metrics.concavityPassRate}% |
${
  calibration
    ? `| Empirical MLE Volatility $\\hat{\\sigma}$ | ${calibration.mleVolatilitySigma} (${calibration.sampleCount} windows) |
| Elasticity $\\beta$ (95% Block CI) | ${calibration.elasticityBeta} [${calibration.elasticityCiLow}, ${calibration.elasticityCiHigh}] |\n`
    : ''
}${
    milpSummary
      ? `| Scenario NPV / bundle discount (example USD) | ${milpSummary.objectiveNPV} / ${milpSummary.bundleDiscountEarned} (Declined: ${milpSummary.declinedZeroValueNodes.join(', ') || 'None'}) |\n`
      : ''
  }

---

## Frozen Benchmark Results (\`${benchmark.suiteId}\`)

- **Checksum**: \`${benchmark.frozenChecksum}\` (version \`${benchmark.version}\`)
- **Cases Passed**: **${benchmark.passedCases} / ${benchmark.totalCases}** (**${benchmark.overallScore}%** overall)

| Evaluation Axis | Passed | Score |
| --- | --- | --- |
${benchmark.axisScores.map((a) => `| ${a.axis} | ${a.passed}/${a.total} | ${a.score}% |`).join('\n')}

---

## Quantum-Grade QMC Cascaded Policy Evaluation (${p90Opt?.iterations ?? 2000} Draws · ${p90Opt?.shockFamily ?? 'lognormal'})

| Policy Option | P50 (pts) | P90 (±SE) | P95 (pts) | CVaR₉₅ (pts) | QMC SE Gain |
| --- | --- | --- | --- | --- | --- |
| ${baseline?.name ?? 'Baseline Minimal'} | ${baseline?.p50RiskPts ?? '-'} | ${baseline?.p90RiskPts ?? '-'} (±${baseline?.p90StandardErrorPts ?? '-'}) | ${baseline?.p95RiskPts ?? '-'} | ${baseline?.expectedShortfall95Pts ?? '-'} | ${baseline?.seReductionFactor ?? '-'}× |
| ${p50Opt?.name ?? 'P50 Median Buffer'} | ${p50Opt?.p50RiskPts ?? '-'} | ${p50Opt?.p90RiskPts ?? '-'} (±${p50Opt?.p90StandardErrorPts ?? '-'}) | ${p50Opt?.p95RiskPts ?? '-'} | ${p50Opt?.expectedShortfall95Pts ?? '-'} | ${p50Opt?.seReductionFactor ?? '-'}× |
| ${p90Opt?.name ?? 'P90 Tail Reserve'} | ${p90Opt?.p50RiskPts ?? '-'} | ${p90Opt?.p90RiskPts ?? '-'} (±${p90Opt?.p90StandardErrorPts ?? '-'}) | ${p90Opt?.p95RiskPts ?? '-'} | ${p90Opt?.expectedShortfall95Pts ?? '-'} | ${p90Opt?.seReductionFactor ?? '-'}× |
| ${decoupledOpt?.name ?? 'Dual-Source Decoupled'} | ${decoupledOpt?.p50RiskPts ?? '-'} | ${decoupledOpt?.p90RiskPts ?? '-'} (±${decoupledOpt?.p90StandardErrorPts ?? '-'}) | ${decoupledOpt?.p95RiskPts ?? '-'} | ${decoupledOpt?.expectedShortfall95Pts ?? '-'} | ${decoupledOpt?.seReductionFactor ?? '-'}× |
| ${milpOpt?.name ?? 'Exact MILP Optimal'} | ${milpOpt?.p50RiskPts ?? '-'} | ${milpOpt?.p90RiskPts ?? '-'} (±${milpOpt?.p90StandardErrorPts ?? '-'}) | ${milpOpt?.p95RiskPts ?? '-'} | ${milpOpt?.expectedShortfall95Pts ?? '-'} | ${milpOpt?.seReductionFactor ?? '-'}× |

---

## Editable Taxonomy Schema (Active Preset: \`${taxonomy.id}\`)

\`\`\`json
${JSON.stringify(taxonomy, null, 2)}
\`\`\`

---

## Reference Solver Stack & Python Dependency Parity

For offline cluster verification alongside this browser-native CPU implementation, Theta-0 targets parity with:
\`numpy==2.5.2\`, \`pandas==3.0.5\`, \`pulp==3.3.2\`, \`requests==2.34.2\`, \`streamlit==1.62.0\`.
`;
}
