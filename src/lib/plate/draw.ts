/**
 * Ink-and-wash façade plates. Turns a FacadeSpec into a complete SVG document, by day or by
 * night, which plates/raster.ts turns into WebP at build time. Geometry (bays, storeys, the
 * shopfront layout) is shared with the old flat generator; the painting is all new: washes,
 * pen lines, texture and shadows cast by light from the upper left.
 */
import { FacadeSchema, type Facade, type FacadeSpec } from '../../data/schema';
import { darken, lighten, luminance, mix } from './color';
import { ICON_PATHS } from './icons';
import { CORNICE, FASCIA_H, FLOWERS, GROUND, LEAVES, PIER, PIL, SERIF, STOREY, esc, panes, r, windowHeights } from './kit';
import {
  INK,
  R,
  assemble,
  bevel,
  brickPatches,
  cast,
  defs,
  fill,
  filtered,
  glassFill,
  hatch,
  ink,
  newLayers,
  path,
  recess,
  shadow,
  spill,
  stain,
  stipple,
  stonePatches,
  tone,
  wash,
  sketch,
  type Box,
  type Mode,
  type Painter,
} from './paint';
import { CUSTOM, CUSTOM_PAD } from './custom';

/** Room around the building for cast shadows, projecting signs and bleeding washes. */
export const PAD = { x: 14, top: 14, bottom: 6 };
/** Bump to re-render every cached plate. */
export const RENDER_VERSION = 1;

export interface Slot {
  ch: string;
  x: number;
  w: number;
}

