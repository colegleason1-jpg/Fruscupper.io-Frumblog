import type { BlogPost, PostCategory } from '../types/blog';
import { tokenizeText } from '../theta0/engine';

export interface PostMetrics {
  simhashHex: string;
  readabilityGrade: number;
  lexicalDiversityPct: number;
  topKeywords: string[];
}

export interface RelatedPostMatch {
  post: BlogPost;
  hammingDistance: number;
  similarityPct: number;
}

export interface CopilotStateSnapshot {
  selectedCategory: string;
  searchQuery: string;
}

export interface ProposalChange {
  field: keyof CopilotStateSnapshot;
  label: string;
  current: string;
  proposed: string;
}

export interface CopilotProposal {
  id: string;
  summary: string;
  changes: ProposalChange[];
  warnings: string[];
}

export class StaleProposalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StaleProposalError';
  }
}

function fnv1a64(token: string): bigint {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < token.length; i++) {
    hash ^= BigInt(token.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash;
}

/**
 * Computes a deterministic 64-bit SimHash locality-sensitive fingerprint on CPU.
 */
export function computeSimHash64(text: string): bigint {
  const tokens = tokenizeText(text, true);
  if (tokens.length === 0) return 0n;

  const weights = new Int32Array(64);
  const shingles: string[] = [...tokens];
  for (let i = 0; i < tokens.length - 1; i++) {
    shingles.push(`${tokens[i]}_${tokens[i + 1]}`);
  }

  for (const s of shingles) {
    const h = fnv1a64(s);
    for (let bit = 0; bit < 64; bit++) {
      const isSet = (h >> BigInt(bit)) & 1n;
      weights[bit] += isSet === 1n ? 1 : -1;
    }
  }

  let fingerprint = 0n;
  for (let bit = 0; bit < 64; bit++) {
    if (weights[bit] > 0) {
      fingerprint |= 1n << BigInt(bit);
    }
  }
  return fingerprint;
}

export function hammingDistance64(a: bigint, b: bigint): number {
  let xor = a ^ b;
  let dist = 0;
  while (xor > 0n) {
    dist += Number(xor & 1n);
    xor >>= 1n;
  }
  return dist;
}

export function findRelatedPosts(
  target: BlogPost,
  allPosts: BlogPost[],
  limit = 2
): RelatedPostMatch[] {
  const targetHash = computeSimHash64(`${target.title} ${target.summary} ${target.body}`);
  return allPosts
    .filter((p) => p.id !== target.id)
    .map((post) => {
      const candidateHash = computeSimHash64(`${post.title} ${post.summary} ${post.body}`);
      const hammingDistance = hammingDistance64(targetHash, candidateHash);
      const similarityPct = Math.max(0, Math.round(((64 - hammingDistance) / 64) * 100));
      return { post, hammingDistance, similarityPct };
    })
    .sort((a, b) => a.hammingDistance - b.hammingDistance)
    .slice(0, limit);
}

function countSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

export function analyzePostMetrics(post: BlogPost): PostMetrics {
  const fullText = `${post.title}. ${post.summary} ${post.body}`;
  const hash = computeSimHash64(fullText);
  const simhashHex = hash.toString(16).padStart(16, '0');

  const prose = post.body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*`[\]()]/g, ' ');
  const sentences = Math.max(
    1,
    prose.split(/[.!?]+/).filter((s) => s.trim().length > 2).length
  );
  const rawWords = prose.match(/[A-Za-z]+/g) ?? ['note'];
  const totalWords = Math.max(1, rawWords.length);
  const totalSyllables = rawWords.reduce((acc, w) => acc + countSyllables(w), 0);

  const rawGrade =
    0.39 * (totalWords / sentences) + 11.8 * (totalSyllables / totalWords) - 15.59;
  const readabilityGrade = Math.max(1, Math.min(18, Math.round(rawGrade * 10) / 10));

  const tokens = tokenizeText(`${post.title} ${post.body}`, true);
  const unique = new Set(tokens);
  const lexicalDiversityPct =
    tokens.length === 0 ? 0 : Math.round((unique.size / tokens.length) * 100);

  const freq = new Map<string, number>();
  for (const t of tokens) {
    if (t.length >= 3) {
      freq.set(t, (freq.get(t) ?? 0) + 1);
    }
  }
  const topKeywords = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([word]) => word);

  return {
    simhashHex,
    readabilityGrade,
    lexicalDiversityPct,
    topKeywords,
  };
}

/**
 * Inspired by colegleason1-jpg/supply-chain-resilience-engine/app/copilot.py:
 * Proposes immutable state transitions with duplicate-field warnings and stale-state verification.
 */
export function buildStateProposal(
  instruction: string,
  current: CopilotStateSnapshot
): CopilotProposal | null {
  const lower = instruction.toLowerCase();
  const changes: ProposalChange[] = [];
  const warnings: string[] = [];

  const categoryMatches: Array<{ pattern: RegExp; value: PostCategory | 'All' }> = [
    { pattern: /\bdistillation\b/i, value: 'Distillation' },
    { pattern: /\barchitecture\b/i, value: 'Architecture' },
    { pattern: /\brelease\s*notes?\b/i, value: 'Release Notes' },
    { pattern: /\ball\s+(?:posts|dispatches|categories)\b/i, value: 'All' },
  ];

  const matchedCats = categoryMatches.filter((m) => m.pattern.test(lower));
  if (matchedCats.length > 1) {
    warnings.push(
      `Multiple categories mentioned (${matchedCats.map((m) => m.value).join(', ')}); proposing ${matchedCats[matchedCats.length - 1].value}.`
    );
  }
  if (matchedCats.length >= 1 && /\b(?:filter|set|switch|show)\b/i.test(lower)) {
    const proposedCat = matchedCats[matchedCats.length - 1].value;
    if (proposedCat !== current.selectedCategory) {
      changes.push({
        field: 'selectedCategory',
        label: 'Category Filter',
        current: current.selectedCategory,
        proposed: proposedCat,
      });
    }
  }

  const filterSearchMatch = instruction.match(
    /(?:filter|set search|search index for)\s+["']?([a-zA-Z0-9.\- ]{2,40})["']?$/i
  );
  if (filterSearchMatch && !/\b(?:all|distillation|architecture|release)\b/i.test(filterSearchMatch[1])) {
    const proposedQuery = filterSearchMatch[1].trim();
    if (proposedQuery && proposedQuery !== current.searchQuery) {
      changes.push({
        field: 'searchQuery',
        label: 'Search Query',
        current: current.searchQuery || '(empty)',
        proposed: proposedQuery,
      });
    }
  }

  if (changes.length === 0) return null;

  return {
    id: `prop-${Date.now()}`,
    summary: changes.map((c) => `${c.label}: ${c.current} → ${c.proposed}`).join(' · '),
    changes,
    warnings,
  };
}

export function applyStateProposal(
  current: CopilotStateSnapshot,
  proposal: CopilotProposal
): CopilotStateSnapshot {
  const next: CopilotStateSnapshot = { ...current };
  for (const change of proposal.changes) {
    const currentDisplay =
      change.field === 'searchQuery' ? current.searchQuery || '(empty)' : current[change.field];
    if (currentDisplay !== change.current) {
      throw new StaleProposalError(
        `${change.label} changed from "${change.current}" to "${currentDisplay}" since this proposal was generated.`
      );
    }
    next[change.field] = change.proposed === '(empty)' ? '' : change.proposed;
  }
  return next;
}
