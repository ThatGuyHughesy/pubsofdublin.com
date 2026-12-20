# Pubs of Dublin

Fifty Dublin pubs, ranked and drawn in ink and wash along one long street, with a list, a map and a tick for the ones you've been to.

A static [Astro](https://astro.build) site, deployed to Cloudflare Workers as static assets.

## Working on it

```sh
npm install
npm run dev       # http://localhost:4321
npm run build     # static site in dist/
npm run preview   # serve dist/ on http://localhost:4321
npm run deploy    # build, then cf deploy ./dist
```

## Where things live

- `src/data/pubs.ts`: the fifty pubs: rank, area, address, blurb and the description each façade is drawn from.
- `src/lib/plate/`: the façade drawings. Each one is an SVG rendered to WebP at build time (day and night), cached in `node_modules/.cache/plates`.
- `src/lib/og.ts`: share images.
- `src/pages/`: street (`index`), `list`, `map`, `about` and a page per pub.
- `src/pages/dev/facades` (dev only): every drawing, day and night, on one sheet.

Map tiles are from [OpenFreeMap](https://openfreemap.org), map data © OpenStreetMap contributors.
