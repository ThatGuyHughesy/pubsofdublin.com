/**
 * The ink-and-wash painting kit. A plate is built in layers, each a list of SVG strings:
 *
 *   wash    watercolour fills, grouped per element, each group through a wash filter
 *   tex     texture marks: odd bricks, stipple, slate courses, hatching
 *   shade   shadows, multiplied over everything above (light comes from the upper left)
 *   ink     pen linework, slightly wobbled
 *   sign    signwritten lettering
 *   fwash / fshade / fink   the same three for things standing in front of the wall
 *   lamp    lit glass that should not be shaded
 *   glow    light spilling out at night (screen blend)
 */
import { luminance, mix } from './color';
import { r } from './kit';

export type Mode = 'day' | 'night';

export const PAPER = '#f3ede1';
export const INK: Record<Mode, string> = { day: '#2a221c', night: '#090a12' };
const SHADOW: Record<Mode, string> = { day: '#2f2a4a', night: '#05060c' };
/** Shadows are specified gently and darkened here, so they can be tuned in one place. */
const SHADE_K = 1.55;
const so = (o: number) => Math.min(0.9, Math.round(o * SHADE_K * 100) / 100);

export interface Layers {
  wash: string[];
  tex: string[];
  shade: string[];
  ink: string[];
  sign: string[];
  fwash: string[];
  fshade: string[];
  fink: string[];
  lamp: string[];
  glow: string[];
}

export const newLayers = (): Layers => ({ wash: [], tex: [], shade: [], ink: [], sign: [], fwash: [], fshade: [], fink: [], lamp: [], glow: [] });

export interface Painter {
  mode: Mode;
  rnd: () => number;
  L: Layers;
  /** Noise seed for this plate's filters. */
  seed: number;
  /** One filter per washed group, each with its own region (see filtered()). */
  filters: string[];
}

/** A spec colour as it looks in this light: softened by day, pulled to indigo at night. */
export function tone(hex: string, mode: Mode): string {
  if (mode === 'day') return mix(hex, PAPER, 0.1);
  const l = luminance(hex);
  return mix(mix(hex, '#262b4f', 0.6), '#0a0c1a', 0.22 + (1 - l) * 0.22);
}

/* ------------------------------------------------------------------ shapes */

export const R = (x: number, y: number, w: number, h: number) => `M${r(x)} ${r(y)}h${r(Math.max(0, w))}v${r(Math.max(0, h))}h${r(-Math.max(0, w))}Z`;

export const path = (d: string, fill: string, extra = '') => `<path d="${d}" fill="${fill}"${extra}/>`;

/** A rectangle as a pen would draw it: four strokes that run a little past the corners. */
export function sketch(p: Painter, x: number, y: number, w: number, h: number, over = 1.8) {
  const o = () => 0.2 + p.rnd() * over;
  const j = () => (p.rnd() - 0.5) * 0.5;
  return (
    `M${r(x - o())} ${r(y + j())}L${r(x + w + o())} ${r(y + j())}` +
    `M${r(x + w + j())} ${r(y - o())}L${r(x + w + j())} ${r(y + h + o())}` +
    `M${r(x + w + o())} ${r(y + h + j())}L${r(x - o())} ${r(y + h + j())}` +
    `M${r(x + j())} ${r(y + h + o())}L${r(x + j())} ${r(y - o())}`
  );
}

/* ------------------------------------------------------------------ painting */

const WASHES = ['wa', 'wb', 'wc'] as const;
export type WashKind = (typeof WASHES)[number] | 'ws';

/** Wrap fills in a wash filter. `soft` keeps edges tighter (glass, small parts). */
export function wash(p: Painter, svg: string, opts: { front?: boolean; soft?: boolean; opacity?: number } = {}) {
  const kind = opts.soft ? 'ws' : WASHES[Math.floor(p.rnd() * WASHES.length)];
  const op = opts.opacity != null ? ` opacity="${opts.opacity}"` : '';
  // washes never sit exactly inside the pen line
  const dx = r((p.rnd() - 0.5) * 1.4);
  const dy = r((p.rnd() - 0.5) * 1.2);
  (opts.front ? p.L.fwash : p.L.wash).push(filtered(p, kind, `<g transform="translate(${dx} ${dy})">${svg}</g>`, op));
}

/** A toned fill path, for use inside wash(). */
export const fill = (p: Painter, d: string, hex: string, extra = '') => path(d, tone(hex, p.mode), extra);

