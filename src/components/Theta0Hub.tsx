import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  CornerDownLeft,
  Download,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type { BlogPost } from '../types/blog';
import { runTheta0Turn, type Theta0Action } from '../theta0/engine';
import { chooseAlternative, withSiteStatus, type DialogueTurn } from '../theta0/conversation';
import { curriculumRequest } from '../curriculum/requests';
import { readPublicSiteStatus } from '../theta0/siteStatus';
import { calculate } from '../theta0/dialogueMath';
import {
  calibrateEmpiricalTelemetry,
  jacobiEigen,
  repairToCorrelation,
} from '../theta0/calibration';
import {
  solveExactMILP,
  buildConcaveTangents,
  outerTangentEvaluate,
  evaluateRiskResponse,
} from '../theta0/solvers';
import { trainTheta0PINN } from '../theta0/pinn';
import { runAllCascadedMonteCarloOptions } from '../theta0/montecarlo';
import { runFrozenBenchmark } from '../theta0/benchmark';
import { generateSanitizedHFModelCard } from '../theta0/modelCard';
import {
  cloneTaxonomy,
  TAXONOMY_PRESETS,
  validateTaxonomyPayload,
} from '../theta0/taxonomy';
import type {
  DomainTaxonomy,
  FrumscupperCorpusTelemetry,
  Orientation3D,
  ResponseModelKind,
  SamplingMode,
  ShockFamily,
} from '../theta0/types';
import {
  applyStateProposal,
  buildStateProposal,
  StaleProposalError,
  type CopilotProposal,
  type CopilotStateSnapshot,
} from '../utils/lowCompute';
import { triggerHaptic } from '../utils/haptics';
import { SpriteRenderer } from './SpriteRenderer';
import { Theta0AnalysisView } from './Theta0AnalysisView';

interface Theta0HubProps {
  posts: BlogPost[];
  catalogStatus: 'loading' | 'ready' | 'error';
  onRetryCatalog: () => void;
  taxonomy: DomainTaxonomy;
  onTaxonomyChange: (next: DomainTaxonomy) => void;
  telemetry: FrumscupperCorpusTelemetry;
  onOrientationChange: (next: Orientation3D) => void;
  currentState: CopilotStateSnapshot;
  onApplyState: (next: CopilotStateSnapshot) => void;
  onSelectPost: (post: BlogPost) => void;
  onExecuteAction: (target: Theta0Action['target']) => void;
}

type HubTab =
  | 'console'
  | 'pinn'
  | 'analysis'
  | 'solvers'
  | 'mc'
  | 'taxonomy'
  | 'benchmark'
  | 'model-card';

interface Turn extends DialogueTurn {
  id: string;
  query: string;
  proposal?: CopilotProposal | null;
  proposalApplied?: boolean;
  previousSnapshot?: CopilotStateSnapshot;
  proposalError?: string;
}

const STARTER_PROMPTS = [
  'What’s the current state of Frumscupper.io?',
  'How can Frumscupper help a software team?',
  'Which policy has the lowest P90?',
  'filter Architecture',
  'Compare 128 funding levels for 75% of the full response',
  'Summarize hugging face',
  'Study how two rhythms share a pulse',
  '15% of 100000',
];

