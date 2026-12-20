/**
 * Filter, search and sort state for the list and the map, kept in the URL query string.
 * Rows marked [data-row] are hidden or reordered; pages listen for the `pod:filter` event.
 */
import { getVisited } from './store';
import { readIndex } from './pick';

export interface ClientPub {
  s: string;
  n: string;
  r: number;
  a: string;
  t: string[];
  e: number | null;
  la: number;
  ln: number;
  b: string;
  i: [string, string];
}

export interface FilterState {
  areas: Set<string>;
  tags: Set<string>;
  q: string;
  sort: 'rank' | 'az';
  unvisited: boolean;
}

export { readIndex };

export function readState(): FilterState {
  const u = new URLSearchParams(location.search);
  const list = (k: string) => new Set((u.get(k) || '').split(',').filter(Boolean));
  return {
    areas: list('area'),
    tags: list('tag'),
    q: u.get('q') || '',
    sort: u.get('sort') === 'az' ? 'az' : 'rank',
    unvisited: u.get('visited') === 'no',
  };
}

function writeState(s: FilterState) {
  const u = new URLSearchParams();
  if (s.areas.size) u.set('area', [...s.areas].join(','));
  if (s.tags.size) u.set('tag', [...s.tags].join(','));
  if (s.q) u.set('q', s.q);
  if (s.sort !== 'rank') u.set('sort', s.sort);
  if (s.unvisited) u.set('visited', 'no');
  const qs = u.toString();
  history.replaceState(history.state, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
}

export const isFiltered = (s: FilterState) => s.areas.size > 0 || s.tags.size > 0 || !!s.q || s.unvisited;

export function matches(pubs: ClientPub[], s: FilterState): Set<string> {
  const visited = s.unvisited ? getVisited() : null;
  const q = s.q.trim().toLowerCase();
  return new Set(
    pubs
      .filter((p) => (s.areas.size ? s.areas.has(p.a) : true))
      .filter((p) => [...s.tags].every((t) => p.t.includes(t)))
      .filter((p) => (q ? p.n.toLowerCase().includes(q) : true))
      .filter((p) => (visited ? !visited.has(p.s) : true))
      .map((p) => p.s),
  );
}

export function sorted(pubs: ClientPub[], sort: FilterState['sort']): ClientPub[] {
  const list = [...pubs];
  if (sort === 'az') list.sort((a, b) => a.n.replace(/^the /i, '').localeCompare(b.n.replace(/^the /i, '')));
  else list.sort((a, b) => a.r - b.r);
  return list;
}

/** Wire up the filter bar. Returns the slugs currently showing, in order. */
export function initFilters() {
  const bar = document.querySelector<HTMLElement>('[data-filterbar]');
  const pubs = readIndex<ClientPub>();
  const state = readState();
  let current = new Set(pubs.map((p) => p.s));
  let order = sorted(pubs, state.sort).map((p) => p.s);
  const showing = () => order.filter((s) => current.has(s));
  if (!bar) return { showing };

  const list = document.querySelector<HTMLElement>('[data-list-body]');
  const empty = document.querySelector<HTMLElement>('[data-empty]');
  const count = bar.querySelector<HTMLElement>('[data-count]')!;
  const clear = bar.querySelector<HTMLElement>('[data-clear]')!;
  const q = bar.querySelector<HTMLInputElement>('[data-q]')!;
  let currentSort: FilterState['sort'] = 'rank';

  function paintControls() {
    bar!.querySelectorAll<HTMLButtonElement>('[data-area-chip]').forEach((b) => b.setAttribute('aria-pressed', String(state.areas.has(b.dataset.areaChip!))));
    bar!.querySelectorAll<HTMLButtonElement>('[data-tag-chip]').forEach((b) => b.setAttribute('aria-pressed', String(state.tags.has(b.dataset.tagChip!))));
    bar!.querySelector('[data-unvisited]')?.setAttribute('aria-pressed', String(state.unvisited));
    bar!.querySelectorAll<HTMLButtonElement>('[data-sort]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sort === state.sort)));
    if (q.value !== state.q) q.value = state.q;
  }

  function apply() {
    const filtered = isFiltered(state);
    current = matches(pubs, state);
    count.textContent = filtered ? `${current.size} of ${pubs.length}` : `all ${pubs.length}`;
    clear.hidden = !filtered;
    document.querySelectorAll<HTMLElement>('[data-row]').forEach((el) => (el.hidden = !current.has(el.dataset.pub!)));
    if (empty) empty.hidden = current.size > 0;
    if (state.sort !== currentSort) {
      order = sorted(pubs, state.sort).map((p) => p.s);
      if (list) {
        const items = new Map([...list.children].map((el) => [(el as HTMLElement).dataset.pub, el]));
        for (const s of order) {
          const el = items.get(s);
          if (el) list.appendChild(el);
        }
      }
      currentSort = state.sort;
    }
    paintControls();
    writeState(state);
    window.dispatchEvent(new CustomEvent('pod:filter', { detail: { match: filtered ? current : null } }));
  }

  const toggle = (set: Set<string>, v: string) => (set.has(v) ? set.delete(v) : set.add(v));
  const clearAll = () => {
    state.areas.clear();
    state.tags.clear();
    state.q = '';
    state.unvisited = false;
  };

  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const area = t.closest<HTMLElement>('[data-area-chip]');
    const tag = t.closest<HTMLElement>('[data-tag-chip]');
    const sort = t.closest<HTMLElement>('[data-sort]');
    if (area) toggle(state.areas, area.dataset.areaChip!);
    else if (tag) toggle(state.tags, tag.dataset.tagChip!);
    else if (t.closest('[data-unvisited]')) state.unvisited = !state.unvisited;
    else if (sort) state.sort = sort.dataset.sort as FilterState['sort'];
    else if (t.closest('[data-clear]')) clearAll();
    else return;
    apply();
  });

  let qTimer = 0;
  q.addEventListener('input', () => {
    window.clearTimeout(qTimer);
    qTimer = window.setTimeout(() => {
      state.q = q.value;
      apply();
    }, 140);
  });
  window.addEventListener('pod:visited', () => {
    if (state.unvisited) apply();
  });

  apply();
  return { showing };
}
