import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { PINNLossPoint, PINNModelArtifact } from '../theta0/types';
import { triggerHaptic } from '../utils/haptics';

interface Theta0AnalysisViewProps {
  pinnArtifact: PINNModelArtifact;
  epochs: number;
  odeWeight: number;
  npvWeight: number;
  onEpochsChange: (next: number) => void;
  onOdeWeightChange: (next: number) => void;
  onNpvWeightChange: (next: number) => void;
  onRetrain: () => void;
}

type LossSeriesKey = 'total' | 'data' | 'ode' | 'npv' | 'shape';
type ScaleMode = 'log' | 'linear';
type CurvePlotMode = 'response' | 'ode-slope';

interface SeriesDescriptor {
  key: LossSeriesKey;
  label: string;
  color: string;
  dash?: string;
  strokeWidth: number;
  extract: (pt: PINNLossPoint) => number;
}

const LOSS_SERIES: SeriesDescriptor[] = [
  {
    key: 'total',
    label: 'Total Loss',
    color: '#1E3A8A',
    strokeWidth: 2.25,
    extract: (pt) => pt.totalLoss,
  },
  {
    key: 'data',
    label: 'Data MSE',
    color: '#0F766E',
    strokeWidth: 1.75,
    extract: (pt) => pt.dataLoss,
  },
  {
    key: 'ode',
    label: 'ODE Residual',
    color: '#D97706',
    dash: '6 3',
    strokeWidth: 1.75,
    extract: (pt) => pt.odeResidualLoss,
  },
  {
    key: 'npv',
    label: 'NPV Conservation',
    color: '#4F46E5',
    dash: '3 3',
    strokeWidth: 1.75,
    extract: (pt) => pt.npvConservationLoss,
  },
  {
    key: 'shape',
    label: 'Shape (Concav+Mono)',
    color: '#64748B',
    dash: '2 4',
    strokeWidth: 1.5,
    extract: (pt) => pt.concavityLoss + pt.monotonicityLoss,
  },
];

const LOG_FLOOR = 1e-6;

function formatSciOrFixed(value: number): string {
  if (value === 0) return '0.000000';
  if (value < 0.0001) return value.toExponential(2);
  return value.toFixed(6);
}

