import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCw, Smartphone } from 'lucide-react';
import { SITE_SPRITES, type SpriteDefinition } from '../data/sprites';
import type { Orientation3D } from '../theta0/types';
import { isHapticsEnabled, setHapticsEnabled, triggerHaptic } from '../utils/haptics';
import { SpriteRenderer } from './SpriteRenderer';

interface SpriteStudioProps {
  orientation: Orientation3D;
  onOrientationChange: (next: Orientation3D) => void;
  activeSpriteId: string;
  onActiveSpriteIdChange: (id: string) => void;
}

export const SpriteStudio: React.FC<SpriteStudioProps> = ({
  orientation,
  onOrientationChange,
  activeSpriteId,
  onActiveSpriteIdChange,
}) => {
  const turntableSprites = useMemo(
    () => SITE_SPRITES.filter((s) => s.has360StillShots),
    []
  );
  const selectedTurntableId = useMemo(
    () =>
      turntableSprites.some((s) => s.id === activeSpriteId)
        ? activeSpriteId
        : turntableSprites[0].id,
    [turntableSprites, activeSpriteId]
  );

  const [autoOrbit, setAutoOrbit] = useState<boolean>(false);
  const [activeAnimMap, setActiveAnimMap] = useState<Record<string, string>>({});
  const [selectedTag, setSelectedTag] = useState<string>('All');
  const [hapticsOn, setHapticsOn] = useState<boolean>(() => isHapticsEnabled());

  const activeTurntable = useMemo(
    () =>
      turntableSprites.find((s) => s.id === selectedTurntableId) ??
      turntableSprites[0],
    [turntableSprites, selectedTurntableId]
  );

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const s of SITE_SPRITES) {
      for (const t of s.tags) set.add(t);
    }
    return ['All', ...Array.from(set)];
  }, []);

  const filteredSprites = useMemo(() => {
    if (selectedTag === 'All') return SITE_SPRITES;
    return SITE_SPRITES.filter((s) => s.tags.includes(selectedTag));
  }, [selectedTag]);

  useEffect(() => {
    if (!autoOrbit) return;
    const id = window.setInterval(() => {
      onOrientationChange({
        ...orientation,
        azimuthDeg: (orientation.azimuthDeg + 30) % 360,
      });
    }, 320);
    return () => window.clearInterval(id);
  }, [autoOrbit, orientation, onOrientationChange]);

  const handleToggleHaptics = () => {
    const next = !hapticsOn;
    setHapticsOn(next);
    setHapticsEnabled(next);
    if (next) triggerHaptic('confirm', true);
  };

  const handleSelectAngle = (deg: number) => {
    setAutoOrbit(false);
    onOrientationChange({ ...orientation, azimuthDeg: deg });
    triggerHaptic('detent', true);
  };

  const handleTriggerAnimation = (
    sprite: SpriteDefinition,
    animId: string,
    durationMs: number
  ) => {
    triggerHaptic('tap', true);
    setActiveAnimMap((prev) => ({ ...prev, [sprite.id]: animId }));
    if (animId === 'turntable-orbit' && sprite.has360StillShots) {
      onActiveSpriteIdChange(sprite.id);
      setAutoOrbit(true);
    }
    window.setTimeout(() => {
      setActiveAnimMap((prev) => {
        if (prev[sprite.id] !== animId) return prev;
        const copy = { ...prev };
        delete copy[sprite.id];
        return copy;
      });
    }, durationMs);
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-12 md:py-16">
      <section className="border-b border-zinc-200 pb-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
              15 Sprites · 5 Full 360° 3-Axis Turntables · Web Vibration Haptics
            </p>
            <h1 className="mt-2 font-serif text-4xl font-semibold tracking-tight text-zinc-950">
              Site Sprite Deck &amp; 360° Still Shots
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-zinc-600">
              Deterministic vector sprites bound directly to Theta-0&apos;s 360° orientation telemetry vector (Azimuth, Pitch, Roll). Five core sprites render all 12 azimuth still shots (0°–330°) with tagged animation triggers and haptic detent feedback.
            </p>
          </div>

          <button
            type="button"
            onClick={handleToggleHaptics}
            aria-pressed={hapticsOn}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              hapticsOn
                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            Haptics: {hapticsOn ? 'On' : 'Off'}
          </button>
        </div>
      </section>

      {/* 360-Degree Still-Shot Turntable Inspector */}
      <section aria-label="360-Degree Turntable" className="border-b border-zinc-200 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-zinc-950">
              360° Still-Shot 3-Axis Turntable (5 Sprites)
            </h2>
            <p className="mt-1 text-sm text-zinc-600">
              Adjust yaw azimuth (0°–330°), pitch, and roll—live state syncs straight to Theta-0&apos;s SSM and QMC stress envelope.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-zinc-100 p-1">
            {turntableSprites.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  onActiveSpriteIdChange(s.id);
                  triggerHaptic('tap', true);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedTurntableId === s.id
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 grid gap-8 rounded-lg border border-zinc-200 bg-white p-6 md:grid-cols-12 md:items-center">
          <div className="flex flex-col items-center justify-center rounded-lg border border-zinc-100 bg-[#FAFAFA] py-8 md:col-span-4">
            <SpriteRenderer
              kind={activeTurntable.kind}
              angleDeg={orientation.azimuthDeg}
              pitchDeg={orientation.pitchDeg}
              rollDeg={orientation.rollDeg}
              activeAnimation={activeAnimMap[activeTurntable.id] ?? null}
              size={140}
            />
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs font-mono text-zinc-600 tabular-nums">
              <span>yaw {orientation.azimuthDeg}°</span>
              <span>· pitch {orientation.pitchDeg}°</span>
              <span>· roll {orientation.rollDeg}°</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setAutoOrbit((v) => !v);
                triggerHaptic('tap', true);
              }}
              className="mt-2 inline-flex items-center gap-1 font-sans text-xs font-medium text-[#1E3A8A] hover:underline"
            >
              {autoOrbit ? (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  Pause Orbit
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Auto Orbit
                </>
              )}
            </button>
          </div>

          <div className="min-w-0 space-y-5 md:col-span-8">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif text-xl font-semibold text-zinc-950">
                  {activeTurntable.name}
                </h3>
                <span className="text-xs text-zinc-500">
                  {activeTurntable.siteElement}
                </span>
              </div>
              <p className="mt-1 text-xs text-zinc-500">
                Tags: {activeTurntable.tags.join(' · ')}
              </p>
            </div>

            <div>
              <label
                htmlFor="turntable-scrubber"
                className="block text-xs font-medium text-zinc-700"
              >
                Azimuth Angle Still Shots (0°–330°)
              </label>
              <input
                id="turntable-scrubber"
                type="range"
                min={0}
                max={330}
                step={30}
                value={orientation.azimuthDeg}
                onChange={(e) => handleSelectAngle(Number(e.target.value))}
                className="mt-2 w-full accent-[#1E3A8A]"
              />
              <div className="mt-3 grid grid-cols-6 gap-1.5 sm:grid-cols-12">
                {activeTurntable.stillAngles.map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => handleSelectAngle(deg)}
                    className={`rounded border py-1.5 font-mono text-[11px] tabular-nums transition-colors ${
                      orientation.azimuthDeg === deg
                        ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                        : 'border-zinc-200 bg-[#FAFAFA] text-zinc-700 hover:border-[#1E3A8A]'
                    }`}
                  >
                    {deg}°
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-medium text-zinc-700">
                Pitch Tilt ({orientation.pitchDeg}°)
                <input
                  type="range"
                  min={-45}
                  max={45}
                  step={5}
                  value={orientation.pitchDeg}
                  onChange={(e) => {
                    onOrientationChange({
                      ...orientation,
                      pitchDeg: Number(e.target.value),
                    });
                    triggerHaptic('detent');
                  }}
                  className="mt-1.5 w-full accent-[#1E3A8A]"
                />
              </label>
              <label className="block text-xs font-medium text-zinc-700">
                Roll Bank ({orientation.rollDeg}°)
                <input
                  type="range"
                  min={-45}
                  max={45}
                  step={5}
                  value={orientation.rollDeg}
                  onChange={(e) => {
                    onOrientationChange({
                      ...orientation,
                      rollDeg: Number(e.target.value),
                    });
                    triggerHaptic('detent');
                  }}
                  className="mt-1.5 w-full accent-[#1E3A8A]"
                />
              </label>
            </div>

            <div>
              <p className="text-xs font-medium text-zinc-700">
                Animation List &amp; Tags
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {activeTurntable.animations.map((anim) => (
                  <button
                    key={anim.id}
                    type="button"
                    onClick={() =>
                      handleTriggerAnimation(activeTurntable, anim.id, anim.durationMs)
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-[#FAFAFA] px-3 py-1.5 text-xs text-zinc-800 hover:border-[#1E3A8A] hover:text-[#1E3A8A]"
                  >
                    <RotateCw className="h-3 w-3" aria-hidden="true" />
                    <span className="font-medium">{anim.label}</span>
                    <span className="text-zinc-400">({anim.tags.join(', ')})</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full 15-Sprite Catalog with Tag Filtering */}
      <section aria-label="All 15 Site Sprites" className="py-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-serif text-2xl font-semibold text-zinc-950">
            All 15 Site Sprites ({filteredSprites.length})
          </h2>
          <div className="flex items-center gap-2">
            <label htmlFor="sprite-tag-filter" className="text-xs text-zinc-500">
              Filter by tag:
            </label>
            <select
              id="sprite-tag-filter"
              value={selectedTag}
              onChange={(e) => {
                setSelectedTag(e.target.value);
                triggerHaptic('tap', true);
              }}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 focus:border-[#1E3A8A] focus:outline-none"
            >
              {allTags.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="sprite-grid">
          {filteredSprites.map((sprite) => {
            const activeAnim = activeAnimMap[sprite.id] ?? null;
            return (
              <article
                key={sprite.id}
                className="flex flex-col justify-between rounded-lg border border-zinc-200 bg-white p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-zinc-100 bg-[#FAFAFA]">
                      <SpriteRenderer
                        kind={sprite.kind}
                        angleDeg={
                          sprite.id === selectedTurntableId
                            ? orientation.azimuthDeg
                            : 30
                        }
                        pitchDeg={orientation.pitchDeg}
                        rollDeg={orientation.rollDeg}
                        activeAnimation={activeAnim}
                        size={52}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-serif text-base font-semibold text-zinc-950">
                        {sprite.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        {sprite.siteElement}
                      </p>
                      <p className="mt-1 text-[11px] text-zinc-400">
                        {sprite.has360StillShots
                          ? '12 still shots (360°)'
                          : 'Single-pose vector'}{' '}
                        · {sprite.tags.join(' · ')}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 border-t border-zinc-100 pt-3">
                  <p className="text-[11px] font-medium text-zinc-500">
                    Animations
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {sprite.animations.map((anim) => (
                      <button
                        key={anim.id}
                        type="button"
                        onClick={() =>
                          handleTriggerAnimation(sprite, anim.id, anim.durationMs)
                        }
                        className={`rounded border px-2 py-1 text-[11px] transition-colors ${
                          activeAnim === anim.id
                            ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                            : 'border-zinc-200 bg-[#FAFAFA] text-zinc-700 hover:border-[#1E3A8A]'
                        }`}
                      >
                        {anim.label}
                      </button>
                    ))}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
};