export interface Ctx extends Painter {
  f: Facade;
  w: number;
  h: number;
  yG: number;
  yE: number;
  bayW: number;
  trim: string;
  frame: string;
  doors: Slot[];
  slots: Slot[];
  shopTop: number;
  /** Upper-wall openings, kept clear of brick texture. */
  holes: Box[];
  /** Places where wall texture should gather: [x, y, radius]. */
  spots: [number, number, number][];
  /** Index in the wash layer just after the wall, for drawers that paint beneath. */
  underAt: number;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ sizes */

function parapetH(f: Facade) {
  if (f.roof.kind === 'parapet') return 24;
  if (f.roof.kind === 'cornice') return 14;
  return 0;
}

function roofPad(f: Facade): number {
  const chim = f.roof.chimneys !== 'none';
  switch (f.roof.kind) {
    case 'parapet':
      return 24 + (chim ? 30 : 6);
    case 'cornice':
      return 14 + (chim ? 30 : 6);
    case 'pitched':
    case 'hipped':
      return 50 + (chim ? 22 : 4);
    case 'thatch':
      return 64;
    case 'gable':
      return 80;
    case 'mansard':
      return 62 + (chim ? 22 : 4);
  }
}

const OPENING_W: Record<string, number> = { D: 40, d: 26, A: 62, w: 34, W: 46, _: 10 };
const FLEX = (ch: string) => ch === 'W' || ch === '_';
const GAP = 6;

function minWidth(layout: string) {
  let sum = 0;
  for (const ch of layout) sum += OPENING_W[ch];
  return sum + GAP * (layout.length - 1) + 2 * PIL + 10;
}

/** The building's own size in façade units (without PAD). */
export function plateSize(spec: FacadeSpec) {
  const f = FacadeSchema.parse(spec);
  const BAY = 64;
  const w = Math.max(f.width ?? f.bays * BAY + 2 * PIER, minWidth(f.shop.layout));
  const h = roofPad(f) + (f.custom ? (CUSTOM_PAD[f.custom] ?? 0) : 0) + f.storeys * STOREY + GROUND;
  return { w, h, W: w + PAD.x * 2, H: h + PAD.top + PAD.bottom };
}

/* ------------------------------------------------------------------ helpers */

const K = (c: Ctx, x: number, y: number, w: number, h: number) => sketch(c, x, y, w, h);

/** A toned box with an ink outline, as one wash. */
function box(c: Ctx, x: number, y: number, w: number, h: number, hex: string, line = 0.8, front = false) {
  wash(c, fill(c, R(x, y, w, h), hex), { front });
  if (line) ink(c, K(c, x, y, w, h), line, { front });
}

function fitText(text: string, maxW: number, maxFs: number, k = 0.7) {
  const min = Math.min(8, maxFs);
  const fs = Math.min(maxFs, maxW / (text.length * k));
  const est = text.length * fs * k;
  return { fs: Math.max(fs, min), stretch: est > maxW * 0.98 || fs < min ? maxW : 0 };
}

type LetterStyle = 'gold' | 'raised' | 'cream' | 'white' | 'red' | 'black' | 'wall' | string;

function faceFill(c: Ctx, style: LetterStyle, painted?: string) {
  // painted letters catch the street light at night
  if (painted) return c.mode === 'day' ? tone(painted, 'day') : mix(tone(painted, 'night'), painted, 0.35);
  switch (style) {
    case 'cream':
      return tone('#efe3c4', c.mode);
    case 'white':
      return tone('#f8f5ee', c.mode);
    case 'red':
      return tone('#a8291f', c.mode);
    case 'black':
      return tone('#1d1b19', c.mode);
    default:
      return 'url(#gGilt)';
  }
}

/** Signwritten letters: a face, a fine keyline and a dark drop shade down and to the right. */
export function letters(c: Ctx, text: string, cx: number, cy: number, maxW: number, maxFs: number, style: LetterStyle, opts: { weight?: number; spacing?: number; painted?: string; front?: boolean } = {}) {
  const t = text.toUpperCase();
  const spacing = opts.spacing ?? 0.06;
  const { fs, stretch } = fitText(t, maxW, maxFs, 0.68 + spacing);
  const attrs = (dx: number, dy: number) =>
    `x="${r(cx + dx)}" y="${r(cy + fs * 0.36 + dy)}" font-family="${SERIF}" font-size="${r(fs)}" font-weight="${opts.weight ?? 660}" letter-spacing="${spacing}em" text-anchor="middle"${stretch ? ` textLength="${r(stretch)}" lengthAdjust="spacingAndGlyphs"` : ''}`;
  const face = faceFill(c, style, opts.painted);
  const target = opts.front ? c.L.fwash : c.L.sign;
  if (opts.painted) {
    target.push(filtered(c, 'ws', `<text ${attrs(0, 0)} fill="${face}">${esc(t)}</text>`, ' opacity=".92"'));
    return;
  }
  const shadeCol = c.mode === 'day' ? '#1b120b' : '#030308';
  const raised = style === 'raised';
  const key = style === 'gold' || style === 'raised' ? (c.mode === 'day' ? '#5b3c10' : '#3a2408') : darken(face.startsWith('#') ? face : '#333333', 0.45);
  target.push(
    `<text ${attrs(fs * (raised ? 0.09 : 0.06), fs * (raised ? 0.11 : 0.08))} fill="${shadeCol}" fill-opacity="${raised ? 0.8 : 0.62}">${esc(t)}</text>` +
      `<text ${attrs(0, 0)} fill="${face}" stroke="${key}" stroke-width="${r(Math.max(0.25, fs * 0.03))}" paint-order="stroke">${esc(t)}</text>`,
  );
}

/** Lettering painted straight onto the wall; a board of `var(--gold)` means gilt letters instead. */
function wallLetters(c: Ctx, text: string, cx: number, cy: number, maxW: number, maxFs: number, opts: { weight?: number; spacing?: number }) {
  const color = c.f.fascia.board ?? (luminance(c.f.wall.color) > 0.45 ? '#1d1b19' : '#f2ead8');
  if (color.startsWith('var(')) letters(c, text, cx, cy, maxW, maxFs, 'gold', opts);
  else letters(c, text, cx, cy, maxW, maxFs, 'wall', { ...opts, painted: color });
}

/* ------------------------------------------------------------------ walls */

function walls(c: Ctx) {
  const { f, w, h, yG, yE } = c;
  const top = yE - parapetH(f);
  const bottom = f.shop.plain ? h : yG + 2;
  const d = R(0, top, w, bottom - top);
  wash(c, fill(c, d, f.wall.color) + path(d, 'url(#gWall)'));
  c.underAt = c.L.wash.length;
  // the building's edges: a pen line, and a shaded sliver on the right where the next front steps
  ink(c, `M0 ${r(top)}V${r(h)}M${r(w)} ${r(top)}V${r(h)}`, 1.1);
  shadow(c, R(w - 4, top, 4, h - top), 0.22);
}

function wallTexture(c: Ctx) {
  const { f, w, yG, yE } = c;
  const top = yE - parapetH(f);
  const bottom = f.shop.plain ? c.h : yG;
  const wall = { x: 0, y: top, w, h: bottom - top };
  // building corners always get a little texture
  const spots: [number, number, number][] = [
    [8 + c.rnd() * 20, top + 30 + c.rnd() * 30, 30 + c.rnd() * 14],
    [w - 10 - c.rnd() * 20, bottom - 30 - c.rnd() * 40, 30 + c.rnd() * 16],
    ...c.spots,
  ];
  const m = f.wall.material;
  if (m === 'brick') brickPatches(c, wall, f.wall.color, c.holes, spots);
  else if (m === 'stone') stonePatches(c, wall, c.holes, spots);
  else {
    for (const [x, y, rad] of spots) stipple(c, x, y, rad * 0.8, rad * 0.55, Math.round(rad * 0.9), 0.22);
  }
  // grime under the cornice and along the bottom of the wall
  shadow(c, `M0 ${r(top)}H${r(w)}V${r(top + 16)}Q${r(w / 2)} ${r(top + 10)} 0 ${r(top + 18)}Z`, 0.12);
}

function chimney(c: Ctx, x: number, top: number, base: number) {
  const col = c.f.wall.material === 'brick' ? darken(c.f.wall.color, 0.08) : mix(c.f.wall.color, '#6d5a4a', 0.35);
  const d = R(x, top, 26, base - top);
  wash(c, fill(c, d, col) + fill(c, R(x - 2, top - 4, 30, 5), lighten(col, 0.25)));
  ink(c, d + R(x - 2, top - 4, 30, 5), 0.8);
  brickPatches(c, { x, y: top, w: 26, h: base - top }, col, [], [[x + 13, top + 10, 16]], 6, 11);
  shadow(c, R(x + 17, top, 9, base - top), 0.3);
  // chimney pots
  for (const [px, ph] of [
    [x + 4, 9],
    [x + 15, 7],
  ] as const) {
    const pd = `M${r(px)} ${r(top - 4)}V${r(top - 4 - ph)}h7V${r(top - 4)}Z`;
    wash(c, fill(c, pd, '#b0603d') + fill(c, R(px - 0.8, top - 5 - ph, 8.6, 2), '#93502f'), { soft: true });
    ink(c, pd, 0.6);
    shadow(c, R(px + 4.5, top - 4 - ph, 2.5, ph), 0.3);
  }
}

/* ------------------------------------------------------------------ roofs */

function slateCourses(c: Ctx, edgeAt: (y: number) => [number, number], top: number, bottom: number) {
  let d = '';
  for (let y = top + 5; y < bottom - 2; y += 6.5) {
    const [x0, x1] = edgeAt(y);
    let x = x0 + c.rnd() * 10;
    while (x < x1 - 4) {
      const len = 14 + c.rnd() * 40;
      const e = Math.min(x1, x + len);
      if (c.rnd() < 0.75) d += `M${r(x)} ${r(y + (c.rnd() - 0.5) * 0.6)}H${r(e)}`;
      if (c.rnd() < 0.35) d += `M${r(x + 6)} ${r(y - 6)}v6`;
      x = e + 4 + c.rnd() * 14;
    }
  }
  ink(c, d, 0.45, { opacity: 0.5 });
}

function roof(c: Ctx) {
  const { f, w, yE } = c;
  const kind = f.roof.kind;
  const chim = f.roof.chimneys;
  const slate = f.roof.color ?? '#4a505a';
  const ph = parapetH(f);
  const chimneyXs = (chim === 'left' || chim === 'both' ? [10] : []).concat(chim === 'right' || chim === 'both' ? [w - 36] : []);

  if (kind === 'parapet' || kind === 'cornice') {
    for (const x of chimneyXs) chimney(c, x, 12, yE - ph + 4);
    if (kind === 'parapet') {
      // coping, then a moulded cornice that throws a shadow down the wall
      box(c, -1, yE - ph - 1, w + 2, 5, c.trim, 0.8);
      wash(c, fill(c, R(-2, yE - 10, w + 4, 8), c.trim));
      ink(c, `M-2 ${r(yE - 10)}H${r(w + 2)}M-2 ${r(yE - 6)}H${r(w + 2)}M-2 ${r(yE - 2)}H${r(w + 2)}`, 0.6);
      shadow(c, R(-2, yE - 6, w + 4, 4), 0.25);
      shadow(c, R(0, yE - 2, w, 7), 0.32);
      shadow(c, R(0, yE - ph + 4, w, 4), 0.18);
    } else {
      wash(c, fill(c, R(-2, yE - ph, w + 4, ph - 3), c.trim));
      let dent = '';
      for (let x = 4; x < w - 4; x += 9) dent += R(x, yE - 7, 4, 3.5);
      shadow(c, dent, 0.45);
      ink(c, K(c, -2, yE - ph, w + 4, ph - 3) + `M-2 ${r(yE - 8)}H${r(w + 2)}`, 0.7);
      shadow(c, R(0, yE - 3, w, 8), 0.34);
    }
    return;
  }

  if (kind === 'pitched' || kind === 'hipped') {
    const top = yE - 48;
    for (const x of chimneyXs) chimney(c, kind === 'hipped' ? (x < w / 2 ? x + 22 : x - 22) : x, top - 20, top + 12);
    const inset = kind === 'hipped' ? 34 : 0;
    const d = `M-4 ${r(yE + 2)}L${r(inset)} ${r(top)}H${r(w - inset)}L${r(w + 4)} ${r(yE + 2)}Z`;
    wash(c, fill(c, d, slate) + path(d, 'url(#gRoof)'));
    slateCourses(c, (y) => {
      const t = (y - top) / (yE + 2 - top);
      return [inset - (inset + 4) * t, w - inset + (inset + 4) * t];
    }, top, yE);
    ink(c, d, 0.9);
    ink(c, `M${r(inset)} ${r(top + 1.5)}H${r(w - inset)}`, 1.4);
    box(c, -4, yE - 3, w + 8, 5, darken(c.trim, 0.1), 0.7);
    shadow(c, R(0, yE + 2, w, 8), 0.36);
    return;
  }

  if (kind === 'thatch') {
    const top = yE - 58;
    const col = f.roof.color ?? '#c09550';
    const d = `M-6 ${r(yE + 8)}C-6 ${r(yE - 6)} 14 ${r(top)} 40 ${r(top)}H${r(w - 40)}C${r(w - 14)} ${r(top)} ${r(w + 6)} ${r(yE - 6)} ${r(w + 6)} ${r(yE + 8)}Z`;
    wash(c, fill(c, d, col));
    let s = '';
    for (let x = 6; x < w - 4; x += 3 + c.rnd() * 3) s += `M${r(x)} ${r(top + 4 + c.rnd() * 6)}l${r((c.rnd() - 0.5) * 3)} ${r(30 + c.rnd() * 20)}`;
    ink(c, s, 0.45, { opacity: 0.45 });
    ink(c, d, 1);
    shadow(c, `M-6 ${r(yE + 2)}Q${r(w / 2)} ${r(yE + 22)} ${r(w + 6)} ${r(yE + 2)}V${r(yE + 10)}H-6Z`, 0.4);
    return;
  }

  if (kind === 'mansard') {
    const top = yE - 56;
    for (const x of chimneyXs) chimney(c, x, top - 18, top + 6);
    const d = `M-2 ${r(yE)}L10 ${r(top)}H${r(w - 10)}L${r(w + 2)} ${r(yE)}Z`;
    wash(c, fill(c, d, slate) + path(d, 'url(#gRoof)'));
    slateCourses(c, (y) => {
      const t = (y - top) / (yE - top);
      return [10 - 12 * t, w - 10 + 12 * t];
    }, top, yE);
    ink(c, d, 0.9);
    for (let j = 0; j < f.bays; j++) {
      const cx = PIER + c.bayW * (j + 0.5);
      const dw = 26;
      const dd = `M${r(cx - dw / 2 - 4)} ${r(yE - 6)}V${r(top + 14)}L${r(cx)} ${r(top + 2)}L${r(cx + dw / 2 + 4)} ${r(top + 14)}V${r(yE - 6)}Z`;
      wash(c, fill(c, dd, c.trim));
      ink(c, dd, 0.8);
      cast(c, dd, 3, 0.3);
      glazed(c, cx - dw / 2, top + 16, dw, yE - top - 24, 2, 2);
    }
    box(c, -2, yE - 4, w + 4, 6, c.trim, 0.8);
    shadow(c, R(0, yE + 2, w, 6), 0.32);
    return;
  }

  if (kind === 'gable') {
    const gw = Math.min(w * 0.62, 190);
    const gx = (w - gw) / 2;
    const top = yE - 72;
    const shoulder = yE - 30;
    for (const x of chimneyXs) chimney(c, x < w / 2 ? 8 : w - 34, yE - 54, yE - 18);
    const d = `M${r(gx)} ${r(yE)}V${r(shoulder)}C${r(gx + gw * 0.18)} ${r(shoulder)} ${r(gx + gw * 0.22)} ${r(top + 18)} ${r(gx + gw * 0.32)} ${r(top + 10)}V${r(top)}H${r(gx + gw * 0.68)}V${r(top + 10)}C${r(gx + gw * 0.78)} ${r(top + 18)} ${r(gx + gw * 0.82)} ${r(shoulder)} ${r(gx + gw)} ${r(shoulder)}V${r(yE)}Z`;
    wash(c, fill(c, d, f.wall.color) + fill(c, R(0, yE - 18, gx, 18) + R(gx + gw, yE - 18, w - gx - gw, 18), f.wall.color));
    if (f.wall.material === 'brick') brickPatches(c, { x: gx, y: top, w: gw, h: yE - top }, f.wall.color, [{ x: w / 2 - 13, y: top + 17, w: 26, h: 26 }], [[gx + gw * 0.3, top + 40, 24], [gx + gw * 0.75, yE - 12, 20]]);
    // stone coping that follows the curves, casting its shadow inside
    wash(c, `<path d="${d}" fill="none" stroke="${tone(c.trim, c.mode)}" stroke-width="4.5"/>`, { soft: true });
    ink(c, d, 0.9);
    shadow(c, `M${r(gx + 3)} ${r(yE)}V${r(shoulder + 4)}C${r(gx + gw * 0.18)} ${r(shoulder + 4)} ${r(gx + gw * 0.24)} ${r(top + 24)} ${r(gx + gw * 0.35)} ${r(top + 15)}V${r(top + 5)}H${r(gx + gw * 0.68 - 2)}V${r(top + 9)}H${r(gx + gw * 0.36)}V${r(top + 19)}C${r(gx + gw * 0.26)} ${r(top + 28)} ${r(gx + gw * 0.2)} ${r(shoulder + 8)} ${r(gx + 6)} ${r(shoulder + 8)}V${r(yE)}Z`, 0.28);
    box(c, 0, yE - 18, gx, 3, c.trim, 0.6);
    box(c, gx + gw, yE - 18, w - gx - gw, 3, c.trim, 0.6);
    box(c, -1, yE - 4, w + 2, 4, c.trim, 0.7);
    shadow(c, R(0, yE, w, 6), 0.3);
    const oy = top + 30;
    wash(c, `<circle cx="${r(w / 2)}" cy="${r(oy)}" r="11.5" fill="${tone(c.trim, c.mode)}"/><circle cx="${r(w / 2)}" cy="${r(oy)}" r="8" fill="${tone(c.frame, c.mode)}"/>`);
    const g = glassFill(c, 'upper');
    wash(c, `<circle cx="${r(w / 2)}" cy="${r(oy)}" r="6.4" fill="${g.fill}"/>`, { soft: true });
    ink(c, `M${r(w / 2 - 11.5)} ${r(oy)}a11.5 11.5 0 1 0 23 0a11.5 11.5 0 1 0-23 0M${r(w / 2 - 6.4)} ${r(oy)}a6.4 6.4 0 1 0 12.8 0a6.4 6.4 0 1 0-12.8 0`, 0.7);
    shadow(c, `M${r(w / 2 - 6.4)} ${r(oy)}a6.4 6.4 0 0 1 12.8 0h-3a3.4 3.4 0 0 0-6.8 0Z`, 0.4);
  }
}

/* ------------------------------------------------------------------ windows */

/**
 * A glazed sash or casement: frame, panes, glazing bars, and the reveal shadow on top.
 * Returns the glass box.
 */
function glazed(c: Ctx, x: number, y: number, ww: number, wh: number, cols: number, rows: number, opts: { arch?: boolean; split?: boolean; kind?: 'upper' | 'shop' } = {}) {
  const i = 2.4;
  const bar = 1.6;
  const gx = x + i;
  const gw = ww - i * 2;
  const top = opts.arch ? y + ww / 2 : y;
  const frameD = opts.arch ? `M${r(x)} ${r(y + wh)}V${r(top)}A${r(ww / 2)} ${r(ww / 2)} 0 0 1 ${r(x + ww)} ${r(top)}V${r(y + wh)}Z` : R(x, y, ww, wh);
  let d: string;
  if (opts.split) {
    const rail = 3;
    const bodyTop = top + i;
    const glassH = y + wh - i - bodyTop;
    const half = (glassH - rail) / 2;
    d = panes(gx, bodyTop, gw, half, cols, rows, bar) + panes(gx, bodyTop + half + rail, gw, half, cols, rows, bar);
    if (opts.arch) d += `M${r(gx)} ${r(top)}A${r(gw / 2)} ${r(gw / 2)} 0 0 1 ${r(gx + gw)} ${r(top)}Z`;
  } else d = panes(gx, y + i, gw, wh - i * 2, cols, rows, bar);
  const g = glassFill(c, opts.kind ?? 'upper');
  wash(c, fill(c, frameD, c.frame) + path(d, g.fill), { soft: true });
  ink(c, opts.arch ? frameD : K(c, x, y, ww, wh), 0.8);
  ink(c, d, 0.4, { opacity: 0.7 });
  if (g.lit) {
    c.L.lamp.push(path(d, g.fill, ' opacity=".35"'));
    spill(c, x + ww / 2, y + wh / 2, ww * 1.2, wh * 0.9, 0.55);
  } else if (c.mode === 'day' && c.rnd() < 0.35) {
    // a blind pulled part-way down
    const bh = (wh - i * 2) * (0.2 + c.rnd() * 0.3);
    wash(c, fill(c, R(gx, top + i, gw, bh), c.rnd() < 0.5 ? '#efe7d4' : '#d9c7a5'), { soft: true });
    ink(c, `M${r(gx)} ${r(top + i + bh)}h${r(gw)}`, 0.5);
  }
  return { x: gx, y: top + i, w: gw, h: y + wh - i - top - i, lit: g.lit };
}

function upperWindow(c: Ctx, x: number, y: number, ww: number, wh: number, storey: number) {
  const { f } = c;
  const style = f.windows.style;
  const surround = f.windows.surround;
  const isBrick = f.wall.material === 'brick';
  c.holes.push({ x: x - 8, y: y - 12, w: ww + 16, h: wh + 20 });
  if (c.rnd() < 0.6) c.spots.push([x + ww + 10 + c.rnd() * 8, y + wh + 12 + c.rnd() * 10, 14 + c.rnd() * 10]);
  if (c.rnd() < 0.35) c.spots.push([x - 12, y + 4, 12 + c.rnd() * 8]);

  if (surround === 'stone' || surround === 'pediment') {
    const sd = R(x - 8, y - 8, ww + 16, wh + 12);
    wash(c, fill(c, sd, c.trim));
    ink(c, K(c, x - 8, y - 8, ww + 16, wh + 12), 0.8);
    cast(c, sd, 2.6, 0.26);
    if (surround === 'pediment' && storey === 0) {
      const pd = `M${r(x - 12)} ${r(y - 11)}H${r(x + ww + 12)}L${r(x + ww / 2)} ${r(y - 27)}Z`;
      wash(c, fill(c, pd, c.trim));
      ink(c, pd + `M${r(x - 12)} ${r(y - 11)}h${r(ww + 24)}`, 0.8);
      cast(c, pd, 3, 0.3);
      shadow(c, `M${r(x - 6)} ${r(y - 12)}H${r(x + ww + 6)}L${r(x + ww / 2)} ${r(y - 21)}Z`, 0.16);
    } else {
      const hd = R(x - 10, y - 12, ww + 20, 4.5);
      wash(c, fill(c, hd, c.trim));
      ink(c, hd, 0.7);
      shadow(c, R(x - 8, y - 7.5, ww + 18, 3), 0.35);
    }
  } else if (surround === 'arch' || (isBrick && style !== 'round')) {
    const hc = isBrick ? darken(f.wall.color, 0.12) : c.trim;
    let hd: string;
    if (style === 'arched') hd = `M${r(x - 6)} ${r(y + ww / 2)}A${r(ww / 2 + 6)} ${r(ww / 2 + 6)} 0 0 1 ${r(x + ww + 6)} ${r(y + ww / 2)}Z`;
    else if (surround === 'arch') hd = `M${r(x - 6)} ${r(y + 2)}Q${r(x + ww / 2)} ${r(y - 16)} ${r(x + ww + 6)} ${r(y + 2)}Z`;
    else hd = R(x - 5, y - 10, ww + 10, 8);
    wash(c, fill(c, hd, hc));
    // the voussoirs of a flat brick arch
    if (style !== 'arched' && surround !== 'arch') {
      let v = '';
      for (let k = 1; k < 7; k++) {
        const t = k / 7;
        v += `M${r(x - 5 + (ww + 10) * t)} ${r(y - 10)}l${r((t - 0.5) * 3)} 8`;
      }
      ink(c, v, 0.4, { opacity: 0.55 });
    }
    ink(c, hd, 0.6, { opacity: 0.8 });
  }

  if (style === 'round') {
    const cx = x + ww / 2;
    const cy = y + wh / 2;
    const rad = Math.min(ww, wh) / 2;
    const circ = (rr: number) => `M${r(cx - rr)} ${r(cy)}a${r(rr)} ${r(rr)} 0 1 0 ${r(rr * 2)} 0a${r(rr)} ${r(rr)} 0 1 0 ${r(-rr * 2)} 0Z`;
    const g = glassFill(c, 'upper');
    wash(c, fill(c, circ(rad + 5), c.trim) + fill(c, circ(rad), c.frame) + path(circ(rad - 2.5), g.fill));
    ink(c, circ(rad + 5) + circ(rad - 2.5) + `M${r(cx - rad)} ${r(cy)}h${r(rad * 2)}M${r(cx)} ${r(cy - rad)}v${r(rad * 2)}`, 0.7);
    shadow(c, `M${r(cx - rad)} ${r(cy)}a${r(rad)} ${r(rad)} 0 0 1 ${r(rad * 2)} 0h-4a${r(rad - 4)} ${r(rad - 4)} 0 0 0 ${r(-(rad - 4) * 2)} 0Z`, 0.4);
    if (g.lit) spill(c, cx, cy, rad * 2.4, rad * 2.2, 0.5);
    return;
  }

  const arch = style === 'arched';
  // the opening, then the window set back in it
  const od = arch ? `M${r(x - 3)} ${r(y + wh + 2)}V${r(y + ww / 2)}A${r(ww / 2 + 3)} ${r(ww / 2 + 3)} 0 0 1 ${r(x + ww + 3)} ${r(y + ww / 2)}V${r(y + wh + 2)}Z` : R(x - 3, y - 3, ww + 6, wh + 5);
  wash(c, fill(c, od, mix(f.wall.color, '#2a2230', 0.55)), { soft: true });
  const [cols, rows] = style === 'casement' ? [2, 3] : style === 'sash6' ? [3, 2] : style === 'sash1' ? [1, 1] : [2, 1];
  const g = glazed(c, x, y, ww, wh, cols, rows, { arch, split: style !== 'casement' });
  // reveal: the wall's thickness shades the top and left of the frame
  recess(c, x - 3, y - 3, ww + 6, wh + 5, 6, 0.42);
  ink(c, arch ? od : K(c, x - 3, y - 3, ww + 6, wh + 5), 0.9);
  // curtains at the sides of some windows
  if (c.rnd() < 0.3) {
    const cc = [ '#7a2a22', '#2f4a3a', '#c9b48a', '#5a3a52' ][Math.floor(c.rnd() * 4)];
    const cw = g.w * 0.18;
    wash(c, fill(c, `M${r(g.x)} ${r(g.y)}h${r(cw)}q${r(-cw * 0.4)} ${r(g.h * 0.5)} ${r(-cw * 0.2)} ${r(g.h)}H${r(g.x)}Z` + `M${r(g.x + g.w)} ${r(g.y)}h${r(-cw)}q${r(cw * 0.4)} ${r(g.h * 0.5)} ${r(cw * 0.2)} ${r(g.h)}H${r(g.x + g.w)}Z`, cc), { soft: true, opacity: c.mode === 'night' && g.lit ? 0.7 : 0.9 });
  }
  // sill, with its shadow and a stain running down from it
  const sd = R(x - 6, y + wh + 1, ww + 12, 5);
  wash(c, fill(c, sd, c.trim));
  ink(c, K(c, x - 6, y + wh + 1, ww + 12, 5), 0.7);
  cast(c, sd, 3.2, 0.34);
  if (c.rnd() < 0.55) stain(c, x + ww * (0.2 + c.rnd() * 0.6), y + wh + 7, 12 + c.rnd() * 26, 4 + c.rnd() * 5, 0.1);
}

function upperFloors(c: Ctx) {
  const { f, yG } = c;
  const heights = windowHeights(f.storeys);
  const ww = Math.min(30, c.bayW * 0.55);
  for (let s = 0; s < f.storeys; s++) {
    const sTop = yG - (s + 1) * STOREY;
    const wh = f.windows.style === 'round' && s === f.storeys - 1 ? 30 : heights[s];
    const y = sTop + (STOREY - wh) * 0.45;
    if (f.wall.material !== 'brick' && s > 0) {
      // a plain string course between storeys
      ink(c, `M0 ${r(sTop + STOREY - 4)}H${r(c.w)}`, 0.5, { opacity: 0.5 });
      shadow(c, R(0, sTop + STOREY - 4, c.w, 3), 0.12);
    }
    for (let j = 0; j < f.bays; j++) {
      const cx = PIER + c.bayW * (j + 0.5);
      upperWindow(c, cx - ww / 2, y, ww, wh, s);
    }
  }
}

/* ------------------------------------------------------------------ shopfront */

function layoutSlots(layout: string, x0: number, x1: number): Slot[] {
  const chars = layout.split('');
  const fixed = chars.filter((ch) => !FLEX(ch)).reduce((s, ch) => s + OPENING_W[ch], 0);
  const flexCount = chars.filter(FLEX).length;
  const avail = x1 - x0 - GAP * (chars.length - 1);
  const flex = flexCount ? Math.max(26, (avail - fixed) / flexCount) : 0;
  const scale = flexCount ? 1 : avail / fixed;
  const total = chars.reduce((s, ch) => s + (FLEX(ch) ? flex : OPENING_W[ch] * scale), 0) + GAP * (chars.length - 1);
  let x = x0 + (x1 - x0 - total) / 2;
  return chars.map((ch) => {
    const w = FLEX(ch) ? flex : OPENING_W[ch] * scale;
    const s = { ch, x, w };
    x += w + GAP;
    return s;
  });
}

/** Faint figures and shelves seen through a lit window at night; reflections by day. */
function interior(c: Ctx, g: Box) {
  if (c.mode === 'night') {
    let s = '';
    const shelfY = g.y + g.h * 0.28;
    s += path(R(g.x, shelfY, g.w, 1.4), '#6b3a16', ' fill-opacity=".5"');
    for (let x = g.x + 3; x < g.x + g.w - 3; x += 3 + c.rnd() * 3) s += path(R(x, shelfY - 4 - c.rnd() * 3, 1.6, 7), c.rnd() < 0.5 ? '#7a4a1e' : '#5a2f12', ' fill-opacity=".45"');
    const n = Math.max(1, Math.round(g.w / 30));
    for (let k = 0; k < n; k++) {
      if (c.rnd() < 0.3) continue;
      const px = g.x + g.w * ((k + 0.3 + c.rnd() * 0.4) / n);
      const py = g.y + g.h * (0.62 + c.rnd() * 0.12);
      s += `<circle cx="${r(px)}" cy="${r(py - 7)}" r="${r(3.2 + c.rnd())}" fill="#4a250e" fill-opacity=".55"/>`;
      s += `<path d="M${r(px - 7)} ${r(g.y + g.h)}Q${r(px - 7)} ${r(py - 2)} ${r(px)} ${r(py - 2)}Q${r(px + 7)} ${r(py - 2)} ${r(px + 7)} ${r(g.y + g.h)}Z" fill="#4a250e" fill-opacity=".5"/>`;
    }
    wash(c, s, { soft: true });
    spill(c, g.x + g.w / 2, g.y + g.h * 0.6, g.w * 0.9 + 20, g.h + 20, 0.7);
  } else {
    // reflections of the buildings across the street
    let s = '';
    for (let k = 0; k < 3; k++) {
      const x = g.x + g.w * (0.15 + c.rnd() * 0.7);
      s += path(R(x, g.y + g.h * (0.1 + c.rnd() * 0.3), 1.5 + c.rnd() * 3, g.h * (0.4 + c.rnd() * 0.4)), '#ffffff', ' fill-opacity=".12"');
    }
    wash(c, s, { soft: true });
  }
}

function shopWindow(c: Ctx, s: Slot, y0: number, y1: number, sc: string, idx: number) {
  const { f } = c;
  const tiles = f.extras.includes('tiles');
  const sr = f.shop.stallriser ?? darken(sc, 0.1);
  const srH = 28;
  // stallriser: a raised panel, or glazed tiles
  if (tiles) {
    let t = '';
    for (let yy = y1 - srH; yy < y1 - 2; yy += 4)
      for (let xx = s.x, k = 0; xx < s.x + s.w; xx += 4, k++) if ((k + Math.round(yy / 4)) % 2) t += R(xx, yy, Math.min(4, s.x + s.w - xx), 4);
    wash(c, fill(c, R(s.x, y1 - srH, s.w, srH - 2), '#e8dcc3') + fill(c, t, '#9b3d2c'), { soft: true });
  } else {
    wash(c, fill(c, R(s.x, y1 - srH, s.w, srH - 2), sr) + fill(c, R(s.x + 4, y1 - srH + 4, s.w - 8, srH - 10), darken(sr, 0.08)));
    bevel(c, s.x + 4, y1 - srH + 4, s.w - 8, srH - 10, 2);
    ink(c, K(c, s.x + 4, y1 - srH + 4, s.w - 8, srH - 10), 0.5, { opacity: 0.7 });
  }
  ink(c, K(c, s.x, y1 - srH, s.w, srH - 2), 0.7);
  // the ledge over the stallriser throws a thin shadow
  box(c, s.x - 1.5, y1 - srH - 4, s.w + 3, 4, lighten(sc, 0.12), 0.6);
  shadow(c, R(s.x, y1 - srH, s.w, 3), 0.35);

  const tH = f.shop.transom === 'none' ? 0 : 22;
  const gTop = y0 + (tH ? tH + 6 : 2);
  const gBot = y1 - srH - 6;
  if (tH) {
    const n = Math.max(1, Math.round(s.w / 30));
    const d = panes(s.x + 2, y0 + 2, s.w - 4, tH, n, 1, 3);
    const t = f.shop.transom;
    const g = glassFill(c, 'etched');
    wash(c, fill(c, R(s.x, y0, s.w, tH + 4), sc) + path(d, g.fill), { soft: true });
    if (t === 'etched') stipple(c, s.x + s.w / 2, y0 + 2 + tH / 2, s.w / 2 - 3, tH / 2 - 2, Math.round(s.w * 0.9), 0.28);
    if (t === 'leaded') {
      let l = '';
      for (let x = s.x + 2; x < s.x + s.w - 2; x += 8) l += `M${r(x)} ${r(y0 + 2)}l8 ${tH}M${r(x + 8)} ${r(y0 + 2)}l-8 ${tH}`;
      ink(c, l, 0.4, { opacity: 0.55 });
    }
    if (t === 'stained') {
      const cols = ['#8a2a2a', '#2f5d4a', '#c9a24b', '#34507e', '#6b3a6b'];
      const pw = (s.w - 4 - 3 * (n - 1)) / n;
      let st = '';
      for (let i = 0; i < n; i++) {
        const px = s.x + 2 + i * (pw + 3);
        const sc1 = c.mode === 'night' ? mix(cols[(i + idx) % cols.length], '#ffd27a', 0.3) : tone(cols[(i + idx) % cols.length], 'day');
        const sc2 = c.mode === 'night' ? mix(cols[(i + idx + 2) % cols.length], '#ffd27a', 0.3) : tone(cols[(i + idx + 2) % cols.length], 'day');
        st += path(R(px + 2, y0 + 4, pw - 4, tH - 4), sc1, ' fill-opacity=".6"');
        st += `<circle cx="${r(px + pw / 2)}" cy="${r(y0 + 2 + tH / 2)}" r="${r(Math.min(pw, tH) / 3.2)}" fill="${sc2}" fill-opacity=".85"/>`;
      }
      wash(c, st, { soft: true });
      ink(c, `M${r(s.x + 2)} ${r(y0 + 2 + tH / 2)}h${r(s.w - 4)}`, 0.35, { opacity: 0.5 });
    }
    ink(c, d, 0.45, { opacity: 0.75 });
    if (g.lit) spill(c, s.x + s.w / 2, y0 + tH / 2, s.w * 0.8, tH * 1.4, 0.4);
    const words = f.shop.transomText;
    if (words && words.length) {
      const word = words[idx % words.length];
      if (word) letters(c, word, s.x + s.w / 2, y0 + 2 + tH / 2, s.w - 10, 9, 'gold', { weight: 700, spacing: 0.14 });
    }
  }
  const m = s.w > 96 ? 3 : s.w > 58 ? 2 : 1;
  const d = panes(s.x + 2, gTop, s.w - 4, gBot - gTop, m, 1, 3);
  const g = glassFill(c, 'shop');
  wash(c, fill(c, R(s.x, gTop - 2, s.w, gBot - gTop + 4), sc) + path(d, g.fill), { soft: true });
  interior(c, { x: s.x + 2, y: gTop, w: s.w - 4, h: gBot - gTop });
  recess(c, s.x + 2, gTop, s.w - 4, gBot - gTop, 7, 0.4);
  ink(c, d, 0.6);
}

function door(c: Ctx, s: Slot, y0: number, y1: number, sc: string, side = false) {
  const dc = side ? darken(sc, 0.06) : darken(sc, 0.16);
  const fanH = side ? 16 : 18;
  // the opening is deep: dark, with a hard shadow on its top and left
  wash(c, fill(c, R(s.x, y0, s.w, y1 - y0), mix(sc, '#140f0c', 0.6)), { soft: true });
  const fan = glassFill(c, 'fan');
  const fanD = side ? `M${r(s.x + 2)} ${r(y0 + fanH)}A${r(s.w / 2 - 2)} ${r(fanH - 2)} 0 0 1 ${r(s.x + s.w - 2)} ${r(y0 + fanH)}Z` : panes(s.x + 2, y0 + 2, s.w - 4, fanH - 2, 3, 1, 2.5);
  wash(c, path(fanD, fan.fill), { soft: true });
  ink(c, fanD, 0.45, { opacity: 0.8 });
  if (fan.lit) spill(c, s.x + s.w / 2, y0 + fanH / 2, s.w, fanH * 1.6, 0.5);
  box(c, s.x, y0 + fanH, s.w, 3, lighten(sc, 0.1), 0.5);
  const dy = y0 + fanH + 3;
  const leafW = s.w - 4;
  const double = !side && s.w >= 38;
  const leaves = double ? 2 : 1;
  const lw = (leafW - (double ? 2 : 0)) / leaves;
  const lh = y1 - dy;
  wash(c, fill(c, R(s.x + 2, dy, leafW, lh), dc));
  for (let i = 0; i < leaves; i++) {
    const lx = s.x + 2 + i * (lw + 2);
    if (!side) {
      const g = glassFill(c, 'shop');
      const gd = R(lx + 4.5, dy + 4.5, lw - 9, lh * 0.46 - 3);
      wash(c, path(gd, g.fill), { soft: true });
      bevel(c, lx + 3, dy + 3, lw - 6, lh * 0.46, 1.5, true);
      bevel(c, lx + 4, dy + lh * 0.56, lw - 8, lh * 0.36, 2);
      ink(c, gd + R(lx + 4, dy + lh * 0.56, lw - 8, lh * 0.36), 0.5, { opacity: 0.8 });
      if (g.lit) spill(c, lx + lw / 2, dy + lh * 0.25, lw * 1.2, lh * 0.5, 0.45);
    } else {
      for (let k = 0; k < 2; k++) {
        bevel(c, lx + 4, dy + 4 + k * (lh / 2), lw - 8, lh / 2 - 8, 1.8);
        ink(c, K(c, lx + 4, dy + 4 + k * (lh / 2), lw - 8, lh / 2 - 8), 0.45, { opacity: 0.7 });
      }
    }
  }
  ink(c, K(c, s.x + 2, dy, leafW, lh) + (double ? `M${r(s.x + s.w / 2)} ${r(dy)}V${r(y1)}` : ''), 0.7);
  recess(c, s.x, y0, s.w, y1 - y0, 10, 0.5);
  const hx = double ? s.x + s.w / 2 + 4 : s.x + s.w - 7;
  c.L.sign.push(`<circle cx="${r(hx)}" cy="${r(dy + lh * 0.55)}" r="1.7" fill="url(#gGilt)" stroke="${INK[c.mode]}" stroke-width=".3"/>`);
  // stone step
  box(c, s.x - 3, c.h - 6, s.w + 6, 6, '#b1aba0', 0.7);
  shadow(c, R(s.x - 3, c.h - 6, s.w + 6, 2.2), 0.35);
}

function archway(c: Ctx, s: Slot, y0: number, y1: number) {
  const rad = s.w / 2;
  const top = y0 + 4;
  const ring = `M${r(s.x - 6)} ${r(y1)}V${r(top + rad)}A${r(rad + 6)} ${r(rad + 6)} 0 0 1 ${r(s.x + s.w + 6)} ${r(top + rad)}V${r(y1)}Z`;
  const hole = `M${r(s.x)} ${r(y1)}V${r(top + rad + 4)}A${r(rad)} ${r(rad)} 0 0 1 ${r(s.x + s.w)} ${r(top + rad + 4)}V${r(y1)}Z`;
  const far = `M${r(s.x + 9)} ${r(y1)}V${r(top + rad + 16)}A${r(rad - 9)} ${r(rad - 9)} 0 0 1 ${r(s.x + s.w - 9)} ${r(top + rad + 16)}V${r(y1)}Z`;
  wash(c, fill(c, ring, c.trim));
  wash(c, fill(c, hole, '#221d19') + path(far, c.mode === 'day' ? tone('#8d8778', 'day') : 'url(#gShopLit)', ' fill-opacity=".7"'), { soft: true });
  ink(c, ring + hole, 0.8);
  // voussoirs
  let v = '';
  for (let k = 1; k < 9; k++) {
    const a = Math.PI * (k / 9);
    v += `M${r(s.x + s.w / 2 - Math.cos(a) * rad)} ${r(top + rad + 4 - Math.sin(a) * rad)}L${r(s.x + s.w / 2 - Math.cos(a) * (rad + 6))} ${r(top + rad + 4 - Math.sin(a) * (rad + 6))}`;
  }
  ink(c, v, 0.5, { opacity: 0.7 });
  recess(c, s.x, top, s.w, y1 - top, 12, 0.5);
  let bars = '';
  for (let x = s.x + 6; x < s.x + s.w - 3; x += 7) bars += `M${r(x)} ${r(y1)}V${r(top + rad + 6)}`;
  ink(c, bars + `M${r(s.x + 2)} ${r(top + rad + 23)}h${r(s.w - 4)}`, 1.3, { front: true });
  box(c, s.x + s.w / 2 - 5, top - 5, 10, 12, lighten(c.trim, 0.12), 0.7);
  spill(c, s.x + s.w / 2, top + rad + 24, rad + 14, rad + 20, 0.6);
  box(c, s.x - 6, c.h - 6, s.w + 12, 6, '#b1aba0', 0.7);
}

function smallWindow(c: Ctx, s: Slot, y0: number, y1: number, inWall: boolean) {
  const wy = inWall ? y0 + 12 : y0 + 6;
  const wh = inWall ? y1 - y0 - 46 : y1 - y0 - 40;
  const prev = c.frame;
  c.frame = c.f.windows.frame ?? (inWall ? '#f2eee4' : lighten(c.f.shop.color, 0.1));
  wash(c, fill(c, R(s.x - 3, wy - 3, s.w + 6, wh + 5), mix(inWall ? c.f.wall.color : c.f.shop.color, '#2a2230', 0.55)), { soft: true });
  glazed(c, s.x, wy, s.w, wh, 2, 3);
  c.frame = prev;
  recess(c, s.x - 3, wy - 3, s.w + 6, wh + 5, 6, 0.42);
  ink(c, K(c, s.x - 3, wy - 3, s.w + 6, wh + 5), 0.8);
  const sd = R(s.x - 5, wy + wh, s.w + 10, 5);
  wash(c, fill(c, sd, inWall ? c.trim : lighten(c.f.shop.color, 0.12)));
  ink(c, sd, 0.6);
  cast(c, sd, 3, 0.3);
}

function shopfront(c: Ctx) {
  const { f, w, h, yG } = c;
  const sc = f.shop.color;
  const style = f.fascia.style;

  if (f.shop.plain) {
    // cottage or country front: openings straight into the wall, lettering painted on it
    const y0 = yG + (f.fascia.sub ? 54 : 46);
    const y1 = h - 4;
    wash(c, fill(c, R(0, h - 10, w, 10), darken(f.wall.color, 0.22)));
    ink(c, `M0 ${r(h - 10)}H${r(w)}`, 0.6);
    c.shopTop = y0;
    c.slots = layoutSlots(f.shop.layout, 16, w - 16);
    for (const s of c.slots) {
      if (s.ch === 'D' || s.ch === 'd') {
        box(c, s.x - 5, y0 - 5, s.w + 10, y1 - y0 + 5, c.trim, 0.7);
        door(c, s, y0, y1, sc, s.ch === 'd');
        if (s.ch === 'D') c.doors.push(s);
      } else if (s.ch === 'A') {
        archway(c, s, y0, y1);
        c.doors.push(s);
      } else if (s.ch !== '_') smallWindow(c, s, y0, y1, true);
    }
    wallLetters(c, f.fascia.text, w / 2, yG + 24, w - 30, 22, { weight: 720 });
    if (f.fascia.sub) wallLetters(c, f.fascia.sub, w / 2, yG + 41, w * 0.5, 9, { spacing: 0.2, weight: 600 });
    return;
  }

  const pilC = f.shop.pilasters ?? sc;
  const board = f.fascia.board ?? (style === 'red' || style === 'black' ? '#efe6d2' : darken(sc, 0.12));
  wash(c, fill(c, R(0, yG, w, h - yG), sc));
  const fy = yG + CORNICE;
  // the fascia: a board set back under a projecting moulded cornice
  wash(c, fill(c, R(PIL, fy, w - 2 * PIL, FASCIA_H), board));
  bevel(c, PIL + 3, fy + 3, w - 2 * PIL - 6, FASCIA_H - 6, 1.6, true);
  ink(c, K(c, PIL, fy, w - 2 * PIL, FASCIA_H), 0.8);
  ink(c, K(c, PIL + 3, fy + 3, w - 2 * PIL - 6, FASCIA_H - 6), 0.4, { opacity: 0.6 });
  const cd = R(-2, yG - 1, w + 4, CORNICE);
  wash(c, fill(c, cd, lighten(sc, 0.12)));
  ink(c, cd + `M-2 ${r(yG + 3)}H${r(w + 2)}`, 0.7);
  shadow(c, R(-2, yG + 3, w + 4, CORNICE - 4), 0.2);
  shadow(c, R(PIL, fy, w - 2 * PIL, 5), 0.4);

  // pilasters, shaded as if round, with a console bracket at the top
  for (const px of [0, w - PIL]) {
    const pd = R(px, fy, PIL, h - fy);
    wash(c, fill(c, pd, pilC));
    shadow(c, R(px + PIL * 0.58, fy, PIL * 0.42, h - fy), 0.3);
    wash(c, path(R(px + 1.5, fy, 2.2, h - fy), '#fff', ` fill-opacity="${c.mode === 'day' ? 0.18 : 0.05}"`));
    ink(c, pd + `M${r(px + 4)} ${r(fy + FASCIA_H + 6)}V${r(h - 22)}M${r(px + PIL - 4)} ${r(fy + FASCIA_H + 6)}V${r(h - 22)}`, 0.6);
    const con = `M${r(px + 1.5)} ${r(fy + 2)}h${r(PIL - 3)}v${r(FASCIA_H - 12)}a${r((PIL - 3) / 2)} ${r((PIL - 3) / 2)} 0 0 1 ${r(-(PIL - 3))} 0Z`;
    wash(c, fill(c, con, lighten(pilC, 0.1)));
    ink(c, con, 0.6);
    cast(c, con, 2.2, 0.3);
    box(c, px - 1, h - 16, PIL + 2, 16, darken(pilC, 0.12), 0.6);
    shadow(c, R(px - 1, h - 16, PIL + 2, 2.5), 0.3);
  }

  if (style === 'wall' && f.storeys > 0) {
    wallLetters(c, f.fascia.text, w / 2, yG - 14, w - 2 * PIER - 8, 20, { weight: 720 });
  } else {
    const maxW = w - 2 * PIL - 26;
    if (f.fascia.sub) {
      letters(c, f.fascia.text, w / 2, fy + FASCIA_H / 2 - 4, maxW, 15, style);
      letters(c, f.fascia.sub, w / 2, fy + FASCIA_H - 7.5, maxW * 0.7, 7, style, { spacing: 0.2, weight: 600 });
    } else letters(c, f.fascia.text, w / 2, fy + FASCIA_H / 2, maxW, 19, style);
  }

  const y0 = fy + FASCIA_H + 6;
  const y1 = h - 6;
  box(c, 0, h - 6, w, 6, darken(sc, 0.25), 0.6);
  let wi = 0;
  c.shopTop = y0;
  c.slots = layoutSlots(f.shop.layout, PIL + 5, w - PIL - 5);
  for (const s of c.slots) {
    if (s.ch === 'W') shopWindow(c, s, y0, y1, sc, wi++);
    else if (s.ch === 'w') smallWindow(c, s, y0, y1, false);
    else if (s.ch === 'D') {
      door(c, s, y0, y1, sc);
      c.doors.push(s);
    } else if (s.ch === 'd') door(c, s, y0, y1, sc, true);
    else if (s.ch === 'A') archway(c, s, y0, y1);
  }
  // the whole front sits back a little under the fascia
  shadow(c, R(PIL, y0 - 6, w - 2 * PIL, 6), 0.3);
}

/* ------------------------------------------------------------------ things in front */

/** Leaves and flowers dabbed on in watercolour, with a few pen marks. */
export function foliage(c: Ctx, cx: number, cy: number, rx: number, ry: number, n: number) {
  let s = `<ellipse cx="${r(cx)}" cy="${r(cy)}" rx="${r(rx * 0.45)}" ry="${r(ry * 0.4)}" fill="${tone(LEAVES[2], c.mode)}"/>`;
  const count = Math.round(10 + (rx * ry) / 12);
  for (let i = 0; i < count; i++) {
    const a = c.rnd() * Math.PI * 2;
    const d = Math.sqrt(c.rnd());
    const x = cx + Math.cos(a) * rx * 0.5 * d;
    const y = cy + Math.sin(a) * ry * 0.55 * d;
    const lr = 1.6 + c.rnd() * 1.8;
    s += `<ellipse cx="${r(x)}" cy="${r(y)}" rx="${r(lr)}" ry="${r(lr * 0.55)}" transform="rotate(${Math.round(c.rnd() * 180)} ${r(x)} ${r(y)})" fill="${tone(LEAVES[Math.floor(c.rnd() * LEAVES.length)], c.mode)}"/>`;
  }
  for (let i = 0; i < n; i++)
    s += `<circle cx="${r(cx + (c.rnd() - 0.5) * rx * 0.9)}" cy="${r(cy + (c.rnd() - 0.65) * ry * 0.9)}" r="${r(0.9 + c.rnd() * 1)}" fill="${tone(FLOWERS[Math.floor(c.rnd() * FLOWERS.length)], c.mode)}"/>`;
  wash(c, s, { front: true, soft: true });
  let marks = '';
  for (let i = 0; i < Math.round(count / 3); i++) {
    const x = cx + (c.rnd() - 0.5) * rx * 0.9;
    const y = cy + (c.rnd() - 0.4) * ry * 0.9;
    marks += `M${r(x)} ${r(y)}q${r(1 + c.rnd() * 1.5)} ${r(-1 - c.rnd())} ${r(2.5 + c.rnd() * 2)} 0`;
  }
  ink(c, marks, 0.4, { front: true, opacity: 0.55 });
  shadow(c, `M${r(cx - rx * 0.5)} ${r(cy)}Q${r(cx)} ${r(cy + ry * 0.75)} ${r(cx + rx * 0.5)} ${r(cy)}Z`, 0.3, { front: true });
}

function lanternAt(c: Ctx, x: number, y: number, bracket = 8) {
  const iron = '#1d1b19';
  const d = `M${r(x - 7)} ${r(y + 1)}L${r(x)} ${r(y - 5)}L${r(x + 7)} ${r(y + 1)}Z` + R(x - 5.5, y + 1, 11, 15) + R(x - 3, y + 16, 6, 3);
  cast(c, d + R(x - 1, y - bracket, 2, bracket), 5, 0.3);
  wash(c, fill(c, d + R(x - 1, y - bracket, 2, bracket), iron), { front: true, soft: true });
  const glass = R(x - 3.8, y + 2.6, 7.6, 11.8);
  if (c.mode === 'night') {
    c.L.lamp.push(path(glass, '#ffe3a0') + `<circle cx="${r(x)}" cy="${r(y + 8)}" r="3" fill="#fff6dc"/>`);
    c.L.glow.push(`<circle cx="${r(x)}" cy="${r(y + 8)}" r="30" fill="url(#gBloom)"/>`);
  } else c.L.lamp.push(path(glass, tone('#e9e3d2', 'day')) + path(`M${r(x - 3.8)} ${r(y + 2.6)}l3 0l-3 6Z`, '#fff', ' fill-opacity=".6"'));
  ink(c, d + glass, 0.6, { front: true });
}

function extras(c: Ctx) {
  const { f, w, h, yG } = c;
  const has = (e: string) => (f.extras as string[]).includes(e);
  const fy = yG + CORNICE;

  if (has('lanterns') && !f.shop.plain) for (const x of [PIL / 2, w - PIL / 2]) lanternAt(c, x, fy + FASCIA_H + 10);
  if (has('lanterns') && f.shop.plain) {
    const d = c.doors[0];
    const y = yG + (f.fascia.sub ? 58 : 50);
    for (const x of d ? [d.x - 14, d.x + d.w + 14] : [w / 2]) lanternAt(c, x, y, 6);
  }

  if (has('baskets')) {
    const y = f.storeys > 0 ? yG - 24 : fy + FASCIA_H + 22;
    for (const x of [PIER + 2, w - PIER - 2]) {
      const pot = `M${r(x - 10)} ${r(y - 2)}h20a10 8 0 0 1-20 0Z`;
      cast(c, pot + `M${r(x - 11)} ${r(y - 8)}h22v10h-22Z`, 7, 0.28);
      ink(c, `M${r(x)} ${r(y - 14)}v8`, 1.4, { front: true });
      wash(c, fill(c, pot, '#2a2420'), { front: true, soft: true });
      ink(c, pot, 0.6, { front: true });
      foliage(c, x, y - 4, 24, 12, 10);
      ink(c, `M${r(x - 8)} ${r(y + 2)}q-2 8 1 12M${r(x + 7)} ${r(y + 2)}q3 7 0 11`, 1.4, { front: true, opacity: 0.8 });
    }
  }

  if (has('boxes') && f.storeys > 0) {
    const wh = windowHeights(f.storeys)[0];
    const y = yG - STOREY + (STOREY - wh) * 0.45 + wh + 1;
    const ww = Math.min(30, c.bayW * 0.55);
    for (let j = 0; j < f.bays; j++) {
      const cx = PIER + c.bayW * (j + 0.5);
      const bx = R(cx - ww / 2 - 4, y - 3, ww + 8, 8);
      cast(c, bx, 5, 0.3);
      foliage(c, cx, y - 6, ww + 6, 8, 7);
      wash(c, fill(c, bx, '#33402d'), { front: true, soft: true });
      ink(c, bx, 0.6, { front: true });
    }
  }

  if (has('ivy') && f.storeys > 0) {
    const x1 = w * 0.42;
    const top = c.yE + (yG - c.yE) * 0.15;
    let s = '';
    const n = Math.round(((x1 * (yG - top)) / 120) * 0.9);
    for (let i = 0; i < n; i++) {
      const yy = top + Math.sqrt(c.rnd()) * (yG - top);
      const reach = ((yy - top) / (yG - top)) * x1 + 8;
      s += `<circle cx="${r(c.rnd() * reach)}" cy="${r(yy)}" r="${r(3.5 + c.rnd() * 5)}" fill="${tone(LEAVES[Math.floor(c.rnd() * LEAVES.length)], c.mode)}"/>`;
    }
    wash(c, s, { front: true });
    hatch(c, 0, top + (yG - top) * 0.5, x1 * 0.5, (yG - top) * 0.45, 3.2, 0.25, 0.4, true);
  }

  if (has('plaque') && f.storeys > 0) {
    const x = f.bays > 1 ? PIER + c.bayW : w - PIER / 2;
    const y = yG - STOREY / 2;
    const d = `M${r(x - 7.5)} ${r(y)}a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0-15 0Z`;
    cast(c, d, 2, 0.3);
    wash(c, fill(c, d, '#f2efe6') + `<circle cx="${r(x)}" cy="${r(y)}" r="6.2" fill="${tone('#2a4d7a', c.mode)}"/>`, { soft: true });
    ink(c, d, 0.6);
  }

  if (has('sign') && f.sign && f.storeys > 0) {
    const y = yG - STOREY + 18;
    const board = R(7, y + 8, 26, 34);
    cast(c, board + R(2, y, 34, 2.5), 8, 0.32);
    ink(c, `M2 ${r(y + 1.2)}H36M6 ${r(y + 2)}l3 6M31 ${r(y + 2)}l-3 6`, 1.2, { front: true });
    wash(c, fill(c, board, f.sign.color), { front: true, soft: true });
    bevel(c, 7, y + 8, 26, 34, 1.6, false, true);
    ink(c, board, 0.7, { front: true });
    c.L.fwash.push(`<rect x="9" y="${r(y + 10)}" width="22" height="30" fill="none" stroke="url(#gGilt)" stroke-width="1"/>`);
    const icon = ICON_PATHS[f.sign.icon];
    if (icon) {
      const tr = `transform="translate(10.5 ${r(y + 15.5)}) scale(.95)"`;
      c.L.fwash.push(icon.stroke ? `<path d="${icon.d}" ${tr} fill="none" stroke="url(#gGilt)" stroke-width="1.7" stroke-linecap="round"/>` : `<path d="${icon.d}" ${tr} fill="url(#gGilt)" fill-rule="evenodd" stroke="${INK[c.mode]}" stroke-width=".25"/>`);
    }
  }

  if (has('clock') && f.storeys > 0) {
    const cx = w - 22;
    const cy = yG - STOREY / 2 - 4;
    const ring = `M${r(cx - 13)} ${r(cy)}a13 13 0 1 0 26 0a13 13 0 1 0-26 0Z`;
    cast(c, ring + R(cx + 8, cy - 1.2, w - 4 - cx - 8, 2.4), 6, 0.3);
    ink(c, `M${r(cx + 10)} ${r(cy)}H${r(w - 2)}`, 2.2, { front: true });
    c.L.fwash.push(`${path(ring, 'url(#gGilt)')}<circle cx="${r(cx)}" cy="${r(cy)}" r="10.2" fill="${c.mode === 'day' ? '#f5f1e6' : '#fff1c9'}"/>`);
    let ticks = '';
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ticks += `M${r(cx + Math.cos(a) * 8.2)} ${r(cy + Math.sin(a) * 8.2)}L${r(cx + Math.cos(a) * 9.4)} ${r(cy + Math.sin(a) * 9.4)}`;
    }
    ink(c, ring + `M${r(cx - 10.2)} ${r(cy)}a10.2 10.2 0 1 0 20.4 0a10.2 10.2 0 1 0-20.4 0Z` + ticks, 0.6, { front: true });
    ink(c, `M${r(cx)} ${r(cy)}v-6.5M${r(cx)} ${r(cy)}l4.6 2.6`, 1.2, { front: true });
    shadow(c, `M${r(cx - 10.2)} ${r(cy)}a10.2 10.2 0 0 1 20.4 0a10.2 10.2 0 0 0-20.4 3Z`, 0.25, { front: true });
    if (c.mode === 'night') c.L.glow.push(`<circle cx="${r(cx)}" cy="${r(cy)}" r="20" fill="url(#gBloom)" opacity=".5"/>`);
  }

