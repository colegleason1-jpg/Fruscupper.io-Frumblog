import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SEED_POSTS } from '../src/data/seedPosts.ts';
import { consultExperts } from '../src/theta0/experts.ts';

// Evaluation prompts are separate from fitting exemplars. A null label requires an abstention.
const routing = 'andrew-1-choosing-the-specialist';
const capital = 'the-price-of-a-risk-point';
const tails = 'theta-0-ssm-pinn-and-tail-risk';
const receipts = 'reading-a-frum-receipt';
const edge = 'cloudflare-at-the-edge';
const development = [
  ['Who handles incoming tickets?', routing],
  ['Explain agent routing', routing],
  ['Which specialist handles a request?', routing],
  ['Which reliability investments fit our budget?', capital],
  ['Tell me about response curves', capital],
  ['How can we prioritize an intervention?', capital],
  ['Explain residual risk under shocks', tails],
  ['What does the simulated median measure?', tails],
  ['Compare queue load and P90', tails],
  ['How can we audit a signed transaction?', receipts],
  ['Explain the Merkle root', receipts],
  ['Show me a receipt for a completed run', receipts],
  ['Where does the cache live?', edge],
  ['What happens after an origin restart?', edge],
  ['Compare cold and warm delivery', edge],
  ['Explain Cloudflare DNS', null], // The edge dispatch covers delivery and recovery, not DNS configuration.
  ['Which payroll processor pays my staff?', null],
  ['What is the weather forecast for Detroit?', null],
  ['Can the ledger file my tax return?', null],
];

// Kept separate from the examples used to develop lexical normalization and tie-breaking.
const heldOut = [
  ['Does Andrew-1 choose an agent for each request?', routing],
  ['What did the GGUF evaluation count?', routing],
  ['How does a concave intervention earn its benefit?', capital],
  ['What price is assigned to a risk point?', capital],
  ['How would I reproduce a tail simulation?', tails],
  ['What does the queue load represent?', tails],
  ['What does a 25-credit redemption burn?', receipts],
  ['Where can I verify my block history?', receipts],
  ['What should survive a service restart?', edge],
  ['How would I measure cold delivery for an article?', edge],
  ['How much money did the public server earn last month?', null],
  ['Who is on call at the Ohio data center?', null],
];

function percentile(values, p) {
  const ordered = [...values].sort((a, b) => a - b);
  return Number(ordered[Math.ceil(ordered.length * p) - 1].toFixed(3));
}

function measureSplit(cases) {
  const policies = {};
  for (const policy of ['lexical', 'p90-p50']) {
    const latencies = [];
    const rows = cases.map(([query, expected]) => {
      // Warm the shared index, then time the same work for both policies.
      const result = consultExperts(SEED_POSTS, query, false, policy);
      for (let i = 0; i < 5; i++) {
        const start = performance.now();
        consultExperts(SEED_POSTS, query, false, policy);
        latencies.push(performance.now() - start);
      }
      const ranked = result.answers.map(answer => answer.post.slug);
      return { query, expected, ranked, eligible: result.consulted, passagesRead: result.verified, draws: result.draws };
    });
    const supported = rows.filter(row => row.expected !== null);
    const unsupported = rows.filter(row => row.expected === null);
    policies[policy] = {
      supported: supported.length, firstCorrect: supported.filter(row => row.ranked[0] === row.expected).length,
      inFirstFour: supported.filter(row => row.ranked.includes(row.expected)).length,
      unsupported: unsupported.length, correctAbstentions: unsupported.filter(row => !row.ranked.length).length,
      wrongFirstAnswers: rows.filter(row => row.ranked.length && row.ranked[0] !== row.expected).length,
      p50WarmMs: percentile(latencies, .50), p90WarmMs: percentile(latencies, .90), rows,
    };
  }
  return policies;
}

export function measureDialogueRanking() {
  return { fixture: 'theta-dialogue-ranking-v1', corpus: 'five seed dispatches',
    development: measureSplit(development), heldOut: measureSplit(heldOut) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(JSON.stringify(measureDialogueRanking(), null, 2));
}
