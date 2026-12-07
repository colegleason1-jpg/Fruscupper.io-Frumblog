import type { BlogPost } from '../types/blog';
import type { Theta0Response } from './engine';
import { voice } from './conversationSeed';
import { calculate, cleanUtterance, formatNumber, revisePercentage, type Calculation } from './dialogueMath';
import { consultExperts, type EvidenceAnswer } from './experts';
import { compareBudgetCut, comparePolicies, exploreFunding, pose, type DialogueScenario, type RiskMetric } from './scenarioDialogue';
import { siteAnswer, siteQuestion, type PublicSiteStatus, type SiteQuestion } from './siteStatus';

import { addGoalDetail, goalFor, goalReply, type Goal } from './goalDialogue';
import { nextPassage, startReading, type Reading } from './reading';

type Focus = { kind:'observation'; example?:'seeds'; outcomeId?:string; table:import('./observation').Observation } | Goal | Calculation | Reading | { kind: 'source'; item: EvidenceAnswer } |
  { kind: 'policy'; id: string; metric: RiskMetric; highest: boolean; detail: string } |
  { kind: 'funding'; target: number; levels?: number; detail: string } |
  { kind: 'budget' | 'pose'; detail: string } | { kind: 'pendingFunding'; levels: number } | { kind: 'overview' } |
  { kind: 'site'; question: SiteQuestion; snapshot?: PublicSiteStatus | null };

export interface Choice {
  label: string;
  response: Theta0Response;
  focus?: Focus;
}
export interface DialogueTurn extends Choice {
  alternatives: Choice[];
  name?: string;
  trace: string[];
  readSite?: boolean;
}
type ToolQuery = (q: string) => Theta0Response;

export function withSiteStatus<T extends DialogueTurn>(turn: T, status: PublicSiteStatus | null, posts: BlogPost[]): T {
  if (turn.focus?.kind !== 'site') return turn;
  const question = turn.focus.question;
  const latest = question !== 'greeting' && status?.latestDispatch;
  const sources = latest ? posts.filter(p => p.slug === latest.slug && p.title === latest.title).slice(0, 1) : [];
  return { ...turn, readSite: false, focus: { kind: 'site', question, snapshot: status },
    response: { ...turn.response, reply: siteAnswer(question, turn.name, status), sources },
    trace: status ? ['Read /api/status at ' + status.checkedAt + '. The public server reported its revision, storage and published dispatch count.'] : [] };
}

export function chooseAlternative(turn: DialogueTurn, index: number): DialogueTurn {
  const choice = turn.alternatives[index];
  if (!choice) return turn;
  const old = { label: turn.label, response: turn.response, focus: turn.focus };
  const alternatives = [old, ...turn.alternatives.filter((_, i) => i !== index)].slice(0, 3);
  return { ...choice, name: turn.name, alternatives, trace: turn.trace };
}