  if (has('awning') && !f.shop.plain) awning(c, PIL, w - PIL, fy + FASCIA_H + 2, 24, f.awning ?? '#7a2420', 12);

  if (has('festoon')) {
    const y = yG - 4;
    const spans = Math.max(2, Math.round(w / 90));
    const sw = (w - 8) / spans;
    let d = `M4 ${r(y)}`;
    const bulbs: [number, number][] = [];
    for (let i = 0; i < spans; i++) {
      const xa = 4 + i * sw;
      d += `Q${r(xa + sw / 2)} ${r(y + 16)} ${r(xa + sw)} ${r(y)}`;
      for (let k = 1; k < 5; k++) {
        const t = k / 5;
        bulbs.push([xa + sw * t, y + 16 * 2 * t * (1 - t)]);
      }
    }
    ink(c, d, 0.6, { front: true });
    for (const [x, yy] of bulbs) {
      c.L.lamp.push(`<circle cx="${r(x)}" cy="${r(yy + 2)}" r="1.9" fill="${c.mode === 'night' ? '#ffe7a6' : '#efe8d6'}" stroke="${INK[c.mode]}" stroke-width=".3"/>`);
      if (c.mode === 'night') c.L.glow.push(`<circle cx="${r(x)}" cy="${r(yy + 2)}" r="9" fill="url(#gBloom)"/>`);
    }
  }

