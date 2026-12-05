import type { DialogueTurn } from '../theta0/conversation';

type Operation = 'summary' | 'explanation' | 'revision' | 'limits' | 'sources' | 'connections' | 'path' | 'apply' | 'fact';
export interface Request { operation: Operation; query: string; previousId?: string; inputs?: string; priorValues?: Record<string,number|string> }
const idPattern = /\b(?:AST|DIA|GYM|HAR|LAN|MUS|NUM|PLN|SOL|X)\d{2}\b/gi;

export function curriculumRequest(text: string, previous?: DialogueTurn): Request | undefined {
  const subject = previous?.response.sources?.[0]?.id ?? '';
  const previousId = subject.startsWith('curriculum-') ? subject.slice(11).toUpperCase() : undefined;
  const prompt = text.trim().replace(/[?!\.]+$/, '');
  const ids = prompt.match(idPattern) ?? [];
  const fact = /^(?:(?:please\s+)?(?:tell|give|show)\s+(?:me|us)\s+(?:one |a |an |another )?(?:(?:specific|interesting|verified)\s+)?fact\s+(?:about|on)|what(?:'s| is) (?:one|a) fact about)\s+(.+)$/i.exec(prompt);
  if (fact) return {operation:'fact',query:fact[1]};
  const apply=/^apply\s+([a-z]+\d{2})(?:\s+(.*))?$/i.exec(prompt);
  if (apply) return {operation:'apply',query:apply[1].toUpperCase(),inputs:apply[2]??''};
  if (previousId) {
    if (/^(?:(?:a|one|the) fact|give me a fact)$/i.test(prompt)) return {operation:'fact',query:previousId,previousId};
    const change=/^(?:now|change|update)\s+(.*=.*)$/i.exec(prompt);
    if (change && previous?.trace[1]==='apply') {
      const saved=previous.trace.find(item=>item.startsWith('inputs '));
      if(saved) return {operation:'apply',query:previousId,inputs:change[1],priorValues:JSON.parse(saved.slice(7))};
    }
    const followups: [RegExp, Operation][] = [
      [/^(?:what changed|revise(?: that)?|how does (?:it|that) change|revised judgment)$/i, 'revision'],
      [/^(?:what are (?:its|the) limits|where does (?:it|that|the analogy) break|limits)$/i, 'limits'],
      [/^(?:sources|show (?:me )?(?:the |your )?sources|cite (?:it|that))$/i, 'sources'],
      [/^(?:why are (?:those|they) (?:linked|connected)|how (?:do|are) (?:the|these) (?:concepts|branches) (?:meet|connect|connected)|show (?:the )?connections)$/i, 'connections'],
      [/^(?:explain|explain that|why)$/i, 'explanation'],
      [/^(?:summarize|summarize that|summarize it)$/i, 'summary']
    ];
    for (const [pattern, operation] of followups) if (pattern.test(prompt)) return {operation,query:previousId,previousId};
  }
  if (ids.length >= 2 && /\b(?:connect|connection|compare|link|between|path)\b/i.test(prompt))
    return {operation:'path',query:ids.slice(0,2).join(' ')};
  const prefix = /^(study|summari[sz]e|explain|revise|sources for|limits of|connections for)\s*(.*)$/i.exec(prompt);
  if (!prefix) return;
  const verb=prefix[1].toLowerCase(), arg=prefix[2].trim();
  const qualified=/^(?:the\s+)?curriculum\b[\s:–-]*/i;
  if (verb !== 'study' && !ids.length && !qualified.test(arg)) return;
  const operations: Record<string, Operation> = {study:'summary',summarize:'summary',summarise:'summary',explain:'explanation',revise:'revision','sources for':'sources','limits of':'limits','connections for':'connections'};
  return {operation:operations[verb],query:arg.replace(qualified,'')};
}

