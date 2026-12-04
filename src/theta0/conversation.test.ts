import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_POSTS } from '../data/seedPosts';
import { chooseAlternative, withSiteStatus } from './conversation';
import { runTheta0Query, runTheta0Turn } from './engine';
import { calculate } from './dialogueMath';
import { consultExperts } from './experts';
import { lessons } from './conversationSeed';
import { TAXONOMY_PRESETS } from './taxonomy';
import { DEFAULT_FRUMSCUPPER_TELEMETRY, predictPINN, trainTheta0PINN } from './pinn';
import { calibrateEmpiricalTelemetry } from './calibration';
import { solveExactMILP } from './solvers';
import { runAllCascadedMonteCarloOptions } from './montecarlo';
import { compareBudgetCut, exploreFunding } from './scenarioDialogue';

const posts = SEED_POSTS;
const taxonomy = TAXONOMY_PRESETS['frumscupper-ai'];
const ask = (q: string, last?: ReturnType<typeof runTheta0Turn>) => runTheta0Turn(q, posts, taxonomy, last);
const scenarioAsk = (q: string, last?: ReturnType<typeof runTheta0Turn>) => runTheta0Turn(q, posts, taxonomy, last, scenario);
const telemetry = { ...DEFAULT_FRUMSCUPPER_TELEMETRY, orientation: { azimuthDeg: 60, pitchDeg: 20, rollDeg: 0 } };
const budget = 240000;
const responseKind = 'allocation-concave';
const calibration = calibrateEmpiricalTelemetry();
function simulate(b: number) {
  return runAllCascadedMonteCarloOptions({ taxonomy, calibration, telemetry, iterations: 1000, seed: 42016,
    solverScenario: { budget: b, summary: solveExactMILP({ taxonomy, responseKind, budget: b }) } });
}
const scenario = { budget, orientation: telemetry.orientation, model: trainTheta0PINN({ epochs: 280 }, telemetry),
  options: simulate(budget), solver: { taxonomy, responseKind, calibration, telemetry } } as const;

test('a greeting or a name never needs dispatches or a numerical scenario; sessions are separate', () => {
  for (const s of ['Hello', '  HELLO! ', 'Hi there', 'Good evening, Theta-0']) {
    const turn = runTheta0Turn(s, [], taxonomy);
    assert.equal(turn.response.intent, 'chat');
    assert.match(turn.response.reply, /Hello/);
    assert.deepEqual([turn.trace, turn.response.matches, turn.alternatives], [[], [], []]);
  }
  const named = ask('Hello, call me River');
  assert.match(ask('What’s my name?', named).response.reply, /River/);
  assert.doesNotMatch(ask('What’s my name?', ask('start over', named)).response.reply, /River/);
  assert.doesNotMatch(ask('What’s my name?').response.reply, /River/);
  assert.match(ask('what are you proud of?').response.reply, /check/);
  assert.match(ask('what is Theta-0?').response.reply, /Theta-0/);
  assert.equal(ask('Hello, what’s 15% of 1?').response.intent, 'math');
});

test('site questions use the supplied public snapshot and never substitute corpus or scenario defaults', () => {
  const snapshot = { ok: true, dispatchCount: 17, latestDispatch: { title: posts[1].title, slug: posts[1].slug },
    revision: '1234567890abcdef', storage: 'postgres', checkedAt: '2026-12-04T10:00:00.000Z' } as const;
  const hello = withSiteStatus(ask('hey there, Theta-0 👋'), snapshot, posts);
  assert.match(hello.response.reply, /Hello!.*17 published dispatches/);
  assert.equal(ask('thanks', hello).readSite, undefined);
  assert.match(ask('How do you know?', hello).response.reply, /10:00:00/);
  for (const prompt of ['Hello, give me the current state of Frumscupper.io', 'Is the site up?', 'Which version is deployed?', 'What’s the site status?']) {
    const status = withSiteStatus(ask(prompt, hello), snapshot, posts);
    assert.match(status.response.reply, /17 published dispatches.*1234567.*PostgreSQL/);
    assert.equal(status.response.sources?.[0].slug, snapshot.latestDispatch.slug);
  }
  assert.match(withSiteStatus(ask('Show me the latest one', hello), snapshot, []).response.reply, /latest dispatch/);
  const failed = withSiteStatus(ask('status'), null, posts);
  assert.match(failed.response.reply, /couldn’t verify/);
  assert.doesNotMatch(failed.response.reply, /online|published dispatches|1234567/);
  const empty = withSiteStatus(ask('site status'), { ...snapshot, dispatchCount: 0, latestDispatch: null, revision: null, storage: 'disk' }, posts);
  assert.match(empty.response.reply, /0 published dispatches.*did not report a revision.*local disk/);
  assert.notEqual(ask('What is the current state of my wallet?').focus?.kind, 'site');
  assert.equal(ask('Hi, calculate 4 * 5').response.reply, 'Computed on CPU: 20');
});

