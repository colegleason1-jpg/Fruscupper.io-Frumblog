const number = '[+-]?(?:(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?|\\.\\d+)';
const percent = '(?:%|per\\s*cent)';
const direct = new RegExp('^(' + number + ')\\s*' + percent + '\\s*of\\s*(' + number + ')$', 'i');
const newBase = new RegExp('^(?:and|what about|how about|instead|now)\\s+(?:of\\s+)?(' + number + ')$', 'i');
const newRate = new RegExp('^(?:(?:no|actually)[, ]+)?(?:use|make it|what about|and|now)\\s+(' + number + ')\\s*' + percent + '(?:\\s+instead)?$', 'i');
const value = (token: string) => Number(token.replaceAll(',', ''));
const formatter = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 15 });
export const formatNumber = (n: number) => formatter.format(n);

export interface Calculation {
  kind: 'math';
  result: number;
  expression: string;
  percentage?: { rate: number; base: number };
}

function percentage(rate: number, base: number): Calculation | null {
  const result = (rate / 100) * base;
  return Number.isFinite(result) ? {
    kind: 'math', result, percentage: { rate, base },
    expression: formatNumber(rate) + ' / 100 × ' + formatNumber(base),
  } : null;
}

export function cleanUtterance(raw: string): string {
  return raw.trim().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').replace(/[?!.,]+$/, '').trim();
}

export function calculate(input: string): Calculation | null {
  const text = cleanUtterance(input).toLowerCase()
    .replace(/^(?:please\s+)?(?:(?:what(?:'s| is)|how much is|can you (?:calculate|compute)|could you (?:calculate|compute)|calculate|calc|compute|eval|math)\s+)/, '')
    .replace(/,?\s+please$/, '');
  const pct = direct.exec(text);
  if (pct) return percentage(value(pct[1]), value(pct[2]));
  if (text.length > 80 || !/^[\d+*/().^×÷−\s-]+$/.test(text) || !/[+*/^×÷−-]/.test(text)) return null;
  // Numbers and operators only. Consume every token; never compile user text as code.
  const tokens = text.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
    .match(/\d*\.\d+|\d+\.?\d*|\*\*|[+*/()^-]/g) ?? [];
  if (tokens.join('') !== text.replace(/\s/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')) return null;
  let i = 0;
  function atom(): number {
    const token = tokens[i++];
    if (token === '(') {
      const result = sum();
      return tokens[i++] === ')' ? result : NaN;
    }
    return token !== undefined && /^(?:\d|\.)/.test(token) ? Number(token) : NaN;
  }
  function unary(): number {
    if (tokens[i] === '-' || tokens[i] === '+') return tokens[i++] === '-' ? -unary() : unary();
    const n = atom();
    if (tokens[i] !== '^' && tokens[i] !== '**') return n;
    i++;
    return n ** unary();
  }
  function product(): number {
    let n = unary();
    while (tokens[i] === '*' || tokens[i] === '/') n = tokens[i++] === '*' ? n * unary() : n / unary();
    return n;
  }
  function sum(): number {
    let n = product();
    while (tokens[i] === '+' || tokens[i] === '-') n = tokens[i++] === '+' ? n + product() : n - product();
    return n;
  }
  const result = sum();
  return i === tokens.length && Number.isFinite(result) ? { kind: 'math', result, expression: text } : null;
}

export function revisePercentage(text: string, focus?: Calculation): Calculation | 'missing' | null {
  const base = newBase.exec(text);
  const rate = newRate.exec(text);
  if (!base && !rate) return null;
  if (!focus?.percentage) return 'missing';
  return percentage(rate ? value(rate[1]) : focus.percentage.rate, base ? value(base[1]) : focus.percentage.base) ?? 'missing';
}
