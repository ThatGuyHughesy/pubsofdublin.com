/** "Pick one for me": a random pub from a pool, shown on a small note card. */
import { getVisited } from './store';

interface IndexPub {
  s: string;
  n: string;
  r: number;
  b: string;
}

export function readIndex<T = IndexPub>(): T[] {
  const el = document.getElementById('pub-index');
  return el ? JSON.parse(el.textContent || '[]') : [];
}

/** Wire [data-pick] buttons to the note card. `pool` returns the slugs to choose from. */
export function initPick(pool: () => string[], onPick?: (slug: string) => void) {
  const card = document.querySelector<HTMLElement>('[data-pick-card]');
  if (!card) return;
  const bySlug = new Map(readIndex().map((p) => [p.s, p]));
  let last = '';
  let hideTimer = 0;

  const close = () => {
    card.classList.remove('on');
    window.setTimeout(() => (card.hidden = true), 250);
  };

  const pick = () => {
    const visited = getVisited();
    let options = pool();
    const fresh = options.filter((s) => !visited.has(s));
    if (fresh.length) options = fresh;
    if (options.length > 1) options = options.filter((s) => s !== last);
    if (!options.length) return;
    const slug = options[Math.floor(Math.random() * options.length)];
    last = slug;
    const p = bySlug.get(slug)!;
    onPick?.(slug);
    window.dispatchEvent(new CustomEvent('pod:pick', { detail: slug }));
    card.querySelector('[data-pick-rank]')!.textContent = `No. ${p.r}`;
    card.querySelector('[data-pick-name]')!.textContent = p.n;
    card.querySelector('[data-pick-blurb]')!.textContent = p.b;
    card.querySelector<HTMLAnchorElement>('[data-pick-open]')!.href = `/pubs/${p.s}/`;
    card.hidden = false;
    requestAnimationFrame(() => card.classList.add('on'));
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(close, 14000);
  };

  document.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', pick));
  card.querySelector('[data-pick-again]')?.addEventListener('click', pick);
  card.querySelector('[data-pick-close]')?.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !card.hidden) close();
  });
}
