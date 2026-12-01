const EMBEDDING_STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'but', 'by', 'for', 'from',
  'how', 'i', 'in', 'into', 'is', 'it', 'me', 'my', 'of', 'on', 'or', 'our',
  'show', 'tell', 'that', 'the', 'their', 'this', 'to', 'was', 'we', 'what',
  'where', 'which', 'who', 'why', 'with', 'you', 'your', 'about', 'can', 'do',
]);

function splitTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ''))
    .filter((t) => t.length > 0 && !EMBEDDING_STOPWORDS.has(t));
}

function fnv1a32(str: string, seed = 0x811c9dc5): number {
  let hash = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Deterministic Johnson-Lindenstrauss Rademacher Random Projection into a
 * 64-dimensional signed Int8Array ([-127, 127]) with zero external model weights.
 * Projects word unigrams, bigrams, and character 3-grams into a compact sub-byte vector.
 */
export function computeInt8Embedding(text: string, dims = 64): Int8Array {
  const tokens = splitTokens(text);
  const vec = new Float32Array(dims);
  if (tokens.length === 0) return new Int8Array(dims);

  const featureWeights = new Map<string, number>();
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    featureWeights.set(`w:${tok}`, (featureWeights.get(`w:${tok}`) ?? 0) + 1.0);

    if (i < tokens.length - 1) {
      const bi = `b:${tok}_${tokens[i + 1]}`;
      featureWeights.set(bi, (featureWeights.get(bi) ?? 0) + 0.8);
    }

    if (tok.length >= 3) {
      const padded = `_${tok}_`;
      for (let j = 0; j <= padded.length - 3; j++) {
        const tri = `c:${padded.slice(j, j + 3)}`;
        featureWeights.set(tri, (featureWeights.get(tri) ?? 0) + 0.35);
      }
    }
  }

  for (const [feat, rawWeight] of featureWeights.entries()) {
    const weight = 1 + Math.log(rawWeight);
    // Project each feature across 4 sparse Rademacher basis coordinates
    for (let k = 0; k < 4; k++) {
      const h = fnv1a32(feat, 0x811c9dc5 + k * 0x9e3779b9);
      const idx = h % dims;
      const sign = ((h >>> 31) & 1) === 1 ? 1 : -1;
      vec[idx] += sign * weight;
    }
  }

  let normSq = 0;
  for (let i = 0; i < dims; i++) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq);
  const quantized = new Int8Array(dims);
  if (norm === 0) return quantized;

  for (let i = 0; i < dims; i++) {
    const scaled = Math.round((vec[i] / norm) * 127);
    quantized[i] = Math.max(-127, Math.min(127, scaled));
  }
  return quantized;
}

/**
 * Fast integer dot-product cosine similarity over Int8-quantized embeddings.
 */
export function cosineSimilarityInt8(a: Int8Array, b: Int8Array): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const av = a[i];
    const bv = b[i];
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Unsupervised TextRank keyphrase centrality via 12 power-iteration steps on a
 * sliding-window word co-occurrence graph (no frequency-only bias).
 */
export function extractTextRankKeywords(text: string, topN = 4): string[] {
  const tokens = splitTokens(text).filter((t) => t.length >= 3);
  if (tokens.length === 0) return [];

  const unique = Array.from(new Set(tokens)).slice(0, 64);
  if (unique.length <= topN) return unique;

  const indexOf = new Map<string, number>();
  unique.forEach((tok, idx) => indexOf.set(tok, idx));

  const n = unique.length;
  const weights: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  const outSum = new Float64Array(n);

  const windowSize = 4;
  for (let i = 0; i < tokens.length; i++) {
    const u = indexOf.get(tokens[i]);
    if (u === undefined) continue;
    const end = Math.min(tokens.length, i + windowSize);
    for (let j = i + 1; j < end; j++) {
      const v = indexOf.get(tokens[j]);
      if (v === undefined || u === v) continue;
      weights[u][v] += 1;
      weights[v][u] += 1;
      outSum[u] += 1;
      outSum[v] += 1;
    }
  }

  let scores = new Float64Array(n).fill(1 / n);
  const damping = 0.85;
  const base = (1 - damping) / n;

  for (let iter = 0; iter < 12; iter++) {
    const next = new Float64Array(n).fill(base);
    for (let i = 0; i < n; i++) {
      let incoming = 0;
      for (let j = 0; j < n; j++) {
        if (weights[j][i] > 0 && outSum[j] > 0) {
          incoming += (weights[j][i] / outSum[j]) * scores[j];
        }
      }
      next[i] += damping * incoming;
    }
    scores = next;
  }

  return unique
    .map((word, idx) => ({ word, score: scores[idx] }))
    .sort((a, b) => b.score - a.score || a.word.localeCompare(b.word))
    .slice(0, topN)
    .map((entry) => entry.word);
}
