import { answerTurn, type DialogueTurn } from './conversation';
import { calculate } from './dialogueMath';
import type { DialogueScenario } from './scenarioDialogue';
import type { BlogPost } from '../types/blog';
import { TAXONOMY_PRESETS } from './taxonomy';
import type { DomainTaxonomy } from './types';

export interface Theta0Action {
  label: string;
  target:
    | 'dispatches'
    | 'distillations'
    | 'deploy'
    | 'platform'
    | 'sprites'
    | 'compose'
    | 'login';
}

export interface FuzzyCorrection {
  from: string;
  to: string;
  distance: number;
}

export interface SearchMatch {
  post: BlogPost;
  score: number;
  corrections: FuzzyCorrection[];
  snippet: string;
}

export interface Theta0Response {
  outcome?: import('../curriculum/observationTurn').OutcomeScore[];
  selection?: import('./referenceChoice').Selection;
  completion?: ReturnType<typeof import('./observation').completeObservation>;
  intent:
    | 'chat'
    | 'explain'
    | 'clarify'
    | 'scenario'
    | 'math'
    | 'summarize'
    | 'filter'
    | 'search'
    | 'stats'
    | 'hosting'
    | 'pinn'
    | 'taxonomy'
    | 'help';
  reply: string;
  matches: SearchMatch[];
  corrections: FuzzyCorrection[];
  actions: Theta0Action[];
  taxonomyUsed: string;
  sources?: BlogPost[];
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'your',
  'about',
  'what',
  'when',
  'where',
  'which',
  'how',
  'why',
  'are',
  'was',
  'were',
  'can',
  'you',
  'have',
  'has',
  'show',
  'find',
  'search',
  'tell',
  'summarize',
  'summary',
  'please',
  'notes',
  'post',
  'posts',
]);