test('screenshot business question gets an actionable answer, three distinct sourced alternatives and a bound follow-up', () => {
  for (const q of ['How can frumscupper help a software buisness', 'What could Frumscupper do for our SaaS company?']) {
    const turn = ask(q);
    assert.match(turn.response.reply, /support queue.*tickets/i);
    assert.equal(turn.response.intent, 'explain');
    assert.equal(turn.alternatives.length, 3);
    assert.equal(new Set(turn.alternatives.map(a => a.response.reply)).size, 3);
    for (const a of turn.alternatives) assert.equal(a.response.sources?.length, 1);
    const selected = chooseAlternative(turn, 1);
    assert.deepEqual(ask('the second one', turn), selected);
    assert.match(ask('Give me an example', selected).response.reply, /queue fix/);
    assert.match(ask('Why?', selected).response.reply, /response curves/);
    assert.notEqual(ask('Give me an example', chooseAlternative(turn, 2)).response.reply, ask('Give me an example', selected).response.reply);
  }
  assert.equal(ask('How can a software business run a florist payroll?').response.intent, 'clarify');
  assert.equal(ask('What is the weather in Detroit?').response.intent, 'clarify');
  for (const lesson of lessons) assert.ok(posts.find(p => p.slug === lesson.slug)?.body.toLowerCase().includes(lesson.passage.toLowerCase()));
  const removed = runTheta0Turn('How can Frumscupper help a software business?', posts.filter(p => p.slug !== lessons[0].slug));
  assert.doesNotMatch(removed.response.reply, /specialist|support queue/i);
});

test('the previous percentage supplies typed operands, including small results and explicit topic changes', () => {
  const start = ask('What’s 15% of 1?');
  assert.equal(start.response.reply, 'Computed on CPU: 0.15');
  const revised = ask('And of 200?', start);
  assert.equal(revised.response.reply, 'Computed on CPU: 30');
  assert.match(ask('Why?', revised).response.reply, /15 \/ 100 × 200 = 30/);
  assert.equal(ask('No, use 10% instead', start).response.reply, 'Computed on CPU: 0.1');
  assert.equal(ask('Can you calculate 0.04% of 1?').response.reply, 'Computed on CPU: 0.0004');
  assert.equal(ask('12.5 percent of 80').response.reply, 'Computed on CPU: 10');
  assert.equal(ask('And of 200?', ask('filter Architecture', start)).response.intent, 'clarify');
  assert.equal(ask('Search dispatches about 15% of 1').response.intent, 'search');
  assert.equal(calculate('2 * (3 + 4) ^ 2')?.result, 98);
  assert.equal(calculate('2^-2')?.result, 0.25);
  for (const invalid of ['1/0', '2 +', '4(x)', '2 3+4', '3 + (4/0)', '0.1% of 2 dogs']) assert.equal(calculate(invalid), null);
  assert.ok(runTheta0Query('search kv-cache', posts).matches.length);
});

test('specialists fit new corpus entries, share seeded resamples, and verify only the displayable results', () => {
  const corpus = Array.from({ length: 137 }, (_, i) => ({
    ...posts[0], id: 'dispatch-' + i, slug: 'custom-' + i, title: 'Dispatch ' + i + ' on cooling',
    summary: i === 49 ? 'Cooling via a zircon manifold.' : 'Cooling at station ' + i + '.',
    body: i === 49 ? 'A zircon manifold connects the two cooling tanks.' : 'Cooling station ' + i + ' serves its own loop.',
  }));
  const ranked = consultExperts(corpus, 'explain zircon cooling', false);
  assert.equal(ranked.consulted, corpus.length);
  assert.equal(ranked.verified, 4);
  assert.equal(ranked.answers[0].id, 'dispatch-49');
  assert.equal(ranked.loss, 0);
  assert.ok(ranked.draws > 0);
  assert.deepEqual(consultExperts([...corpus].reverse(), 'explain zircon cooling', false).answers, ranked.answers);
  const turn = runTheta0Turn('explain zircon cooling', corpus);
  assert.match(turn.response.reply, /two cooling tanks/);
  assert.equal(ask('hello').trace.length, 0);
  assert.equal(consultExperts(corpus, 'manifold', false).answers[0]?.id, 'dispatch-49');
  assert.match(consultExperts(posts, 'Merkle root', false).answers[0].answer, /SHA-256 Merkle root/);
  const lexical = consultExperts(corpus, 'zircon cooling', false, 'lexical');
  assert.equal(lexical.draws, 0);
  assert.equal(lexical.answers[0]?.id, 'dispatch-49');
});