export const Theta0AnalysisView: React.FC<Theta0AnalysisViewProps> = ({
  pinnArtifact,
  epochs,
  odeWeight,
  npvWeight,
  onEpochsChange,
  onOdeWeightChange,
  onNpvWeightChange,
  onRetrain,
}) => {
  const { config, metrics, lossHistory, convergence, curve, ssm } = pinnArtifact;

  const [scaleMode, setScaleMode] = useState<ScaleMode>('log');
  const [curveMode, setCurveMode] = useState<CurvePlotMode>('response');
  const [visibleSeries, setVisibleSeries] = useState<Record<LossSeriesKey, boolean>>({
    total: true,
    data: true,
    ode: true,
    npv: true,
    shape: true,
  });
  const [inspectedIdx, setInspectedIdx] = useState<number | null>(null);

  const safeHistory = lossHistory.length > 0 ? lossHistory : [];
  const activeIdx =
    inspectedIdx !== null && inspectedIdx >= 0 && inspectedIdx < safeHistory.length
      ? inspectedIdx
      : Math.max(0, safeHistory.length - 1);
  const inspectedPoint = safeHistory[activeIdx];

  const toggleSeries = (key: LossSeriesKey) => {
    setVisibleSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      // Prevent turning off all series at once
      if (!Object.values(next).some(Boolean)) {
        return prev;
      }
      return next;
    });
    triggerHaptic('tap');
  };

  // Loss convergence SVG geometry
  const lossChart = useMemo(() => {
    const width = 680;
    const height = 276;
    const padLeft = 56;
    const padRight = 18;
    const padTop = 18;
    const padBottom = 32;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const maxEpoch = Math.max(1, safeHistory[safeHistory.length - 1]?.epoch ?? epochs - 1);
    const activeSeries = LOSS_SERIES.filter((s) => visibleSeries[s.key]);

    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const pt of safeHistory) {
      for (const s of activeSeries) {
        const v = s.extract(pt);
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
      minVal = LOG_FLOOR;
      maxVal = 1;
    }

    const logMin = Math.floor(Math.log10(Math.max(LOG_FLOOR, minVal)));
    const logMax = Math.ceil(Math.log10(Math.max(LOG_FLOOR * 10, maxVal)));
    const linearMax = Math.max(0.01, maxVal * 1.08);

    const mapX = (epoch: number) => padLeft + (epoch / maxEpoch) * plotW;
    const mapY = (raw: number) => {
      if (scaleMode === 'log') {
        const lv = Math.log10(Math.max(LOG_FLOOR, raw));
        const span = Math.max(1, logMax - logMin);
        const norm = Math.min(1, Math.max(0, (lv - logMin) / span));
        return padTop + (1 - norm) * plotH;
      }
      const norm = Math.min(1, Math.max(0, raw / linearMax));
      return padTop + (1 - norm) * plotH;
    };

    const yTicks: Array<{ y: number; label: string }> = [];
    if (scaleMode === 'log') {
      const span = Math.max(1, logMax - logMin);
      const step = span > 5 ? 2 : 1;
      for (let exp = logMin; exp <= logMax; exp += step) {
        yTicks.push({
          y: padTop + (1 - (exp - logMin) / span) * plotH,
          label: `1e${exp}`,
        });
      }
    } else {
      const decimals = linearMax < 0.05 ? 4 : 3;
      for (let i = 0; i <= 4; i++) {
        const v = (linearMax * i) / 4;
        yTicks.push({
          y: padTop + (1 - i / 4) * plotH,
          label: v.toFixed(decimals),
        });
      }
    }

    const xTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => {
      const ep = Math.round(frac * maxEpoch);
      return { x: mapX(ep), label: `${ep}` };
    });

    const paths = activeSeries.map((series) => {
      const coords = safeHistory.map((pt) => ({
        epoch: pt.epoch,
        x: mapX(pt.epoch),
        y: mapY(series.extract(pt)),
        value: series.extract(pt),
      }));
      const d = coords
        .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(2)} ${c.y.toFixed(2)}`)
        .join(' ');
      return { series, coords, d };
    });

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      maxEpoch,
      yTicks,
      xTicks,
      paths,
      mapX,
      mapY,
    };
  }, [safeHistory, visibleSeries, scaleMode, epochs]);

  // Weighted attribution comparison (Epoch 0 vs Final Epoch)
  const decompositionRows = useMemo(() => {
    const first = safeHistory[0];
    const last = safeHistory[safeHistory.length - 1];
    if (!first || !last) return [];

    const items = [
      {
        id: 'data',
        label: 'Data Fidelity MSE',
        weightLabel: '1.00×',
        color: '#0F766E',
        initialWeighted: first.dataLoss,
        finalWeighted: last.dataLoss,
      },
      {
        id: 'ode',
        label: 'Analytical ODE Residual',
        weightLabel: `${config.odeWeight.toFixed(2)}×`,
        color: '#D97706',
        initialWeighted: config.odeWeight * first.odeResidualLoss,
        finalWeighted: config.odeWeight * last.odeResidualLoss,
      },
      {
        id: 'npv',
        label: '5-Yr NPV Conservation',
        weightLabel: `${config.npvWeight.toFixed(2)}×`,
        color: '#4F46E5',
        initialWeighted: config.npvWeight * first.npvConservationLoss,
        finalWeighted: config.npvWeight * last.npvConservationLoss,
      },
      {
        id: 'shape',
        label: 'Concavity & Monotonicity',
        weightLabel: `${config.concavityWeight.toFixed(2)}×`,
        color: '#1E3A8A',
        initialWeighted:
          config.concavityWeight * (first.concavityLoss + first.monotonicityLoss),
        finalWeighted:
          config.concavityWeight * (last.concavityLoss + last.monotonicityLoss),
      },
    ];

    const finalSum = Math.max(
      1e-9,
      items.reduce((acc, it) => acc + it.finalWeighted, 0)
    );
    const initialSum = Math.max(
      1e-9,
      items.reduce((acc, it) => acc + it.initialWeighted, 0)
    );

    return items.map((it) => {
      const sharePct = (it.finalWeighted / finalSum) * 100;
      const initialSharePct = (it.initialWeighted / initialSum) * 100;
      const dropPct =
        it.initialWeighted > 1e-9
          ? ((it.initialWeighted - it.finalWeighted) / it.initialWeighted) * 100
          : 100;
      return {
        ...it,
        sharePct: Number(sharePct.toFixed(1)),
        initialSharePct: Number(initialSharePct.toFixed(1)),
        dropPct: Number(Math.max(0, dropPct).toFixed(1)),
      };
    });
  }, [safeHistory, config]);

  // Physics Response vs PINN / ODE Slope SVG geometry
  const fidelityChart = useMemo(() => {
    const width = 460;
    const height = 228;
    const padLeft = 48;
    const padRight = 18;
    const padTop = 16;
    const padBottom = 34;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const pts = curveMode === 'response' ? curve : curve.filter((c) => c.scale > 0);
    const values = pts.flatMap((c) =>
      curveMode === 'response'
        ? [c.physicsTargetPts, c.pinnPredictedPts]
        : [c.odeSlopeTarget, c.odeSlopePredicted]
    );
    const maxVal = Math.max(0.1, ...values) * 1.1;

    const mapX = (s: number) => padLeft + s * plotW;
    const mapY = (v: number) =>
      padTop + (1 - Math.min(1, Math.max(0, v / maxVal))) * plotH;

    const targetPath = pts
      .map(
        (pt, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${mapX(pt.scale).toFixed(1)} ${mapY(
            curveMode === 'response' ? pt.physicsTargetPts : pt.odeSlopeTarget
          ).toFixed(1)}`
      )
      .join(' ');
    const pinnPath = pts
      .map(
        (pt, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${mapX(pt.scale).toFixed(1)} ${mapY(
            curveMode === 'response' ? pt.pinnPredictedPts : pt.odeSlopePredicted
          ).toFixed(1)}`
      )
      .join(' ');

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => {
      const val = maxVal * frac;
      return {
        y: padTop + (1 - frac) * plotH,
        label: curveMode === 'response' ? val.toFixed(0) : val.toFixed(2),
      };
    });

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      pts,
      targetPath,
      pinnPath,
      yTicks,
      mapX,
      mapY,
    };
  }, [curve, curveMode]);

  const statusMeta = useMemo(() => {
    if (convergence.status === 'Converged') {
      return {
        glyph: '●',
        textClass: 'text-emerald-700',
        borderClass: 'border-emerald-200 bg-emerald-50/70',
        summary: 'All 5 boundary, ODE, shape, and total loss gates satisfied.',
      };
    }
    if (convergence.status === 'Converging') {
      return {
        glyph: '▲',
        textClass: 'text-amber-700',
        borderClass: 'border-amber-200 bg-amber-50/70',
        summary: 'Optimization descending; increase epochs or tune λ weights for full gate parity.',
      };
    }
    return {
      glyph: '✖',
      textClass: 'text-red-700',
      borderClass: 'border-red-200 bg-red-50/70',
      summary: 'High residual variance; increase epochs or inspect learning rate schedule.',
    };
  }, [convergence.status]);

  const handleSvgPointer = (e: React.MouseEvent<SVGSVGElement>) => {
    if (safeHistory.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * lossChart.width;
    const clampedX = Math.min(
      lossChart.padLeft + lossChart.plotW,
      Math.max(lossChart.padLeft, svgX)
    );
    const ratio = (clampedX - lossChart.padLeft) / Math.max(1, lossChart.plotW);
    const targetEpoch = ratio * lossChart.maxEpoch;
    let bestIdx = 0;
    let bestDist = Infinity;
    safeHistory.forEach((pt, idx) => {
      const dist = Math.abs(pt.epoch - targetEpoch);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    setInspectedIdx(bestIdx);
  };

  const gateRows = [
    {
      label: 'Hard Boundary Condition ŷ(0) = 0',
      measured: `|ŷ(0)| = ${metrics.boundaryErrorAtZero.toFixed(6)}`,
      threshold: '≤ 1e-6',
      passed: convergence.gates.boundaryExact,
    },
    {
      label: 'Analytical Spatial ODE Residual',
      measured: `L_ODE = ${metrics.odeResidualLoss}`,
      threshold: '< 0.05',
      passed: convergence.gates.odeConverged,
    },
    {
      label: 'Monotonicity Probe Pass Rate',
      measured: `${metrics.monotonicityPassRate}%`,
      threshold: '≥ 95.0%',
      passed: convergence.gates.monotonicityCompliant,
    },
    {
      label: 'Concavity Probe Pass Rate',
      measured: `${metrics.concavityPassRate}%`,
      threshold: '≥ 90.0%',
      passed: convergence.gates.concavityCompliant,
    },
    {
      label: 'Multi-Term Total Loss Reduction',
      measured: `-${convergence.lossReductionPct}% (${metrics.finalTotalLoss})`,
      threshold: '≥ 85% & < 0.05',
      passed: convergence.gates.totalLossDropped,
    },
  ];

  return (
    <div className="space-y-8 pt-8" data-testid="theta0-analysis-view">
      {/* Header & Hyperparameter Controls */}
      <section className="rounded-lg border border-zinc-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
                PINN Optimization Telemetry · Epoch Trajectory &amp; Physics Gates
              </p>
              <span
                data-testid="pinn-convergence-status"
                className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-xs font-medium ${statusMeta.borderClass} ${statusMeta.textClass}`}
              >
                <span aria-hidden="true">{statusMeta.glyph}</span>
                {convergence.status}
              </span>
            </div>
            <h2 className="mt-1.5 font-serif text-2xl font-semibold text-zinc-950">
              PINN Loss Functions &amp; Convergence Analysis
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-600">
              {statusMeta.summary} Tracks multi-term Adam cosine-decay trajectories across{' '}
              <span className="font-mono text-zinc-900">{safeHistory.length}</span> sampled
              checkpoints ({metrics.parameterCount} parameters,{' '}
              <span className="font-mono text-zinc-900">{metrics.trainingTimeMs}ms</span> CPU
              solve).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="text-xs text-zinc-600">
              Epochs:
              <select
                aria-label="Analysis PINN Epochs"
                value={epochs}
                onChange={(e) => {
                  onEpochsChange(Number(e.target.value));
                  setInspectedIdx(null);
                  triggerHaptic('tap');
                }}
                className="ml-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1.5 font-mono text-xs text-zinc-900"
              >
                <option value={120}>120</option>
                <option value={280}>280</option>
                <option value={450}>450</option>
              </select>
            </label>
            <label className="text-xs text-zinc-600">
              λ<sub>ODE</sub>:
              <select
                aria-label="Analysis ODE Weight"
                value={odeWeight}
                onChange={(e) => {
                  onOdeWeightChange(Number(e.target.value));
                  triggerHaptic('tap');
                }}
                className="ml-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1.5 font-mono text-xs text-zinc-900"
              >
                <option value={0.15}>0.15</option>
                <option value={0.32}>0.32</option>
                <option value={0.65}>0.65</option>
              </select>
            </label>
            <label className="text-xs text-zinc-600">
              λ<sub>NPV</sub>:
              <select
                aria-label="Analysis NPV Weight"
                value={npvWeight}
                onChange={(e) => {
                  onNpvWeightChange(Number(e.target.value));
                  triggerHaptic('tap');
                }}
                className="ml-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1.5 font-mono text-xs text-zinc-900"
              >
                <option value={0.1}>0.10</option>
                <option value={0.28}>0.28</option>
                <option value={0.5}>0.50</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                setInspectedIdx(null);
                onRetrain();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]/90"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Re-Train Seed
            </button>
          </div>
        </div>

        {/* 6-Cell Convergence KPI Strip */}
        <div className="mt-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded border border-zinc-200 bg-[#FAFAFA] p-3">
            <p className="text-[11px] text-zinc-500 uppercase">Loss Reduction</p>
            <p className="mt-1 font-mono text-lg font-semibold text-[#1E3A8A] tabular-nums">
              {convergence.lossReductionPct}%
            </p>
            <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
              {convergence.lossReductionFactor}× compression
            </p>
          </div>

          <div className="rounded border border-zinc-200 bg-[#FAFAFA] p-3">
            <p className="text-[11px] text-zinc-500 uppercase">Final Total Loss</p>
            <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 tabular-nums">
              {metrics.finalTotalLoss}
            </p>
            <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
              init {metrics.initialTotalLoss}
            </p>
          </div>

          <div className="rounded border border-zinc-200 bg-[#FAFAFA] p-3">
            <p className="text-[11px] text-zinc-500 uppercase">Plateau Drift</p>
            <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 tabular-nums">
              {convergence.lateEpochRelativeDriftPct}%
            </p>
            <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
              Δ {convergence.lateEpochDelta} ({convergence.plateauWindowEpochs} ep)
            </p>
          </div>

          <div className="rounded border border-zinc-200 bg-[#FAFAFA] p-3">
            <p className="text-[11px] text-zinc-500 uppercase">ODE &amp; Data MSE</p>
            <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 tabular-nums">
              {metrics.odeResidualLoss}
            </p>
            <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
              data {metrics.dataLoss}
            </p>
          </div>

          <div className="rounded border border-zinc-200 bg-[#FAFAFA] p-3">
            <p className="text-[11px] text-zinc-500 uppercase">Mean Curve Error</p>
            <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 tabular-nums">
              {convergence.meanAbsoluteCurveResidualPts} <span className="text-xs font-normal text-zinc-500">pts</span>
            </p>
            <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
              max {convergence.maxAbsoluteCurveResidualPts} pts
            </p>
          </div>

          <div className="rounded border border-zinc-200 bg-[#FAFAFA] p-3">
            <p className="text-[11px] text-zinc-500 uppercase">
              SSM <span className="normal-case">ρ(A)</span> Contraction
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-emerald-700 tabular-nums">
              {ssm.spectralRadius}
            </p>
            <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
              K={ssm.knowledgeDensityK} · Q={ssm.queueLoadQ}
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Multi-Term Loss Convergence Trajectory */}
      <section className="rounded-lg border border-zinc-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-4">
          <div>
            <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
              Multi-Term Loss Convergence Trajectory
            </p>
            <h3 className="mt-1 font-serif text-xl font-semibold text-zinc-950">
              Epoch-by-Epoch Physics &amp; Data Loss Descent
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Loss chart Y-axis scale"
              className="inline-flex rounded-md border border-zinc-200 bg-zinc-100 p-0.5 text-xs"
            >
              <button
                type="button"
                aria-pressed={scaleMode === 'log'}
                onClick={() => {
                  setScaleMode('log');
                  triggerHaptic('tap');
                }}
                className={`rounded px-2.5 py-1 font-mono text-xs transition-colors ${
                  scaleMode === 'log'
                    ? 'bg-white font-semibold text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                Log₁₀
              </button>
              <button
                type="button"
                aria-pressed={scaleMode === 'linear'}
                onClick={() => {
                  setScaleMode('linear');
                  triggerHaptic('tap');
                }}
                className={`rounded px-2.5 py-1 font-mono text-xs transition-colors ${
                  scaleMode === 'linear'
                    ? 'bg-white font-semibold text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                Linear
              </button>
            </div>
          </div>
        </div>

        {/* Series Visibility Toggles */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {LOSS_SERIES.map((series) => {
            const active = visibleSeries[series.key];
            return (
              <button
                key={series.key}
                type="button"
                aria-pressed={active}
                onClick={() => toggleSeries(series.key)}
                className={`inline-flex items-center gap-2 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'border-zinc-300 bg-[#FAFAFA] text-zinc-950'
                    : 'border-zinc-200 bg-white text-zinc-400 hover:text-zinc-600'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="inline-block h-0.5 w-4"
                  style={{
                    backgroundColor: active ? series.color : '#D4D4D8',
                  }}
                />
                {series.label}
              </button>
            );
          })}
        </div>

        {/* SVG Line Chart */}
        <div className="mt-4 overflow-hidden rounded-lg border border-zinc-200 bg-[#FAFAFA] p-3">
          <svg
            data-testid="pinn-loss-chart"
            viewBox={`0 0 ${lossChart.width} ${lossChart.height}`}
            className="h-auto w-full cursor-crosshair select-none"
            role="img"
            aria-label="PINN Multi-Term Loss Convergence Curve"
            onMouseMove={handleSvgPointer}
            onClick={handleSvgPointer}
          >
            {/* Horizontal grid lines */}
            {lossChart.yTicks.map((tick) => (
              <g key={tick.label}>
                <line
                  x1={lossChart.padLeft}
                  x2={lossChart.padLeft + lossChart.plotW}
                  y1={tick.y}
                  y2={tick.y}
                  stroke="#E4E4E7"
                  strokeWidth={1}
                />
                <text
                  x={lossChart.padLeft - 8}
                  y={tick.y + 3.5}
                  textAnchor="end"
                  className="fill-zinc-500 font-mono text-[10px]"
                >
                  {tick.label}
                </text>
              </g>
            ))}

            {/* Vertical grid lines & epoch labels */}
            {lossChart.xTicks.map((tick) => (
              <g key={tick.label}>
                <line
                  x1={tick.x}
                  x2={tick.x}
                  y1={lossChart.padTop}
                  y2={lossChart.padTop + lossChart.plotH}
                  stroke="#E4E4E7"
                  strokeDasharray="2 3"
                  strokeWidth={1}
                />
                <text
                  x={tick.x}
                  y={lossChart.height - 9}
                  textAnchor="middle"
                  className="fill-zinc-500 font-mono text-[10px]"
                >
                  ep {tick.label}
                </text>
              </g>
            ))}

            {/* Axis border */}
            <line
              x1={lossChart.padLeft}
              x2={lossChart.padLeft}
              y1={lossChart.padTop}
              y2={lossChart.padTop + lossChart.plotH}
              stroke="#A1A1AA"
              strokeWidth={1}
            />
            <line
              x1={lossChart.padLeft}
              x2={lossChart.padLeft + lossChart.plotW}
              y1={lossChart.padTop + lossChart.plotH}
              y2={lossChart.padTop + lossChart.plotH}
              stroke="#A1A1AA"
              strokeWidth={1}
            />

            {/* Loss curves */}
            {lossChart.paths.map(({ series, d }) => (
              <path
                key={series.key}
                d={d}
                fill="none"
                stroke={series.color}
                strokeWidth={series.strokeWidth}
                strokeDasharray={series.dash}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}

            {/* Inspected Epoch Crosshair & Snapped Dots */}
            {inspectedPoint && (
              <g>
                <line
                  x1={lossChart.mapX(inspectedPoint.epoch)}
                  x2={lossChart.mapX(inspectedPoint.epoch)}
                  y1={lossChart.padTop}
                  y2={lossChart.padTop + lossChart.plotH}
                  stroke="#18181B"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                {lossChart.paths.map(({ series }) => {
                  const cx = lossChart.mapX(inspectedPoint.epoch);
                  const cy = lossChart.mapY(series.extract(inspectedPoint));
                  return (
                    <circle
                      key={series.key}
                      cx={cx}
                      cy={cy}
                      r={3.5}
                      fill="#FFFFFF"
                      stroke={series.color}
                      strokeWidth={2}
                    />
                  );
                })}
              </g>
            )}
          </svg>
        </div>

        {/* Accessible Epoch Scrubber + Live Crosshair Readout */}
        {inspectedPoint && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex flex-1 items-center gap-3 text-xs text-zinc-600">
                <span className="shrink-0 font-medium">Inspect Epoch:</span>
                <input
                  type="range"
                  aria-label="Inspect Training Epoch Checkpoint"
                  min={0}
                  max={Math.max(0, safeHistory.length - 1)}
                  value={activeIdx}
                  onChange={(e) => {
                    setInspectedIdx(Number(e.target.value));
                    triggerHaptic('detent');
                  }}
                  className="w-full accent-[#1E3A8A]"
                />
                <span className="shrink-0 font-mono text-xs text-zinc-950 tabular-nums">
                  {inspectedPoint.epoch} / {epochs - 1}
                </span>
              </label>
            </div>

            <div className="grid gap-2 rounded-md border border-zinc-200 bg-white p-3 font-mono text-xs tabular-nums sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <p className="text-[10px] text-zinc-500 uppercase">Total Loss</p>
                <p className="mt-0.5 font-semibold text-[#1E3A8A]">
                  {formatSciOrFixed(inspectedPoint.totalLoss)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-zinc-500 uppercase">Data MSE</p>
                <p className="mt-0.5 text-zinc-900">
                  {formatSciOrFixed(inspectedPoint.dataLoss)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-zinc-500 uppercase">ODE Residual</p>
                <p className="mt-0.5 text-zinc-900">
                  {formatSciOrFixed(inspectedPoint.odeResidualLoss)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-zinc-500 uppercase">NPV Cons.</p>
                <p className="mt-0.5 text-zinc-900">
                  {formatSciOrFixed(inspectedPoint.npvConservationLoss)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-zinc-500 uppercase">Concav + Mono</p>
                <p className="mt-0.5 text-zinc-900">
                  {formatSciOrFixed(
                    inspectedPoint.concavityLoss + inspectedPoint.monotonicityLoss
                  )}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-zinc-500 uppercase">Cosine LR</p>
                <p className="mt-0.5 text-zinc-900">{inspectedPoint.learningRate}</p>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Weighted Loss Attribution + Surrogate Curve Fidelity & Gates */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Weighted Attribution Breakdown */}
        <section className="rounded-lg border border-zinc-200 bg-white p-6">
          <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
            Composite Objective Decomposition
          </p>
          <h3 className="mt-1 font-serif text-xl font-semibold text-zinc-950">
            Weighted Loss Attribution (Epoch 0 → Final)
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-zinc-600">
            Shows exact λ-weighted contribution of each physics and data residual to{' '}
            <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono">
              L_total = L_data + λ_ODE·L_ODE + λ_c·(L_concav+L_mono) + λ_NPV·L_NPV
            </code>
            .
          </p>

          <div className="mt-5 space-y-4">
            {decompositionRows.map((row) => (
              <div
                key={row.id}
                className="rounded border border-zinc-100 bg-[#FAFAFA] p-3.5"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-950">
                    {row.label}{' '}
                    <span className="font-mono text-[11px] text-zinc-500">
                      (λ={row.weightLabel})
                    </span>
                  </span>
                  <span className="font-mono text-xs text-zinc-700 tabular-nums">
                    {formatSciOrFixed(row.initialWeighted)} →{' '}
                    <strong className="text-zinc-950">
                      {formatSciOrFixed(row.finalWeighted)}
                    </strong>
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-sm bg-zinc-200">
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${Math.max(2, row.sharePct)}%`,
                      backgroundColor: row.color,
                    }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-zinc-500 tabular-nums">
                  <span>Final share: {row.sharePct}% (init {row.initialSharePct}%)</span>
                  <span className="text-emerald-700">-{row.dropPct}% reduced</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Surrogate & ODE Fidelity Plot + Convergence Gate Checklist */}
        <section className="rounded-lg border border-zinc-200 bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
                Analytical vs Surrogate Alignment
              </p>
              <h3 className="mt-1 font-serif text-xl font-semibold text-zinc-950">
                Physics Parity &amp; Verification Gates
              </h3>
            </div>
            <div
              role="group"
              aria-label="Surrogate curve inspection mode"
              className="inline-flex rounded-md border border-zinc-200 bg-zinc-100 p-0.5 text-xs"
            >
              <button
                type="button"
                aria-pressed={curveMode === 'response'}
                onClick={() => {
                  setCurveMode('response');
                  triggerHaptic('tap');
                }}
                className={`rounded px-2.5 py-1 font-mono text-xs transition-colors ${
                  curveMode === 'response'
                    ? 'bg-white font-semibold text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                ŷ(x) Curve
              </button>
              <button
                type="button"
                aria-pressed={curveMode === 'ode-slope'}
                onClick={() => {
                  setCurveMode('ode-slope');
                  triggerHaptic('tap');
                }}
                className={`rounded px-2.5 py-1 font-mono text-xs transition-colors ${
                  curveMode === 'ode-slope'
                    ? 'bg-white font-semibold text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                dŷ/dx Slope
              </button>
            </div>
          </div>

          {/* Curve Alignment SVG */}
          <div className="mt-4 overflow-hidden rounded-lg border border-zinc-200 bg-[#FAFAFA] p-3">
            <svg
              viewBox={`0 0 ${fidelityChart.width} ${fidelityChart.height}`}
              className="h-auto w-full"
              role="img"
              aria-label="PINN Predicted vs Physics Target Alignment"
            >
              {fidelityChart.yTicks.map((t) => (
                <g key={t.label}>
                  <line
                    x1={fidelityChart.padLeft}
                    x2={fidelityChart.padLeft + fidelityChart.plotW}
                    y1={t.y}
                    y2={t.y}
                    stroke="#E4E4E7"
                    strokeWidth={1}
                  />
                  <text
                    x={fidelityChart.padLeft - 6}
                    y={t.y + 3.5}
                    textAnchor="end"
                    className="fill-zinc-500 font-mono text-[10px]"
                  >
                    {t.label}
                  </text>
                </g>
              ))}
              {fidelityChart.pts.map((pt) => (
                <text
                  key={pt.scale}
                  x={fidelityChart.mapX(pt.scale)}
                  y={fidelityChart.height - 9}
                  textAnchor={
                    pt.scale === 0
                      ? 'start'
                      : pt.scale === 1
                        ? 'end'
                        : 'middle'
                  }
                  className="fill-zinc-500 font-mono text-[10px]"
                >
                  {pt.scale.toFixed(1)}
                </text>
              ))}

              <path
                d={fidelityChart.targetPath}
                fill="none"
                stroke="#52525B"
                strokeWidth={2}
                strokeDasharray="5 4"
              />
              <path
                d={fidelityChart.pinnPath}
                fill="none"
                stroke="#1E3A8A"
                strokeWidth={2.25}
              />

              {fidelityChart.pts.map((pt) => {
                const targetY =
                  curveMode === 'response' ? pt.physicsTargetPts : pt.odeSlopeTarget;
                const pinnY =
                  curveMode === 'response' ? pt.pinnPredictedPts : pt.odeSlopePredicted;
                return (
                  <g key={pt.scale}>
                    <circle
                      cx={fidelityChart.mapX(pt.scale)}
                      cy={fidelityChart.mapY(targetY)}
                      r={3}
                      fill="#52525B"
                    />
                    <circle
                      cx={fidelityChart.mapX(pt.scale)}
                      cy={fidelityChart.mapY(pinnY)}
                      r={3.5}
                      fill="#FFFFFF"
                      stroke="#1E3A8A"
                      strokeWidth={2}
                    />
                  </g>
                );
              })}
            </svg>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 font-mono text-[11px] text-zinc-600">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-4 bg-[#1E3A8A]" />
                  PINN {curveMode === 'response' ? 'ŷ(x)' : 'dŷ/dx'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-zinc-600" />
                  Analytical Law
                </span>
              </div>
              <span className="tabular-nums">
                Mean ODE Slope Err: {convergence.meanOdeSlopeError}
              </span>
            </div>
          </div>

          {/* 5 Verification Gates */}
          <div className="mt-4 divide-y divide-zinc-100 rounded border border-zinc-200 bg-[#FAFAFA]">
            {gateRows.map((gate) => (
              <div
                key={gate.label}
                className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-zinc-900">{gate.label}</p>
                  <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
                    {gate.measured} · target {gate.threshold}
                  </p>
                </div>
                <span
                  className={`shrink-0 font-mono text-xs font-semibold ${
                    gate.passed ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {gate.passed ? 'PASS' : 'MISS'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
