import { predictScenarioCurve } from './pinn';
import { buildMilpOptimalTemplate, runCascadedMonteCarloOption } from './montecarlo';
import { solveExactMILP } from './solvers';
import type { CalibrationFitReport, CascadedOptionSummary, DomainTaxonomy, FrumscupperCorpusTelemetry, Orientation3D, PINNModelArtifact, ResponseModelKind } from './types';

export type RiskMetric = 'P50' | 'P90';
export interface DialogueScenario {
  options: CascadedOptionSummary[];
  model: PINNModelArtifact;
  orientation: Orientation3D;
  budget: number;
  solver?: { taxonomy: DomainTaxonomy; responseKind: ResponseModelKind; calibration: CalibrationFitReport; telemetry: FrumscupperCorpusTelemetry };
}

export function compareBudgetCut(scenario: DialogueScenario, percent: number) {
  const base = scenario.options.find(o => o.id === 'milp-exact-optimal');
  if (!base || !scenario.solver || percent < 0 || percent > 100 || !Number.isFinite(percent)) return;
  const { taxonomy, responseKind, calibration, telemetry } = scenario.solver;
  const budget = scenario.budget * (1 - percent / 100);
  const allocation = solveExactMILP({ taxonomy, responseKind, budget });
  const template = buildMilpOptimalTemplate(taxonomy, { budget, summary: allocation });
  const revised = budget === scenario.budget ? base : runCascadedMonteCarloOption({
    template, taxonomy, calibration, telemetry, iterations: base.iterations,
    seed: base.seed, sigma: base.sigma, samplingMode: base.samplingMode, shockFamily: base.shockFamily,
    baselineRiskPts: base.baselineRiskPts,
  });
  return { base, revised, budget };
}

export function comparePolicies(scenario: DialogueScenario, metric: RiskMetric, highest = false) {
  const key = metric === 'P90' ? 'p90RiskPts' : 'p50RiskPts';
  const options = scenario.options.filter(o => Number.isFinite(o[key])).sort((a, b) => (highest ? b[key] - a[key] : a[key] - b[key]) || a.id.localeCompare(b.id));
  return options.map((o, i) => {
    const adjacent = options[i === 0 ? 1 : 0];
    const difference = adjacent ? Math.abs(o[key] - adjacent[key]) : undefined;
    const comparison = !adjacent ? '' : difference === 0
      ? ' It ties with ' + adjacent.name + ' at the reported precision.'
      : ' That is ' + difference!.toFixed(2) + ' points ' + (o[key] < adjacent[key] ? 'below' : 'above') + ' ' + adjacent.name + '.';
    return {
      id: o.id, label: o.name,
      answer: o.name + ' has ' + metric + ' residual risk of ' + o[key].toFixed(2) + ' points.' + comparison,
      detail: o.name + ' has P50 of ' + o.p50RiskPts.toFixed(2) + ' and P90 of ' + o.p90RiskPts.toFixed(2) +
        ' residual risk points across ' + o.iterations.toLocaleString('en-US') + ' ' + o.samplingMode +
        ' draws with ' + o.shockFamily + ' shocks and seed ' + o.seed + '.',
    };
  });
}

export function pose(scenario: DialogueScenario): string {
  return 'Pose at submission: yaw ' + scenario.orientation.azimuthDeg + '°, pitch ' + scenario.orientation.pitchDeg +
    '°, roll ' + scenario.orientation.rollDeg + '°. Solver budget ' + scenario.budget.toLocaleString('en-US') + ' scenario units.';
}

// The displayed funding resolution is 0.1%, hence 1,001 distinguishable positions including both endpoints.
export function exploreFunding(model: PINNModelArtifact, targetPercent: number, requestedLevels?: number) {
  const resolution = 0.001;
  const max = Math.round(1 / resolution) + 1;
  if (!Number.isFinite(targetPercent) || targetPercent < 0 || targetPercent > 100) {
    return { error: 'Choose a target between 0% and 100% of the fitted response at full funding.' } as const;
  }
  if (requestedLevels !== undefined && (!Number.isInteger(requestedLevels) || requestedLevels < 2 || requestedLevels > max)) {
    return { error: 'Choose between 2 and 1,001 funding levels. The workbench reports funding to 0.1%.' } as const;
  }
  // Use the sampling density of the fitted curve when the user does not specify an initial grid.
  const levels = requestedLevels ?? Math.max(2, model.curve.length);
  const evaluated = new Map<number, number>();
  const read = (scale: number) => {
    const cached = evaluated.get(scale);
    if (cached !== undefined) return cached;
    const y = predictScenarioCurve(model.weights, model.ssm, scale);
    evaluated.set(scale, y);
    return y;
  };
  const full = read(1);
  if (!(full > 0 && Number.isFinite(full))) return { error: 'The fitted curve has no positive finite full-funding response for that comparison.' } as const;
  const goal = full * (targetPercent / 100);
  const scales = Array.from({ length: levels }, (_, i) => i / (levels - 1));
  const outputs = scales.map(read);
  if (!outputs.every(Number.isFinite)) return { error: 'The fitted curve has a non-finite prediction. I cannot compare these levels.' } as const;
  const crossing = outputs.findIndex(y => y >= goal);
  if (crossing < 0) return { error: 'No tested funding level reaches that response.' } as const;
  let low = scales[Math.max(0, crossing - 1)];
  let high = scales[crossing];
  let refinements = 0;
  while (high - low > resolution) {
    const mid = (high + low) / 2;
    if (read(mid) >= goal) high = mid;
    else low = mid;
    refinements++;
  }
  // Round upward to a displayable funding level and verify that actual prediction. Keep the bracket if the curve folds.
  const displayable = Math.min(1, Math.ceil(high / resolution - 1e-10) * resolution);
  const displayValue = read(displayable);
  const scale = displayValue >= goal ? displayable : high;
  return { scale, response: read(scale), goal, levels, refinements, evaluations: evaluated.size, full } as const;
}
