/**
 * Share images (1200×630 JPEG), rendered at build time. The card (paper, type, pencil line) is an
 * SVG drawn with resvg; the plates are the site's own WebP drawings, laid on with sharp.
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { AREAS } from '../data/meta';
import { PAD, plateSize } from './plate/draw';
import { create, type Font } from 'fontkitten';
import { plateImages } from './plates';
import type { Pub } from './ranking';

const require = createRequire(import.meta.url);
const W = 1200;
const H = 630;
const PAPER = '#f3ede1';
const INK = '#211c18';
const PENCIL = '#6f675d';
const ACCENT = '#7a2a22';

/*
 * Text is set as outlines with fontkitten rather than left to resvg: resvg quietly falls back to
 * a system sans for some of these fonts (Newsreader, Architects Daughter), however they're loaded.
 */
const FACES = {
  display: '@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2',
  displayItalic: '@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2',
  hand: '@fontsource/architects-daughter/files/architects-daughter-latin-400-normal.woff2',
  text: '@fontsource-variable/newsreader/files/newsreader-latin-wght-normal.woff2',
};
type Face = keyof typeof FACES;
let faces: Promise<Record<Face, Font>> | undefined;
function loadFaces() {
  faces ??= (async () => {
    const entries = await Promise.all(
      Object.entries(FACES).map(async ([k, f]) => [k, create(await readFile(require.resolve(f))) as Font] as const),
    );
    return Object.fromEntries(entries) as Record<Face, Font>;
  })();
  return faces;
}

/** Advance width of a string in pixels. */
function measure(font: Font, text: string, size: number) {
  return (font.glyphsForString(text).reduce((w, g) => w + g.advanceWidth, 0) * size) / font.unitsPerEm;
}

/** A line of text as one outlined path, baseline at y. */
function line(font: Font, text: string, x: number, y: number, size: number, attrs: string) {
  const k = size / font.unitsPerEm;
  let d = '';
  let adv = 0;
  for (const g of font.glyphsForString(text)) {
    d += g.path.translate(adv, 0).toSVG();
    adv += g.advanceWidth;
  }
  return `<path transform="translate(${x} ${y}) scale(${k.toFixed(5)} ${(-k).toFixed(5)})" d="${d}" ${attrs}/>`;
}

/** Greedy word wrap by measured width. */
function wrap(font: Font, text: string, max: number, maxLines: number, size: number) {
  const lines: string[] = [];
  let cur = '';
  for (const word of text.split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && measure(font, next, size) > max) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/[\s,.;:]*\S*$/, '') + '…';
    return kept;
  }
  return lines;
}

/** A slightly wandering pencil line. */
const pencil = (x1: number, x2: number, y: number) => {
  const m = (x1 + x2) / 2;
  return `<path d="M${x1} ${y + 0.6}C${x1 + 160} ${y - 0.8} ${m - 80} ${y + 1.2} ${m} ${y}S${x2 - 150} ${y - 0.9} ${x2} ${y + 0.7}" fill="none" stroke="${PENCIL}" stroke-width="2" stroke-linecap="round" opacity=".75"/>`;
};

function paper(body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><filter id="grain" x="0" y="0" width="100%" height="100%" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .25 0 0 0 0 .2 0 0 0 0 .12 0 0 0 .14 0"/></filter></defs><rect width="${W}" height="${H}" fill="${PAPER}"/><rect width="${W}" height="${H}" filter="url(#grain)"/>${body}</svg>`;
}

async function toPng(svg: string) {
  const { Resvg } = require('@resvg/resvg-js') as typeof import('@resvg/resvg-js');
  return new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
}

interface Placed {
  pub: Pub;
  /** left edge of the building (not the plate's padding) */
  x: number;
  /** ground line */
  base: number;
  /** pixels per drawing unit */
  s: number;
}

/** Lay day plates onto a card, standing on their ground line. */
async function compose(card: Buffer, placed: Placed[]) {
  const sharp = (await import('sharp')).default;
  const layers = await Promise.all(
    placed.map(async ({ pub, x, base, s }) => {
      const { W: pw, H: ph } = plateSize(pub.facade);
      const width = Math.round(pw * s);
      const input = await sharp((await plateImages(pub, 'day')).l)
        .resize({ width })
        .toBuffer();
      return { input, left: Math.round(x - PAD.x * s), top: Math.round(base - (ph - PAD.bottom) * s) };
    }),
  );
  return sharp(card).composite(layers).flatten({ background: PAPER }).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
}

export async function pubCard(pub: Pub) {
  // the plate: right-hand side, standing on a pencil line
  const base = H - 64;
  const { w, h } = plateSize(pub.facade);
  const s = Math.min(470 / w, (base - 54) / h, 2);
  const cx = 905;

  const NAME_W = 560;
  let nameSize = 84;
  const f = await loadFaces();
  let nameLines = wrap(f.display, pub.name, NAME_W, 3, nameSize);
  while (nameSize > 50 && (nameLines.length > 2 || nameLines.some((l) => measure(f.display, l, nameSize) > NAME_W))) {
    nameSize -= 4;
    nameLines = wrap(f.display, pub.name, NAME_W, 3, nameSize);
  }
  let y = 96;
  let text = line(f.hand, 'Pubs of Dublin', 70, y, 30, `fill="${INK}"`);
  y += 80;
  text += line(f.hand, `No. ${pub.rank}`, 70, y, 34, `fill="${PENCIL}"`);
  y += 8;
  for (const l of nameLines) {
    y += nameSize * 0.98;
    text += line(f.display, l, 66, y, nameSize, `fill="${INK}"`);
  }
  y += 46;
  const area = AREAS[pub.area].label;
  text += line(f.hand, area, 70, y, 23, `fill="${PENCIL}"`);
  if (pub.established) text += line(f.hand, `est. ${pub.established}`, 70 + measure(f.hand, area, 23) + 18, y, 23, `fill="${ACCENT}"`);
  y += 12;
  for (const l of wrap(f.text, pub.blurb, 520, 3, 27)) {
    y += 37;
    text += line(f.text, l, 70, y, 27, `fill="${INK}" fill-opacity=".82"`);
  }
  const card = await toPng(paper(text + pencil(cx - w * s * 0.5 - 70, Math.min(W - 30, cx + w * s * 0.5 + 70), base + 2)));
  return compose(card, [{ pub, x: cx - (w * s) / 2, base, s }]);
}

export async function defaultCard(pubs: Pub[]) {
  const base = H - 58;
  const s = 0.62;
  const row: Pub[] = [];
  let total = 0;
  for (const p of pubs) {
    const { w } = plateSize(p.facade);
    if ((total + w) * s > W - 60) break;
    row.push(p);
    total += w;
  }
  let x = (W - total * s) / 2;
  const placed: Placed[] = row.map((pub) => {
    const at = { pub, x, base, s };
    x += plateSize(pub.facade).w * s;
    return at;
  });
  const f = await loadFaces();
  let text = line(f.hand, 'Pubs of Dublin', 70, 98, 32, `fill="${INK}"`);
  text += line(f.displayItalic, 'Fifty pubs, one long street.', 66, 172, 70, `fill="${INK}"`);
  const card = await toPng(paper(text + pencil(20, W - 20, base + 2)));
  return compose(card, placed);
}