/** Plates are seen at about one pixel per unit, so pen widths are scaled up from their drawn values. */
const INK_K = 1.25;

/** Pen line. */
export function ink(p: Painter, d: string, width = 0.8, opts: { front?: boolean; opacity?: number; fill?: boolean } = {}) {
  const op = opts.opacity != null ? ` stroke-opacity="${opts.opacity}"` : '';
  const svg = opts.fill
    ? `<path d="${d}" fill="${INK[p.mode]}"${opts.opacity != null ? ` fill-opacity="${opts.opacity}"` : ''}/>`
    : `<path d="${d}" fill="none" stroke="${INK[p.mode]}" stroke-width="${r(width * INK_K * 100) / 100}"${op}/>`;
  (opts.front ? p.L.fink : p.L.ink).push(svg);
}

/** A shadow shape (multiplied). */
export function shadow(p: Painter, d: string, opacity = 0.3, opts: { front?: boolean } = {}) {
  (opts.front ? p.L.fshade : p.L.shade).push(`<path d="${d}" fill="${SHADOW[p.mode]}" fill-opacity="${so(opacity)}"/>`);
}

/** The shadow a shape casts on the wall behind it, offset down and to the right. */
export function cast(p: Painter, d: string, depth: number, opacity = 0.3) {
  p.L.shade.push(`<path d="${d}" transform="translate(${r(depth * 0.8)} ${r(depth)})" fill="${SHADOW[p.mode]}" fill-opacity="${so(opacity)}"/>`);
}

/** The L-shaped shadow inside an opening: its top and left edges shade what is set back. */
export function recess(p: Painter, x: number, y: number, w: number, h: number, depth: number, opacity = 0.42, front = false) {
  const dx = Math.min(depth * 0.8, w / 2);
  const dy = Math.min(depth, h / 2);
  const d = `M${r(x)} ${r(y)}H${r(x + w)}L${r(x + w)} ${r(y + dy * 0.2)}L${r(x + w - dx * 0.2)} ${r(y + dy)}H${r(x + dx)}V${r(y + h)}H${r(x)}Z`;
  shadow(p, d, opacity, { front });
}

/** A raised panel: lit on its top and left, shaded on its bottom and right. */
export function bevel(p: Painter, x: number, y: number, w: number, h: number, b = 2, sunk = false, front = false) {
  const tl = `M${r(x)} ${r(y)}H${r(x + w)}l${r(-b)} ${r(b)}H${r(x + b)}V${r(y + h - b)}L${r(x)} ${r(y + h)}Z`;
  const br = `M${r(x + w)} ${r(y)}V${r(y + h)}H${r(x)}l${r(b)} ${r(-b)}H${r(x + w - b)}V${r(y + b)}Z`;
  const L = front ? p.L.fshade : p.L.shade;
  const s = SHADOW[p.mode];
  L.push(`<path d="${sunk ? tl : br}" fill="${s}" fill-opacity="${so(0.38)}"/>`);
  (front ? p.L.fwash : p.L.wash).push(`<path d="${sunk ? br : tl}" fill="#fff" fill-opacity="${p.mode === 'day' ? 0.22 : 0.06}"/>`);
}

/** Diagonal pen hatching (“/” direction) inside a rectangle. */
export function hatch(p: Painter, x: number, y: number, w: number, h: number, gap = 3, opacity = 0.35, width = 0.45, front = false) {
  let d = '';
  for (let k = gap * (0.3 + p.rnd() * 0.5); k < w + h; k += gap * (0.85 + p.rnd() * 0.3)) {
    const sx = x + Math.min(k, w);
    const sy = y + k - Math.min(k, w);
    const ex = x + k - Math.min(k, h);
    const ey = y + Math.min(k, h);
    d += `M${r(sx)} ${r(sy)}L${r(ex)} ${r(ey)}`;
  }
  ink(p, d, width, { opacity, front });
}

/** A handful of dots, as stipple. */
export function stipple(p: Painter, cx: number, cy: number, rx: number, ry: number, n: number, opacity = 0.3) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = p.rnd() * Math.PI * 2;
    const d = Math.sqrt(p.rnd());
    s += `<circle cx="${r(cx + Math.cos(a) * rx * d)}" cy="${r(cy + Math.sin(a) * ry * d)}" r="${r(0.35 + p.rnd() * 0.5)}"/>`;
  }
  p.L.tex.push(`<g fill="${INK[p.mode]}" fill-opacity="${opacity}">${s}</g>`);
}

