import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { SEED_POSTS } from '../src/data/seedPosts.ts';

// Passage labels are fixed independently of the retrieval scores. These public cases are development data.
const cases = [
  ['What must survive when dollars are rewritten as thousands?', '0.1'],
  ['Which intervention earns more from the first increment?', '0.2'],
  ['Where is a risk point assigned a dollar value?', '0.3'],
  ['Which state variables move across discrete steps?', '1.1'],
  ['What happens to risk reduction when no funds are committed?', '1.2'],
  ['How can I reproduce the simulation?', '1.4'],
  ['How many destinations may the small router choose from?', '2.1'],
  ['How many correct calls did the quantized router make?', '2.2'],
  ['Can a routing score tell me how long a person waited?', '2.3'],
  ['Which identity must survive an origin restart?', '3.1'],
  ['How should cold and warm article delivery be timed?', '3.2'],
  ['What should a staging recovery rehearsal reopen?', '3.3'],
  ['How is a block signed and its transaction tree checked?', '4.0'],
  ['Where did the rest of the redeemed credits go?', '4.1'],
  ['Where can I download the settings and results of a completed tail run?', '4.2'],
];
const words = s => new Set(s.toLowerCase().match(/[a-z0-9]+/g)?.filter(w => w.length > 2 &&
  !['the','and','what','how','which','should','from','are','can','its','that','for','did','was','with','where','when'].includes(w)));
const passages = SEED_POSTS.flatMap((p, article) => p.body.split(/\n\s*\n/).filter(x => !x.startsWith('#'))
  .map((body, pIndex) => ({ id: article + '.' + pIndex, article, pIndex, body, words: words(body) })));
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const idf = new Map([...new Set(passages.flatMap(p => [...p.words]))].map(w => [w,
  Math.log(1 + passages.length / (1 + passages.filter(p => p.words.has(w)).length))]));
function similarity(a, b) {
  return [...a].reduce((s, w) => s + (b.has(w) ? idf.get(w) ?? 0 : 0), 0) / Math.sqrt(Math.max(1, a.size * b.size));
}
// Index links come exclusively from source text: adjacent passages and the closest cross-article passage.
const neighbors = new Map(passages.map(p => {
  const cross = passages.filter(o => o.article !== p.article).sort((a, b) => similarity(p.words, b.words) - similarity(p.words, a.words))[0];
  return [p.id, new Set([cross.id, ...passages.filter(o => o.article === p.article && Math.abs(o.pIndex - p.pIndex) === 1).map(o => o.id)])];
}));
function coefficients(seed) {
  let state = seed >>> 0;
  function uniform() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return (state + 0.5) / 4294967296;
  }
  return Array.from({ length: 31 }, () => {
    const radius = Math.sqrt(-2 * Math.log(uniform())), angle = 2 * Math.PI * uniform();
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
}
// A 64-sample band-limited Gaussian Fourier realization, normalized to unit RMS for both policies.
function tape(coeff, beta) {
  const values = Array.from({ length: 64 }, (_, t) => coeff.reduce((sum, [a, b], i) => {
    const k = i + 1, angle = 2 * Math.PI * k * t / 64;
    return sum + (a * Math.cos(angle) + b * Math.sin(angle)) * k ** (-beta / 2);
  }, 0));
  const rms = Math.sqrt(values.reduce((total, x) => total + x * x, 0) / values.length);
  return values.map(x => x / rms);
}
const seeds = 128, budget = 4;
const tapes = Array.from({ length: seeds }, (_, seed) => {
  const c = coefficients(seed + 811);
  return { white: tape(c, 0), pink: tape(c, 1) };
});
function retrieve(ranking, signal, offset) {
  const visited = [ranking[0].id];
  while (visited.length < budget) {
    const remaining = ranking.filter(p => !visited.includes(p.id));
    const local = signal && signal[(offset + visited.length - 1) % signal.length] > 0;
    const next = local && remaining.find(p => neighbors.get(visited.at(-1)).has(p.id));
    visited.push((next || remaining[0]).id);
  }
  return visited;
}
const policies = ['ranked', 'white', 'pink'];
const totalHits = { ranked: 0, white: 0, pink: 0 };
const corpusDigest = hash(passages.map(({ id, body }) => [id, body]));
const blocks = [];
for (const [index, [query, gold]] of cases.entries()) {
  assert.ok(passages.some(p => p.id === gold));
  const q = words(query);
  const ranking = [...passages].sort((a, b) => similarity(q, b.words) - similarity(q, a.words));
  const hits = {}, traces = {};
  for (const policy of policies) {
    const paths = tapes.map((pair, seed) => retrieve(ranking, pair[policy], (index * 7 + seed * 11) % 64));
    assert.ok(paths.every(path => new Set(path).size === budget));
    traces[policy] = hash(paths);
    hits[policy] = paths.filter(path => path.includes(gold)).length;
    totalHits[policy] += hits[policy];
  }
  const payload = { previous: blocks.at(-1)?.digest ?? null, corpusDigest, query, gold, budget, seeds,
    capability: 'retrieve a labeled source passage', recipeVersion: 'passage-probe-v1', hits, traces };
  blocks.push({ ...payload, digest: hash(payload) });
}
const rows = blocks.map(b => ({ query: b.query, ...b.hits }));
console.log(JSON.stringify({ fixture: 'passage-probe-v1', questions: cases.length, passages: passages.length, seeds, budget,
  trialsPerPolicy: cases.length * seeds, hits: totalHits, rows, head: blocks.at(-1).digest,
  ...(process.argv.includes('--ledger') ? { blocks } : {}) }, null, 2));
