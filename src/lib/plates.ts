/**
 * Façade plates as images. Each pub's ink-and-wash drawing is rendered at build time with
 * resvg (twice the drawing's size), encoded to WebP at three sizes with sharp, and cached in
 * node_modules/.cache/plates so a warm build skips the work. File names carry a hash of the
 * spec and the renderer's source, so they can be cached forever.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { FacadeSpec, PubData } from '../data/schema';
import { describeFacade } from './plate/describe';
import { plateSize, renderPlate } from './plate/draw';
import type { Mode } from './plate/paint';

const require = createRequire(import.meta.url);

export const MODES = ['day', 'night'] as const satisfies readonly Mode[];
/** Image sizes, as multiples of the drawing's own units. */
export const SIZES = { s: 0.5, m: 1, x: 1.5, l: 2 } as const;
export type SizeKey = keyof typeof SIZES;
export const SIZE_KEYS = Object.keys(SIZES) as SizeKey[];

/** Renders at once: resvg's async renders run on libuv's pool, which has four threads. */
const LIMIT = 4;
const CACHE = path.resolve(process.cwd(), 'node_modules/.cache/plates');

const SOURCES = import.meta.glob('./plate/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const RENDERER = createHash('sha1')
  .update(
    Object.keys(SOURCES)
      .sort()
      .map((k) => SOURCES[k])
      .join('\n'),
  )
  .digest('hex');

const hashOf = (spec: FacadeSpec, slug: string) =>
  createHash('sha1').update(RENDERER).update(slug).update(JSON.stringify(spec)).digest('hex').slice(0, 10);

/** Everything a page needs to show one plate. */
export function plateInfo(pub: Pick<PubData, 'slug' | 'name' | 'facade'>) {
  const { w, h, W, H } = plateSize(pub.facade);
  const hash = hashOf(pub.facade, pub.slug);
  const widths = Object.fromEntries(SIZE_KEYS.map((k) => [k, Math.round(W * SIZES[k])])) as Record<SizeKey, number>;
  const src = Object.fromEntries(MODES.map((m) => [m, Object.fromEntries(SIZE_KEYS.map((k) => [k, `/plates/${pub.slug}-${m}-${k}-${hash}.webp`]))])) as Record<
    Mode,
    Record<SizeKey, string>
  >;
  return { w, h, W, H, widths, src, alt: describeFacade(pub.name, pub.facade) };
}

export const plateFile = (pub: Pick<PubData, 'slug' | 'facade'>, mode: Mode, size: SizeKey) => `${pub.slug}-${mode}-${size}-${hashOf(pub.facade, pub.slug)}.webp`;
export const FILE_RE = /^(.+)-(day|night)-(s|m|x|l)-([0-9a-f]{10})\.webp$/;

/* ------------------------------------------------------------------ rendering */

let fonts: Promise<Buffer[]> | undefined;
function loadFonts() {
  fonts ??= (async () => {
    const { decompress } = require('wawoff2') as { decompress: (b: Uint8Array) => Promise<Uint8Array> };
    const file = require.resolve('@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2');
    return [Buffer.from(await decompress(await readFile(file)))];
  })();
  return fonts;
}

let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  while (active >= LIMIT) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

/** The drawing at twice its size, as PNG. */
export async function platePng(pub: Pick<PubData, 'slug' | 'facade'>, mode: Mode): Promise<Buffer> {
  const { renderAsync } = require('@resvg/resvg-js') as typeof import('@resvg/resvg-js');
  const { svg } = renderPlate(pub.facade, pub.slug, mode, 2);
  // fontBuffers works in resvg-js 2.6 but is missing from its type definitions.
  const font = { fontBuffers: await loadFonts(), loadSystemFonts: false, defaultFontFamily: 'Fraunces' };
  return slot(async () => (await renderAsync(svg, { font } as Parameters<typeof renderAsync>[1])).asPng());
}

type Images = Record<SizeKey, Buffer>;
const jobs = new Map<string, Promise<Images>>();

async function build(pub: Pick<PubData, 'slug' | 'facade'>, mode: Mode): Promise<Images> {
  const files = Object.fromEntries(SIZE_KEYS.map((k) => [k, path.join(CACHE, plateFile(pub, mode, k))])) as Record<SizeKey, string>;
  try {
    const bufs = await Promise.all(SIZE_KEYS.map((k) => readFile(files[k])));
    return Object.fromEntries(SIZE_KEYS.map((k, i) => [k, bufs[i]])) as Images;
  } catch {
    // not cached yet
  }
  const png = await platePng(pub, mode);
  const sharp = (await import('sharp')).default;
  const { W } = plateSize(pub.facade);
  const out = {} as Images;
  for (const k of SIZE_KEYS) {
    let img = sharp(png);
    if (k !== 'l') img = img.resize({ width: Math.round(W * SIZES[k]) });
    out[k] = await img.webp({ quality: 78, alphaQuality: 85, effort: 5, smartSubsample: true }).toBuffer();
  }
  await mkdir(CACHE, { recursive: true });
  await Promise.all(SIZE_KEYS.map((k) => writeFile(files[k], out[k])));
  return out;
}

/** The three WebP sizes of one plate (rendered once per build, then from the disk cache). */
export function plateImages(pub: Pick<PubData, 'slug' | 'facade'>, mode: Mode): Promise<Images> {
  const key = `${pub.slug}:${mode}`;
  let job = jobs.get(key);
  if (!job) {
    job = build(pub, mode);
    jobs.set(key, job);
  }
  return job;
}

/** Start every plate at once, so renders overlap instead of waiting on page order. */
export function warmPlates(pubs: Pick<PubData, 'slug' | 'facade'>[]) {
  for (const p of pubs) for (const m of MODES) plateImages(p, m).catch(() => {});
}