/** A tapering weather stain running down from (x, y). */
export function stain(p: Painter, x: number, y: number, len: number, w: number, opacity = 0.1) {
  const d = `M${r(x - w / 2)} ${r(y)}Q${r(x - w * 0.3)} ${r(y + len * 0.6)} ${r(x + (p.rnd() - 0.5) * 2)} ${r(y + len)}Q${r(x + w * 0.35)} ${r(y + len * 0.5)} ${r(x + w / 2)} ${r(y)}Z`;
  shadow(p, d, opacity);
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const inside = (b: Box, x: number, y: number, m = 2) => x > b.x - m && x < b.x + b.w + m && y > b.y - m && y < b.y + b.h + m;

/**
 * The illustrator's shorthand for a brick wall: bricks drawn only in a few loose patches,
 * each one its own tint, with the rest of the wall left as plain wash.
 */
export function brickPatches(p: Painter, wall: Box, color: string, holes: Box[], spots: [number, number, number][], course = 8, len = 22) {
  let fills = '';
  let lines = '';
  for (const [cx, cy, rad] of spots) {
    const k0 = Math.floor((cy - rad - wall.y) / course);
    const k1 = Math.ceil((cy + rad - wall.y) / course);
    for (let k = k0; k <= k1; k++) {
      const y = wall.y + k * course;
      if (y < wall.y || y + course > wall.y + wall.h) continue;
      const off = k % 2 ? (len + 2) / 2 : 0;
      for (let x = wall.x - off + Math.floor((cx - rad - wall.x) / (len + 2)) * (len + 2); x < cx + rad; x += len + 2) {
        const bx = x + 1;
        const mx = bx + len / 2;
        const my = y + course / 2;
        const dn = ((mx - cx) / rad) ** 2 + ((my - cy) / (rad * 0.7)) ** 2;
        if (dn > 1 || p.rnd() > 1 - dn * 0.85) continue;
        if (bx < wall.x || bx + len > wall.x + wall.w) continue;
        if (holes.some((h) => inside(h, mx, my, len / 2))) continue;
        const t = (p.rnd() - 0.42) * 0.5;
        const c = tone(mix(color, t < 0 ? '#1a0d08' : '#f2d2b8', Math.abs(t)), p.mode);
        fills += path(R(bx, y + 0.8, len, course - 1.6), c, ` fill-opacity="${r(0.55 + p.rnd() * 0.35)}"`);
        if (p.rnd() < 0.7) lines += `M${r(bx)} ${r(y + course - 0.6)}h${r(len)}`;
        if (p.rnd() < 0.45) lines += `M${r(bx + len)} ${r(y + 0.8)}v${r(course - 1.6)}`;
        if (p.rnd() < 0.12) lines += `M${r(bx)} ${r(y + 0.8)}h${r(len)}`;
      }
    }
  }
  p.L.tex.push(fills);
  if (lines) ink(p, lines, 0.6, { opacity: 0.7 });
}

/** Ashlar joints in loose patches, for stone fronts. */
export function stonePatches(p: Painter, wall: Box, holes: Box[], spots: [number, number, number][]) {
  brickPatches(p, wall, '#b7ae9e', holes, spots, 18, 40);
}

/** A glass gradient id for this window, by mode. */
export function glassFill(p: Painter, kind: 'upper' | 'shop' | 'etched' | 'fan'): { fill: string; lit: boolean } {
  if (p.mode === 'day') {
    if (kind === 'shop') return { fill: 'url(#gShop)', lit: false };
    if (kind === 'etched' || kind === 'fan') return { fill: 'url(#gEtch)', lit: false };
    return { fill: `url(#${['gGlass', 'gGlassB', 'gGlassC', 'gGlassD', 'gGlassC'][Math.floor(p.rnd() * 5)]})`, lit: false };
  }
  if (kind === 'shop') return { fill: 'url(#gShopLit)', lit: true };
  if (kind === 'etched' || kind === 'fan') return { fill: 'url(#gEtchLit)', lit: true };
  const lit = p.rnd() < 0.62;
  return { fill: lit ? (p.rnd() < 0.6 ? 'url(#gLit)' : 'url(#gLitB)') : 'url(#gDark)', lit };
}

/** Warm light spilling round a lit opening at night. */
export function spill(p: Painter, cx: number, cy: number, rx: number, ry: number, strength = 0.5) {
  if (p.mode !== 'night') return;
  p.L.glow.push(`<ellipse cx="${r(cx)}" cy="${r(cy)}" rx="${r(rx)}" ry="${r(ry)}" fill="url(#gSpill)" opacity="${strength}"/>`);
}

/* ------------------------------------------------------------------ document */

/* ------------------------------------------------------------------ filters */

/** The primitives of each wash filter. Noise is in user space, so it lines up across groups like paper grain. */
function washBody(kind: WashKind, seed: number, mode: Mode): string {
  const lift = mode === 'day' ? 0.5 : 0.22;
  const s = (n: number) => (seed + n) % 997;
  if (kind === 'ws')
    return `<feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="2" seed="${s(9)}" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="1.2" xChannelSelector="R" yChannelSelector="G" result="d"/>
<feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed="${s(4)}" result="g"/>
<feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .45 0 0 0 -.2" result="gm"/>
<feComposite in="gm" in2="d" operator="in" result="gran"/>
<feMerge><feMergeNode in="d"/><feMergeNode in="gran"/></feMerge>`;
  const [scale, freq, sd] = ({ wa: [2.6, 0.045, 1], wb: [3, 0.04, 2], wc: [2.2, 0.05, 3] } as const)[kind];
  return `<feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" seed="${s(sd)}" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="d"/>
<feTurbulence type="fractalNoise" baseFrequency=".014" numOctaves="2" seed="${s(sd + 7)}" result="b"/>
<feColorMatrix in="b" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .85 0 0 0 -.37" result="bm"/>
<feComposite in="bm" in2="d" operator="in" result="blot"/>
<feColorMatrix in="b" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 -1.3 0 0 ${lift}" result="lm"/>
<feComposite in="lm" in2="d" operator="in" result="lift"/>
<feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed="${s(sd + 3)}" result="g"/>
<feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .55 0 0 0 -.24" result="gm"/>
<feComposite in="gm" in2="d" operator="in" result="gran"/>
<feMorphology in="d" operator="erode" radius="1.1" result="er"/>
<feComposite in="d" in2="er" operator="out" result="edge"/>
<feColorMatrix in="edge" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .28 0" result="rim"/>
<feMerge><feMergeNode in="d"/><feMergeNode in="blot"/><feMergeNode in="lift"/><feMergeNode in="gran"/><feMergeNode in="rim"/></feMerge>`;
}

/**
 * Wrap SVG in a wash filter. Each group gets its own filter whose region is its bounding box,
 * padded and snapped to even user units: resvg 2.6 can panic in feDisplacementMap when a
 * bounding-box-relative region rounds differently for its inputs, and whole-plate regions
 * are ten times slower.
 */
export function filtered(p: Painter, kind: WashKind, svg: string, attrs = ''): string {
  const b = bboxOf(svg);
  if (!b) return '';
  const m = kind === 'ws' ? 4 : 6;
  const x0 = Math.floor((b.x0 - m) / 2) * 2;
  const y0 = Math.floor((b.y0 - m) / 2) * 2;
  const x1 = Math.ceil((b.x1 + m) / 2) * 2;
  const y1 = Math.ceil((b.y1 + m) / 2) * 2;
  const id = `f${p.filters.length}`;
  p.filters.push(`<filter id="${id}" filterUnits="userSpaceOnUse" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" color-interpolation-filters="sRGB">${washBody(kind, p.seed, p.mode)}</filter>`);
  return `<g filter="url(#${id})"${attrs}>${svg}</g>`;
}

interface BBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const attr = (tag: string, name: string) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? m[1] : undefined;
};
const num = (tag: string, name: string, d = 0) => {
  const v = attr(tag, name);
  return v == null ? d : parseFloat(v);
};

