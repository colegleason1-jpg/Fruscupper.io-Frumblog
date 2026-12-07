import type { BlogPost } from '../types/blog';
import { lessons, type Lesson } from './conversationSeed';
import { mulberry32 } from './montecarlo';

// These terms carry conversational structure. They do not identify a source.
const stop = new Set(('a an the for of at in to from with vs and or on by as my me our us i we you your it its this that those these ' +
  "is are am was be been do does did would could should can will what why how which who when where give show tell explain about please help " +
  'frumscupper theta software business company startup team engineering use useful helps using does one more example examples question ask ' +
  'work working need want know a new some any run like looking compare different fit into small own building build we re').split(/\s+/));
const aliases: Record<string, string> = {
  buisness: 'business', businesses: 'business', companies: 'company', teams: 'team', uses: 'use',
  saas: 'software', developer: 'engineering', developers: 'engineering', firm: 'company', product: 'software',
  routing: 'route', router: 'route', routes: 'route', tickets: 'ticket', agents: 'agent', specialists: 'specialist',
  requests: 'request', funds: 'fund', funding: 'fund', investment: 'invest', investments: 'invest',
  allocation: 'allocate', allocating: 'allocate', prioritise: 'prioritize', costs: 'cost',
  risks: 'risk', policies: 'policy', outcomes: 'outcome', shocks: 'shock', receipts: 'receipt',
  deployment: 'deploy', deploying: 'deploy', recovery: 'recover', restarts: 'restart', queues: 'queue',
  handles: 'handle', handling: 'handle', lives: 'live',
};

export function cues(text: string): string[] {
  const words = text.toLowerCase().replace(/frumscupper\.io/g, 'frumscupper').replace(/theta[- ]?0|θ₀/g, 'theta')
    .replace(/\bwhat happens (?:if|when|after)\b/g, '').match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
  return [...new Set(words.map(w => Object.hasOwn(aliases, w) ? aliases[w] : w).filter(w => w.length > 1 && !stop.has(w)))];
}

interface Expert {
  post: BlogPost;
  lesson?: Lesson;
  weights: Map<string, number>;
}
interface Corpus {
  experts: Expert[];
  byCue: Map<string, Expert[]>;
}
const fitted = new WeakMap<BlogPost[], Corpus>();

function fit(posts: BlogPost[]): Corpus {
  const prior = fitted.get(posts);
  if (prior) return prior;
  const corpus: Corpus = { experts: [], byCue: new Map() };
  for (const post of posts) {
    const lesson = lessons.find(l => l.slug === post.slug && post.body.toLowerCase().includes(l.passage.toLowerCase()));
    // A local centroid fit. Each example votes once per feature, including exemplars from new dispatches.
    const examples = [post.title, post.summary, ...(lesson ? [...lesson.examples, lesson.application, lesson.example] : [])];
    const weights = new Map<string, number>();
    for (const example of examples) {
      for (const cue of cues(example)) weights.set(cue, (weights.get(cue) ?? 0) + 1 / examples.length);
    }
    // Index body-only terms as well. Repeating a term in a long article adds no extra votes.
    for (const cue of cues(post.body)) {
      if (!weights.has(cue)) weights.set(cue, 1 / (examples.length + 1));
    }
    const expert = { post, lesson, weights };
    corpus.experts.push(expert);
    for (const cue of weights.keys()) {
      const bucket = corpus.byCue.get(cue);
      if (bucket) bucket.push(expert);
      else corpus.byCue.set(cue, [expert]);
    }
  }
  fitted.set(posts, corpus);
  return corpus;
}

export interface EvidenceAnswer {
  id: string;
  label: string;
  answer: string;
  example: string;
  passage: string;
  post: BlogPost;
}
interface Ranked {
  expert: Expert;
  support: number[];
  fit: number;
  p50: number;
  p90: number;
}
export type EvidencePolicy = 'lexical' | 'p90-p50';

