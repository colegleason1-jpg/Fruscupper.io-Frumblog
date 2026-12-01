import type { DomainTaxonomy } from './types';

export const TAXONOMY_PRESETS: Record<string, DomainTaxonomy> = {
  'frumscupper-ai': {
    id: 'frumscupper-ai',
    name: 'Frumscupper AI Scale Control',
    targetPlatform: 'frumscupper.io <-> www.frumscupper.com',
    version: '2.0.0',
    description:
      'Primary Frumscupper operating physics mapping Theta-0 SSM + PINN states across Cloudflare Edge ingress, distillation knowledge entropy, Telegram-gated cluster queues, and Hugging Face private checkpoints.',
    updatedAt: '2026-12-01',
    entities: [
      {
        key: 'upstream_source',
        label: 'Cloudflare Edge & Telegram OAuth Ingress',
        tags: ['cloudflare', 'telegram', 'oauth', 'ingress', 'dns', 'edge'],
        unit: 'req/s',
      },
      {
        key: 'sub_assembly',
        label: 'Distillation Pipeline & SimHash Router',
        tags: ['distillation', 'simhash', 'kv-cache', 'quantization', 'markdown'],
        unit: 'ms latency',
      },
      {
        key: 'regional_hub',
        label: 'HF Private Checkpoints & Worker Pool',
        tags: ['huggingface', 'checkpoint', 'worker', 'p50', 'weights'],
        unit: 'NPV currency',
      },
      {
        key: 'final_delivery',
        label: 'Verified Execution & ATProto Syndication',
        tags: ['bluesky', 'atproto', 'sla', 'p90', 'tail-risk', 'cascade'],
        unit: 'SLA %',
      },
    ],
  },
  'supply-chain': {
    id: 'supply-chain',
    name: 'Supply-Chain Resilience Engine (SCRCAE)',
    targetPlatform: 'SCRCAE Linear / Nonlinear / Stochastic Parity',
    version: '2.0.0',
    description:
      'Hot-swapped domain taxonomy mapping the same Theta-0 SSM, PINN, MILP, and QMC physics directly onto multi-tier industrial supply-chain resilience networks.',
    updatedAt: '2026-12-01',
    entities: [
      {
        key: 'upstream_source',
        label: 'Tier-2 Wafer & Raw Material Fab',
        tags: ['upstream', 'fab', 'tier-2', 'supply', 'raw', 'capacity'],
        unit: 'risk pts',
      },
      {
        key: 'sub_assembly',
        label: 'Primary Sub-Assembly Corridor',
        tags: ['assembly', 'bottleneck', 'subassembly', 'lead-time', 'lane'],
        unit: 'days',
      },
      {
        key: 'regional_hub',
        label: 'Regional Buffer & Cross-Dock Hub',
        tags: ['buffer', 'hub', 'inventory', 'safety-stock', 'p50'],
        unit: 'NPV currency',
      },
      {
        key: 'final_delivery',
        label: 'Downstream Customer Fulfillment',
        tags: ['fulfillment', 'sla', 'tail-risk', 'p90', 'cascade'],
        unit: 'SLA %',
      },
    ],
  },
};

export function cloneTaxonomy(source: DomainTaxonomy): DomainTaxonomy {
  return {
    ...source,
    entities: source.entities.map((e) => ({
      ...e,
      tags: [...e.tags],
    })),
  };
}

export function validateTaxonomyPayload(raw: unknown): {
  taxonomy?: DomainTaxonomy;
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { error: 'Taxonomy payload must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.name !== 'string' || !obj.name.trim()) {
    return { error: 'Taxonomy "name" must be a non-empty string.' };
  }
  if (!Array.isArray(obj.entities) || obj.entities.length === 0) {
    return { error: 'Taxonomy "entities" must be a non-empty array.' };
  }

  const entities = [];
  for (const item of obj.entities) {
    if (!item || typeof item !== 'object') {
      return { error: 'Each taxonomy entity must be an object.' };
    }
    const e = item as Record<string, unknown>;
    if (typeof e.key !== 'string' || !e.key.trim()) {
      return { error: 'Each entity requires a non-empty "key".' };
    }
    if (typeof e.label !== 'string' || !e.label.trim()) {
      return { error: `Entity "${e.key}" requires a non-empty "label".` };
    }
    const tags = Array.isArray(e.tags)
      ? e.tags
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean)
      : [];
    entities.push({
      key: e.key.trim(),
      label: e.label.trim(),
      tags,
      unit: typeof e.unit === 'string' && e.unit.trim() ? e.unit.trim() : 'units',
    });
  }

  return {
    taxonomy: {
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim()
          : 'custom-taxonomy',
      name: obj.name.trim(),
      targetPlatform:
        typeof obj.targetPlatform === 'string' && obj.targetPlatform.trim()
          ? obj.targetPlatform.trim()
          : 'Custom Deployment',
      version:
        typeof obj.version === 'string' && obj.version.trim()
          ? obj.version.trim()
          : '2.0.0',
      description:
        typeof obj.description === 'string'
          ? obj.description.trim()
          : 'Custom editable label & tag taxonomy.',
      entities,
      updatedAt: new Date().toISOString().slice(0, 10),
    },
  };
}