/** A generous bounding box for the shapes in an SVG snippet (paths, circles, ellipses, rects, text). */
export function bboxOf(svg: string): BBox | undefined {
  const b: BBox = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const add = (x: number, y: number, rx = 0, ry = rx) => {
    b.x0 = Math.min(b.x0, x - rx);
    b.x1 = Math.max(b.x1, x + rx);
    b.y0 = Math.min(b.y0, y - ry);
    b.y1 = Math.max(b.y1, y + ry);
  };
  for (const m of svg.matchAll(/<(path|circle|ellipse|rect|text)\b[^>]*>/g)) {
    const tag = m[0];
    // simple translate/scale transforms only (rotations are covered by using the larger radius)
    const tf = attr(tag, 'transform') ?? '';
    const tr = tf.match(/translate\(([-\d.]+)[ ,]+([-\d.]+)\)/);
    const sc = tf.match(/scale\(([-\d.]+)\)/);
    const tx = tr ? parseFloat(tr[1]) : 0;
    const ty = tr ? parseFloat(tr[2]) : 0;
    const k = sc ? parseFloat(sc[1]) : 1;
    const put = (x: number, y: number, rx = 0, ry = rx) => add(tx + x * k, ty + y * k, rx * k, ry * k);
    switch (m[1]) {
      case 'path':
        pathPoints(attr(tag, 'd') ?? '', put);
        break;
      case 'circle':
        put(num(tag, 'cx'), num(tag, 'cy'), num(tag, 'r'));
        break;
      case 'ellipse': {
        const rr = Math.max(num(tag, 'rx'), num(tag, 'ry'));
        put(num(tag, 'cx'), num(tag, 'cy'), rr);
        break;
      }
      case 'rect':
        put(num(tag, 'x'), num(tag, 'y'));
        put(num(tag, 'x') + num(tag, 'width'), num(tag, 'y') + num(tag, 'height'));
        break;
      case 'text': {
        const fs = num(tag, 'font-size', 12);
        const end = svg.indexOf('</text>', m.index);
        const len = end > 0 ? svg.slice(m.index + tag.length, end).length : 10;
        const w = num(tag, 'textLength', len * fs * 0.8);
        put(num(tag, 'x'), num(tag, 'y') - fs * 0.35, w / 2 + fs * 0.2, fs * 0.75);
        break;
      }
    }
  }
  return Number.isFinite(b.x0) ? b : undefined;
}