function readEvidence(expert: Expert, terms: string[]): EvidenceAnswer | undefined {
  const { lesson, post } = expert;
  const paragraphs = post.body.split(/\n\s*\n/).map(s => s.trim()).filter(s => s && !/^(?:#|```)/.test(s));
  const sentences = paragraphs.flatMap(p => p.split(/(?<=[.!?])\s+/u));
  const overlaps = (s: string) => cues(s).filter(t => terms.includes(t)).length;
  const anchor = lesson && sentences.find(s => s.toLowerCase().includes(lesson.passage.toLowerCase()));
  const matching = terms.length ? sentences.map(sentence => ({ sentence, score: overlaps(sentence) }))
    .filter(row => row.score > 0).sort((a, b) => b.score - a.score)[0]?.sentence : undefined;
  const evidence = matching || anchor || post.summary;
  if (!evidence) return;
  return {
    id: post.id, label: lesson?.label ?? post.title, post, passage: evidence,
    answer: matching || lesson?.application || evidence,
    example: lesson?.example ?? evidence,
  };
}

// Resample *query cues*. This measures sensitivity to wording, never the probability that a claim is true.
const cdfStandardError = 0.05;
const draws = Math.ceil(0.25 / (cdfStandardError ** 2));
function resample(ranked: Ranked[], width: number): number {
  if (width < 2 || ranked.length < 2 || !ranked.some(r => r.support.includes(0) && r.support.includes(1))) return 0;
  const random = mulberry32(42016);
  const samples = Array.from({ length: draws }, () => Array.from({ length: width }, () => Math.floor(random() * width)));
  for (const row of ranked) {
    const losses = samples.map(ix => 1 - ix.reduce((sum, i) => sum + row.support[i], 0) / width).sort((a, b) => a - b);
    row.p50 = losses[Math.ceil(0.5 * draws) - 1];
    row.p90 = losses[Math.ceil(0.9 * draws) - 1];
  }
  return draws;
}

export function consultExperts(posts: BlogPost[], query: string, broadBusiness: boolean, policy: EvidencePolicy = 'p90-p50') {
  const corpus = fit(posts);
  const terms = cues(query);
  const general = broadBusiness && !terms.length;
  const eligible = general ? corpus.experts.filter(e => e.lesson)
    : [...new Set(terms.flatMap(t => corpus.byCue.get(t) ?? []))];
  const empty = { answers: [] as EvidenceAnswer[], general, consulted: eligible.length, draws: 0, verified: 0,
    medianLoss: undefined as number | undefined, loss: undefined as number | undefined };
  if (!eligible.length || (!general && terms.some(t => !corpus.byCue.has(t)))) return empty;

  const ranked: Ranked[] = eligible.map(expert => {
    const support = terms.map(t => Number(expert.weights.has(t)));
    const fit = terms.reduce((s, t) => s + (expert.weights.get(t) ?? 0) *
      (1 + Math.log((1 + posts.length) / (1 + (corpus.byCue.get(t)?.length ?? 0)))), 0);
    const loss = terms.length ? 1 - support.reduce((a, b) => a + b, 0) / terms.length : 0;
    return { expert, support, fit, p50: loss, p90: loss };
  });
  const sampleCount = policy === 'p90-p50' ? resample(ranked, terms.length) : 0;
  ranked.sort((a, b) => {
    const coverageOrder = policy === 'p90-p50' ? a.p90 - b.p90 || a.p50 - b.p50 : 0;
    return coverageOrder || b.fit - a.fit ||
      lessons.indexOf(a.expert.lesson!) - lessons.indexOf(b.expert.lesson!) || a.expert.post.id.localeCompare(b.expert.post.id);
  });
  const answers: EvidenceAnswer[] = [];
  let verified = 0;
  for (const row of ranked) {
    const item = readEvidence(row.expert, terms);
    verified++;
    if (item && !answers.some(a => a.id === item.id || a.answer === item.answer)) answers.push(item);
    if (answers.length === 4) break;
  }
  const first = sampleCount ? ranked.find(row => row.expert.post.id === answers[0]?.id) : undefined;
  return { answers, general, consulted: eligible.length, verified, draws: sampleCount, medianLoss: first?.p50, loss: first?.p90 };
}