export function answerTurn(raw: string, posts: BlogPost[], taxonomy: string, legacy: ToolQuery, previous?: DialogueTurn, scenario?: DialogueScenario): DialogueTurn {
  function choice(label: string, intent: Theta0Response['intent'], reply: string, focus?: Focus, sources?: BlogPost[]): Choice {
    return { label, focus, response: { intent, reply, sources, matches: [], corrections: [], actions: [], taxonomyUsed: taxonomy } };
  }
  function turn(primary: Choice, alternatives: Choice[] = [], trace: string[] = []): DialogueTurn {
    return { ...primary, name: previous?.name, alternatives: alternatives.slice(0, 3), trace };
  }
  const say = (reply: string, intent: Theta0Response['intent'] = 'chat') => turn(choice('Conversation', intent, reply));
  const site = (question: SiteQuestion) => ({ ...turn(choice('Public site', question === 'greeting' ? 'chat' : 'stats',
    siteAnswer(question, previous?.name), { kind: 'site', question })), readSite: true });
  function sourceChoice(item: EvidenceAnswer): Choice {
    return choice(item.label, 'explain', item.answer, { kind: 'source', item }, [item.post]);
  }
  function calculation(c: Calculation, explain = false): DialogueTurn {
    const reply = explain ? c.expression + ' = ' + formatNumber(c.result) + '.' : 'Computed on CPU: ' + formatNumber(c.result);
    return turn(choice('Calculation', 'math', reply, c));
  }
  const utterance = cleanUtterance(raw);
  let text = utterance.toLowerCase();
  const ctx = previous?.response.taxonomyUsed === taxonomy ? previous.focus : undefined;
  if (raw.trim() === '?' || !text || /^(help|commands)$/.test(text)) {
    return turn({ label: 'Workbench', response: { ...legacy('help'), reply: voice.capabilities } });
  }
  const greeting = /^(?:hello|hi|hey|howdy|good (?:morning|afternoon|evening))\b[\s,!:.—-]*/i;
  if (greeting.test(text)) {
    text = text.replace(greeting, '').replace(/^(?:there\b[\s,!:.—-]*)?(?:theta(?:[- ]?(?:0|zero))?\b[\s,!:.—-]*)?/, '').replace(/^👋[🏻-🏿]?\s*/u, '');
    if (!text) return site('greeting');
  }
  const siteRequest = siteQuestion(text);
  if (siteRequest) return site(siteRequest);
  if (/^(?:tell me more|continue|go on|show me more|what else can you do)$/.test(text) && (!ctx || ctx.kind === 'site')) return say(voice.capabilities);
  if (ctx?.kind === 'site' && /^(?:what about the site|which revision)$/.test(text)) return site('status');
  if (ctx?.kind === 'site' && /^(?:which one|(?:show me |open )?the latest(?: one)?)$/.test(text)) return site('latest');
  const intro = /^(?:my name is|call me) ([\p{L}][\p{L}'’-]*(?: [\p{L}][\p{L}'’-]*){0,2})$/iu.exec(utterance.replace(greeting, ''));
  if (intro) return { ...say('Good to meet you, ' + intro[1] + '. What are you working on?'), name: intro[1], focus: ctx, alternatives: previous?.alternatives ?? [] };
  if (/^(?:what(?:'s| is) my name|do you remember my name)$/.test(text)) return say(previous?.name ? 'You asked me to call you ' + previous.name + '.' : 'What would you like me to call you?');
  if (/^(?:what(?:'s| is) your name|who are you|introduce yourself|are you theta[- ]?0|what(?:'s| is) theta[- ]?0|tell me about yourself)$/.test(text)) return say(voice.identity);
  if (/^(?:what (?:are you proud of|do you (?:care about|stand for))|what(?:'s| is) your purpose)$/.test(text)) return say(voice.purpose);
  if (/^(?:how are you(?: doing)?|how(?:'s| is) it going|what's up)$/.test(text)) return say('I’m here and ready to work with you. What’s on your mind?');
  if (/^(?:thanks(?: so much)?|thank you(?: very much)?|cheers|great|awesome|perfect)$/.test(text)) {
    return { ...say('You’re welcome.'), focus: ctx, alternatives: previous?.alternatives ?? [] };
  }
  if (/^(?:bye|goodbye|see you(?: later)?)$/.test(text)) return say('See you next time.');
  if (/^(?:start over|reset conversation|new topic|forget that)$/.test(text)) return { ...say('We can start fresh. What would you like to work on?'), name: undefined };
  if (/^(?:what can you do|how can you help(?: me)?|what do you do)$/.test(text)) return say(voice.capabilities);

  const ordinal = /^(?:(?:show|use|choose|try|take|tell me about)\s+)?(?:the )?(first|second|third)(?: (?:one|option|alternative))?$/.exec(text);
  if (ordinal) {
    const index = ['first', 'second', 'third'].indexOf(ordinal[1]);
    if (previous?.alternatives[index]) return chooseAlternative(previous, index);
    return say('Which option do you mean? Give me its name or a few words from it.', 'clarify');
  }
  if (/^(?:continue|go on|tell me more|show me more|keep going)$/.test(text) && ctx?.kind === 'reading') {
    const next = nextPassage(ctx, posts);
    return turn(choice('Cited passage', next.post ? 'explain' : 'clarify', next.text, next.focus, next.post ? [next.post] : []));
  }
  if (/^(?:why(?: is that)?|how do you know|where did you get that|how did you (?:get|calculate) that|explain(?: that| it)?|tell me more|(?:give|show) (?:me )?an example|for example|continue|go on)$/.test(text)) {
    if (ctx?.kind === 'goal') return turn(choice('Your request', 'chat', goalReply(ctx, true), ctx));
    if (ctx?.kind === 'math') return calculation(ctx, true);
    if (ctx?.kind === 'site') return ctx.snapshot ? say('The public status endpoint reported that snapshot at ' + ctx.snapshot.checkedAt + '. Ask for the site status to check again.') : site('status');
    if (ctx?.kind === 'policy' || ctx?.kind === 'funding' || ctx?.kind === 'budget' || ctx?.kind === 'pose') {
      return turn(choice(previous!.label, 'scenario', ctx.detail, ctx), previous!.alternatives, previous!.trace);
    }
    if (ctx?.kind === 'source') {
      const example = /example/.test(text);
      return turn(choice(ctx.item.label, 'explain', example ? ctx.item.example : ctx.item.passage, ctx, [ctx.item.post]), previous!.alternatives);
    }
    if (ctx?.kind === 'overview' && previous?.alternatives.length) {
      const item = previous.alternatives[0];
      if (item.focus?.kind === 'source') return turn(choice(item.label, 'explain', item.focus.item.example, item.focus, [item.focus.item.post]), previous.alternatives.slice(1));
    }
    return say('Which result or topic would you like me to explain?', 'clarify');
  }
  const math = calculate(text);
  if (math) return calculation(math);
  const revision = ctx?.kind === 'funding' || ctx?.kind === 'pendingFunding' ? null : revisePercentage(text, ctx?.kind === 'math' ? ctx : undefined);
  if (revision === 'missing') return say('What percentage and starting amount should I use?', 'clarify');
  if (revision) return calculation(revision);

  const cut = /\b(?:cut|reduce|lower) (?:the |my |our )?budget by (?:that (?:percentage|rate)|(-?\d+(?:\.\d+)?)\s*(?:%|percent))(?=\s|$|[,?.])/.exec(text);
  if (cut) {
    const percent = cut[1] === undefined ? (ctx?.kind === 'math' ? ctx.percentage?.rate : undefined) : Number(cut[1]);
    if (percent === undefined) return say('What percentage should I take off the current scenario budget?', 'clarify');
    if (!(percent >= 0 && percent <= 100)) return say('A budget cut must be between 0% and 100%.', 'clarify');
    const experiment = scenario && compareBudgetCut(scenario, percent);
    if (!experiment || !scenario) return say('Open the workbench so I can replay the budget change against its current settings.', 'clarify');
    const { base, revised, budget } = experiment;
    const detail = 'I solved the revised allocation, then fed its funded fractions into the same policy simulation. Both scenarios use ' +
      base.iterations.toLocaleString('en-US') + ' draws, seed ' + base.seed + ', ' + base.shockFamily + ' shocks, and the same sprite pose.';
    return turn(choice('Budget comparison', 'scenario', 'Cutting the scenario budget by ' + percent + '% takes it from ' +
      formatNumber(scenario.budget) + ' to ' + formatNumber(budget) + '. The optimized policy’s residual risk moves from ' +
      base.p50RiskPts.toFixed(2) + ' to ' + revised.p50RiskPts.toFixed(2) + ' points at P50 and from ' + base.p90RiskPts.toFixed(2) +
      ' to ' + revised.p90RiskPts.toFixed(2) + ' at P90.', { kind: 'budget', detail }), [],
      [detail, pose(scenario), 'This is a hypothetical replay of the displayed budget.']);
  }
  if (/^(?:(?:what(?:'s| is)|show(?: me)?|explain|how does) (?:the |my |its )?(?:current |sprite |telemetry )?)?(?:orientation|pose|yaw|pitch|roll)(?: (?:work|affect (?:the )?(?:model|simulation)))?$/.test(text)) {
    if (!scenario) return say('Open the workbench to read the current sprite pose.', 'clarify');
    const detail = 'Yaw changes modeled knowledge retention, pitch changes modeled queue load and simulated shock size, and roll changes queue persistence. The console advances yaw by 60° after each question.';
    return turn(choice('Sprite orientation', 'scenario', pose(scenario) + ' ' + detail, { kind: 'pose', detail }));
  }
  const levelRequest = /\b(\d+)\s+funding levels?\b/.exec(text);
  const target = /(-?\d+(?:\.\d+)?)\s*(?:%|percent)\s+of (?:the )?(?:full(?:[- ]funding)?|maximum|modeled|fitted) response\b/.exec(text);
  const targetFollowup = ctx?.kind === 'funding' || ctx?.kind === 'pendingFunding' ? /^(?:(?:what about|and|use|try|now)\s+)?(-?\d+(?:\.\d+)?)\s*(?:%|percent)$/.exec(text) : null;
  if (target || levelRequest || targetFollowup) {
    const targetPct = target ? Number(target[1]) : targetFollowup ? Number(targetFollowup[1]) : undefined;
    if (targetPct === undefined) return turn(choice('Funding target', 'clarify',
      'What percentage of the full-funding response should those levels aim to reach?', { kind: 'pendingFunding', levels: Number(levelRequest![1]) }));
    if (!scenario) return say('Open the Theta-0 workbench to use its fitted curve for this comparison.', 'clarify');
    const levels = levelRequest ? Number(levelRequest[1]) : targetFollowup && (ctx?.kind === 'funding' || ctx?.kind === 'pendingFunding') ? ctx.levels : undefined;
    const result = exploreFunding(scenario.model, targetPct, levels);
    if ('error' in result) return say(result.error!, 'clarify');
    const detail = 'Full funding predicts ' + (100 * result.full).toFixed(2) + ' response points. The target is ' + (100 * result.goal).toFixed(2) +
      ' points. I checked ' + result.levels + ' initial levels, then tested the first crossing until the bracket was at most 0.1 percentage point wide.';
    return turn(choice('Funding response', 'scenario', 'At ' + (100 * result.scale).toFixed(1) + '% funding, the fitted model predicts ' +
      (100 * result.response).toFixed(2) + ' response points, reaching your target of ' + targetPct + '% of its full-funding response.',
      { kind: 'funding', target: targetPct, levels, detail }), [], [detail, result.evaluations + ' unique local model evaluations, including ' +
        result.refinements + ' feedback-directed midpoint checks. Each uses the current ' + scenario.model.metrics.parameterCount + '-parameter fit.', pose(scenario)]);
  }

  const goal = goalFor(utterance);
  const scenarioTerms = /\b(?:p50|p90|simulated policies|simulation|residual risk)\b/.test(text);
  if (goal && !scenarioTerms) return turn(choice('Your request', 'chat', goalReply(goal, false), goal));
  if (ctx?.kind === 'goal') {
    const updated = addGoalDetail(ctx, raw);
    if (updated) return turn(choice('Your request', 'chat', goalReply(updated, true), updated));
  }

  const quantile = /\bp(50|90)\b/.exec(text);
  const policyFollowup = ctx?.kind === 'policy' && !!quantile && /^(?:(?:and|what about|how about|show|use|now)\s+)?p(?:50|90)$/.test(text);
  const policyQuestion = /\b(?:polic(?:y|ies)|strategy|strategies|allocation|option|bundle)\b/.test(text) && /\b(?:which|compare|rank|lowest|highest|best|worst|minimum|maximum|safest)\b/.test(text);
  if (policyQuestion || policyFollowup) {
    if (!scenario) return say('Open the Theta-0 workbench to compare its current policy simulations.', 'clarify');
    const metric: RiskMetric = quantile?.[1] === '50' || /\bmedian\b/.test(text) ? 'P50' : 'P90';
    if (!quantile && /\b(price|cost|cheapest|fastest|latency|speed|revenue)\b/.test(text)) return say('I can rank the scenario policies by median or tail residual risk. Which risk measure would you like to compare?', 'clarify');
    const highest = policyFollowup && ctx?.kind === 'policy' ? ctx.highest : /\b(highest|highest-risk|maximum|worst|most)\b/.test(text);
    const ranking = comparePolicies(scenario, metric, highest);
    if (!ranking.length) return say('There are no finite simulated policy results for this scenario.', 'clarify');
    const items = ranking.map(r => choice(r.label, 'scenario', r.answer, { kind: 'policy', id: r.id, metric, highest, detail: r.detail }));
    const index = policyFollowup && ctx?.kind === 'policy' ? items.findIndex(c => c.focus?.kind === 'policy' && c.focus.id === ctx.id) : 0;
    const selected = items[Math.max(0, index)];
    return turn(selected, items.filter(c => c !== selected), ['Compared ' + items.length + ' existing policy simulations by ' + metric +
      ' residual risk, then compared the ' + (highest ? 'highest' : 'lowest') + ' with the runner-up.', pose(scenario)]);
  }

  const explicit = /^(?:search|find|filter|summari[sz]e|summary|distill|stats|taxonomy|tags|labels|inventory|index status|commands)\b/.test(text);
  if (explicit) {
    const response = legacy(text.replace(/^summarise\b/, 'summarize'));
    const focus = response.intent === 'summarize' && response.sources?.length
      ? startReading(response.matches.slice(0, response.sources.length)) : undefined;
    return turn({ label: 'Workbench', response, focus });
  }
  if (/^(?:what (?:does (?:the )?(?:p50|p90) mean|is (?:the )?(?:p50|p90))|explain (?:p50|p90))$/.test(text)) {
    const q = text.includes('p90') ? 'P90' : 'P50';
    const result = consultExperts(posts, 'p50 p90', false).answers.find(a => a.post.slug === 'theta-0-ssm-pinn-and-tail-risk');
    if (result) return turn(choice(q + ' residual risk', 'explain', q === 'P90'
      ? 'P90 is the residual risk at or below which 90% of simulated outcomes fall. If P90 is 27 points, about one in ten simulated outcomes has more than 27 risk points.'
      : 'P50 is the median residual risk. Half the simulated outcomes have that many risk points or fewer.', { kind: 'source', item: result }, [result.post]));
  }
  const productIntro = /^(?:what(?:'s| is) frumscupper(?:\.io)?|what does frumscupper(?:\.io)? do|tell me about frumscupper(?:\.io)?)$/.test(text);
  const teamHelp = /^how (?:can|could) (?:you|frumscupper(?:\.io)?|theta(?:[- ]?0)?) help (?:(?:a|my|our|the) team|teams)$/.test(text);
  const business = productIntro || teamHelp || /\b(?:business(?:es)?|buisness|compan(?:y|ies)|saas|startup|software (?:team|shop|firm))\b/.test(text);
  const technicalCommand = /^(?:ssm|pinn|qmc|p50|p90|milp|pulp|halton|monte carlo|hosting|deploy|cloudflare)(?:\s+(?:ssm|pinn|qmc|p50|p90|solver|hosting|deploy|pde|calibration))*$/.test(text);
  if (technicalCommand) return turn({ label: 'Workbench', response: legacy(text) });
  const consulted = consultExperts(posts, text, business);
  const candidates = consulted.answers.map(sourceChoice);
  if (candidates.length) {
    const trace = [consulted.consulted + ' source-scoped specialists matched. Checked ' + consulted.verified + ' ranked source passages.'];
    if (consulted.draws) trace.push(consulted.draws + ' seeded resamples of the query terms. The leading source missed ' +
      Math.round(100 * consulted.medianLoss!) + '% of terms at P50 and ' + Math.round(100 * consulted.loss!) + '% at P90. This measures wording sensitivity.');
    if (consulted.general) {
      const examples = consulted.answers.slice(0, 2);
      const uses = examples.map(x => x.label.toLowerCase()).join(' or ');
      const reply = productIntro
        ? 'Frumscupper is a workbench for managing AI across scale. Its published examples show how to ' + uses + '. Which would you like to explore?'
        : (teamHelp ? 'For a team, you can ' : 'For a software team, you can ') + uses + '. ' + examples[0].example + ' Which decision is costing your team time?';
      return turn(choice('Software team use cases', 'explain', reply, { kind: 'overview' }, examples.map(x => x.post)), candidates, trace);
    }
    return turn(candidates[0], candidates.slice(1), trace);
  }
  if (/\b(?:how many|count|categories)\b.*\b(?:dispatches|posts|categories)\b/.test(text)) return turn({ label: 'Workbench', response: legacy(text) });
  if (!business && /\b(?:taxonomy|tags|labels|ssm|pinn|qmc|milp|cloudflare|deploy|dns|hosting)\b/.test(text)) {
    return turn({ label: 'Workbench', response: legacy(text) });
  }
  const open: Goal = { kind: 'goal', task: 'open', request: utterance.slice(0, 420) };
  return turn(choice('Your request', 'clarify', goalReply(open, false), open));
}
