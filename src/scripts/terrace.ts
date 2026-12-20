/** Behaviour for the street: drag, keys, scrubber, saved position and the pick spotlight. */

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let scroller: HTMLElement;
let street: HTMLElement;
let terrace: HTMLElement;
let spot: HTMLElement;
let spotSlug: string | null = null;
let spotTimer = 0;
const lotBy = new Map<string, HTMLElement>();

const lots = () => [...street.querySelectorAll<HTMLElement>('[data-lot]')];

function centerIndex() {
  const mid = scroller.scrollLeft + scroller.clientWidth / 2;
  let best = 0;
  let bestD = Infinity;
  lots().forEach((l, i) => {
    const d = Math.abs(l.offsetLeft + l.offsetWidth / 2 - mid);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

function scrollToLot(lot: HTMLElement, smooth = true) {
  const left = lot.offsetLeft + lot.offsetWidth / 2 - scroller.clientWidth / 2;
  scroller.scrollTo({ left, behavior: smooth && !reduced() ? 'smooth' : 'auto' });
}

function placeSpot() {
  if (!spotSlug) return;
  const lot = lotBy.get(spotSlug);
  if (!lot) return;
  const t = terrace.getBoundingClientRect();
  const b = lot.getBoundingClientRect();
  spot.style.left = `${b.left - t.left + b.width / 2}px`;
}

function clearSpot() {
  if (!spotSlug) return;
  lotBy.get(spotSlug)?.classList.remove('is-spot');
  spot.classList.remove('on');
  spotSlug = null;
}

/** Bring a pub to the middle of the street, optionally with a spotlight. */
export function gotoPub(slug: string, opts: { spot?: boolean; focus?: boolean } = {}) {
  const lot = lotBy.get(slug);
  if (!lot) return;
  clearSpot();
  scrollToLot(lot);
  if (opts.spot) {
    spotSlug = slug;
    lot.classList.add('is-spot');
    spot.classList.add('on');
    placeSpot();
    window.clearTimeout(spotTimer);
    spotTimer = window.setTimeout(clearSpot, 5000);
  }
  if (opts.focus) lot.querySelector<HTMLElement>('[data-building]')?.focus({ preventScroll: true });
}

let raf = 0;
let win: HTMLElement | null;
let scrubber: HTMLElement | null;
let prevBtn: HTMLButtonElement | null;
let nextBtn: HTMLButtonElement | null;

function span() {
  const all = lots();
  const L0 = all[0].offsetLeft;
  const last = all[all.length - 1];
  return { L0, L1: last.offsetLeft + last.offsetWidth, all };
}

function update() {
  raf = 0;
  const x = scroller.scrollLeft;
  const max = scroller.scrollWidth - scroller.clientWidth;
  const { L0, L1, all } = span();
  const len = L1 - L0;
  if (win) {
    const left = Math.max(0, (x - L0) / len);
    const right = Math.min(1, (x + scroller.clientWidth - L0) / len);
    win.style.left = `${left * 100}%`;
    win.style.width = `${Math.max(0.02, right - left) * 100}%`;
  }
  const inView = all.filter((l) => {
    const c = l.offsetLeft + l.offsetWidth * 0.5;
    return c > x && c < x + scroller.clientWidth;
  });
  if (scrubber && inView.length) {
    const a = inView[0].dataset.rank;
    const b = inView[inView.length - 1].dataset.rank;
    scrubber.setAttribute('aria-valuenow', a!);
    scrubber.setAttribute('aria-valuetext', `Pubs ${a} to ${b}`);
  }
  if (prevBtn) prevBtn.disabled = x <= 4;
  if (nextBtn) nextBtn.disabled = x >= max - 4;
  placeSpot();
}

const schedule = () => {
  if (!raf) raf = requestAnimationFrame(update);
};

export function initTerrace() {
  terrace = document.querySelector<HTMLElement>('[data-terrace]')!;
  if (!terrace) return;
  scroller = terrace.querySelector<HTMLElement>('[data-scroller]')!;
  street = terrace.querySelector<HTMLElement>('[data-street]')!;
  spot = terrace.querySelector<HTMLElement>('[data-spot]')!;
  scrubber = document.querySelector<HTMLElement>('[data-scrubber]');
  win = document.querySelector<HTMLElement>('[data-window]');
  prevBtn = terrace.querySelector<HTMLButtonElement>('[data-step="-1"]');
  nextBtn = terrace.querySelector<HTMLButtonElement>('[data-step="1"]');
  lots().forEach((l) => lotBy.set(l.dataset.pub!, l));

  scroller.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);

  // come back to the same place after visiting a pub
  try {
    const saved = sessionStorage.getItem('pod:street-x');
    if (saved) scroller.scrollLeft = +saved;
  } catch {}
  window.addEventListener('pagehide', () => {
    try {
      sessionStorage.setItem('pod:street-x', String(scroller.scrollLeft));
    } catch {}
  });

  terrace.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) =>
    b.addEventListener('click', () => {
      scroller.scrollBy({ left: +b.dataset.step! * scroller.clientWidth * 0.75, behavior: reduced() ? 'auto' : 'smooth' });
    }),
  );

  // arrow keys move building to building
  scroller.addEventListener('keydown', (e) => {
    const all = lots();
    let i = centerIndex();
    if (e.key === 'ArrowRight') i = Math.min(all.length - 1, i + 1);
    else if (e.key === 'ArrowLeft') i = Math.max(0, i - 1);
    else if (e.key === 'Home') i = 0;
    else if (e.key === 'End') i = all.length - 1;
    else return;
    e.preventDefault();
    scrollToLot(all[i]);
    if (document.activeElement !== scroller) all[i].querySelector<HTMLElement>('[data-building]')?.focus({ preventScroll: true });
  });

  // drag to pan with a mouse (touch and trackpads scroll natively)
  let drag: { x: number; left: number; moved: boolean } | null = null;
  scroller.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag = { x: e.clientX, left: scroller.scrollLeft, moved: false };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 5) {
      drag.moved = true;
      scroller.classList.add('dragging');
      clearSpot();
    }
    if (drag.moved) scroller.scrollLeft = drag.left - dx;
  });
  window.addEventListener('pointerup', () => {
    if (!drag) return;
    if (drag.moved) {
      const block = (ev: Event) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      scroller.addEventListener('click', block, { capture: true, once: true });
      setTimeout(() => scroller.removeEventListener('click', block, { capture: true }), 50);
    }
    scroller.classList.remove('dragging');
    drag = null;
  });
  street.querySelectorAll('a').forEach((a) => a.addEventListener('dragstart', (e) => e.preventDefault()));

  // scrubber: click or drag to jump
  if (scrubber) {
    const jump = (clientX: number) => {
      const rect = scrubber!.getBoundingClientRect();
      const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const { L0, L1 } = span();
      scroller.scrollLeft = L0 + frac * (L1 - L0) - scroller.clientWidth / 2;
    };
    scrubber.addEventListener('pointerdown', (e) => {
      scrubber!.setPointerCapture(e.pointerId);
      scroller.style.scrollSnapType = 'none';
      jump(e.clientX);
    });
    scrubber.addEventListener('pointermove', (e) => {
      if (scrubber!.hasPointerCapture(e.pointerId)) jump(e.clientX);
    });
    scrubber.addEventListener('pointerup', () => (scroller.style.scrollSnapType = ''));
    scrubber.addEventListener('keydown', (e) => {
      const all = lots();
      let i = centerIndex();
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') i = Math.min(all.length - 1, i + 1);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') i = Math.max(0, i - 1);
      else if (e.key === 'PageUp') i = Math.min(all.length - 1, i + 5);
      else if (e.key === 'PageDown') i = Math.max(0, i - 5);
      else if (e.key === 'Home') i = 0;
      else if (e.key === 'End') i = all.length - 1;
      else return;
      e.preventDefault();
      scrollToLot(all[i]);
    });
  }

  update();
}
