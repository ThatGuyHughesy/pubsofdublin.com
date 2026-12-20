/** The list page's heading, written out for whatever the filters are showing. */
import type { FilterState } from './filters';

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty'];

export function inWords(n: number) {
  if (n < 20) return ONES[n];
  const t = TENS[Math.floor(n / 10)];
  return n % 10 ? `${t}-${ONES[n % 10].toLowerCase()}` : t;
}

const WHERE: Record<string, string> = {
  'old-city': 'in the Old City',
  grafton: 'in the Grafton Quarter',
  southside: 'on the Southside',
  northside: 'on the Northside',
  'coast-hills': 'on the coast or in the hills',
};

const WITH: Record<string, string> = {
  'live-music': 'live music',
  'trad-session': 'a trad session',
  snug: 'a snug',
  'beer-garden': 'a beer garden',
  'victorian-interior': 'a Victorian interior',
  food: 'food',
  sports: 'sport on',
  'late-bar': 'a late bar',
};

const and = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** `count` is null when nothing is filtered. */
export function listTitle(s: FilterState, count: number | null) {
  if (count === null) return 'All fifty, in order.';
  if (count === 0) return 'None, sadly.';
  const parts: string[] = [];
  if (s.areas.size === 1) parts.push(WHERE[[...s.areas][0]] ?? '');
  else if (s.areas.size > 1) parts.push(`in ${inWords(s.areas.size).toLowerCase()} parts of town`);
  if (s.tags.size) parts.push(`with ${and([...s.tags].map((t) => WITH[t] ?? t))}`);
  if (s.q.trim()) parts.push(`called “${s.q.trim()}”`);
  if (s.unvisited) parts.push('you haven’t been to');
  return `${inWords(count)} ${parts.filter(Boolean).join(' ')}.`;
}