test('funding specialists share the current PINN fit and use its outputs to choose the next probe', () => {
  const { model } = scenario;
  const k = Math.min(.9, Math.max(.35, model.ssm.knowledgeDensityK));
  const q = Math.min(.85, Math.max(.15, model.ssm.queueLoadQ));
  const evaluate = (x: number) => predictPINN(model.weights, x, k, q, .85, .35).y;
  for (const percent of [0, 25, 75, 100]) {
    const r = exploreFunding(model, percent, 128);
    if ('error' in r) assert.fail(r.error);
    assert.equal(r.levels, 128);
    assert.ok(r.evaluations >= 128);
    assert.equal(r.response, evaluate(r.scale));
    assert.ok(r.response >= evaluate(1) * percent / 100 - 1e-12);
    // Independent exhaustive grid oracle at the displayed funding resolution.
    const reference = Array.from({ length: 1001 }, (_, i) => i / 1000).find(x => evaluate(x) >= r.goal);
    assert.ok(reference !== undefined && Math.abs(r.scale - reference) <= .00101);
    if (percent === 75) assert.ok(r.refinements > 0);
  }
  const askLevels = scenarioAsk('Compare 128 funding levels');
  assert.equal(askLevels.response.intent, 'clarify');
  const result = scenarioAsk('75%', askLevels);
  assert.match(result.trace[1], /unique local model evaluations/);
  assert.match(result.trace[0], /128 initial levels/);
  assert.match(scenarioAsk('What about 50%?', result).response.reply, /50% of its full-funding response/);
  assert.equal(scenarioAsk('Compare 100000 funding levels for 75% of the full response').response.intent, 'clarify');
});

test('scenario answers use the submitted pose and live QMC columns, including a selected runner-up', () => {
  const orientation = scenarioAsk('What is the current orientation?');
  assert.match(orientation.response.reply, /yaw 60°, pitch 20°, roll 0°/);
  assert.match(scenarioAsk('why?', orientation).response.reply, /simulated shock size/);
  const turn = scenarioAsk('Which policy has the lowest P90?');
  const sorted = [...scenario.options].sort((a, b) => a.p90RiskPts - b.p90RiskPts);
  assert.equal(turn.label, sorted[0].name);
  assert.equal(scenarioAsk('Which policy has the highest P90?').label, sorted.at(-1)!.name);
  assert.ok(turn.response.reply.includes(sorted[0].p90RiskPts.toFixed(2)));
  assert.match(turn.trace.join(' '), /yaw 60°, pitch 20°/);
  const selection = chooseAlternative(turn, 1);
  const changed = scenarioAsk('What about P50?', selection);
  assert.equal(changed.label, sorted[2].name);
  assert.ok(changed.response.reply.includes(sorted[2].p50RiskPts.toFixed(2)));
});

test('a percentage from chat drives a second solver and a common-shock Monte Carlo counterfactual', () => {
  const base = scenarioAsk('What’s 15% of 1?');
  const comparison = scenarioAsk('Cut the budget by that percentage and compare P90', base);
  const truth = simulate(204000).find(o => o.id === 'milp-exact-optimal')!;
  assert.match(comparison.response.reply, /240,000 to 204,000/);
  for (const n of [truth.p50RiskPts, truth.p90RiskPts]) assert.ok(comparison.response.reply.includes(n.toFixed(2)));
  const replay = compareBudgetCut(scenario, 15)!;
  assert.equal(replay.base.seed, replay.revised.seed);
  assert.equal(replay.base.iterations, replay.revised.iterations);
  assert.equal(replay.revised.p90RiskPts, truth.p90RiskPts);
  assert.equal(compareBudgetCut(scenario, 0)?.base, compareBudgetCut(scenario, 0)?.revised);
  assert.match(scenarioAsk('Why?', comparison).response.reply, /funded fractions/);
  assert.equal(scenarioAsk('Cut the budget by that percentage').response.intent, 'clarify');
  assert.equal(scenarioAsk('Cut the budget by 120%').response.intent, 'clarify');
});

