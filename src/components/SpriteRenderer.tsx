import React from 'react';
import type { SpriteAnimation, SpriteDefinition } from '../data/sprites';

interface SpriteRendererProps {
  kind: SpriteDefinition['kind'];
  angleDeg?: number;
  pitchDeg?: number;
  rollDeg?: number;
  activeAnimation?: Pick<SpriteAnimation, 'motion' | 'durationMs'> | null;
  size?: number;
  className?: string;
}

function projectPoint(
  x: number,
  y: number,
  z: number,
  yawDeg: number,
  pitchDeg = 22,
  rollDeg = 0
): { x: number; y: number; z: number } {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const roll = (rollDeg * Math.PI) / 180;

  // Rotate around Y (360 azimuth)
  const x1 = x * Math.cos(yaw) + z * Math.sin(yaw);
  const z1 = -x * Math.sin(yaw) + z * Math.cos(yaw);
  const y1 = y;

  // Tilt around X (pitch)
  const y2 = y1 * Math.cos(pitch) - z1 * Math.sin(pitch);
  const z2 = y1 * Math.sin(pitch) + z1 * Math.cos(pitch);

  // Rotate around Z (roll)
  const x3 = x1 * Math.cos(roll) - y2 * Math.sin(roll);
  const y3 = x1 * Math.sin(roll) + y2 * Math.cos(roll);

  return { x: 40 + x3, y: 40 - y3, z: z2 };
}

