import type { APIRoute, GetStaticPaths } from 'astro';
import { bySlug, pubs } from '../../lib/ranking';
import { FILE_RE, MODES, SIZE_KEYS, plateFile, plateImages, warmPlates, type SizeKey } from '../../lib/plates';

export const getStaticPaths = (() =>
  pubs.flatMap((p) => MODES.flatMap((m) => SIZE_KEYS.map((k) => ({ params: { file: plateFile(p, m, k) } }))))) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params }) => {
  const m = FILE_RE.exec(params.file ?? '');
  const pub = m && bySlug.get(m[1]);
  if (!m || !pub || plateFile(pub, m[2] as 'day', m[3] as SizeKey) !== params.file) return new Response('Not found', { status: 404 });
  warmPlates(pubs);
  const images = await plateImages(pub, m[2] as 'day' | 'night');
  return new Response(new Uint8Array(images[m[3] as SizeKey]), {
    headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable' },
  });
};
