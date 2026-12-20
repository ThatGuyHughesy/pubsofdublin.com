/** MapLibre helpers: the OpenFreeMap "positron" basemap redrawn in paper and ink, plus pub markers. */
import * as maplibregl from 'maplibre-gl';
import type { StyleSpecification, LayerSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// Vite moves MapLibre's code around, so point it at its worker explicitly.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { ClientPub } from './filters';
import { getVisited, isNight } from './store';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
export const DUBLIN: [number, number] = [-6.262, 53.344];

maplibregl.setWorkerUrl(workerUrl);

const PALETTE = {
  day: {
    paper: '#f1ead9',
    block: '#e8dfcb',
    building: '#e2d8c3',
    park: '#dfe2cc',
    water: '#cfd8d6',
    road: '#fbf7ee',
    minor: '#f7f1e3',
    casing: '#cbbfa8',
    rail: '#c9bfae',
    text: '#5f574d',
    place: '#2b241e',
    halo: '#f1ead9',
  },
  night: {
    paper: '#191c2e',
    block: '#1d2035',
    building: '#22263e',
    park: '#1b2433',
    water: '#121524',
    road: '#2e3355',
    minor: '#262a47',
    casing: '#363b60',
    rail: '#3a3e5e',
    text: '#8f8aa8',
    place: '#d9d1bf',
    halo: '#191c2e',
  },
};

let base: Promise<StyleSpecification> | null = null;

/** The positron style, recoloured for day or night. */
async function styleFor(mode: 'day' | 'night'): Promise<StyleSpecification> {
  base ??= fetch(STYLE_URL).then((r) => r.json());
  const style: StyleSpecification = structuredClone(await base);
  const c = PALETTE[mode];
  style.layers = style.layers.filter((l) => !/shield/.test(l.id)) as LayerSpecification[];
  for (const layer of style.layers) {
    const id = layer.id;
    const l = layer as { paint?: Record<string, unknown> };
    const set = (prop: string, value: unknown) => (l.paint = { ...(l.paint ?? {}), [prop]: value });
    if (layer.type === 'background') set('background-color', c.paper);
    else if (id === 'water') set('fill-color', c.water);
    else if (id === 'waterway') set('line-color', c.water);
    else if (id === 'park' || id === 'landcover_wood') set('fill-color', c.park);
    else if (id === 'landuse_residential') set('fill-color', c.block);
    else if (id === 'building') {
      set('fill-color', c.building);
      set('fill-outline-color', c.casing);
    } else if (id.startsWith('road_') || id.startsWith('aeroway')) {
      if (layer.type === 'fill') set('fill-color', c.paper);
      else if (layer.type === 'line') set('line-color', c.minor);
    } else if (layer.type === 'line' && id.includes('casing')) set('line-color', c.casing);
    else if (layer.type === 'line' && (id.includes('inner') || id.includes('subtle'))) set('line-color', c.road);
    else if (id === 'highway_minor' || id === 'highway_path') set('line-color', c.minor);
    else if (id.startsWith('railway')) set('line-color', id.includes('dash') ? c.paper : c.rail);
    else if (id.startsWith('boundary')) set('line-color', c.rail);
    else if (layer.type === 'symbol') {
      const place = id.startsWith('label_');
      set('text-color', place ? c.place : c.text);
      set('text-halo-color', c.halo);
      set('text-halo-width', 1.4);
    }
  }
  return style;
}

export const mode = () => (isNight() ? 'night' : 'day');

export async function createMap(container: HTMLElement, opts: Partial<maplibregl.MapOptions> = {}) {
  const map = new maplibregl.Map({
    container,
    style: await styleFor(mode()),
    center: DUBLIN,
    zoom: 13,
    attributionControl: { compact: true },
    ...opts,
  });
  // follow "Last orders"
  window.addEventListener('pod:night', async () => map.setStyle(await styleFor(mode())));
  return map;
}

export function markerEl(p: Pick<ClientPub, 's' | 'r' | 'n'>) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'pub-marker';
  el.dataset.pub = p.s;
  el.setAttribute('aria-label', `No. ${p.r}: ${p.n}`);
  el.innerHTML = `<span class="num">${p.r}</span><svg class="tick" width="16" height="14" viewBox="0 0 20 18" aria-hidden="true"><path d="M2 9.6l4.6 5.2C9.4 9.3 13 5 18.2 2.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  if (getVisited().has(p.s)) el.classList.add('is-visited');
  return el;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const ARROW = `<svg width="1.05em" height="0.6em" viewBox="0 0 28 16" aria-hidden="true"><path d="M1.5 8.6C8 7.6 15.5 8.4 25.5 7.9M19.2 2.4c2.3 2 4.4 3.8 6.6 5.6-2.5 1.7-4.6 3.6-6.4 5.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function popupHtml(p: ClientPub, areaLabel: string) {
  return `<a class="pub-popup" href="/pubs/${p.s}/">
    <span class="plate pp-art"><img class="plate-day" src="${p.i[0]}" alt="" loading="lazy" decoding="async"><img class="plate-night" src="${p.i[1]}" alt="" loading="lazy" decoding="async"></span>
    <span class="pp-meta">
      <span class="pp-rank">No. ${p.r}</span>
      <span class="pp-name">${esc(p.n)}</span>
      <span class="pp-area">${esc(areaLabel)}</span>
      <span class="pp-go">Open ${ARROW}</span>
    </span>
  </a>`;
}

export { maplibregl };
