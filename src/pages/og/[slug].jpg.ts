import type { APIRoute, GetStaticPaths } from 'astro';
import { bySlug, pubs } from '../../lib/ranking';
import { defaultCard, pubCard } from '../../lib/og';
import { warmPlates } from '../../lib/plates';

export const getStaticPaths = (() => [{ params: { slug: 'default' } }, ...pubs.map((p) => ({ params: { slug: p.slug } }))]) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params }) => {
  warmPlates(pubs);
  const pub = bySlug.get(params.slug ?? '');
  const png = pub ? await pubCard(pub) : await defaultCard(pubs);
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' } });
};
