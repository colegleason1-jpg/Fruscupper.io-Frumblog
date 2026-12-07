export interface PublicSiteStatus {
  ok: true;
  revision: string | null;
  storage: 'postgres' | 'disk';
  dispatchCount: number;
  latestDispatch: { title: string; slug: string } | null;
  checkedAt: string;
}

export type SiteQuestion = 'greeting' | 'status' | 'latest';

export function siteQuestion(text: string): Exclude<SiteQuestion, 'greeting'> | undefined {
  const request = text.replace(/^(?:please )?(?:(?:can|could) you )?/, '')
    .replace(/^(?:show me |give me |tell me (?:about )?|check |show |report |what(?:'s| is) )/, '')
    .replace(/ (?:right )?now$/, '');
  const normalized = request.replace(/\b(?:frumscupper(?:\.io)?|(?:the |this )?(?:public )?(?:site|platform|server|api))\b/g, 'site');
  if (/^(?:the )?(?:(?:current|live|deployment|site) )?(?:state|status|health|version|revision)(?: (?:of|on|for) site)?$/.test(normalized) ||
      /^site(?:'s)? (?:current )?(?:state|status|health|version|revision)$/.test(normalized) ||
      /^(?:is site (?:up|online|healthy|live|running)|(?:which|what) (?:revision|version|build) is (?:live|running|deployed)(?: on site)?|(?:running|live) on site)$/.test(normalized)) return 'status';
  if (/^(?:the )?(?:most recent|latest|newest) (?:dispatch|post|article)(?: on frumscupper(?:\.io)?)?$/.test(request)) return 'latest';
}

export async function readPublicSiteStatus(): Promise<PublicSiteStatus | null> {
  try {
    const response = await fetch('/api/status', { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
    if (!response.ok) return null;
    const data = await response.json();
    if (data?.ok !== true || !['postgres', 'disk'].includes(data.storage) ||
        !(data.revision === null || (typeof data.revision === 'string' && /^[a-f0-9]{7,64}$/i.test(data.revision))) ||
        !Number.isSafeInteger(data.dispatchCount) || data.dispatchCount < 0 ||
        typeof data.checkedAt !== 'string' || !Number.isFinite(Date.parse(data.checkedAt))) return null;
    if (data.dispatchCount === 0 ? data.latestDispatch !== null :
        !(typeof data.latestDispatch?.title === 'string' && typeof data.latestDispatch?.slug === 'string')) return null;
    return data;
  } catch {
    return null;
  }
}

export function siteAnswer(question: SiteQuestion, name?: string, status?: PublicSiteStatus | null): string {
  const hello = question === 'greeting' ? (name ? 'Hello, ' + name + '!' : 'Hello!') + ' I’m Theta-0. ' : '';
  if (status === undefined) return hello + (question === 'greeting' ? 'What are you working on?' : 'I’ll check the public site.');
  if (status === null) return hello + 'I couldn’t verify Frumscupper.io just now. I can still work with the dispatches loaded here or compare simulated policies.';
  const count = status.dispatchCount.toLocaleString('en-US') + ' published dispatch' + (status.dispatchCount === 1 ? '' : 'es');
  const summary = 'Frumscupper.io is online with ' + count + '.';
  if (question === 'greeting') return hello + summary + ' What are you working on?';
  const latest = status.latestDispatch ? 'The latest dispatch is “' + status.latestDispatch.title + '”.' : 'There are no published dispatches yet.';
  if (question === 'latest') return latest;
  const version = status.revision ? 'Server revision ' + status.revision.slice(0, 7) + '.' : 'The server did not report a revision.';
  return summary + ' ' + version + ' Storage is ' + (status.storage === 'postgres' ? 'PostgreSQL' : 'local disk') + '. ' + latest;
}