function normalizeTokens(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9.\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function tokenizeText(input: string, dropStopWords = true): string[] {
  if (dropStopWords) return normalizeTokens(input);
  return input
    .toLowerCase()
    .replace(/[^a-z0-9.\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

function charTrigrams(str: string): Set<string> {
  const padded = `  ${str.toLowerCase()} `;
  const set = new Set<string>();
  for (let i = 0; i <= padded.length - 3; i++) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

function trigramDice(a: string, b: string): number {
  const ta = charTrigrams(a);
  const tb = charTrigrams(b);
  let overlap = 0;
  for (const g of ta) {
    if (tb.has(g)) overlap++;
  }
  return (2 * overlap) / Math.max(1, ta.size + tb.size);
}

function expandQueryWithTaxonomy(
  queryTokens: string[],
  taxonomy?: DomainTaxonomy
): string[] {
  if (!taxonomy) return queryTokens;
  const expanded = new Set(queryTokens);
  for (const token of queryTokens) {
    for (const entity of taxonomy.entities) {
      const labelTokens = normalizeTokens(entity.label);
      const matchesEntity =
        entity.tags.some((t) => damerauLevenshtein(token, t) <= 1) ||
        labelTokens.some((lt) => damerauLevenshtein(token, lt) <= 1);
      if (matchesEntity) {
        for (const tag of entity.tags.slice(0, 3)) {
          expanded.add(tag);
        }
      }
    }
  }
  return Array.from(expanded);
}

export function fuzzySearchPosts(
  posts: BlogPost[],
  rawQuery: string,
  category = 'All',
  taxonomy?: DomainTaxonomy
): SearchMatch[] {
  const scoped = posts.filter(
    (p) => category === 'All' || p.category === category
  );
  const query = rawQuery.trim();
  if (!query) {
    return scoped.map((post) => ({
      post,
      score: 100,
      corrections: [],
      snippet: post.summary,
    }));
  }

  const baseTokens = normalizeTokens(query);
  const queryTokens = expandQueryWithTaxonomy(baseTokens, taxonomy);

  if (queryTokens.length === 0) {
    return scoped.map((post) => ({
      post,
      score: 100,
      corrections: [],
      snippet: post.summary,
    }));
  }

  const results: SearchMatch[] = [];

  for (const post of scoped) {
    const titleTokens = normalizeTokens(post.title);
    const summaryTokens = normalizeTokens(post.summary);
    const bodyTokens = normalizeTokens(post.body);
    const catTokens = normalizeTokens(post.category);
    const allVocab = Array.from(
      new Set([...titleTokens, ...summaryTokens, ...catTokens, ...bodyTokens])
    );

    let totalWeight = 0;
    const corrections: FuzzyCorrection[] = [];

    for (const qt of queryTokens) {
      let bestTokenScore = 0;
      let bestMatchedWord = '';
      let bestDist = Infinity;

      const scoreWord = (word: string, fieldBoost: number) => {
        if (word === qt) {
          return { s: 1.0 * fieldBoost, d: 0 };
        }
        if (word.startsWith(qt) || (qt.length >= 4 && word.includes(qt))) {
          return { s: 0.85 * fieldBoost, d: 0 };
        }
        const maxEdits = qt.length >= 6 ? 2 : qt.length >= 4 ? 1 : 0;
        if (maxEdits > 0 && Math.abs(word.length - qt.length) <= maxEdits) {
          const dist = damerauLevenshtein(qt, word);
          if (dist <= maxEdits) {
            return { s: (1 - dist * 0.25) * fieldBoost, d: dist };
          }
        }
        const dice = trigramDice(qt, word);
        if (dice >= 0.52) {
          return { s: dice * 0.7 * fieldBoost, d: 2 };
        }
        return { s: 0, d: Infinity };
      };

      for (const w of titleTokens) {
        const res = scoreWord(w, 2.2);
        if (res.s > bestTokenScore) {
          bestTokenScore = res.s;
          bestMatchedWord = w;
          bestDist = res.d;
        }
      }
      for (const w of summaryTokens) {
        const res = scoreWord(w, 1.5);
        if (res.s > bestTokenScore) {
          bestTokenScore = res.s;
          bestMatchedWord = w;
          bestDist = res.d;
        }
      }
      for (const w of catTokens) {
        const res = scoreWord(w, 1.4);
        if (res.s > bestTokenScore) {
          bestTokenScore = res.s;
          bestMatchedWord = w;
          bestDist = res.d;
        }
      }
      for (const w of allVocab) {
        const res = scoreWord(w, 1.0);
        if (res.s > bestTokenScore) {
          bestTokenScore = res.s;
          bestMatchedWord = w;
          bestDist = res.d;
        }
      }

      if (bestTokenScore > 0) {
        totalWeight += bestTokenScore;
        if (
          bestDist > 0 &&
          bestMatchedWord &&
          bestMatchedWord !== qt &&
          baseTokens.includes(qt)
        ) {
          corrections.push({
            from: qt,
            to: bestMatchedWord,
            distance: bestDist,
          });
        }
      }
    }

    if (totalWeight > 0) {
      const normalized = Math.min(
        99,
        Math.round((totalWeight / (queryTokens.length * 2.2)) * 100)
      );
      const sentences = post.body
        .replace(/[#>*`]/g, '')
        .split(/(?<=[.!?])\s+/)
        .filter((s) => s.trim().length > 20);
      const bestSentence =
        sentences.find((s) =>
          queryTokens.some((t) => s.toLowerCase().includes(t.slice(0, 4)))
        ) || post.summary;

      results.push({
        post,
        score: Math.max(12, normalized),
        corrections,
        snippet: bestSentence.slice(0, 220),
      });
    }
  }

  return results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.post.date.localeCompare(a.post.date);
  });
}

export function evaluateMathExpression(input: string): number | null {
  return calculate(input)?.result ?? null;
}

const summarySourceCount = 2;

export function summarizeMatches(matches: SearchMatch[]): string {
  if (matches.length === 0) {
    return 'No matching dispatches exist in the current index.';
  }
  const top = matches.slice(0, summarySourceCount);
  return top
    .map(
      (m, idx) =>
        `${idx + 1}. "${m.post.title}" (${m.post.category}, ${m.post.date}): ${m.snippet}`
    )
    .join(' ');
}

function runWorkbenchQuery(
  rawQuery: string,
  posts: BlogPost[],
  taxonomy: DomainTaxonomy = TAXONOMY_PRESETS['frumscupper-ai']
): Theta0Response {
  const q = rawQuery.trim();
  const lower = q.toLowerCase();

  if (!q || /^(help|commands|\?)$/i.test(q)) {
    return {
      intent: 'help',
      reply: `Theta-0 (θ₀) is active on "${taxonomy.name}" (${taxonomy.entities.length} editable entities). Everything is deterministic with a human-in-the-loop state gate. Try "summarize hugging face", "search cloudfalre", "filter Architecture", "ssm pinn", "milp solver", "qmc p90", or "15% of 100000".`,
      matches: [],
      corrections: [],
      taxonomyUsed: taxonomy.name,
      actions: [
        { label: 'Browse All Dispatches', target: 'dispatches' },
        { label: 'Open Cloudflare Deploy Guide', target: 'deploy' },
      ],
    };
  }

  const search = /^(?:search|find)\s+(?:(?:the )?(?:dispatches|posts)\s+(?:for|about)\s+|for\s+)?(.+)$/i.exec(q);
  if (search) return searchResponse(search[1], posts, taxonomy);
  const mathResult = evaluateMathExpression(q);
  if (mathResult !== null) {
    return {
      intent: 'math',
      reply: `Computed on CPU: ${mathResult.toLocaleString('en-US')}`,
      matches: [],
      corrections: [],
      taxonomyUsed: taxonomy.name,
      actions: [],
    };
  }

  if (
    lower.startsWith('summarize') ||
    lower.startsWith('summary') ||
    lower.startsWith('distill')
  ) {
    const topic = q.replace(/^(summarize|summary|distill)\s+/i, '').trim();
    const matches = fuzzySearchPosts(posts, topic, 'All', taxonomy);
    const corrections = matches.flatMap((m) => m.corrections);
    return {
      intent: 'summarize',
      reply: summarizeMatches(matches),
      sources: matches.slice(0, summarySourceCount).map(match => match.post),
      matches,
      corrections,
      taxonomyUsed: taxonomy.name,
      actions: [{ label: 'Browse Dispatches', target: 'dispatches' }],
    };
  }

  if (lower.startsWith('filter ')) {
    const catQuery = q.slice('filter '.length).trim();
    const categories = ['Distillation', 'Architecture', 'Release Notes'];
    const bestCat =
      categories.find((c) => c.toLowerCase() === catQuery.toLowerCase()) ||
      categories.reduce((best, curr) =>
        damerauLevenshtein(catQuery.toLowerCase(), curr.toLowerCase()) <
        damerauLevenshtein(catQuery.toLowerCase(), best.toLowerCase())
          ? curr
          : best
      );
    const matches = fuzzySearchPosts(posts, '', bestCat, taxonomy);
    return {
      intent: 'filter',
      reply: `Matched category "${bestCat}" (${matches.length} dispatch${matches.length === 1 ? '' : 'es'}). Review and apply the state proposal below to sync Dispatches.`,
      matches,
      corrections: [],
      taxonomyUsed: taxonomy.name,
      actions: [
        {
          label:
            bestCat === 'Distillation'
              ? 'Open Distillations'
              : 'View Dispatches',
          target: bestCat === 'Distillation' ? 'distillations' : 'dispatches',
        },
      ],
    };
  }

  if (/\b(taxonomy|labels|tags|swap|frumscupper\.com)\b/.test(lower)) {
    const entitySummary = taxonomy.entities
      .map((e) => `${e.label} (${e.unit})`)
      .join(' → ');
    return {
      intent: 'taxonomy',
      reply: `Active Theta-0 Taxonomy: "${taxonomy.name}" targeting ${taxonomy.targetPlatform}. Stages: ${entitySummary}. Open the Taxonomy tab to hot-swap labels/tags between frumscupper.io AI Scale Control and Supply-Chain Resilience.`,
      matches: [],
      corrections: [],
      taxonomyUsed: taxonomy.name,
      actions: [{ label: 'Open Platform Links', target: 'platform' }],
    };
  }

  if (/\b(pinn|ssm|monte carlo|qmc|halton|copula|milp|pulp|calibrat|p50|p90|cascad|resilience|shock)\b/.test(lower)) {
    return {
      intent: 'pinn',
      reply: `Theta-0 couples a 4-state discrete Frumscupper SSM [K, Q, L, V], a hard-boundary PINN with five measurements and two interaction features (data + analytical ODE slope + concavity + NPV annuity conservation losses), exact discrete MILP bundle optimization, PSD-repaired MLE covariance calibration, and Halton QMC + Student-t (ν=4) P50/P90 cascades.`,
      matches: fuzzySearchPosts(posts, 'pinn theta-0 frumscupper', 'All', taxonomy),
      corrections: [],
      taxonomyUsed: taxonomy.name,
      actions: [{ label: 'Open Dispatches', target: 'dispatches' }],
    };
  }

  if (
    /\b(stats|count|how many|inventory|index status|categories)\b/.test(lower)
  ) {
    const counts = posts.reduce<Record<string, number>>((acc, p) => {
      acc[p.category] = (acc[p.category] || 0) + 1;
      return acc;
    }, {});
    const breakdown = Object.entries(counts)
      .map(([cat, count]) => `${count} ${cat}`)
      .join(', ');
    return {
      intent: 'stats',
      reply: `There are ${posts.length} published dispatches (${breakdown}) running under taxonomy "${taxonomy.name}".`,
      matches: [],
      corrections: [],
      taxonomyUsed: taxonomy.name,
      actions: [{ label: 'View All Dispatches', target: 'dispatches' }],
    };
  }

  if (
    /\b(host|deploy|vercel|fly\.io|render|cloudflare|domain|dns|secrets)\b/.test(
      lower
    )
  ) {
    const matches = fuzzySearchPosts(
      posts,
      'cloudflare hosting render',
      'All',
      taxonomy
    );
    return {
      intent: 'hosting',
      reply:
        'For $0/month hosting outside Vercel behind Cloudflare DNS, deploy this Express + React server on Render (Free Web Service) or Cloudflare Pages + Workers. Store ADMIN_PASSCODE, SESSION_SECRET, and optional BSKY_* secrets in .env or host secrets.',
      matches,
      corrections: [],
      taxonomyUsed: taxonomy.name,
      actions: [{ label: 'Open Deploy Guide', target: 'deploy' }],
    };
  }

  return searchResponse(q, posts, taxonomy);
}

function searchResponse(q: string, posts: BlogPost[], taxonomy: DomainTaxonomy): Theta0Response {
  const matches = fuzzySearchPosts(posts, q, 'All', taxonomy);
  const uniqueCorrections = new Map<string, FuzzyCorrection>();
  for (const m of matches) {
    for (const c of m.corrections) {
      if (!uniqueCorrections.has(c.from)) {
        uniqueCorrections.set(c.from, c);
      }
    }
  }
  const corrections = Array.from(uniqueCorrections.values());
  const corrNote =
    corrections.length > 0
      ? ` (fuzzy-matched ${corrections.map((c) => `"${c.from}" → "${c.to}"`).join(', ')})`
      : '';

  if (matches.length === 0) {
    return {
      intent: 'search',
      reply: `No dispatches matched "${q}" under taxonomy "${taxonomy.name}". Try broader terms or ask "stats".`,
      matches: [],
      corrections: [],
      taxonomyUsed: taxonomy.name,
      actions: [{ label: 'Browse All Dispatches', target: 'dispatches' }],
    };
  }

  return {
    intent: 'search',
    reply: `Found ${matches.length} matching dispatch${matches.length === 1 ? '' : 'es'}${corrNote}. Top match (${matches[0].score}%): "${matches[0].post.title}".`,
    matches,
    corrections,
    taxonomyUsed: taxonomy.name,
    actions: [{ label: 'Open Dispatches Index', target: 'dispatches' }],
  };
}

export function runTheta0Turn(
  query: string, posts: BlogPost[], taxonomy: DomainTaxonomy = TAXONOMY_PRESETS['frumscupper-ai'],
  previous?: DialogueTurn, scenario?: DialogueScenario
): DialogueTurn {
  return answerTurn(query, posts, taxonomy.name, q => runWorkbenchQuery(q, posts, taxonomy), previous, scenario);
}

export function runTheta0Query(query: string, posts: BlogPost[], taxonomy: DomainTaxonomy = TAXONOMY_PRESETS['frumscupper-ai']): Theta0Response {
  return runTheta0Turn(query, posts, taxonomy).response;
}