test('follow-ups answer the user’s goal across unrelated subjects and can switch topics', () => {
  const more = ask('tell me more', ask('hello'));
  assert.match(more.response.reply, /plan.*compare.*draft/);
  assert.equal(more.readSite, undefined);
  for (const [q, expected] of [
    ['I need more applicants for my event marketing team', /event marketing job post.*pay/i],
    ['Help me plan my aquarium move', /aquarium move.*owner.*due date/i],
    ['Compare leasing a van versus buying a trailer', /leasing a van and buying a trailer.*constraint/i],
    ['Draft an invitation to the neighborhood picnic', /neighborhood picnic.*Hi \[name/i],
    ['My ceramic glaze is crawling', /ceramic glaze is crawling.*tried/i],
  ] as const) {
    const first = ask(q, more);
    const next = ask('Tell me more', first);
    assert.match(next.response.reply, expected);
    assert.doesNotMatch(next.response.reply, /server revision|postgres|funding levels|P90/i);
  }
  const hiring = ask('I need applicants for my event marketing team');
  assert.match(ask('Our shifts are weekends', hiring).response.reply, /event marketing.*Our shifts are weekends/i);
  const shift = ask('Our shifts are weekends and pay $24 per hour', hiring);
  assert.match(shift.response.reply, /shift is weekends and pays \$24 per hour/i);
  assert.doesNotMatch(shift.response.reply, /what pay range/i);
  assert.match(ask('tell me more', ask('Help me plan a picnic', hiring)).response.reply, /picnic/i);
  assert.equal(ask('What is 4 + 6?', hiring).response.reply, 'Computed on CPU: 10');
});

test('a short shift answer completes the hiring draft and a correction replaces the old shift', () => {
  const goal = ask('I need more applicants for my event marketing team');
  const pay = ask('$24 per hour', ask('Tell me more', goal));
  assert.match(pay.response.reply, /which shift/i);
  const shift = ask('Weekends.', pay);
  assert.match(shift.response.reply, /event marketing job post.*shift is weekends and pays \$24 per hour/i);
  assert.match(ask('Tell me more', shift).response.reply, /shift is weekends and pays \$24 per hour/i);

  const corrected = ask('Actually, Saturday mornings.', shift);
  assert.match(corrected.response.reply, /shift is Saturday mornings and pays \$24 per hour/i);
  const revisedPay = ask('$28 per hour', corrected);
  assert.match(revisedPay.response.reply, /shift is Saturday mornings and pays \$28 per hour/i);
  assert.match(ask('Friday and Saturday evenings', pay).response.reply, /shift is Friday and Saturday evenings and pays \$24 per hour/i);
  assert.match(ask('Weekends at $22–$24/hr.', goal).response.reply, /shift is weekends and pays \$22–\$24\/hr/i);
  assert.match(ask('What is the current state of Frumscupper.io?', shift).label, /Public site/);
  assert.doesNotMatch(ask('Weekends', ask('start over', shift)).response.reply, /event marketing job post/i);
});

test('a reader can continue a summary using only the current articles, across unfamiliar subjects', () => {
  for (const [title, introduction, procedure, contingency] of [
    ['Gallery rotation', 'Gallery rotation starts after closing.', 'Two handlers carry the framed map.', 'If the freight lift closes, use the north ramp.'],
    ['Choir rehearsal', 'Choir rehearsal begins with a count-in.', 'The alto section enters on the third beat.', 'If the accompanist is absent, use the rehearsal track.'],
  ]) {
    const post = { ...posts[0], id: title, slug: title.replace(' ', '-'), title, summary: introduction,
      body: [introduction, '## Procedure', procedure, contingency].join('\n\n') };
    const summary = runTheta0Turn('Summarize ' + title, [post]);
    const first = runTheta0Turn('Continue', [post], taxonomy, summary);
    assert.equal(first.response.reply, procedure);
    assert.deepEqual(first.response.sources?.map(p => p.id), [post.id]);
    const second = runTheta0Turn('Go on', [post], taxonomy, first);
    assert.equal(second.response.reply, contingency);
    assert.match(runTheta0Turn('Continue', [post], taxonomy, second).response.reply, /end of the cited/i);
    for (const corpus of [[], [{ ...post, body: 'A revised procedure is pending.' }]]) {
      const changed = runTheta0Turn('Continue', corpus, taxonomy, summary);
      assert.equal(changed.response.intent, 'clarify');
      assert.doesNotMatch(changed.response.reply, new RegExp(procedure));
      assert.ok(!changed.response.sources?.length);
    }
    assert.equal(runTheta0Turn('2 + 3', [post], taxonomy, first).response.reply, 'Computed on CPU: 5');
  }
});

test('the short spoken name and team-help prompts reach their existing tools', () => {
  assert.equal(ask('Hello theta').readSite, true);
  for (const prompt of ['How can you help a team', 'How can Frumscupper help a team']) {
    const reply = ask(prompt).response;
    assert.ok(reply.sources?.length);
    assert.match(reply.reply, /route work to specialists/i);
    assert.doesNotMatch(reply.reply, /For a software team/);
  }
});