  if (has('barrels')) for (const x of [PIL + 4, w - PIL - 26]) barrel(c, x, h - 32);

  if (has('bench')) {
    const x = w / 2 - 30;
    const d = R(x, h - 18, 60, 4) + R(x, h - 26, 60, 3.5);
    cast(c, d, 4, 0.3);
    wash(c, fill(c, d, '#5b3b24'), { front: true, soft: true });
    ink(c, d + `M${r(x + 5)} ${r(h - 14)}V${r(h)}M${r(x + 55)} ${r(h - 14)}V${r(h)}`, 1.2, { front: true });
  }

  if (has('bike')) {
    const x = w - PIL - 64;
    const y = h - 12;
    ink(c, `M${r(x - 10)} ${r(y)}a10 10 0 1 0 20 0a10 10 0 1 0-20 0ZM${r(x + 24)} ${r(y)}a10 10 0 1 0 20 0a10 10 0 1 0-20 0ZM${r(x)} ${r(y)}l10-14h16l8 14M${r(x + 10)} ${r(y - 14)}l7 14 9-14M${r(x + 8)} ${r(y - 18)}h6M${r(x + 26)} ${r(y - 14)}l-2-5h5`, 1.2, { front: true });
  }
}

/** A striped canvas awning with a scalloped edge, casting a deep shadow below. */
export function awning(c: Ctx, x0: number, x1: number, y: number, ah: number, col: string, stripe: number) {
  let s = '';
  let edge = '';
  for (let x = x0, i = 0; x < x1; x += stripe, i++) {
    const sw = Math.min(stripe, x1 - x);
    const hex = i % 2 ? '#efe6d2' : col;
    s += fill(c, R(x, y, sw, ah) + `M${r(x)} ${r(y + ah)}h${r(sw)}a${r(sw / 2)} ${r(sw / 2.4)} 0 0 1-${r(sw)} 0Z`, hex);
    edge += `M${r(x)} ${r(y + ah)}a${r(sw / 2)} ${r(sw / 2.4)} 0 0 0 ${r(sw)} 0`;
  }
  cast(c, R(x0, y, x1 - x0, ah + 4), Math.min(14, ah * 0.6), 0.36);
  wash(c, s, { front: true });
  shadow(c, R(x0, y, x1 - x0, ah * 0.35), 0.2, { front: true });
  ink(c, K(c, x0, y, x1 - x0, ah) + edge, 0.6, { front: true });
  ink(c, `M${r(x0)} ${r(y + 1)}H${r(x1)}`, 1.4, { front: true });
}