export const Theta0Hub: React.FC<Theta0HubProps> = ({
  posts,
  catalogStatus,
  onRetryCatalog,
  taxonomy,
  onTaxonomyChange,
  telemetry,
  onOrientationChange,
  currentState,
  onApplyState,
  onSelectPost,
  onExecuteAction,
}) => {
  const [activeTab, setActiveTab] = useState<HubTab>('console');
  const [isThinking, setIsThinking] = useState(false);

  // Console state
  const [input, setInput] = useState('');
  const nextTurnId = useRef(0);
  const pendingStudy = useRef(false);
  const [studyBusy, setStudyBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>(() => [
    {
      id: 'init',
      query: 'help',
      ...runTheta0Turn('help', posts, taxonomy),
    },
  ]);

  // SSM & PINN training controls
  const [pinnEpochs, setPinnEpochs] = useState<number>(280);
  const [odeWeight, setOdeWeight] = useState<number>(0.32);
  const [npvWeight, setNpvWeight] = useState<number>(0.28);
  const [pinnSeed, setPinnSeed] = useState<number>(20261201);

  // Solvers & Calibration state
  const [responseKind, setResponseKind] =
    useState<ResponseModelKind>('allocation-concave');
  const [milpBudget, setMilpBudget] = useState<number>(240_000);
  const [psdInjectStress, setPsdInjectStress] = useState<boolean>(true);

  // Quantum-Grade Monte Carlo controls (defaults: 5,000 draws, Halton QMC + Antithetic)
  const [mcIterations, setMcIterations] = useState<number>(5000);
  const [mcSigma, setMcSigma] = useState<number>(0.24);
  const [mcShockFamily, setMcShockFamily] = useState<ShockFamily>('lognormal');
  const [mcSamplingMode, setMcSamplingMode] =
    useState<SamplingMode>('qmc-antithetic');
  const [mcSeed, setMcSeed] = useState<number>(42016);

  const calibration = useMemo(() => calibrateEmpiricalTelemetry(), []);

  const psdTestReport = useMemo(() => {
    const raw = psdInjectStress
      ? [
          [1.0, 0.9, 0.9, -0.8],
          [0.9, 1.0, 0.9, 0.9],
          [0.9, 0.9, 1.0, 0.9],
          [-0.8, 0.9, 0.9, 1.0],
        ]
      : calibration.empiricalCorrelation;
    return repairToCorrelation(raw);
  }, [psdInjectStress, calibration]);

  const calibratedEigs = useMemo(
    () => jacobiEigen(calibration.empiricalCorrelation).eigenvalues,
    [calibration]
  );

  const milpSummary = useMemo(
    () =>
      solveExactMILP({
        taxonomy,
        responseKind,
        budget: milpBudget,
      }),
    [taxonomy, responseKind, milpBudget]
  );

  const tangentComparison = useMemo(() => {
    const tangents = buildConcaveTangents(18.5, 0.85);
    return [0.1, 0.25, 0.5, 0.75, 1.0].map((s) => ({
      scale: s,
      linear: Number(evaluateRiskResponse('linear', 18.5, s, 0.85).toFixed(2)),
      paramPower: Number(
        evaluateRiskResponse('parameter-power', 18.5, s, 0.85).toFixed(2)
      ),
      concaveTrue: Number(
        evaluateRiskResponse('allocation-concave', 18.5, s, 0.85).toFixed(2)
      ),
      outerTangent: Number(outerTangentEvaluate(tangents, s).toFixed(2)),
    }));
  }, []);

  const pinnArtifact = useMemo(
    () =>
      trainTheta0PINN(
        { epochs: pinnEpochs, odeWeight, npvWeight, seed: pinnSeed },
        telemetry
      ),
    [pinnEpochs, odeWeight, npvWeight, pinnSeed, telemetry]
  );

  const pitchDeg = telemetry.orientation.pitchDeg;
  const monteCarloOptions = useMemo(
    () =>
      runAllCascadedMonteCarloOptions({
        solverScenario: { summary: milpSummary, budget: milpBudget },
        taxonomy,
        iterations: mcIterations,
        sigma: mcSigma,
        seed: mcSeed,
        shockFamily: mcShockFamily,
        samplingMode: mcSamplingMode,
        calibration,
        telemetry: { orientation: { pitchDeg } },
      }),
    [
      taxonomy,
      milpSummary,
      milpBudget,
      mcIterations,
      mcSigma,
      mcSeed,
      mcShockFamily,
      mcSamplingMode,
      calibration,
      pitchDeg,
    ]
  );

  // Benchmark state
  const [benchRunCount, setBenchRunCount] = useState(1);
  const benchmarkReport = useMemo(() => {
    void benchRunCount;
    return runFrozenBenchmark();
  }, [benchRunCount]);

  // Taxonomy editor state
  const [jsonEditorValue, setJsonEditorValue] = useState<string>(() =>
    JSON.stringify(taxonomy, null, 2)
  );
  const [taxNotice, setTaxNotice] = useState<string | null>(null);
  const [taxError, setTaxError] = useState<string | null>(null);
  const [copiedCard, setCopiedCard] = useState(false);

  const modelCardMarkdown = useMemo(
    () =>
      generateSanitizedHFModelCard({
        pinn: pinnArtifact,
        benchmark: benchmarkReport,
        monteCarloOptions,
        taxonomy,
        calibration,
        milpSummary,
      }),
    [pinnArtifact, benchmarkReport, monteCarloOptions, taxonomy, calibration, milpSummary]
  );

  const waitingForCatalog = (text: string) => catalogStatus === 'loading'
    && !/^(?:help|commands|\?)$/i.test(text.trim()) && !calculate(text);

  const submitPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || waitingForCatalog(trimmed) || pendingStudy.current) return;
    triggerHaptic('tap', true);
    setIsThinking(true);
    onOrientationChange({
      ...telemetry.orientation,
      azimuthDeg: (telemetry.orientation.azimuthDeg + 60) % 360,
    });

    const previous = turns.at(-1);
    const study = curriculumRequest(trimmed, previous);
    const continuing = previous?.focus?.kind === 'reading' && previous.focus.sources.some(s => s.post.id.startsWith('curriculum-')) && /^(?:continue|tell me more|go on)[.!?]?$/i.test(trimmed);
    let result: DialogueTurn;
    if (study || continuing) {
      pendingStudy.current = true;
      setStudyBusy(true);
      try {
        const { loadCurriculum } = await import('../curriculum/study');
        const { answerCurriculum } = await import('../curriculum/answers');
        const index = await loadCurriculum();
        result = study ? answerCurriculum(index, study, taxonomy.name) : runTheta0Turn(trimmed, index.posts, taxonomy, previous);
      } catch {
        result = { label: 'Curriculum', alternatives: [], trace: [], response: { intent: 'clarify', reply: 'The curriculum could not be loaded. Try the question again.', matches: [], corrections: [], actions: [], taxonomyUsed: taxonomy.name } };
      } finally {
        pendingStudy.current = false;
        setStudyBusy(false);
      }
    } else {
      result = runTheta0Turn(trimmed, posts, taxonomy, previous, {
        options: monteCarloOptions, model: pinnArtifact, orientation: telemetry.orientation, budget: milpBudget,
        solver: { taxonomy, responseKind, calibration, telemetry },
      });
    }
    const proposal = buildStateProposal(trimmed, currentState);
    const id = 'query-' + ++nextTurnId.current;
    setTurns((prev) => [
      ...prev,
      {
        id,
        query: trimmed,
        ...result,
        proposal,
      },
    ]);
    setInput(current => current.trim() === trimmed ? '' : current);
    window.setTimeout(() => setIsThinking(false), 550);
    if (result.readSite) {
      void readPublicSiteStatus().then(status => {
        setTurns(history => history.map(turn => turn.id === id ? withSiteStatus(turn, status, posts) : turn));
      });
    }
  };

  const handleApplyProposal = (turnId: string, proposal: CopilotProposal) => {
    try {
      const snapshotBefore = { ...currentState };
      const next = applyStateProposal(currentState, proposal);
      onApplyState(next);
      triggerHaptic('confirm', true);
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? {
                ...t,
                proposalApplied: true,
                previousSnapshot: snapshotBefore,
                proposalError: undefined,
              }
            : t
        )
      );
    } catch (err) {
      triggerHaptic('alert', true);
      const message =
        err instanceof StaleProposalError
          ? err.message
          : 'Unable to apply stale state proposal.';
      setTurns((prev) =>
        prev.map((t) => (t.id === turnId ? { ...t, proposalError: message } : t))
      );
    }
  };

  const handleUndoProposal = (
    turnId: string,
    previous: CopilotStateSnapshot
  ) => {
    onApplyState(previous);
    triggerHaptic('tap', true);
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId
          ? { ...t, proposalApplied: false, proposalError: undefined }
          : t
      )
    );
  };

  const handleSelectPreset = (presetKey: string) => {
    const preset = TAXONOMY_PRESETS[presetKey];
    if (!preset) return;
    const cloned = cloneTaxonomy(preset);
    onTaxonomyChange(cloned);
    setJsonEditorValue(JSON.stringify(cloned, null, 2));
    setTaxError(null);
    setTaxNotice(`Swapped active taxonomy to "${cloned.name}".`);
    triggerHaptic('confirm', true);
  };

  const handleEntityEdit = (
    idx: number,
    patch: Partial<{ label: string; tagsCsv: string; unit: string }>
  ) => {
    const next = cloneTaxonomy(taxonomy);
    const target = next.entities[idx];
    if (!target) return;
    if (patch.label !== undefined) target.label = patch.label;
    if (patch.unit !== undefined) target.unit = patch.unit;
    if (patch.tagsCsv !== undefined) {
      target.tags = patch.tagsCsv
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
    }
    next.updatedAt = new Date().toISOString().slice(0, 10);
    onTaxonomyChange(next);
    setJsonEditorValue(JSON.stringify(next, null, 2));
    setTaxError(null);
    setTaxNotice(`Updated "${target.key}" mapping.`);
  };

  const handleApplyTaxonomyJson = () => {
    setTaxError(null);
    setTaxNotice(null);
    try {
      const parsed = JSON.parse(jsonEditorValue);
      const validated = validateTaxonomyPayload(parsed);
      if (!validated.taxonomy) {
        setTaxError(validated.error || 'Invalid taxonomy payload.');
        triggerHaptic('alert', true);
        return;
      }
      onTaxonomyChange(validated.taxonomy);
      setJsonEditorValue(JSON.stringify(validated.taxonomy, null, 2));
      setTaxNotice(`Applied custom taxonomy "${validated.taxonomy.name}".`);
      triggerHaptic('confirm', true);
    } catch {
      setTaxError('Invalid JSON syntax in taxonomy editor.');
      triggerHaptic('alert', true);
    }
  };

  const handleDownloadModelCard = () => {
    const blob = new Blob([modelCardMarkdown], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'README.md';
    a.click();
    URL.revokeObjectURL(url);
    triggerHaptic('confirm', true);
  };

  const handleCopyModelCard = async () => {
    await navigator.clipboard.writeText(modelCardMarkdown);
    setCopiedCard(true);
    triggerHaptic('confirm', true);
    setTimeout(() => setCopiedCard(false), 1800);
  };

  const tabs: Array<{ id: HubTab; label: string }> = [
    { id: 'console', label: 'Console' },
    { id: 'pinn', label: 'SSM & PINN PDE' },
    { id: 'analysis', label: 'Theta0 Analysis' },
    { id: 'solvers', label: 'Solvers & Calibration' },
    { id: 'mc', label: 'QMC P50/P90' },
    { id: 'taxonomy', label: 'Taxonomy' },
    { id: 'benchmark', label: 'Benchmark (v2.0)' },
    { id: 'model-card', label: 'HF Model Card' },
  ];

  const milpMcOpt = monteCarloOptions.find((o) => o.id === 'milp-exact-optimal');
  const decoupledOption = monteCarloOptions.find(
    (o) => o.id === 'dual-source-decoupled'
  );
  const p90Option = monteCarloOptions.find((o) => o.id === 'p90-tail-hardened');
  const baselineOption = monteCarloOptions.find(
    (o) => o.id === 'baseline-unhedged'
  );

  return (
    <div className="mx-auto max-w-5xl px-6 py-12 md:py-16">
      <section className="border-b border-zinc-200 pb-8">
        <div className="flex items-start justify-between gap-6">
          <div className="min-w-0">
            <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
              Deterministic Pure-CPU Scale Management · {taxonomy.name}
            </p>
            <h1 className="mt-2 font-serif text-4xl font-semibold tracking-tight text-zinc-950">
              Theta-0 (θ₀) Engine
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-zinc-600">
              Explore how a four-node system responds to funding and correlated shocks. The workbench uses the public corpus, your controls, and synthetic operating assumptions. Andrew-1 evaluates agent routing separately.
            </p>
          </div>
          <div className="hidden sm:flex shrink-0 flex-col items-center">
            <SpriteRenderer
              kind="theta0-gyro"
              angleDeg={telemetry.orientation.azimuthDeg}
              pitchDeg={telemetry.orientation.pitchDeg}
              rollDeg={telemetry.orientation.rollDeg}
              activeAnimation={isThinking ? { motion: 'sweep', durationMs: 550 } : { motion: 'pulse', durationMs: 900 }}
              size={72}
            />
            <span className="mt-1 font-mono text-[10px] text-zinc-500 tabular-nums">
              {telemetry.orientation.azimuthDeg}° / {telemetry.orientation.pitchDeg}° /{' '}
              {telemetry.orientation.rollDeg}°
            </span>
          </div>
        </div>

        {/* 360-degree cross-layer coupling bar */}
        <div className="mt-6 grid gap-3 rounded-lg border border-zinc-200 bg-white p-4 sm:grid-cols-4">
          <div>
            <p className="text-[11px] font-medium text-zinc-500 uppercase">
              Corpus Telemetry
            </p>
            <p className="mt-0.5 font-mono text-xs text-zinc-900 tabular-nums">
              {telemetry.dispatchCount} dispatches · Grade {telemetry.meanReadabilityGrade}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-zinc-500 uppercase">
              SSM <span className="normal-case">ρ(A)</span> = {pinnArtifact.ssm.spectralRadius}
            </p>
            <p className="mt-0.5 font-mono text-xs text-[#1E3A8A] tabular-nums">
              K={pinnArtifact.ssm.knowledgeDensityK} · Q={pinnArtifact.ssm.queueLoadQ} ·{' '}
              L={pinnArtifact.ssm.tailLatencyMsL}ms
            </p>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-zinc-500 uppercase">
              360° Yaw ({telemetry.orientation.azimuthDeg}°)
              <input
                type="range"
                min={0}
                max={330}
                step={30}
                value={telemetry.orientation.azimuthDeg}
                onChange={(e) => {
                  onOrientationChange({
                    ...telemetry.orientation,
                    azimuthDeg: Number(e.target.value),
                  });
                  triggerHaptic('detent');
                }}
                className="mt-1 w-full accent-[#1E3A8A]"
              />
            </label>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-zinc-500 uppercase">
              Pitch Stress Tilt ({telemetry.orientation.pitchDeg}°)
              <input
                type="range"
                min={-45}
                max={45}
                step={5}
                value={telemetry.orientation.pitchDeg}
                onChange={(e) => {
                  onOrientationChange({
                    ...telemetry.orientation,
                    pitchDeg: Number(e.target.value),
                  });
                  triggerHaptic('detent');
                }}
                className="mt-1 w-full accent-[#1E3A8A]"
              />
            </label>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Theta-0 Modules"
          className="mt-6 flex flex-wrap items-center gap-1 rounded-lg bg-zinc-100 p-1"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  triggerHaptic('tap');
                  setActiveTab(tab.id);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* TAB 1: CONSOLE */}
      {activeTab === 'console' && (
        <div className="pt-8">
          <section aria-label="Ask Theta-0" className="pb-8">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitPrompt(input);
              }}
              className="flex flex-col gap-3 sm:flex-row"
            >
              <div className="relative flex-1">
                <label htmlFor="theta0-input" className="sr-only">
                  Ask Theta-0 Engine
                </label>
                <input
                  id="theta0-input"
                  aria-describedby={catalogStatus === 'ready' ? undefined : 'theta-catalog-status'}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask Theta-0 a question"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={studyBusy || waitingForCatalog(input)}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E3A8A] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[#1E3A8A]/90 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                Run Query
                <CornerDownLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
            <p className="mt-2 text-xs text-zinc-600">Study a topic or compare two curriculum records. After an inquiry, ask “What changed?” or “Show connections.”</p>

            {catalogStatus !== 'ready' && (
              <p id="theta-catalog-status" role="status" className="mt-2 text-sm text-zinc-600">
                {catalogStatus === 'loading' ? 'Loading published dispatches. You can type your question now.' : (
                  <>Published dispatches are unavailable. Local calculations are available.{' '}
                    <button type="button" className="underline" onClick={onRetryCatalog}>Retry dispatches</button>
                  </>
                )}
              </p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-xs text-zinc-500">Try:</span>
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => submitPrompt(prompt)}
                  disabled={studyBusy || waitingForCatalog(prompt)}
                  className="rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-[#1E3A8A] hover:text-[#1E3A8A] text-left disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </section>

          <section aria-label="Theta-0 Responses" className="space-y-6">
            {[...turns].reverse().map((turn) => (
              <div
                key={turn.id}
                className="rounded-lg border border-zinc-200 bg-white p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3 text-xs text-zinc-500">
                  <span className="font-mono text-zinc-700">&gt; {turn.query}</span>
                  <span className="uppercase tracking-wider">
                    {turn.response.intent} · {turn.response.taxonomyUsed}
                  </span>
                </div>

                <p className="mt-4 whitespace-pre-line text-base leading-relaxed text-zinc-900">
                  {turn.response.reply}
                </p>

                {!!turn.response.sources?.length && (
                  <div aria-label="Supporting dispatches" className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                    {turn.response.sources.map(post => post.id.startsWith('curriculum-') ? (
                      <details key={post.id} className="w-full text-sm">
                        <summary className="cursor-pointer text-[#1E3A8A]">{post.id.slice(11).toUpperCase()} · {post.title}</summary>
                        <p className="mt-2">{post.summary}</p><p className="whitespace-pre-line">{post.body}</p>
                        {post.externalRef && <a className="underline" href={post.externalRef.url} target="_blank" rel="noreferrer">{post.externalRef.label}</a>}
                      </details>
                    ) : (
                      <button key={post.id} type="button" onClick={() => onSelectPost(post)}
                        className="text-left text-xs text-[#1E3A8A] hover:underline">
                        {post.title}
                      </button>
                    ))}
                  </div>
                )}

                {turn.alternatives.length > 0 && (
                  <details className="mt-4 text-sm">
                    <summary className="cursor-pointer font-medium text-[#1E3A8A]">Not what you meant?</summary>
                    <ul className="mt-2 space-y-2">
                      {turn.alternatives.map((item, index) => (
                        <li key={item.label}>
                          <button type="button" className="text-left text-[#1E3A8A] hover:underline"
                            onClick={() => setTurns(prev => [...prev, {
                              ...chooseAlternative(turn, index), id: 'choice-' + Date.now() + '-' + prev.length, query: item.label,
                            }])}>
                            {item.label}
                          </button>
                          <p className="mt-0.5 text-sm text-zinc-700">{item.response.reply}</p>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                {turn.trace.length > 0 && (
                  <details className="mt-3 text-xs text-zinc-600">
                    <summary className="cursor-pointer">How Theta answered</summary>
                    {turn.trace.map(line => <p key={line} className="mt-1">{line}</p>)}
                  </details>
                )}

                {turn.proposal && (
                  <div className="mt-4 rounded-lg border border-zinc-200 bg-[#FAFAFA] p-4">
                    <p className="text-xs font-medium tracking-wider text-[#1E3A8A] uppercase">
                      Human-in-the-Loop Gate · Transactional CAS Proposal
                    </p>
                    <p className="mt-1 font-mono text-xs text-zinc-800">
                      {turn.proposal.summary}
                    </p>
                    {turn.proposal.warnings.map((w, idx) => (
                      <p key={idx} className="mt-1 text-xs text-amber-800">
                        {w}
                      </p>
                    ))}
                    {turn.proposalError && (
                      <p role="alert" className="mt-2 text-xs text-red-700">
                        {turn.proposalError}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      {!turn.proposalApplied ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleApplyProposal(turn.id, turn.proposal!)
                          }
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#1E3A8A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3A8A]/90"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Apply Proposal
                        </button>
                      ) : (
                        <>
                          <span className="text-xs font-medium text-emerald-800">
                            Applied to Dispatches
                          </span>
                          {turn.previousSnapshot && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUndoProposal(
                                  turn.id,
                                  turn.previousSnapshot!
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                            >
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              Undo
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onExecuteAction('dispatches')}
                            className="text-xs font-medium text-[#1E3A8A] hover:underline"
                          >
                            View Dispatches &rarr;
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {turn.response.corrections.length > 0 && (
                  <p className="mt-2 text-xs text-[#1E3A8A]">
                    Fuzzy correction:{' '}
                    {turn.response.corrections
                      .map((c) => `${c.from} → ${c.to}`)
                      .join(', ')}
                  </p>
                )}

                {turn.response.matches.length > 0 && (
                  <div className="mt-5 divide-y divide-zinc-100 border-t border-zinc-100">
                    {turn.response.matches.slice(0, 3).map((match) => (
                      <div
                        key={match.post.id}
                        className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-baseline sm:justify-between"
                      >
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('tap');
                              onSelectPost(match.post);
                            }}
                            className="text-left font-serif text-base font-semibold text-zinc-950 hover:text-[#1E3A8A]"
                          >
                            {match.post.title}
                          </button>
                          <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                            {match.snippet}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-xs text-zinc-500 tabular-nums">
                          {match.score}% match
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {turn.response.actions.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-4 border-t border-zinc-100 pt-3">
                    {turn.response.actions.map((action) => (
                      <button
                        key={action.target}
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap');
                          onExecuteAction(action.target);
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A8A] hover:underline underline-offset-4"
                      >
                        {action.label}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </section>
        </div>
      )}

      {/* TAB 2: FRUMSCUPPER SSM + 5-INPUT PINN PDE TRAINER */}
      {activeTab === 'pinn' && (
        <div className="space-y-8 pt-8">
          <section className="rounded-lg border border-zinc-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-5">
              <div>
                <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
                  Frumscupper AI-Scale SSM + Distilled 5-Input PINN
                </p>
                <h2 className="mt-1 font-serif text-2xl font-semibold text-zinc-950">
                  Explicit Multi-Term ODE, Concavity &amp; NPV Loss Trainer
                </h2>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-600">
                  Ansatz{' '}
                  <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono">
                    ŷ(x) = x · softplus(MLP(x, K, Q, β, d))
                  </code>{' '}
                  uses corpus-derived knowledge density K={pinnArtifact.ssm.knowledgeDensityK} and modeled queue load Q={pinnArtifact.ssm.queueLoadQ} in the ODE residuals.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs text-zinc-600">
                  λ<sub>ODE</sub>:
                  <select
                    aria-label="ODE Residual Weight"
                    value={odeWeight}
                    onChange={(e) => {
                      setOdeWeight(Number(e.target.value));
                      triggerHaptic('tap');
                    }}
                    className="ml-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1 font-mono text-xs text-zinc-900"
                  >
                    <option value={0.15}>0.15</option>
                    <option value={0.32}>0.32</option>
                    <option value={0.65}>0.65</option>
                  </select>
                </label>
                <label className="text-xs text-zinc-600">
                  λ<sub>NPV</sub>:
                  <select
                    aria-label="NPV Conservation Weight"
                    value={npvWeight}
                    onChange={(e) => {
                      setNpvWeight(Number(e.target.value));
                      triggerHaptic('tap');
                    }}
                    className="ml-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1 font-mono text-xs text-zinc-900"
                  >
                    <option value={0.1}>0.10</option>
                    <option value={0.28}>0.28</option>
                    <option value={0.5}>0.50</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setPinnSeed((s) => s + 17);
                    triggerHaptic('confirm', true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]/90"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Re-Train ({pinnArtifact.metrics.epochs} epochs)
                </button>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-5">
              <div className="rounded border border-zinc-100 bg-[#FAFAFA] p-3">
                <p className="text-[11px] text-zinc-500 uppercase">Total Loss</p>
                <p className="mt-1 font-mono text-base font-semibold text-zinc-950 tabular-nums">
                  {pinnArtifact.metrics.finalTotalLoss}
                </p>
                <p className="text-[11px] text-zinc-500 tabular-nums">
                  from {pinnArtifact.metrics.initialTotalLoss}
                </p>
              </div>
              <div className="rounded border border-zinc-100 bg-[#FAFAFA] p-3">
                <p className="text-[11px] text-zinc-500 uppercase">ODE Residual</p>
                <p className="mt-1 font-mono text-base font-semibold text-[#1E3A8A] tabular-nums">
                  {pinnArtifact.metrics.odeResidualLoss}
                </p>
                <p className="text-[11px] text-zinc-500">dŷ/dx vs analytical</p>
              </div>
              <div className="rounded border border-zinc-100 bg-[#FAFAFA] p-3">
                <p className="text-[11px] text-zinc-500 uppercase">NPV Cons. Loss</p>
                <p className="mt-1 font-mono text-base font-semibold text-zinc-950 tabular-nums">
                  {pinnArtifact.metrics.npvConservationLoss}
                </p>
                <p className="text-[11px] text-zinc-500">5-yr annuity parity</p>
              </div>
              <div className="rounded border border-zinc-100 bg-[#FAFAFA] p-3">
                <p className="text-[11px] text-zinc-500 uppercase">Mono / Concav</p>
                <p className="mt-1 font-mono text-base font-semibold text-zinc-950 tabular-nums">
                  {pinnArtifact.metrics.monotonicityPassRate}% /{' '}
                  {pinnArtifact.metrics.concavityPassRate}%
                </p>
                <p className="text-[11px] text-zinc-500">
                  Loss {pinnArtifact.metrics.concavityLoss}
                </p>
              </div>
              <div className="rounded border border-zinc-100 bg-[#FAFAFA] p-3">
                <p className="text-[11px] text-zinc-500 uppercase">SSM ρ(A)</p>
                <p className="mt-1 font-mono text-base font-semibold text-zinc-950 tabular-nums">
                  {pinnArtifact.ssm.spectralRadius}
                </p>
                <p className="text-[11px] text-zinc-500 tabular-nums">
                  {pinnArtifact.metrics.parameterCount} params ·{' '}
                  {pinnArtifact.metrics.trainingTimeMs}ms
                </p>
              </div>
            </div>

            <div className="mt-6 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500">
                    <th className="py-2 pr-4 font-medium">Allocation Scale x</th>
                    <th className="py-2 pr-4 font-medium">Physics Target (pts)</th>
                    <th className="py-2 pr-4 font-medium">PINN Predicted (pts)</th>
                    <th className="py-2 pr-4 font-medium">Target ODE Slope</th>
                    <th className="py-2 pr-4 font-medium">PINN dŷ/dx</th>
                    <th className="py-2 font-medium">Residual (pts)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 font-mono tabular-nums">
                  {pinnArtifact.curve.map((pt) => (
                    <tr key={pt.scale}>
                      <td className="py-2 pr-4 text-zinc-900">{pt.scale.toFixed(1)}</td>
                      <td className="py-2 pr-4 text-zinc-700">{pt.physicsTargetPts}</td>
                      <td className="py-2 pr-4 text-[#1E3A8A]">{pt.pinnPredictedPts}</td>
                      <td className="py-2 pr-4 text-zinc-700">{pt.odeSlopeTarget}</td>
                      <td className="py-2 pr-4 text-[#1E3A8A]">{pt.odeSlopePredicted}</td>
                      <td className="py-2 text-zinc-500">
                        {pt.residualPts >= 0 ? `+${pt.residualPts}` : pt.residualPts}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2B: THETA0 ANALYSIS (PINN LOSS & CONVERGENCE) */}
      {activeTab === 'analysis' && (
        <Theta0AnalysisView
          pinnArtifact={pinnArtifact}
          epochs={pinnEpochs}
          odeWeight={odeWeight}
          npvWeight={npvWeight}
          onEpochsChange={setPinnEpochs}
          onOdeWeightChange={setOdeWeight}
          onNpvWeightChange={setNpvWeight}
          onRetrain={() => {
            setPinnSeed((s) => s + 17);
            triggerHaptic('confirm', true);
          }}
        />
      )}

      {/* TAB 3: LINEAR, NONLINEAR, EXACT MILP & PSD CALIBRATION */}
      {activeTab === 'solvers' && (
        <div className="space-y-8 pt-8">
          <section className="rounded-lg border border-zinc-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-5">
              <div>
                <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
                  Supply-chain scenario · Four-node allocation
                </p>
                <h2 className="mt-1 font-serif text-2xl font-semibold text-zinc-950">
                  Exact Discrete MILP &amp; Response Model Comparison
                </h2>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-600">
                  These example dollars price four hypothetical interventions. The model assumes $4,200 per risk point, a five-year horizon, and an $18,000 bundle discount. The selected funding fractions also drive the solver policy in the risk simulation.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs text-zinc-600">
                  Response:
                  <select
                    aria-label="Response Model Kind"
                    value={responseKind}
                    onChange={(e) => {
                      setResponseKind(e.target.value as ResponseModelKind);
                      triggerHaptic('tap');
                    }}
                    className="ml-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1.5 font-mono text-xs text-zinc-900"
                  >
                    <option value="allocation-concave">AllocationConcave (7-Tangent)</option>
                    <option value="parameter-power">ParameterPower</option>
                    <option value="linear">Linear</option>
                  </select>
                </label>
                <label className="text-xs text-zinc-600">
                  Scenario budget (USD)
                  <select
                    aria-label="MILP Capital Budget"
                    value={milpBudget}
                    onChange={(e) => {
                      setMilpBudget(Number(e.target.value));
                      triggerHaptic('tap');
                    }}
                    className="ml-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1.5 font-mono text-xs text-zinc-900"
                  >
                    <option value={76000}>$76k</option>
                    <option value={160000}>$160k</option>
                    <option value={240000}>$240k</option>
                    <option value={320000}>$320k</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-4">
              <div className="rounded border border-zinc-100 bg-[#FAFAFA] p-3">
                <p className="text-[11px] text-zinc-500 uppercase">Modeled five-year NPV</p>
                <p className="mt-1 font-mono text-lg font-semibold text-[#1E3A8A] tabular-nums">
                  ${milpSummary.objectiveNPV.toLocaleString()}
                </p>
              </div>
              <div className="rounded border border-zinc-100 bg-[#FAFAFA] p-3">
                <p className="text-[11px] text-zinc-500 uppercase">Scenario spend and discount</p>
                <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 tabular-nums">
                  ${milpSummary.netCapital.toLocaleString()}
                </p>
                <p className="text-[11px] text-emerald-700 tabular-nums">
                  -${milpSummary.bundleDiscountEarned.toLocaleString()} bundle synergy
                </p>
              </div>
              <div className="rounded border border-zinc-100 bg-[#FAFAFA] p-3">
                <p className="text-[11px] text-zinc-500 uppercase">Residual Risk</p>
                <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 tabular-nums">
                  {milpSummary.residualRiskPts} pts
                </p>
                <p className="text-[11px] text-zinc-500 tabular-nums">
                  -{milpSummary.totalRiskReductionPts} pts reduced
                </p>
              </div>
              <div className="rounded border border-zinc-100 bg-[#FAFAFA] p-3">
                <p className="text-[11px] text-zinc-500 uppercase">Declined Nodes (ROI &lt; 0)</p>
                <p className="mt-1 font-mono text-xs font-semibold text-zinc-900">
                  {milpSummary.declinedZeroValueNodes.length > 0
                    ? milpSummary.declinedZeroValueNodes.join(', ')
                    : 'None'}
                </p>
              </div>
            </div>

            <div className="mt-6 grid gap-6 md:grid-cols-2">
              <div className="overflow-x-auto">
                <p className="mb-2 text-xs font-medium text-zinc-700">
                  Exact MILP Node Allocations ({milpSummary.solveTimeMs}ms)
                </p>
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 text-zinc-500">
                      <th className="py-2 pr-3 font-medium">Stage</th>
                      <th className="py-2 pr-3 font-medium">Scale</th>
                      <th className="py-2 pr-3 font-medium">ΔR (pts)</th>
                      <th className="py-2 font-medium">Capital</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 font-mono tabular-nums">
                    {milpSummary.allocations.map((a) => (
                      <tr key={a.nodeId}>
                        <td className="py-2 pr-3 font-sans text-zinc-900">{a.label}</td>
                        <td className="py-2 pr-3 text-[#1E3A8A]">
                          {a.activated ? `${Math.round(a.scale * 100)}%` : 'DECLINED'}
                        </td>
                        <td className="py-2 pr-3 text-zinc-700">{a.riskReductionPts}</td>
                        <td className="py-2 text-zinc-700">
                          ${a.capitalDeployed.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="overflow-x-auto">
                <p className="mb-2 text-xs font-medium text-zinc-700">
                  Outer-Tangent Envelope vs Linear &amp; Nonlinear Curves
                </p>
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 text-zinc-500">
                      <th className="py-2 pr-3 font-medium">x</th>
                      <th className="py-2 pr-3 font-medium">Linear</th>
                      <th className="py-2 pr-3 font-medium">Power</th>
                      <th className="py-2 pr-3 font-medium">Concave</th>
                      <th className="py-2 font-medium">7-Tangent Cap</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 font-mono tabular-nums">
                    {tangentComparison.map((r) => (
                      <tr key={r.scale}>
                        <td className="py-2 pr-3 text-zinc-900">{r.scale.toFixed(2)}</td>
                        <td className="py-2 pr-3 text-zinc-500">{r.linear}</td>
                        <td className="py-2 pr-3 text-zinc-500">{r.paramPower}</td>
                        <td className="py-2 pr-3 text-[#1E3A8A]">{r.concaveTrue}</td>
                        <td className="py-2 text-zinc-800">{r.outerTangent}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-zinc-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-4">
              <div>
                <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
                  Empirical MLE Volatility, Jacobi Eigensolver &amp; Higham PSD Repair
                </p>
                <h2 className="mt-1 font-serif text-2xl font-semibold text-zinc-950">
                  Stochastic Calibration &amp; Covariance Verification
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPsdInjectStress((v) => !v);
                  triggerHaptic('confirm', true);
                }}
                className="rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 py-1.5 text-xs font-medium text-zinc-800 hover:border-[#1E3A8A]"
              >
                Matrix Input: {psdInjectStress ? 'Indefinite Stress Probe' : 'Empirical Matrix'}
              </button>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-4">
              <div className="rounded border border-zinc-100 bg-[#FAFAFA] p-3">
                <p className="text-[11px] text-zinc-500 uppercase">MLE σ̂ Volatility</p>
                <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 tabular-nums">
                  {calibration.mleVolatilitySigma}
                </p>
                <p className="text-[11px] text-zinc-500">{calibration.sampleCount} windows</p>
              </div>
              <div className="rounded border border-zinc-100 bg-[#FAFAFA] p-3">
                <p className="text-[11px] text-zinc-500 uppercase">Stress β (95% CI)</p>
                <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 tabular-nums">
                  {calibration.elasticityBeta}
                </p>
                <p className="text-[11px] text-zinc-500 font-mono">
                  [{calibration.elasticityCiLow}, {calibration.elasticityCiHigh}]
                </p>
              </div>
              <div className="rounded border border-zinc-100 bg-[#FAFAFA] p-3">
                <p className="text-[11px] text-zinc-500 uppercase">PSD λ_min Before → After</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#1E3A8A] tabular-nums">
                  {psdTestReport.minEigenvalueBefore} → {psdTestReport.minEigenvalueAfter}
                </p>
                <p className="text-[11px] text-zinc-500">
                  Frobenius shift {psdTestReport.frobeniusShift}
                </p>
              </div>
              <div className="rounded border border-zinc-100 bg-[#FAFAFA] p-3">
                <p className="text-[11px] text-zinc-500 uppercase">Diagonal Unit Preservation</p>
                <p className="mt-1 font-mono text-sm font-semibold text-zinc-950 tabular-nums">
                  Δdiag = {psdTestReport.maxDiagonalDeviation}
                </p>
                <p className="text-[11px] text-zinc-500">
                  Trace Σλ = {calibratedEigs.reduce((a, b) => a + b, 0).toFixed(4)}
                </p>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: QUANTUM-GRADE QMC & STUDENT-T COPULA P50/P90 */}
      {activeTab === 'mc' && (
        <div className="space-y-8 pt-8">
          <section className="rounded-lg border border-zinc-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-5">
              <div>
                <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
                  Halton QMC + Antithetic · Mean-Preserving Lognormal &amp; Student-t (ν=4) Copula
                </p>
                <h2 className="mt-1 font-serif text-2xl font-semibold text-zinc-950">
                  Cascaded P50 / P90 / P95 / CVaR₉₅ Evaluation
                </h2>
                <p className="mt-1 text-xs text-zinc-600">
                  Active stages:{' '}
                  <span className="font-medium text-zinc-900">
                    {taxonomy.entities.map((e) => e.label).join(' → ')}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="text-xs text-zinc-600">
                  Sampling:
                  <select
                    aria-label="Monte Carlo Sampling Mode"
                    value={mcSamplingMode}
                    onChange={(e) => {
                      setMcSamplingMode(e.target.value as SamplingMode);
                      triggerHaptic('tap', true);
                    }}
                    className="ml-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1.5 font-mono text-xs text-zinc-900"
                  >
                    <option value="qmc-antithetic">Halton QMC + Antithetic</option>
                    <option value="prng">Standard PRNG</option>
                  </select>
                </label>
                <label className="text-xs text-zinc-600">
                  Copula:
                  <select
                    aria-label="Shock Distribution Family"
                    value={mcShockFamily}
                    onChange={(e) => {
                      setMcShockFamily(e.target.value as ShockFamily);
                      triggerHaptic('tap', true);
                    }}
                    className="ml-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1.5 font-mono text-xs text-zinc-900"
                  >
                    <option value="lognormal">Correlated Lognormal</option>
                    <option value="student-t-copula">Student-t Copula (ν=4)</option>
                  </select>
                </label>
                <label className="text-xs text-zinc-600">
                  Draws:
                  <select
                    aria-label="Monte Carlo Iterations"
                    value={mcIterations}
                    onChange={(e) => {
                      setMcIterations(Number(e.target.value));
                      triggerHaptic('tap', true);
                    }}
                    className="ml-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1.5 font-mono text-xs text-zinc-900"
                  >
                    <option value={1000}>1,000</option>
                    <option value={2000}>2,000</option>
                    <option value={5000}>5,000</option>
                    <option value={10000}>10,000</option>
                  </select>
                </label>
                <label className="text-xs text-zinc-600">
                  σ:
                  <select
                    aria-label="Shock Volatility Sigma"
                    value={mcSigma}
                    onChange={(e) => {
                      setMcSigma(Number(e.target.value));
                      triggerHaptic('tap', true);
                    }}
                    className="ml-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1.5 font-mono text-xs text-zinc-900"
                  >
                    <option value={calibration.mleVolatilitySigma}>
                      {calibration.mleVolatilitySigma} (MLE)
                    </option>
                    <option value={0.12}>0.12</option>
                    <option value={0.24}>0.24</option>
                    <option value={0.36}>0.36 (Stress)</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setMcSeed((s) => s + 37);
                    triggerHaptic('confirm', true);
                  }}
                  className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                >
                  Seed {mcSeed}
                </button>
              </div>
            </div>

            <div className="mt-6 overflow-x-auto">
              <table
                data-testid="mc-table"
                className="w-full border-collapse text-left text-xs"
              >
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500">
                    <th className="py-2.5 pr-3 font-medium">Cascaded Policy Option</th>
                    <th className="py-2.5 pr-3 font-medium">P50 (pts)</th>
                    <th className="py-2.5 pr-3 font-medium">P90 (±SE)</th>
                    <th className="py-2.5 pr-3 font-medium">P95</th>
                    <th className="py-2.5 pr-3 font-medium">CVaR₉₀</th>
                    <th className="py-2.5 pr-3 font-medium">CVaR₉₅</th>
                    <th className="py-2.5 pr-3 font-medium">SE Gain</th>
                    <th className="py-2.5 font-medium">E[m]</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 tabular-nums">
                  {monteCarloOptions.map((opt) => (
                    <tr key={opt.id}>
                      <td className="py-3 pr-3">
                        <p className="font-medium text-zinc-950">{opt.name}</p>
                        <p className="text-[11px] text-zinc-500">
                          {opt.targetQuantile} · Cap idx {opt.capitalCostIndex}
                        </p>
                      </td>
                      <td className="py-3 pr-3 font-mono text-zinc-950">
                        {opt.p50RiskPts}
                      </td>
                      <td className="py-3 pr-3 font-mono font-semibold text-[#1E3A8A]">
                        {opt.p90RiskPts}{' '}
                        <span className="font-normal text-zinc-400">
                          (±{opt.p90StandardErrorPts})
                        </span>
                      </td>
                      <td className="py-3 pr-3 font-mono text-zinc-700">
                        {opt.p95RiskPts}
                      </td>
                      <td className="py-3 pr-3 font-mono text-zinc-700">
                        {opt.expectedShortfall90Pts}
                      </td>
                      <td className="py-3 pr-3 font-mono text-zinc-900">
                        {opt.expectedShortfall95Pts}
                      </td>
                      <td
                        className={`py-3 pr-3 font-mono ${
                          opt.seReductionFactor >= 1 ? 'text-emerald-700' : 'text-zinc-600'
                        }`}
                      >
                        {opt.seReductionFactor}×
                      </td>
                      <td className="py-3 font-mono text-zinc-600">
                        {opt.meanMultiplierCheck}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6 rounded-lg border border-zinc-200 bg-[#FAFAFA] p-4 text-xs leading-relaxed text-zinc-700">
              <strong>Quantum-Grade Summary ({mcIterations.toLocaleString()} draws · {mcSamplingMode} · {mcShockFamily}):</strong>{' '}
              <strong>{decoupledOption?.name}</strong> reduces tail P90 risk from{' '}
              {baselineOption?.p90RiskPts} pts (unhedged) down to {decoupledOption?.p90RiskPts} pts
              (CVaR₉₅ = {decoupledOption?.expectedShortfall95Pts} pts), while the discrete{' '}
              <strong>{milpMcOpt?.name}</strong> achieves P90 = {milpMcOpt?.p90RiskPts} pts while preserving{' '}
              {milpMcOpt?.seReductionFactor}× lower P90 standard error vs naive PRNG.
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: EDITABLE DOMAIN TAXONOMY */}
      {activeTab === 'taxonomy' && (
        <div className="space-y-8 pt-8">
          <section className="rounded-lg border border-zinc-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-5">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-zinc-950">
                  Hot-Swappable Domain Labels &amp; Tags
                </h2>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-600">
                  Primary physics is derived from <span className="font-medium text-zinc-900">frumscupper.io &lt;-&gt; www.frumscupper.com</span> AI scale control. Swap presets instantaneously onto industrial supply-chain resilience or edit tags/JSON directly.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectPreset('frumscupper-ai')}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                    taxonomy.id === 'frumscupper-ai'
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  Frumscupper AI Scale Control
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectPreset('supply-chain')}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                    taxonomy.id === 'supply-chain'
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  Supply-Chain Preset
                </button>
              </div>
            </div>

            {taxError && (
              <p
                role="alert"
                className="mt-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
              >
                {taxError}
              </p>
            )}
            {taxNotice && (
              <p className="mt-4 rounded border border-zinc-200 bg-[#FAFAFA] px-3 py-2 text-xs text-[#1E3A8A]">
                {taxNotice}
              </p>
            )}

            <div className="mt-6 space-y-4">
              {taxonomy.entities.map((entity, idx) => (
                <div
                  key={entity.key}
                  className="grid gap-3 rounded-lg border border-zinc-200 bg-[#FAFAFA] p-4 md:grid-cols-12"
                >
                  <div className="md:col-span-4">
                    <p className="font-mono text-[11px] text-zinc-500">
                      key: {entity.key}
                    </p>
                    <label className="mt-1 block text-xs font-medium text-zinc-700">
                      Label
                      <input
                        type="text"
                        value={entity.label}
                        onChange={(e) =>
                          handleEntityEdit(idx, { label: e.target.value })
                        }
                        className="mt-1 w-full rounded border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-950 focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </label>
                  </div>
                  <div className="md:col-span-6">
                    <label className="block text-xs font-medium text-zinc-700">
                      Search &amp; Intent Tags (comma-separated)
                      <input
                        type="text"
                        value={entity.tags.join(', ')}
                        onChange={(e) =>
                          handleEntityEdit(idx, { tagsCsv: e.target.value })
                        }
                        className="mt-1 w-full rounded border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-950 focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </label>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-zinc-700">
                      Metric Unit
                      <input
                        type="text"
                        value={entity.unit}
                        onChange={(e) =>
                          handleEntityEdit(idx, { unit: e.target.value })
                        }
                        className="mt-1 w-full rounded border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-950 focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 border-t border-zinc-200 pt-6">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="taxonomy-json-editor"
                  className="text-xs font-medium text-zinc-700"
                >
                  AI / Programmatic JSON Schema
                </label>
                <button
                  type="button"
                  onClick={handleApplyTaxonomyJson}
                  className="rounded-md bg-[#1E3A8A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3A8A]/90"
                >
                  Apply JSON Schema
                </button>
              </div>
              <textarea
                id="taxonomy-json-editor"
                rows={10}
                value={jsonEditorValue}
                onChange={(e) => setJsonEditorValue(e.target.value)}
                className="mt-2 w-full rounded-lg border border-zinc-200 bg-zinc-950 p-3 font-mono text-xs text-zinc-100 focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>
          </section>
        </div>
      )}

      {/* TAB 6: FROZEN UNBIASED BENCHMARK v2.0 */}
      {activeTab === 'benchmark' && (
        <div className="space-y-8 pt-8">
          <section className="rounded-lg border border-zinc-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-5">
              <div>
                <p className="font-mono text-xs text-zinc-500">
                  {benchmarkReport.suiteId} · {benchmarkReport.frozenChecksum}
                </p>
                <h2 className="mt-1 font-serif text-2xl font-semibold text-zinc-950">
                  Frozen Benchmark Suite ({benchmarkReport.passedCases}/
                  {benchmarkReport.totalCases} Passed)
                </h2>
                <p className="mt-1 text-xs text-zinc-600">
                  Deterministic math, PDE convergence, MILP parity, PSD covariance repair, and QMC copula verification—with zero generative LLM governor overhead.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBenchRunCount((c) => c + 1);
                  triggerHaptic('confirm', true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]/90"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Re-Run Suite ({benchmarkReport.runtimeMs}ms)
              </button>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-5">
              {benchmarkReport.axisScores.map((ax) => (
                <div
                  key={ax.axis}
                  className="rounded border border-zinc-100 bg-[#FAFAFA] p-3"
                >
                  <p className="text-[11px] font-medium text-zinc-500">
                    {ax.axis}
                  </p>
                  <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 tabular-nums">
                    {ax.score}%
                  </p>
                  <p className="text-[11px] text-zinc-500 tabular-nums">
                    {ax.passed}/{ax.total} cases
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-6 overflow-x-auto">
              <table
                data-testid="benchmark-table"
                className="w-full border-collapse text-left text-xs"
              >
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500">
                    <th className="py-2 pr-3 font-medium">ID</th>
                    <th className="py-2 pr-3 font-medium">Axis</th>
                    <th className="py-2 pr-3 font-medium">Case</th>
                    <th className="py-2 pr-3 font-medium">Result</th>
                    <th className="py-2 font-medium">Verification Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {benchmarkReport.results.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-3 font-mono text-zinc-700 whitespace-nowrap">
                        {r.id}
                      </td>
                      <td className="py-2.5 pr-3 text-zinc-500 whitespace-nowrap">
                        {r.axis}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-zinc-950">
                        {r.title}
                      </td>
                      <td className="py-2.5 pr-3 font-mono whitespace-nowrap">
                        <span
                          className={
                            r.passed ? 'text-emerald-700' : 'text-red-700'
                          }
                        >
                          {r.passed ? 'PASS' : 'FAIL'} ({r.score}%)
                        </span>
                      </td>
                      <td className="py-2.5 text-zinc-600">{r.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 7: CLEAN-ROOM HUGGING FACE MODEL CARD */}
      {activeTab === 'model-card' && (
        <div className="space-y-6 pt-8">
          <section className="rounded-lg border border-zinc-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-5">
              <div>
                <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
                  IP-Safe Clean-Room Artifact · Ready for Hugging Face
                </p>
                <h2 className="mt-1 font-serif text-2xl font-semibold text-zinc-950">
                  Theta-0 Hugging Face Model Card (README.md)
                </h2>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-600">
                  Exports the model settings and results for this synthetic scenario. The dollar figures use the public example price book.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyModelCard()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                >
                  {copiedCard ? (
                    <Check
                      className="h-3.5 w-3.5 text-emerald-600"
                      aria-hidden="true"
                    />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copiedCard ? 'Copied Markdown' : 'Copy README.md'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadModelCard}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]/90"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export README.md
                </button>
              </div>
            </div>

            <pre className="mt-5 max-h-[34rem] overflow-auto rounded-lg border border-zinc-200 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-100">
              <code>{modelCardMarkdown}</code>
            </pre>
          </section>
        </div>
      )}
    </div>
  );
};
