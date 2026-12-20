/**
 * Signature details for particular pubs, keyed by `facade.custom` in pubs.ts, painted in the
 * same ink and wash as everything else. Each drawer runs after the generic façade is built.
 */
import type { Ctx } from './draw';
import { awning, foliage, letters } from './draw';
import { darken, lighten } from './color';
import { ICON_PATHS } from './icons';
import { CORNICE, FASCIA_H, PIER, PIL, SERIF, STOREY, panes, r, windowHeights } from './kit';
import { INK, R, bevel, filtered, brickPatches, cast, fill, glassFill, ink, path, recess, shadow, spill, tone, wash } from './paint';

const IRON = '#1d1b19';

/** Paint beneath the shopfront and windows: just after the wall wash. */
function under(c: Ctx, svg: string) {
  c.L.wash.splice(c.underAt, 0, filtered(c, 'wb', svg));
  c.underAt++;
}

/** Where the window in bay j of storey s (0 = first floor) was drawn. */
function windowBox(c: Ctx, s: number, j: number) {
  const wh = windowHeights(c.f.storeys)[s];
  const ww = Math.min(30, c.bayW * 0.55);
  const y = c.yG - (s + 1) * STOREY + (STOREY - wh) * 0.45;
  return { x: PIER + c.bayW * (j + 0.5) - ww / 2, y, w: ww, h: wh };
}

function lantern(c: Ctx, x: number, y: number) {
  const d = `M${r(x - 6.5)} ${r(y + 5)}L${r(x)} ${r(y)}L${r(x + 6.5)} ${r(y + 5)}Z` + R(x - 5, y + 5, 10, 15) + R(x - 2.5, y + 20, 5, 2.5);
  cast(c, d, 5, 0.3);
  wash(c, fill(c, d, IRON), { front: true, soft: true });
  const glass = R(x - 3.4, y + 6.6, 6.8, 11.6);
  if (c.mode === 'night') {
    c.L.lamp.push(path(glass, '#ffe3a0') + `<circle cx="${r(x)}" cy="${r(y + 12)}" r="2.6" fill="#fff6dc"/>`);
    c.L.glow.push(`<circle cx="${r(x)}" cy="${r(y + 12)}" r="28" fill="url(#gBloom)"/>`);
  } else c.L.lamp.push(path(glass, tone('#e9e3d2', 'day')));
  ink(c, d + glass, 0.6, { front: true });
}

/** Extra headroom (in façade units) a drawer needs above the roof. */
export const CUSTOM_PAD: Record<string, number> = { turret: 30 };

