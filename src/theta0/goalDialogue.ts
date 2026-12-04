export type Goal = { kind: 'goal'; request: string; task: 'hiring' | 'draft' | 'compare' | 'plan' | 'open'; detail?: string };

const pairs = /\b(?:compare|choose between|decide between)\s+(.+?)\s+(?:and|or|versus|vs\.?)\s+(.+)|^(.+?)\s+(?:versus|vs\.?)\s+(.+)$/i;

export function goalFor(request: string): Goal | undefined {
  const text = request.replace(/^(?:hello|hey|hi)[,!]\s*/i, '').slice(0, 420);
  let task: Goal['task'];
  if (/\b(?:applicants?|recruit(?:ing|ment|ers?)?|hir(?:e|ing)|job (?:posting|ad))\b/i.test(text)) task = 'hiring';
  else if (/\b(?:write|draft|rewrite|compose|word)\b.*\b(?:email|letter|message|invitation|invite|announcement|post|note|reply)\b/i.test(text)) task = 'draft';
  else if (pairs.test(text)) task = 'compare';
  else if (/\b(?:help (?:me |us )?(?:plan|organize)|plan (?:a|an|my|our)|make (?:a|me a) plan|organize (?:a|an|my|our))\b/i.test(text)) task = 'plan';
  else return;
  return { kind: 'goal', task, request: text };
}

export function goalReply(goal: Goal, expand: boolean): string {
  const { request, task, detail } = goal;
  const subject = request.replace(/[?.!]+$/, '');
  const context = detail ? ' You added “' + detail + '”.' : '';
  if (task === 'hiring') {
    const facts = request + ' ' + (detail ?? '');
    const role = /event marketing/i.test(facts) ? 'event marketing ' : '';
    const pay = facts.match(/\$[\d,.]+(?:\s*(?:[-–]|to)\s*\$?[\d,.]+)?(?:\s*(?:\/\s*(?:hr|hour)|(?:an?|per) hour))?/i)?.[0];
    const shift = facts.match(/\b(?:weekends?|weeknights?|weekdays?|evenings?|mornings?|overnights?|(?:Mon|Tues?|Wednes|Thurs?|Fri|Satur|Sun)days?)\b/i)?.[0];
    const city = facts.match(/\b(?:located|based|jobs?|shifts?|team) in ([A-Z][\p{L}-]*(?: [A-Z][\p{L}-]*)?)/u)?.[1];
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
    if (!expand) return 'For “' + subject + '”, who will read it, and what do you want them to do after reading it?';
    return 'Draft for “' + subject + '”. “Hi [name], I’m writing about [subject]. Could you [requested action] by [date]? Thank you, [sender].”' + context + ' Give me the recipient and the specific ask so we can replace the brackets.';
  }
  if (task === 'plan' && detail) return 'For “' + subject + '”, use “' + detail + '” as the planning constraint. Work backward from that point: confirm the last handoff, identify what must be ready before it, then pick one thing you can arrange today. What part is already in place?';
  if (task === 'plan') return 'For “' + subject + '”, ' + (expand
    ? 'start by listing what has to be ready on the day. Pick the item that other people are waiting on, give it an owner and a due date, then work backward.' + context + ' What date are you working toward?'
    : 'what would a finished result look like and when do you need it? With those two details we can pick a first step.');
  return 'You asked “' + subject + '”.' + context + (expand ? ' Tell me what you have tried and where you got stuck. I can help you compare possible next steps or find a relevant dispatch.' : ' What would help most here: a plan, a comparison, a draft, or a particular fact you want to check?');
}

export function addsDetail(input: string): boolean {
  return /^(?:my |our |we |i |the (?:date|goal|deadline|budget|pay|role|recipient|audience)|by |on |in |at |about |it(?:'s| is) |\$|[0-9])/i.test(input) && !/[?]/.test(input) && !/^(?:i (?:need|want|would like)|we (?:need|want))\b/i.test(input);
}
