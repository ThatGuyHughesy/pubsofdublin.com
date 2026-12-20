import { AREAS, PubSchema, TAGS, type AreaKey, type PubData, type TagKey } from '../data/schema';
import raw from '../data/pubs';
import coords from '../data/coords.json';
import { plateInfo } from './plates';

export type Pub = PubData & { rank: number; lat: number; lng: number };

const COORDS = coords as Record<string, { lat: number; lng: number }>;
const BBOX = { minLat: 53.2, maxLat: 53.45, minLng: -6.45, maxLng: -6.0 };

function build(): Pub[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const list = raw.map((input, i) => {
    const parsed = PubSchema.safeParse(input);
    if (!parsed.success) {
      problems.push(`${input.name ?? i}: ${parsed.error.message}`);
      return null;
    }
    const p = parsed.data;
    if (seen.has(p.slug)) problems.push(`duplicate slug ${p.slug}`);
    seen.add(p.slug);
    const c = COORDS[p.slug];
    const lat = p.lat ?? c?.lat;
    const lng = p.lng ?? c?.lng;
    if (lat == null || lng == null) problems.push(`${p.slug}: missing coordinates`);
    else if (lat < BBOX.minLat || lat > BBOX.maxLat || lng < BBOX.minLng || lng > BBOX.maxLng)
      problems.push(`${p.slug}: coordinates ${lat},${lng} outside Dublin`);
    return { ...p, rank: i + 1, lat: lat ?? 53.3438, lng: lng ?? -6.2546 };
  });
  if (import.meta.env.PROD && list.length !== 50) problems.push(`expected 50 pubs, found ${list.length}`);
  if (problems.length) {
    const msg = `pubs.ts has problems:\n - ${problems.join('\n - ')}`;
    if (import.meta.env.PROD) throw new Error(msg);
    console.warn(msg);
  }
  return list.filter((p): p is Pub => p !== null);
}

export const pubs: Pub[] = build();

export const bySlug = new Map(pubs.map((p) => [p.slug, p]));

export function neighbours(pub: Pub) {
  return { prev: pubs[pub.rank - 2], next: pubs[pub.rank] };
}

export function areaCounts() {
  const counts = Object.fromEntries(Object.keys(AREAS).map((k) => [k, 0])) as Record<AreaKey, number>;
  for (const p of pubs) counts[p.area]++;
  return counts;
}

export function tagCounts() {
  const counts = Object.fromEntries(Object.keys(TAGS).map((k) => [k, 0])) as Record<TagKey, number>;
  for (const p of pubs) for (const t of p.tags) counts[t]++;
  return counts;
}

/** Data the client scripts need, kept small. */
export function clientIndex() {
  return pubs.map((p) => ({
    s: p.slug,
    n: p.name,
    r: p.rank,
    a: p.area,
    t: p.tags,
    e: p.established ?? null,
    la: p.lat,
    ln: p.lng,
    b: p.blurb,
    /** Small plate images: day, night. */
    i: [plateInfo(p).src.day.s, plateInfo(p).src.night.s],
  }));
}
export type ClientPub = ReturnType<typeof clientIndex>[number];