export const CUSTOM: Record<string, (c: Ctx) => void> = {
  /** Striped blinds over the upper windows and little awnings over the end doors. */
  'long-hall': (c) => {
    for (let s = 0; s < c.f.storeys; s++)
      for (let j = 0; j < c.f.bays; j++) {
        const b = windowBox(c, s, j);
        awning(c, b.x - 3, b.x + b.w + 3, b.y - 2, 8, '#a8291f', 4);
      }
    const ends = [c.slots[0], c.slots[c.slots.length - 1]].filter((s) => s && s.ch !== 'W');
    for (const s of ends) awning(c, s.x - 4, s.x + s.w + 4, c.shopTop - 4, 18, '#a8291f', 6);
  },

  /** Carved stags’ heads with gilt antlers at each end of the fascia. */
  'stags-head': (c) => {
    const cy = c.yG + CORNICE + FASCIA_H / 2 + 4;
    for (const x of [PIL / 2, c.w - PIL / 2]) {
      const head = `M${r(x - 5)} ${r(cy - 6)}q5-3.4 10 0l-1.6 9.5q-3.4 4.2-6.8 0Z`;
      const ears = `M${r(x - 5)} ${r(cy - 5)}l-4-2.4 2.6 4.4ZM${r(x + 5)} ${r(cy - 5)}l4-2.4-2.6 4.4Z`;
      cast(c, head + ears, 3, 0.35);
      wash(c, fill(c, head, '#e2dccf') + fill(c, ears, '#cfc6b6'), { front: true, soft: true });
      shadow(c, `M${r(x + 0.5)} ${r(cy - 7)}q4 .4 4.5 1l-1.6 9.5q-1.4 1.8-2.9 2Z`, 0.35, { front: true });
      ink(c, head + ears, 0.55, { front: true });
      ink(c, `M${r(x - 2.6)} ${r(cy - 1.5)}h.1M${r(x + 2.4)} ${r(cy - 1.5)}h.1`, 1.6, { front: true });
      c.L.fwash.push(
        `<path d="M${r(x - 3)} ${r(cy - 7)}c-3.2-3.6-3.4-8.6-1.4-12.6M${r(x - 5)} ${r(cy - 12)}l-4.4-1.6M${r(x - 5.2)} ${r(cy - 16)}l-3-3.4M${r(x + 3)} ${r(cy - 7)}c3.2-3.6 3.4-8.6 1.4-12.6M${r(x + 5)} ${r(cy - 12)}l4.4-1.6M${r(x + 5.2)} ${r(cy - 16)}l3-3.4" fill="none" stroke="url(#gGilt)" stroke-width="1.7" stroke-linecap="round"/>`,
      );
      ink(c, `M${r(x - 3)} ${r(cy - 7)}c-3.2-3.6-3.4-8.6-1.4-12.6M${r(x + 3)} ${r(cy - 7)}c3.2-3.6 3.4-8.6 1.4-12.6`, 0.35, { front: true, opacity: 0.7 });
    }
  },

  /** A row of white globe lamps along the top of the fascia. */
  toners: (c) => {
    const x0 = PIL + 12;
    const x1 = c.w - PIL - 12;
    const n = Math.max(3, Math.round((x1 - x0) / 34) + 1);
    for (let i = 0; i < n; i++) {
      const x = x0 + ((x1 - x0) * i) / (n - 1);
      const y = c.yG - 9;
      const globe = `M${r(x - 4.6)} ${r(y)}a4.6 4.6 0 1 0 9.2 0a4.6 4.6 0 1 0-9.2 0Z`;
      cast(c, globe + R(x - 0.8, y + 3, 1.6, 7), 4, 0.28);
      ink(c, `M${r(x)} ${r(y + 3)}v7M${r(x - 3)} ${r(y + 4.4)}h6`, 1.1, { front: true });
      c.L.lamp.push(path(globe, c.mode === 'night' ? '#fff1c8' : '#f1ece0'));
      if (c.mode === 'day') shadow(c, `M${r(x)} ${r(y - 4.6)}a4.6 4.6 0 0 1 0 9.2a3 4.6 0 0 0 0-9.2Z`, 0.3, { front: true });
      ink(c, globe, 0.5, { front: true });
      if (c.mode === 'night') c.L.glow.push(`<circle cx="${r(x)}" cy="${r(y)}" r="18" fill="url(#gBloom)"/>`);
    }
  },

  /** A street lamp with a hexagonal lantern out front. */
  lamppost: (c) => {
    const x = 24;
    const top = c.yG - 34;
    const post = R(x - 2, top + 26, 4, c.h - top - 26) + R(x - 5, c.h - 14, 10, 14) + R(x - 3.5, top + 24, 7, 4);
    const cage = `M${r(x - 9)} ${r(top + 4)}L${r(x - 6)} ${r(top + 24)}H${r(x + 6)}L${r(x + 9)} ${r(top + 4)}Z`;
    const cap = `M${r(x - 11)} ${r(top + 4)}L${r(x)} ${r(top - 6)}L${r(x + 11)} ${r(top + 4)}Z`;
    cast(c, post + cage + cap, 7, 0.3);
    wash(c, fill(c, post + cage + cap, IRON), { front: true, soft: true });
    const glass = `M${r(x - 7)} ${r(top + 6)}L${r(x - 5)} ${r(top + 22)}H${r(x + 5)}L${r(x + 7)} ${r(top + 6)}Z`;
    c.L.lamp.push(path(glass, c.mode === 'night' ? '#ffe3a0' : tone('#e9e3d2', 'day')) + path(R(x - 6.5, top + 12, 13, 3), IRON));
    ink(c, post + cage + cap + glass, 0.6, { front: true });
    if (c.mode === 'night') c.L.glow.push(`<circle cx="${r(x)}" cy="${r(top + 14)}" r="40" fill="url(#gBloom)"/>`);
  },

  /** The battlemented brick gate block in front of the old coaching inn. */
  'brazen-head': (c) => {
    const { w, h, yG } = c;
    const brick = '#7d5d47';
    const stone = '#a8a296';
    const bw = Math.min(w - 60, 260);
    under(c, fill(c, R(0, yG - 2, w, h - yG + 2), brick) + fill(c, R(0, h - 16, w, 16), stone) + fill(c, R((w - bw) / 2, yG + 6, bw, 42), '#151311'));
    brickPatches(c, { x: 0, y: yG - 2, w, h: h - yG - 14 }, brick, [{ x: (w - bw) / 2, y: yG + 6, w: bw, h: 42 }, ...c.slots.map((s) => ({ x: s.x - 8, y: c.shopTop - 8, w: s.w + 16, h: h - c.shopTop }))], [
      [20, yG + 30, 30],
      [w - 30, yG + 80, 34],
      [w * 0.3, h - 30, 26],
    ]);
    c.L.sign.splice(0, 0, `<rect x="${r((w - bw) / 2 + 3)}" y="${r(yG + 9)}" width="${r(bw - 6)}" height="36" fill="none" stroke="url(#gGilt)" stroke-width=".9"/>`);
    ink(c, R((w - bw) / 2, yG + 6, bw, 42) + `M0 ${r(h - 16)}H${r(w)}`, 0.8);
    shadow(c, R(0, h - 16, w, 3), 0.3);
    const mw = 24;
    const gap = 16;
    let merlons = fill(c, R(0, yG - 4, w, 6), stone);
    let i = 0;
    const tops: [number, number][] = [];
    for (let x = 4; x < w - 4; x += mw + gap, i++) {
      const ww = Math.min(mw, w - 4 - x);
      merlons += fill(c, R(x, yG - 18, ww, 16), brick) + fill(c, R(x - 1, yG - 20, ww + 2, 3.5), stone);
      tops.push([x, ww]);
    }
    cast(c, R(0, yG - 20, w, 22), 3, 0.3);
    wash(c, merlons, { front: true });
    ink(c, tops.map(([x, ww]) => R(x, yG - 18, ww, 16) + R(x - 1, yG - 20, ww + 2, 3.5)).join('') + R(0, yG - 4, w, 6), 0.6, { front: true });
    tops.forEach(([x, ww], k) => {
      shadow(c, R(x + ww * 0.6, yG - 16.5, ww * 0.4, 14.5), 0.28, { front: true });
      if (k % 2 === 0) foliage(c, x + ww / 2, yG - 25, 18, 8, 6);
    });
  },

  /** Cast-iron arms holding lanterns either side of the door. */
  nearys: (c) => {
    const d = c.doors[0];
    if (!d) return;
    const y0 = c.shopTop;
    for (const side of [-1, 1]) {
      const jx = side < 0 ? d.x - 1 : d.x + d.w + 1;
      const hx = jx + side * 13;
      const hy = y0 + 12;
      const arm = `M${r(jx)} ${r(y0 + 38)}q${side * 10} -3 ${side * 13} -24`;
      c.L.shade.push(`<path d="${arm}" transform="translate(4 5)" fill="none" stroke="#3d3658" stroke-opacity=".3" stroke-width="4.4"/>`);
      c.L.fink.push(`<path d="${arm}" fill="none" stroke="${INK[c.mode]}" stroke-width="4" stroke-linecap="round"/><circle cx="${r(jx + side * 1.5)}" cy="${r(y0 + 37)}" r="3.2" fill="${INK[c.mode]}"/>`);
      lantern(c, hx, hy - 24);
    }
  },

  /** Old enamel advertising plates (no words) between the windows. */
  enamel: (c) => {
    if (c.f.storeys < 1) return;
    const plates: [string, string][] = [
      ['#1f4d8a', '#f2ede0'],
      ['#b4473a', '#f2ede0'],
      ['#d9b44a', '#2a2622'],
    ];
    let k = 0;
    for (let j = 1; j < c.f.bays; j += 2) {
      const [bg, fg] = plates[k++ % plates.length];
      const x = PIER + c.bayW * j - 11;
      const y = c.yG - STOREY + 20;
      const d = R(x, y, 22, 30);
      cast(c, d, 2, 0.3);
      wash(c, fill(c, d, bg) + fill(c, R(x + 5, y + 7, 12, 2.4) + `M${r(x + 6.8)} ${r(y + 17)}a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0-8.4 0Z` + R(x + 5, y + 23, 12, 1.6), fg), { soft: true });
      ink(c, d + R(x + 2, y + 2, 18, 26), 0.5);
      // chipped enamel
      ink(c, `M${r(x + 3)} ${r(y + 27)}h.1M${r(x + 19)} ${r(y + 4)}h.1`, 1.6, { opacity: 0.7 });
    }
  },

  /** Flags on poles from the first floor. */
  flags: (c) => {
    if (c.f.storeys < 1) return;
    const xs = c.f.bays >= 3 ? Array.from({ length: c.f.bays - 1 }, (_, j) => PIER + c.bayW * (j + 1)) : [PIER + 2, c.w - PIER - 26];
    const fw = 24;
    const fh = 15;
    xs.forEach((x, i) => {
      const by = c.yG - 20;
      const tx = x + 9;
      const ty = c.yG - STOREY + 14;
      const wave = (y: number) => `M${r(tx)} ${r(y)}q${r(fw / 4)} -2 ${r(fw / 2)} 0t${r(fw / 2)} 0`;
      const flag = `${wave(ty).replace('M', 'M')}V${r(ty + fh)}q${r(-fw / 4)} 2 ${r(-fw / 2)} 0t${r(-fw / 2)} 0Z`;
      cast(c, flag, 8, 0.25);
      ink(c, `M${r(x)} ${r(by)}L${r(tx)} ${r(ty)}`, 1.4, { front: true });
      const kind = i % 3;
      let s = '';
      if (kind === 0) s = fill(c, R(tx, ty - 1, fw / 3, fh + 2), '#169b62') + fill(c, R(tx + fw / 3, ty - 1, fw / 3, fh + 2), '#f4f1ea') + fill(c, R(tx + (2 * fw) / 3, ty - 1, fw / 3, fh + 2), '#ff883e');
      else if (kind === 1) {
        s = fill(c, R(tx, ty - 1, fw, fh + 2), '#2b4ea2');
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          s += `<circle cx="${r(tx + fw / 2 + Math.cos(a) * 4.6)}" cy="${r(ty + fh / 2 + Math.sin(a) * 4.6)}" r=".8" fill="#f2c14e"/>`;
        }
      } else s = fill(c, R(tx, ty - 1, fw, fh + 2), '#7d1f2a') + fill(c, R(tx, ty + fh * 0.42, fw, fh * 0.16), '#c9a24b');
      wash(c, `<clipPath id="fl${i}"><path d="${flag}"/></clipPath><g clip-path="url(#fl${i})">${s}</g>`, { front: true, soft: true });
      shadow(c, `M${r(tx + fw / 2)} ${r(ty)}q${r(fw / 4)} 2 ${r(fw / 2)} 0V${r(ty + fh)}q${r(-fw / 4)} 2 ${r(-fw / 2)} 0Z`, 0.22, { front: true });
      ink(c, flag, 0.5, { front: true });
      c.L.fwash.push(`<circle cx="${r(tx)}" cy="${r(ty - 1.5)}" r="1.8" fill="url(#gGilt)"/>`);
    });
  },

  /** Steep pointed gables with finials over a pitched roof. */
  gables: (c) => {
    const { w, yE, f } = c;
    const n = 2;
    const gw = (w / n) * 0.62;
    for (let i = 0; i < n; i++) {
      const cx = (w * (i + 0.5)) / n;
      const apex = yE - 40;
      const d = `M${r(cx - gw / 2)} ${r(yE + 2)}L${r(cx)} ${r(apex)}L${r(cx + gw / 2)} ${r(yE + 2)}Z`;
      wash(c, fill(c, d, f.wall.color));
      brickPatches(c, { x: cx - gw / 2, y: apex, w: gw, h: yE - apex }, f.wall.color, [{ x: cx - 10, y: apex + 10, w: 20, h: yE - apex }], [[cx + gw * 0.2, yE - 8, 14]]);
      wash(c, `<path d="${d}" fill="none" stroke="${tone(c.trim, c.mode)}" stroke-width="3.5" stroke-linejoin="round"/>`, { soft: true });
      shadow(c, `M${r(cx - gw / 2 + 4)} ${r(yE + 2)}L${r(cx)} ${r(apex + 5)}L${r(cx + 2)} ${r(apex + 9)}L${r(cx - gw / 2 + 9)} ${r(yE + 2)}Z`, 0.28);
      ink(c, d, 0.8);
      wash(c, fill(c, R(cx - 1.5, apex - 7, 3, 7), c.trim) + `<circle cx="${r(cx)}" cy="${r(apex - 7)}" r="2" fill="${tone(c.trim, c.mode)}"/>`, { soft: true });
      const lw = 12;
      const ly = apex + 13;
      const lh = yE - 6 - ly;
      const outer = `M${r(cx - lw / 2 - 3)} ${r(ly + lh + 2)}V${r(ly + 3)}a${r(lw / 2 + 3)} ${r(lw / 2 + 3)} 0 0 1 ${r(lw + 6)} 0V${r(ly + lh + 2)}Z`;
      const frame = `M${r(cx - lw / 2)} ${r(ly + lh)}V${r(ly + 4)}a${r(lw / 2)} ${r(lw / 2)} 0 0 1 ${r(lw)} 0V${r(ly + lh)}Z`;
      const glass = `M${r(cx - lw / 2 + 2)} ${r(ly + lh - 2)}V${r(ly + 5)}a${r(lw / 2 - 2)} ${r(lw / 2 - 2)} 0 0 1 ${r(lw - 4)} 0V${r(ly + lh - 2)}Z`;
      const g = glassFill(c, 'upper');
      wash(c, fill(c, outer, c.trim) + fill(c, frame, c.frame) + path(glass, g.fill), { soft: true });
      ink(c, outer + glass, 0.6);
      recess(c, cx - lw / 2, ly, lw, lh, 4, 0.35);
      if (g.lit) spill(c, cx, ly + lh / 2, 16, lh, 0.5);
    }
  },

  /** The white horse panel dated 1649, and the name in gilt on the parapet. */
  'bleeding-horse': (c) => {
    const x = c.w / 2;
    const y = c.yG - STOREY + 16;
    const pw = 30;
    const ph = 46;
    const frame = R(x - pw / 2 - 2, y - 2, pw + 4, ph + 4);
    cast(c, frame, 2.5, 0.3);
    wash(c, fill(c, frame, '#b08a3c') + fill(c, R(x - pw / 2, y, pw, ph), '#1e1c1a'), { soft: true });
    ink(c, frame + R(x - pw / 2, y, pw, ph), 0.6);
    wash(c, `<path d="${ICON_PATHS.horse.d}" transform="translate(${r(x - 12)} ${r(y + 6)}) scale(1.2)" fill="${tone('#f1ece0', c.mode)}"/>`, { soft: true });
    ink(c, `M${r(x + 1.5)} ${r(y + 17)}q.8 3 -.4 5.5`, 1.2);
    c.L.sign.push(`<text x="${r(x)}" y="${r(y + ph - 5)}" font-family="${SERIF}" font-size="7.5" font-weight="700" letter-spacing=".12em" text-anchor="middle" fill="url(#gGilt)">1649</text>`);
    if (c.f.roof.kind === 'parapet') letters(c, 'Bleeding Horse', c.w / 2, c.yE - 13, c.w - 40, 11, 'gold', { weight: 700, spacing: 0.2 });
  },

  /** Mock-Tudor timbering on the ground floor of a long, low front. */
  tudor: (c) => {
    const { w, h, yG } = c;
    const top = yG + 2;
    const bot = h - 10;
    const mid = (top + bot) / 2;
    const step = 26;
    const beam = 4.5;
    let timbers = R(0, top, w, beam) + R(0, mid - beam / 2, w, beam) + R(0, bot - beam, w, beam);
    for (let x = 0, i = 0; x <= w; x += step, i++) {
      timbers += R(x - beam / 2, top, beam, bot - top);
      if (i % 3 === 1) {
        const k = beam * 0.7;
        timbers += `M${r(x)} ${r(mid - k)}L${r(x + step)} ${r(top)}V${r(top + k * 2)}L${r(x)} ${r(mid + k)}Z`;
        timbers += `M${r(x)} ${r(mid - k)}L${r(x + step)} ${r(bot - k * 2)}V${r(bot)}L${r(x)} ${r(mid + k)}Z`;
      }
    }
    const bw = Math.min(w - 60, 300);
    under(c, fill(c, R(0, top, w, bot - top), '#5e6a3c') + fill(c, timbers, '#1b1a17') + fill(c, R((w - bw) / 2, yG + 8, bw, 32), '#1b1a17'));
    // the panels sit a little behind the timbers
    let shade = '';
    for (let x = 0; x <= w; x += step) shade += R(x + beam / 2, top + beam, 2.2, mid - top - beam * 1.5) + R(x + beam / 2, mid + beam / 2, 2.2, bot - mid - beam * 1.5);
    shadow(c, shade + R(0, top + beam, w, 2) + R(0, mid + beam / 2, w, 2), 0.3);
    wash(c, fill(c, R(0, yG - 4, w, 7), '#1b1a17'));
    shadow(c, R(0, yG + 3, w, 4), 0.3);
  },

  /** The narrow red door down to the basement bar. */
  dawson: (c) => {
    const d = c.doors[0];
    if (!d) return;
    const dy = c.shopTop + 21;
    const y1 = c.h - 6;
    const lh = y1 - dy;
    const red = '#a3221c';
    wash(c, fill(c, R(d.x + 2, dy, d.w - 4, lh), red));
    const g = glassFill(c, 'shop');
    wash(c, path(panes(d.x + 6, dy + 5, d.w - 12, lh * 0.42, 2, 3, 2), g.fill), { soft: true });
    bevel(c, d.x + 6, dy + lh * 0.56, d.w - 12, lh * 0.36, 2);
    ink(c, R(d.x + 2, dy, d.w - 4, lh) + panes(d.x + 6, dy + 5, d.w - 12, lh * 0.42, 2, 3, 2) + R(d.x + 6, dy + lh * 0.56, d.w - 12, lh * 0.36), 0.5);
    recess(c, d.x, c.shopTop, d.w, y1 - c.shopTop, 10, 0.4);
    c.L.sign.push(`<circle cx="${r(d.x + d.w - 8)}" cy="${r(dy + lh * 0.52)}" r="1.6" fill="url(#gGilt)"/>`);
  },

  /** A round corner turret with a tall conical slate roof. */
  turret: (c) => {
    const { w, yG, yE, f } = c;
    const tw = 44;
    const x = w - tw;
    const top = yE - 14;
    const body = R(x, top, tw, yG - top);
    wash(c, fill(c, body, lighten(f.wall.color, 0.05)));
    if (f.wall.material === 'brick') brickPatches(c, { x, y: top, w: tw, h: yG - top }, f.wall.color, [], [[x + 30, top + 60, 22], [x + 12, yG - 30, 18]]);
    // a cylinder: shaded at its left where it turns from us and on the far right
    shadow(c, R(x, top, 10, yG - top), 0.4);
    shadow(c, R(x + 10, top, 6, yG - top), 0.18);
    shadow(c, R(w - 6, top, 6, yG - top), 0.15);
    let bands = '';
    for (let k = 0; k < f.storeys; k++) bands += R(x, yG - (k + 1) * STOREY, tw, 3);
    wash(c, fill(c, bands + R(x, top, tw, 4), c.trim), { soft: true });
    ink(c, body + bands, 0.7);
    for (let k = 0; k < f.storeys; k++) {
      const b = windowBox(c, k, 0);
      const wx = x + tw / 2 - 7;
      const g = glassFill(c, 'upper');
      wash(c, fill(c, R(wx, b.y, 14, b.h), c.frame) + path(panes(wx + 2, b.y + 2, 10, b.h - 4, 1, 2, 2), g.fill) + fill(c, R(wx - 4, b.y + b.h + 1, 22, 4), c.trim), { soft: true });
      recess(c, wx, b.y, 14, b.h, 5, 0.4);
      ink(c, R(wx, b.y, 14, b.h) + R(wx - 4, b.y + b.h + 1, 22, 4), 0.6);
      cast(c, R(wx - 4, b.y + b.h + 1, 22, 4), 2.5, 0.3);
      if (g.lit) spill(c, wx + 7, b.y + b.h / 2, 18, b.h, 0.5);
    }
    const slate = '#3b4048';
    const apex = yE - 72;
    const cone = `M${r(x - 5)} ${r(top + 1)}Q${r(x + tw / 2 - 6)} ${r(top - 20)} ${r(x + tw / 2)} ${r(apex)}Q${r(x + tw / 2 + 6)} ${r(top - 20)} ${r(w + 5)} ${r(top + 1)}Z`;
    wash(c, fill(c, cone, slate) + path(cone, 'url(#gRoof)'));
    shadow(c, `M${r(x - 5)} ${r(top + 1)}Q${r(x + tw / 2 - 6)} ${r(top - 20)} ${r(x + tw / 2)} ${r(apex)}Q${r(x + 8)} ${r(top - 20)} ${r(x + 6)} ${r(top + 1)}Z`, 0.35);
    let courses = '';
    for (let yy = top - 4; yy > apex + 10; yy -= 6) {
      const t = (top - yy) / (top - apex);
      const half = (tw / 2 + 5) * (1 - t * t * 0.95);
      courses += `M${r(x + tw / 2 - half + 2)} ${r(yy)}q${r(half - 2)} 2 ${r(half * 2 - 4)} 0`;
    }
    ink(c, courses, 0.4, { opacity: 0.5 });
    ink(c, cone, 0.8);
    box(c, x - 5, top - 1, tw + 10, 3.5, darken(slate, 0.3));
    ink(c, `M${r(x + tw / 2)} ${r(apex)}v-9`, 1.6);
    c.L.ink.push(`<circle cx="${r(x + tw / 2)}" cy="${r(apex - 9)}" r="2" fill="${INK[c.mode]}"/>`);
  },
};

function box(c: Ctx, x: number, y: number, w: number, h: number, hex: string) {
  wash(c, fill(c, R(x, y, w, h), hex), { soft: true });
  ink(c, R(x, y, w, h), 0.6);
}
