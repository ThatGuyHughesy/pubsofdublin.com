/** Shared drawing helpers and measurements for the façade generator and its custom drawers. */

export const BAY = 64;
export const PIER = 20;
export const GROUND = 152;
export const STOREY = 92;
export const CORNICE = 10;
export const FASCIA_H = 34;
export const PIL = 14;
export const SERIF = 'Fraunces Variable, Fraunces, Georgia, serif';

export const r = (n: number) => Math.round(n * 10) / 10;

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '') =>
  `<rect x="${r(x)}" y="${r(y)}" width="${r(Math.max(0, w))}" height="${r(Math.max(0, h))}" fill="${fill}"${extra}/>`;

/** One path of rectangular panes, cols × rows, separated by `bar` gaps. */
export function panes(x: number, y: number, w: number, h: number, cols: number, rows: number, bar: number): string {
  const pw = (w - bar * (cols - 1)) / cols;
  const ph = (h - bar * (rows - 1)) / rows;
  let d = '';
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++)
      d += `M${r(x + i * (pw + bar))} ${r(y + j * (ph + bar))}h${r(pw)}v${r(ph)}h${r(-pw)}Z`;
  return d;
}

export const FLOWERS = ['#e0457b', '#f2c14e', '#c2185b', '#fbf6ee', '#9c4dcc', '#ff7a45'];
export const LEAVES = ['#2f5a2c', '#3d6e35', '#25482a', '#4b7d3a'];

export function flowerClump(c: { rnd: () => number }, cx: number, cy: number, rx: number, ry: number, n: number) {
  let s = '';
  for (let i = 0; i < 4; i++) s += `<ellipse cx="${r(cx + (c.rnd() - 0.5) * rx)}" cy="${r(cy + (c.rnd() - 0.5) * ry)}" rx="${r(rx * 0.55)}" ry="${r(ry * 0.6)}" fill="${LEAVES[i % LEAVES.length]}"/>`;
  for (let i = 0; i < n; i++) s += `<circle cx="${r(cx + (c.rnd() - 0.5) * rx * 1.6)}" cy="${r(cy + (c.rnd() - 0.5) * ry * 1.4)}" r="${r(1.6 + c.rnd() * 1.2)}" fill="${FLOWERS[Math.floor(c.rnd() * FLOWERS.length)]}"/>`;
  return s;
}

/** Upper-window heights per storey, first floor first. */
export function windowHeights(n: number) {
  const base = n >= 3 ? [64, 56, 50, 44, 40] : [60, 54, 48, 44, 40];
  return base.slice(0, n);
}