export function barrel(c: Ctx, x: number, y: number) {
  const body = `M${r(x + 1)} ${r(y + 2)}Q${r(x - 1.5)} ${r(y + 15)} ${r(x + 1)} ${r(y + 30)}H${r(x + 21)}Q${r(x + 23.5)} ${r(y + 15)} ${r(x + 21)} ${r(y + 2)}Z`;
  p_shadowGround(c, x + 11, y + 30, 14);
  wash(c, fill(c, body, '#7a4b2a') + `<ellipse cx="${r(x + 11)}" cy="${r(y + 2)}" rx="10" ry="2.2" fill="${tone('#93613a', c.mode)}"/>`, { front: true, soft: true });
  shadow(c, `M${r(x + 13)} ${r(y + 2)}H${r(x + 21)}Q${r(x + 23.5)} ${r(y + 15)} ${r(x + 21)} ${r(y + 30)}H${r(x + 13)}Z`, 0.35, { front: true });
  ink(c, body + `M${r(x)} ${r(y + 8)}h22M${r(x)} ${r(y + 23)}h22M${r(x + 7)} ${r(y + 3)}v26M${r(x + 15)} ${r(y + 3)}v26`, 0.6, { front: true });
  ink(c, `M${r(x - 0.4)} ${r(y + 8)}h22.8M${r(x - 0.4)} ${r(y + 23)}h22.8`, 1.4, { front: true });
}