/** Visit every end and control point of a path (arcs pad by their radii), which bounds it. */
function pathPoints(d: string, put: (x: number, y: number, rx?: number, ry?: number) => void) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  let i = 0;
  let cmd = '';
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  const n = () => parseFloat(tokens[i++]);
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    if (C === 'Z') {
      x = sx;
      y = sy;
      continue;
    }
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (C) {
      case 'M':
      case 'L':
      case 'T':
        x = ox + n();
        y = oy + n();
        if (C === 'M') {
          sx = x;
          sy = y;
          cmd = rel ? 'l' : 'L';
        }
        put(x, y);
        break;
      case 'H':
        x = ox + n();
        put(x, y);
        break;
      case 'V':
        y = oy + n();
        put(x, y);
        break;
      case 'Q':
      case 'S':
        put(ox + n(), oy + n());
        x = ox + n();
        y = oy + n();
        put(x, y);
        break;
      case 'C':
        put(ox + n(), oy + n());
        put(ox + n(), oy + n());
        x = ox + n();
        y = oy + n();
        put(x, y);
        break;
      case 'A': {
        const rx = n();
        const ry = n();
        i += 3;
        put(x, y, rx, ry);
        x = ox + n();
        y = oy + n();
        put(x, y, rx, ry);
        break;
      }
      default:
        i++;
    }
  }
}

