import { CASCADED_OPTION_TEMPLATES, runCascadedMonteCarloOption } from './montecarlo';
import { TAXONOMY_PRESETS } from './taxonomy';

export function runTailReport() {
  const fixture = {
    version: 'theta0-tail-v1',
    taxonomy: 'frumscupper-ai',
    scenario: 'p90-tail-hardened',
    iterations: 10_000,
    seed: 12345,
    sigma: 0.24,
    baselineRiskPts: 64,
    shockFamily: 'student-t-copula',
    samplingMode: 'qmc-antithetic',
  } as const;
  const template = CASCADED_OPTION_TEMPLATES.find((item) => item.id === fixture.scenario);
  if (!template) throw new Error('The versioned tail scenario is unavailable.');
  const run = runCascadedMonteCarloOption({
    ...fixture, template, taxonomy: TAXONOMY_PRESETS[fixture.taxonomy],
  });
  return { ...fixture, p50RiskPts: run.p50RiskPts, p90RiskPts: run.p90RiskPts, p95RiskPts: run.p95RiskPts };
}

export type TailReport = ReturnType<typeof runTailReport>;