function p_shadowGround(c: Ctx, cx: number, y: number, rx: number) {
  c.L.shade.push(`<ellipse cx="${r(cx + 5)}" cy="${r(y)}" rx="${r(rx)}" ry="2.6" fill="#3d3658" fill-opacity="${c.mode === 'day' ? 0.35 : 0.2}"/>`);
}

/* ------------------------------------------------------------------ assembly */

export interface Plate {
  /** Building width and height in façade units. */
  w: number;
  h: number;
  /** Plate (image) width and height, including PAD. */
  W: number;
  H: number;
  svg: string;
}

/** `scale` sets the SVG's pixel size (resvg ignores fitTo when given font buffers). */
export function renderPlate(spec: FacadeSpec, seed: string, mode: Mode, scale = 1): Plate {
  const f = FacadeSchema.parse(spec);
  const { w, h, W, H } = plateSize(f);
  const yG = h - GROUND;
  const yE = yG - f.storeys * STOREY;
  const s = hash(seed);
  const c: Ctx = {
    mode,
    rnd: rng(s),
    L: newLayers(),
    seed: s % 900,
    filters: [],
    f,
    w,
    h,
    yG,
    yE,
    bayW: (w - 2 * PIER) / f.bays,
    trim: f.wall.trim ?? (f.wall.material === 'brick' ? '#e6dccb' : lighten(f.wall.color, 0.35)),
    frame: f.windows.frame ?? '#f4efe4',
    doors: [],
    slots: [],
    shopTop: yG,
    holes: [],
    spots: [],
    underAt: 0,
  };

  walls(c);
  roof(c);
  upperFloors(c);
  shopfront(c);
  extras(c);
  if (f.custom && CUSTOM[f.custom]) CUSTOM[f.custom](c);
  wallTexture(c);

  const body = assemble(c.L, mode);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-PAD.x} ${-PAD.top} ${W} ${H}" width="${r(W * scale)}" height="${r(H * scale)}">` +
    defs(mode, s % 900, { x: -PAD.x, y: -PAD.top, w: W, h: H }) +
    `<defs>${c.filters.join('')}</defs>` +
    `<defs><linearGradient id="gWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${mode === 'day' ? 0.08 : 0}"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".14"/></linearGradient>` +
    `<linearGradient id="gRoof" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${mode === 'day' ? 0.16 : 0.03}"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient></defs>` +
    body +
    `</svg>`;
  return { w, h, W, H, svg };
}

export { tone };
