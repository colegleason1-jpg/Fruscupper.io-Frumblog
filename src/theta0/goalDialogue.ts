import { cleanUtterance } from './dialogueMath';

type HiringTerms = { pay?: string; shift?: string; city?: string; role?: string };
interface DraftTerms { audience?: string; topic?: string; action?: string }
export type Goal = {
  kind: 'goal';
  request: string;
  task: 'hiring' | 'draft' | 'compare' | 'plan' | 'open';
  detail?: string;
  hiring?: HiringTerms;
  draft?: DraftTerms;
};

function draftTerms(text: string, prior: DraftTerms = {}): DraftTerms {
  const event=/\b(?:invitation|invite)\s+to\s+((?:an?|the|our|my)\s+.+?(?:picnic|meeting|party|rehearsal|event|workshop))\b/i.exec(text);
  const audience = /\b(?:to|for)\s+((?:(?:my|our|the|a|an)\s+)?[\p{L}][\p{L}'’ -]*?)(?=\s+(?:about|asking|inviting|to)\b|[,.!?]|$)/iu.exec(text);
  const topic = /\babout\s+(.+?)(?=\s+(?:asking|inviting)\b|[.!?]?$)/i.exec(text);
  const ask = /\b(?:want|need|would like)\s+(?:them|him|her|you|everyone|us)\s+to\s+(.+)|\b(?:asking|ask|invite|inviting)\s+(?:them|him|her|everyone)\s+to\s+(.+)/i.exec(text);
  // A follow-up can contain an infinitive describing the action. Only the opening brief supplies an audience via "to".
  const recipient = !event && !ask && !prior.audience && audience?.[1].replace(/^(?:send\s+to\s+)/i, '').trim();
  const namedReader = !prior.audience && audience && ask && (audience.index < ask.index) ? audience[1].trim() : undefined;
  return { audience: prior.audience || recipient || namedReader || undefined, topic: topic?.[1].trim() || event?.[1] || prior.topic,
    action: (ask?.[1] || ask?.[2])?.trim().replace(/[.!?]+$/, '') || prior.action };
}

const pairs = /\b(?:compare|choose between|decide between)\s+(.+?)\s+(?:and|or|versus|vs\.?)\s+(.+)|^(.+?)\s+(?:versus|vs\.?)\s+(.+)$/i;
const payPhrase = /\$\d+(?:[,.]\d+)*(?:\s*(?:[-–]|to)\s*\$?\d+(?:[,.]\d+)*)?(?:\s*(?:\/\s*(?:hours?|hr)|(?:an?|per) hour))?/i;
const shiftWord = /(?:weekends?|weekdays?|weeknights?|mornings?|afternoons?|evenings?|overnights?|nights?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?)/;
const shiftSeparator = /(?:\s+(?:(?:and|or|to)\s+)?|\s*[-–/,]\s*(?:and\s+)?)/;
const shiftPhrase = new RegExp('\\b' + shiftWord.source + '(?:' + shiftSeparator.source + shiftWord.source + ')*\\b', 'i');

function hiringTerms(text: string, previous: HiringTerms = {}): HiringTerms {
  return {
    role: /\bevent marketing\b/i.test(text) ? 'event marketing' : previous.role,
    pay: text.match(payPhrase)?.[0] ?? previous.pay,
    shift: text.match(shiftPhrase)?.[0] ?? previous.shift,
    city: text.match(/\b(?:located|based|jobs?|shifts?|team) in ([A-Z][\p{L}-]*(?: [A-Z][\p{L}-]*)?)/u)?.[1] ?? previous.city,
  };
}

export function goalFor(request: string): Goal | undefined {
  const text = request.replace(/^(?:hello|hey|hi)[,!]\s*/i, '').slice(0, 420);
  let task: Goal['task'];
  if (/\b(?:applicants?|recruit(?:ing|ment|ers?)?|hir(?:e|ing)|job (?:posting|ad))\b/i.test(text)) task = 'hiring';
  else if (/\b(?:write|draft|rewrite|compose|word)\b.*\b(?:email|letter|message|invitation|invite|announcement|post|note|reply)\b/i.test(text)) task = 'draft';
  else if (pairs.test(text)) task = 'compare';
  else if (/\b(?:help (?:me |us )?(?:plan|organize)|plan (?:a|an|my|our)|make (?:a|me a) plan|organize (?:a|an|my|our))\b/i.test(text)) task = 'plan';
  else return;
  return { kind: 'goal', task, request: text, ...(task === 'hiring' && { hiring: hiringTerms(text) }),
    ...(task === 'draft' && { draft: draftTerms(text.replace(/\bto send to\b/i, 'to')) }) };
}

export function goalReply(goal: Goal, expand: boolean): string {
  const { request, task, detail } = goal;
  const subject = request.replace(/[?.!]+$/, '');
  const context = detail ? ' You added “' + detail + '”.' : '';
  if (task === 'hiring') {
    const facts = request + ' ' + (detail ?? '');
    const hiring = goal.hiring ?? hiringTerms(facts);
    const role = hiring.role ? hiring.role + ' ' : '';
    const { pay, shift, city } = hiring;
    if (!expand) return 'To get more applicants, let candidates decide quickly whether the ' + role + 'role fits. Put the pay range, location and actual shift times in the first three lines. Where are people seeing the opening now?';
    return 'Try this opening for your ' + role + 'job post. “Join our ' + (role || '') + 'team in ' + (city ?? '[city]') + '. The shift is ' + (shift ?? '[days and hours]') + ' and pays ' + (pay ?? '[range]') + '. You’ll [main duty]. Apply at [link].”' + context + ' Share it in one new channel and give that link its own tag so you can count completed applications. ' + (pay && shift ? 'What should the hire do on their first shift?' : pay ? 'Which shift are you hiring for?' : shift ? 'What pay range should the post use?' : 'What pay range and shift should the post use?');
  }
  if (task === 'compare') {
    const match = pairs.exec(subject)!;
    const left = match[1] ?? match[3], right = match[2] ?? match[4];
    return expand
      ? 'For ' + left + ' and ' + right + ', write down one deal-breaker and one fact you can check about each option.' + context + ' Which constraint should decide the comparison?'
      : 'What matters most when choosing between ' + left + ' and ' + right + '? Give me one priority and anything that rules an option out.';
  }
  if (task === 'draft') {
    const { audience, topic, action } = goal.draft ?? draftTerms(subject);
    if (!audience && !action) {
      if (expand && topic) return 'For '+topic+', start with “Hi [name], would you join us for '+topic+'?” Who should receive the invitation?';
      return 'Who will read the message, and what would you like them to do?';
    }
    if (!audience) return 'Who should receive the message?';
    if (!action) return 'What would you like ' + audience.replace(/^my /i, 'your ').replace(/^our /i, 'your ') + ' to do' + (topic ? ' about ' + topic : '') + '?';
    const greeting = /\b(?:friend|sister|brother)\b/i.test(audience) ? 'Hey' : /\bteam\b/i.test(audience) ? 'Hi team' :
      /^[A-Z][\p{L}’'-]*(?: [A-Z][\p{L}’'-]*)?$/u.test(audience) ? 'Hi ' + audience : 'Hi';
    const contextLine = topic && !action.toLowerCase().includes(topic.toLowerCase()) ? ' I’m writing about ' + topic + '.' : '';
    return greeting + '!' + contextLine + ' Would you ' + action + '?';
  }
  if (task === 'plan' && detail) return 'For “' + subject + '”, use “' + detail + '” as the planning constraint. Work backward from that point: confirm the last handoff, identify what must be ready before it, then pick one thing you can arrange today. What part is already in place?';
  if (task === 'plan') return 'For “' + subject + '”, ' + (expand
    ? 'start by listing what has to be ready on the day. Pick the item that other people are waiting on, give it an owner and a due date, then work backward.' + context + ' What date are you working toward?'
    : 'what would a finished result look like and when do you need it? With those two details we can pick a first step.');
  return 'You asked “' + subject + '”.' + context + (expand ? ' Tell me what you have tried and where you got stuck. I can help you compare possible next steps or find a relevant dispatch.' : ' What would help most here: a plan, a comparison, a draft, or a particular fact you want to check?');
}

export function addGoalDetail(goal: Goal, input: string): Goal | undefined {
  const text = cleanUtterance(input);
  if (goal.task === 'draft' && !input.includes('?')) {
    const prior = goal.draft ?? draftTerms(goal.request);
    const next = draftTerms(text, prior);
    if (!prior.audience) {
      const person = /^(?:(?:actually[, ]+)?(?:my|our|the) [\p{L}][\p{L}'’ -]*?)(?=\s+(?:will|and|wants?)\b|[,.!]|$)/iu.exec(text);
      if (person) next.audience = person[0].replace(/^actually[, ]+/i,'');
      else if (/^[A-Z][\p{L}'’-]*(?: [A-Z][\p{L}'’-]*)?$/u.test(text)) next.audience = text;
    }
    if (next.action !== prior.action || next.audience !== prior.audience || next.topic !== prior.topic) return {...goal, draft:next};
  }
  if (input.includes('?') || /^(?:i (?:need|want|would like)|we (?:need|want))\b/i.test(text)) return;
  const answer = text.replace(/^(?:actually|instead),?\s+/i, '');
  const detailPrefix = /^(?:my |our |we |i |the (?:date|goal|deadline|budget|pay|role|recipient|audience)|by |on |in |at |about |it(?:'s| is) |\$|[0-9])/i;
  if (!detailPrefix.test(answer)) {
    if (goal.task !== 'hiring' || !shiftPhrase.test(answer)) return;
    const remainder = answer.replace(shiftPhrase, '').replace(payPhrase, '').replace(/\b(?:at|on|for|and|only|please|instead)\b/gi, '');
    if (!/^[\s,.]*$/.test(remainder)) return;
  }
  if (goal.task === 'hiring') {
    return { ...goal, detail: text.slice(0, 400), hiring: hiringTerms(answer, goal.hiring ?? hiringTerms(goal.request)) };
  }
  return { ...goal, detail: [goal.detail, text].filter(Boolean).join(' · ').slice(-400) };
}
