/** Browser-side state: visited pubs and night mode, both in localStorage. */

const VISITED = 'pod:visited';
const NIGHT = 'pod:night';

export function getVisited(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(VISITED) || '[]'));
  } catch {
    return new Set();
  }
}

export function toggleVisited(slug: string) {
  const v = getVisited();
  if (v.has(slug)) v.delete(slug);
  else v.add(slug);
  try {
    localStorage.setItem(VISITED, JSON.stringify([...v]));
  } catch {}
  paintVisited();
  window.dispatchEvent(new CustomEvent('pod:visited'));
  return v.has(slug);
}

/** Reflect visited state onto anything marked with data attributes. */
export function paintVisited() {
  const v = getVisited();
  document.querySelectorAll('[data-visited-count]').forEach((el) => (el.textContent = String(v.size)));
  document.querySelectorAll<HTMLElement>('[data-pub]').forEach((el) => el.classList.toggle('is-visited', v.has(el.dataset.pub!)));
  document.querySelectorAll<HTMLButtonElement>('[data-visit-toggle]').forEach((b) => {
    const on = v.has(b.dataset.visitToggle!);
    b.setAttribute('aria-pressed', String(on));
    const label = b.querySelector('[data-visit-label]');
    if (label) label.textContent = on ? 'Been here' : 'Been here?';
  });
}

export const isNight = () => document.documentElement.classList.contains('night');

export function setNight(on: boolean) {
  document.documentElement.classList.toggle('night', on);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on ? '#1a1d30' : '#f3ede1');
  try {
    localStorage.setItem(NIGHT, on ? '1' : '0');
  } catch {}
  document.querySelectorAll('[data-night-toggle]').forEach((b) => b.setAttribute('aria-pressed', String(on)));
  window.dispatchEvent(new CustomEvent('pod:night', { detail: on }));
}

export function initChrome() {
  paintVisited();
  document.querySelectorAll('[data-night-toggle]').forEach((b) => {
    b.setAttribute('aria-pressed', String(isNight()));
    b.addEventListener('click', () => setNight(!isNight()));
  });
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-visit-toggle]');
    if (b) {
      e.preventDefault();
      toggleVisited(b.dataset.visitToggle!);
    }
  });
  window.addEventListener('storage', (e) => {
    if (e.key === VISITED) paintVisited();
  });
}
