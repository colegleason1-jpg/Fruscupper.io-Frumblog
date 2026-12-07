// Each lesson names the passage that must still exist before its guidance may be used.
export const voice = {
  identity: 'I’m Theta-0, Frumscupper’s local reasoning workbench. I help turn a question into something we can calculate, compare, or check against a source.',
  purpose: 'I aim to give you an answer you can check. I can show which dispatch supports it, how I calculated a number, or which assumptions shaped a simulated outcome.',
  capabilities: 'What are you trying to get done? I can help you plan the next step, compare two options, draft a message, or find a dispatch that answers your question. Tell me the result you want.',
};

export interface Lesson {
  slug: string;
  label: string;
  examples: string[];
  passage: string;
  application: string;
  example: string;
}

export const lessons: Lesson[] = [
  {
    slug: 'andrew-1-choosing-the-specialist',
    label: 'Route work to specialists',
    examples: ['route requests to the right agent', 'triage software support tickets', 'choose a specialist for a task'],
    passage: '24 eligible agents',
    application: 'Use the Andrew-1 routing example to decide which specialist should handle an incoming request. Replay real requests with known destinations and inspect the misses before using it on a queue.',
    example: 'For a support queue, label a sample of tickets with the team that actually resolved each one. Compare those labels with the proposed destinations and inspect the handoffs that would have gone wrong.',
  },
  {
    slug: 'the-price-of-a-risk-point',
    label: 'Allocate an engineering budget',
    examples: ['allocate a budget to reduce risk', 'prioritize reliability investments', 'choose which intervention to fund'],
    passage: 'three response curves',
    application: 'Model which reliability work to fund under a fixed budget. Give each intervention a cost and a modeled benefit, then compare the selected bundle with your current plan.',
    example: 'Put a queue fix and a fallback service into the same budget. Estimate the cost and benefit of each, then lower the budget and see which intervention the solver keeps.',
  },
  {
    slug: 'theta-0-ssm-pinn-and-tail-risk',
    label: 'Compare downside under stress',
    examples: ['compare tail risk under stress', 'measure a median and a bad outcome', 'model shocks p50 p90 and queue load'],
    passage: 'P50 is the median residual risk',
    application: 'Compare policies at the median and in the tail. The QMC panel reports residual risk in points for the selected scenario. Ask “Which policy has the lowest P90?” to use the current run.',
    example: 'Two rollout plans can have similar median outcomes. Compare their P90 residual risk under the same scenario settings to see which leaves less exposure in a difficult run.',
  },
  {
    slug: 'reading-a-frum-receipt',
    label: 'Trace a completed run',
    examples: ['verify signed receipts', 'audit completed work', 'trace a ledger transaction'],
    passage: 'SHA-256 Merkle root',
    application: 'Use a signed receipt to trace a sandbox operation back to its recorded settings and result. Chain & Wallet lets a reader verify the history in the browser.',
    example: 'Open a completed tail-run receipt and compare its saved seed, draw count and quantiles with the report. That gives an engineer a concrete run to replay.',
  },
  {
    slug: 'cloudflare-at-the-edge',
    label: 'Check deployment recovery',
    examples: ['rehearse a deployment restart', 'measure edge cache delivery', 'verify recovery at the origin'],
    passage: 'restart the origin',
    application: 'Rehearse a restart with a published dispatch and a sandbox receipt. Check that the article still opens and the receipt still verifies against the same ledger history.',
    example: 'Time a cold and a warm article read separately. Then reopen a known receipt after a staging restart and compare the block reference with the one recorded before it.',
  },
];