export function defs(mode: Mode, seed: number, box: { x: number; y: number; w: number; h: number }): string {
  const s = (n: number) => (seed + n) % 997;
  // the layer filters cover the whole plate, in whole units
  const region = `filterUnits="userSpaceOnUse" x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}"`;
  const day = mode === 'day';
  return `<defs>
<filter id="ink" ${region} color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency=".07" numOctaves="2" seed="${s(5)}" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="1.5" xChannelSelector="R" yChannelSelector="G" result="d"/>
  <feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="1" seed="${s(6)}" result="g"/>
  <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -.9 0 0 0 1.25" result="gm"/>
  <feComposite in="d" in2="gm" operator="in"/>
</filter>
<filter id="shd" ${region} color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="3" seed="${s(8)}" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="3.4" xChannelSelector="R" yChannelSelector="G" result="d"/>
  <feGaussianBlur in="d" stdDeviation=".45" result="b"/>
  <feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="${s(10)}" result="g"/>
  <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .9 0 0 0 .4" result="ga"/>
  <feComposite in="b" in2="ga" operator="in"/>
</filter>
<linearGradient id="gGlass" x1="1" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#c3cfd4"/><stop offset=".34" stop-color="#7f909a"/><stop offset=".42" stop-color="#d9e1e2"/>
  <stop offset=".5" stop-color="#6d7f8a"/><stop offset="1" stop-color="#28323a"/>
</linearGradient>
<linearGradient id="gGlassB" x1="1" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#8d9ca4"/><stop offset=".45" stop-color="#4f5e67"/><stop offset=".52" stop-color="#8e9da4"/>
  <stop offset=".6" stop-color="#3f4c55"/><stop offset="1" stop-color="#1c2329"/>
</linearGradient>
<linearGradient id="gGlassC" x1="1" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#aebcc3"/><stop offset=".55" stop-color="#6a7b85"/><stop offset=".63" stop-color="#c9d3d6"/>
  <stop offset=".68" stop-color="#55666f"/><stop offset="1" stop-color="#252e35"/>
</linearGradient>
<linearGradient id="gGlassD" x1=".8" y1="0" x2=".2" y2="1">
  <stop offset="0" stop-color="#5d6d76"/><stop offset=".7" stop-color="#34414a"/><stop offset="1" stop-color="#1b2228"/>
</linearGradient>
<linearGradient id="gShop" x1="1" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#a9b6bb"/><stop offset=".26" stop-color="#5d6c74"/><stop offset=".33" stop-color="#bfcacd"/>
  <stop offset=".42" stop-color="#46535b"/><stop offset="1" stop-color="#1a2025"/>
</linearGradient>
<linearGradient id="gEtch" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#e6e5dc"/><stop offset="1" stop-color="#b9bfbb"/>
</linearGradient>
<radialGradient id="gLit" cx=".45" cy=".6" r=".8">
  <stop offset="0" stop-color="#ffe7ad"/><stop offset=".55" stop-color="#f5b95c"/><stop offset="1" stop-color="#b8702c"/>
</radialGradient>
<radialGradient id="gLitB" cx=".5" cy=".7" r=".8">
  <stop offset="0" stop-color="#f6c77a"/><stop offset=".6" stop-color="#cf8a3e"/><stop offset="1" stop-color="#7d4519"/>
</radialGradient>
<linearGradient id="gDark" x1="1" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#2a3150"/><stop offset=".45" stop-color="#161b31"/><stop offset=".52" stop-color="#2e3656"/><stop offset="1" stop-color="#0b0e1c"/>
</linearGradient>
<linearGradient id="gShopLit" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#ffd690"/><stop offset=".55" stop-color="#eda04a"/><stop offset="1" stop-color="#8e4d1c"/>
</linearGradient>
<linearGradient id="gEtchLit" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#fff1c8"/><stop offset="1" stop-color="#f2c375"/>
</linearGradient>
<linearGradient id="gGilt" x1="0" y1="0" x2="0" y2="1">
  ${
    day
      ? '<stop offset="0" stop-color="#f7e3a0"/><stop offset=".45" stop-color="#d1a24a"/><stop offset=".55" stop-color="#a87a2c"/><stop offset="1" stop-color="#e3bd68"/>'
      : '<stop offset="0" stop-color="#ffe3a0"/><stop offset="1" stop-color="#e7b65e"/>'
  }
</linearGradient>
<radialGradient id="gSpill"><stop offset="0" stop-color="#ffc66e" stop-opacity=".8"/><stop offset=".45" stop-color="#ffb14d" stop-opacity=".3"/><stop offset="1" stop-color="#ffa53d" stop-opacity="0"/></radialGradient>
<radialGradient id="gBloom"><stop offset="0" stop-color="#fff0c2" stop-opacity=".95"/><stop offset=".25" stop-color="#ffc86b" stop-opacity=".45"/><stop offset="1" stop-color="#ffb24d" stop-opacity="0"/></radialGradient>
</defs>`;
}

export function assemble(L: Layers, mode: Mode): string {
  const night = mode === 'night';
  return (
    `<g>${L.wash.join('')}</g>` +
    `<g filter="url(#ink)">${L.tex.join('')}</g>` +
    `<g filter="url(#shd)" style="mix-blend-mode:multiply"${night ? ' opacity=".6"' : ''}>${L.shade.join('')}</g>` +
    `<g filter="url(#ink)" stroke-linecap="round" stroke-linejoin="round">${L.ink.join('')}</g>` +
    `<g>${L.sign.join('')}</g>` +
    `<g>${L.fwash.join('')}</g>` +
    `<g filter="url(#shd)" style="mix-blend-mode:multiply"${night ? ' opacity=".6"' : ''}>${L.fshade.join('')}</g>` +
    `<g filter="url(#ink)" stroke-linecap="round" stroke-linejoin="round">${L.fink.join('')}</g>` +
    `<g>${L.lamp.join('')}</g>` +
    (night ? `<g style="mix-blend-mode:screen">${L.glow.join('')}</g>` : '')
  );
}