export const SpriteRenderer: React.FC<SpriteRendererProps> = ({
  kind,
  angleDeg = 0,
  pitchDeg = 22,
  rollDeg = 0,
  activeAnimation = null,
  size = 64,
  className = '',
}) => {
  const animClass = activeAnimation ? `sprite-motion-${activeAnimation.motion}` : '';
  const motionStyle = activeAnimation ? { animationDuration: `${activeAnimation.durationMs}ms` } : undefined;

  const proj = (x: number, y: number, z: number, defaultPitch = pitchDeg) =>
    projectPoint(x, y, z, angleDeg, defaultPitch, rollDeg);

  if (kind === 'core-octahedron') {
    const top = proj(0, 22, 0);
    const bot = proj(0, -22, 0);
    const r0 = proj(19, 0, 0);
    const r1 = proj(0, 0, 19);
    const r2 = proj(-19, 0, 0);
    const r3 = proj(0, 0, -19);
    const ring = [r0, r1, r2, r3];

    const faces = [
      { pts: [top, ring[0], ring[1]], fill: '#1E3A8A', op: 0.92 },
      { pts: [top, ring[1], ring[2]], fill: '#1E3A8A', op: 0.65 },
      { pts: [top, ring[2], ring[3]], fill: '#1E3A8A', op: 0.35 },
      { pts: [top, ring[3], ring[0]], fill: '#1E3A8A', op: 0.5 },
      { pts: [bot, ring[0], ring[1]], fill: '#0F172A', op: 0.85 },
      { pts: [bot, ring[1], ring[2]], fill: '#0F172A', op: 0.55 },
      { pts: [bot, ring[2], ring[3]], fill: '#0F172A', op: 0.3 },
      { pts: [bot, ring[3], ring[0]], fill: '#0F172A', op: 0.45 },
    ].sort((a, b) => {
      const za = (a.pts[0].z + a.pts[1].z + a.pts[2].z) / 3;
      const zb = (b.pts[0].z + b.pts[1].z + b.pts[2].z) / 3;
      return za - zb;
    });

    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 80 80"
        aria-hidden="true"
        style={motionStyle}
        className={`${animClass} ${className}`}
      >
        {faces.map((f, i) => (
          <polygon
            key={i}
            points={f.pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill={f.fill}
            fillOpacity={f.op}
            stroke="#FFFFFF"
            strokeWidth="1"
          />
        ))}
      </svg>
    );
  }

  if (kind === 'edge-prism') {
    const uplinkPort = proj(12, 12, 0);
    const topPts = Array.from({ length: 6 }, (_, i) => {
      const a = (i * 60 * Math.PI) / 180;
      return proj(Math.cos(a) * 18, 12, Math.sin(a) * 18);
    });
    const botPts = Array.from({ length: 6 }, (_, i) => {
      const a = (i * 60 * Math.PI) / 180;
      return proj(Math.cos(a) * 18, -12, Math.sin(a) * 18);
    });

    const sideFaces = topPts
      .map((tp, i) => {
        const next = (i + 1) % 6;
        const pts = [tp, topPts[next], botPts[next], botPts[i]];
        const avgZ = pts.reduce((s, p) => s + p.z, 0) / 4;
        return { pts, avgZ, i };
      })
      .sort((a, b) => a.avgZ - b.avgZ);

    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 80 80"
        aria-hidden="true"
        style={motionStyle}
        className={`${animClass} ${className}`}
      >
        {sideFaces.map((f) => (
          <polygon
            key={f.i}
            points={f.pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill={f.avgZ > 0 ? '#1E3A8A' : '#334155'}
            fillOpacity={f.avgZ > 0 ? 0.85 : 0.35}
            stroke="#FFFFFF"
            strokeWidth="1"
          />
        ))}
        <polygon
          points={topPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
          fill="#E0E7FF"
          stroke="#1E3A8A"
          strokeWidth="1.2"
        />
        <circle cx={uplinkPort.x} cy={uplinkPort.y} r="1.8" fill="#1E3A8A" />
      </svg>
    );
  }

  if (kind === 'theta0-gyro') {
    const rad = (angleDeg * Math.PI) / 180;
    const rxOuter = Math.max(7, Math.abs(Math.cos(rad)) * 24);
    const rxInner = Math.max(5, Math.abs(Math.sin(rad)) * 17);
    const dot = proj(18, 0, 0, pitchDeg);
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 80 80"
        aria-hidden="true"
        style={motionStyle}
        className={`${animClass} ${className}`}
      >
        <g transform={`rotate(${rollDeg} 40 40)`}>
          <ellipse
            cx="40"
            cy="40"
            rx={rxOuter}
            ry="24"
            fill="none"
            stroke="#1E3A8A"
            strokeWidth="3.5"
            strokeOpacity="0.28"
          />
          <ellipse
            cx="40"
            cy="40"
            rx="18"
            ry={rxInner}
            fill="none"
            stroke="#1E3A8A"
            strokeWidth="4"
          />
        </g>
        <circle cx={dot.x} cy={dot.y} r="4" fill="#1E3A8A" />
        <circle cx="40" cy="40" r="4.5" fill="#0F172A" />
      </svg>
    );
  }

  if (kind === 'atproto-beacon') {
    const mastTop = proj(0, 22, 0);
    const mastBot = proj(0, -18, 0);
    const fins = [0, 120, 240].map((deg) => {
      const a = (deg * Math.PI) / 180;
      return {
        tip: proj(Math.cos(a) * 20, -14, Math.sin(a) * 20),
        mid: proj(Math.cos(a) * 10, 6, Math.sin(a) * 10),
      };
    });
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 80 80"
        aria-hidden="true"
        style={motionStyle}
        className={`${animClass} ${className}`}
      >
        {fins.map((f, idx) => (
          <polygon
            key={idx}
            points={`${mastTop.x},${mastTop.y} ${f.mid.x},${f.mid.y} ${f.tip.x},${f.tip.y} ${mastBot.x},${mastBot.y}`}
            fill="#1E3A8A"
            fillOpacity={0.35 + idx * 0.2}
            stroke="#FFFFFF"
            strokeWidth="1"
          />
        ))}
        <line
          x1={mastTop.x}
          y1={mastTop.y}
          x2={mastBot.x}
          y2={mastBot.y}
          stroke="#0F172A"
          strokeWidth="2.5"
        />
        <circle cx={mastTop.x} cy={mastTop.y} r="4.5" fill="#1E3A8A" />
      </svg>
    );
  }

  if (kind === 'telegram-vault') {
    const pts = [
      proj(-15, 16, 10),
      proj(15, 16, 10),
      proj(15, -16, 10),
      proj(-15, -16, 10),
    ];
    const backPts = [
      proj(-15, 16, -10),
      proj(15, 16, -10),
      proj(15, -16, -10),
      proj(-15, -16, -10),
    ];
    const frontZ = pts.reduce((s, p) => s + p.z, 0) / 4;
    const lockCenter = proj(0, 0, frontZ >= 0 ? 11 : -11);
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 80 80"
        aria-hidden="true"
        style={motionStyle}
        className={`${animClass} ${className}`}
      >
        <polygon
          points={backPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
          fill="#334155"
          fillOpacity="0.35"
          stroke="#1E3A8A"
          strokeWidth="1"
        />
        <polygon
          points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
          fill="#1E3A8A"
          fillOpacity={frontZ >= 0 ? 0.85 : 0.45}
          stroke="#FFFFFF"
          strokeWidth="1.2"
        />
        <circle cx={lockCenter.x} cy={lockCenter.y} r="5" fill="#FFFFFF" />
      </svg>
    );
  }

  // 10 Site-Element Sprites
  const commonProps = {
    width: size,
    height: size,
    viewBox: '0 0 80 80',
    'aria-hidden': true as const,
    style: motionStyle,
    className: `${animClass} ${className}`,
  };

  switch (kind) {
    case 'markdown-scroll':
      return (
        <svg {...commonProps}>
          <rect x="18" y="14" width="44" height="52" rx="4" fill="#FFFFFF" stroke="#1E3A8A" strokeWidth="2.5" />
          <line x1="26" y1="28" x2="54" y2="28" stroke="#1E3A8A" strokeWidth="2.5" />
          <line x1="26" y1="38" x2="50" y2="38" stroke="#64748B" strokeWidth="2" />
          <line x1="26" y1="47" x2="44" y2="47" stroke="#64748B" strokeWidth="2" />
          <circle cx="52" cy="54" r="4" fill="#1E3A8A" />
        </svg>
      );
    case 'drive-folder':
      return (
        <svg {...commonProps}>
          <path d="M14 24h20l6 7h26v31H14V24z" fill="#EEF2FF" stroke="#1E3A8A" strokeWidth="2.5" />
          <polygon points="40,36 50,53 30,53" fill="none" stroke="#1E3A8A" strokeWidth="2.2" />
        </svg>
      );
    case 'simhash-glyph':
      return (
        <svg {...commonProps}>
          {[0, 1, 2, 3].map((row) =>
            [0, 1, 2, 3].map((col) => {
              const active = (row + col) % 2 === 0 || (row === 1 && col === 2);
              return (
                <rect
                  key={`${row}-${col}`}
                  x={18 + col * 11.5}
                  y={18 + row * 11.5}
                  width="9"
                  height="9"
                  rx="1.5"
                  fill={active ? '#1E3A8A' : '#E4E4E7'}
                />
              );
            })
          )}
        </svg>
      );
    case 'bm25-crystal':
      return (
        <svg {...commonProps}>
          <circle cx="36" cy="36" r="17" fill="none" stroke="#1E3A8A" strokeWidth="3" />
          <line x1="48" y1="48" x2="62" y2="62" stroke="#0F172A" strokeWidth="3.5" strokeLinecap="round" />
          <polygon points="36,24 44,36 36,48 28,36" fill="#1E3A8A" fillOpacity="0.25" stroke="#1E3A8A" strokeWidth="1.5" />
        </svg>
      );
    case 'hf-cube':
      return (
        <svg {...commonProps}>
          <polygon points="40,14 62,26 40,38 18,26" fill="#E0E7FF" stroke="#1E3A8A" strokeWidth="2" />
          <polygon points="18,26 40,38 40,62 18,50" fill="#1E3A8A" fillOpacity="0.85" stroke="#FFFFFF" strokeWidth="1.5" />
          <polygon points="62,26 40,38 40,62 62,50" fill="#0F172A" fillOpacity="0.75" stroke="#FFFFFF" strokeWidth="1.5" />
        </svg>
      );
    case 'rss-antenna':
      return (
        <svg {...commonProps}>
          <circle cx="24" cy="56" r="5" fill="#1E3A8A" />
          <path d="M24 40a16 16 0 0 1 16 16" fill="none" stroke="#1E3A8A" strokeWidth="3" strokeLinecap="round" />
          <path d="M24 26a30 30 0 0 1 30 30" fill="none" stroke="#1E3A8A" strokeWidth="3" strokeOpacity="0.55" strokeLinecap="round" />
        </svg>
      );
    case 'haptic-coil':
      return (
        <svg {...commonProps}>
          <circle cx="40" cy="40" r="8" fill="#1E3A8A" />
          <path d="M24 26c-6 8-6 20 0 28M56 26c6 8 6 20 0 28" fill="none" stroke="#1E3A8A" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M16 20c-8 12-8 28 0 40M64 20c8 12 8 28 0 40" fill="none" stroke="#64748B" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'proposal-stamp':
      return (
        <svg {...commonProps}>
          <rect x="20" y="44" width="40" height="14" rx="2" fill="#1E3A8A" />
          <path d="M32 44V30c0-6 16-6 16 0v14" fill="none" stroke="#0F172A" strokeWidth="3" />
          <line x1="16" y1="62" x2="64" y2="62" stroke="#64748B" strokeWidth="2" />
        </svg>
      );
    case 'edge-node':
      return (
        <svg {...commonProps}>
          <circle cx="40" cy="22" r="6" fill="#1E3A8A" />
          <circle cx="22" cy="54" r="6" fill="#0F172A" />
          <circle cx="58" cy="54" r="6" fill="#0F172A" />
          <line x1="40" y1="22" x2="22" y2="54" stroke="#64748B" strokeWidth="2" />
          <line x1="40" y1="22" x2="58" y2="54" stroke="#64748B" strokeWidth="2" />
          <line x1="22" y1="54" x2="58" y2="54" stroke="#64748B" strokeWidth="2" />
        </svg>
      );
    case 'field-notebook':
      return (
        <svg {...commonProps}>
          <rect x="18" y="16" width="22" height="48" fill="#FFFFFF" stroke="#1E3A8A" strokeWidth="2.2" />
          <rect x="40" y="16" width="22" height="48" fill="#F4F4F5" stroke="#1E3A8A" strokeWidth="2.2" />
          <line x1="23" y1="27" x2="35" y2="27" stroke="#64748B" strokeWidth="2" />
          <line x1="45" y1="27" x2="57" y2="27" stroke="#64748B" strokeWidth="2" />
        </svg>
      );
  }
};
