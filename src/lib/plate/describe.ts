/** Alt text for a plate, written from its spec. */
import { FacadeSchema, type FacadeSpec } from '../../data/schema';

function colorName(hex: string): string {
  const v = hex.replace('#', '');
  const [R, G, B] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const s = max === min ? 0 : l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);
  let hue = 0;
  if (max !== min) {
    if (max === R) hue = ((G - B) / (max - min) + 6) % 6;
    else if (max === G) hue = (B - R) / (max - min) + 2;
    else hue = (R - G) / (max - min) + 4;
    hue *= 60;
  }
  if (l < 0.12) return 'black';
  if (s < 0.14) return l > 0.85 ? 'white' : l > 0.6 ? 'pale grey' : l > 0.3 ? 'grey' : 'charcoal';
  const dark = l < 0.3;
  if (hue < 15 || hue >= 345) return dark ? 'oxblood' : 'red';
  if (hue < 40) return l > 0.75 ? 'cream' : dark ? 'brown' : 'orange-brown';
  if (hue < 65) return l > 0.75 ? 'cream' : dark ? 'olive' : 'yellow';
  if (hue < 170) return dark ? 'bottle-green' : 'green';
  if (hue < 200) return dark ? 'teal' : 'turquoise';
  if (hue < 255) return dark ? 'navy' : 'blue';
  if (hue < 300) return dark ? 'plum' : 'purple';
  return dark ? 'maroon' : 'pink';
}

const STOREY_WORDS = ['single-storey', 'two-storey', 'three-storey', 'four-storey', 'five-storey', 'six-storey'];

export function describeFacade(name: string, spec: FacadeSpec): string {
  const f = FacadeSchema.parse(spec);
  const mat = { brick: `${colorName(f.wall.color)} brick`, render: `${colorName(f.wall.color)} rendered`, stone: 'stone', whitewash: 'whitewashed', tile: 'tiled' }[f.wall.material];
  const letters = { gold: 'gold-leaf', raised: 'raised gilt', cream: 'cream', white: 'white', red: 'red', black: 'black', wall: 'painted' }[f.fascia.style];
  const front = f.shop.plain ? `${colorName(f.shop.color)} doors and windows` : `a ${colorName(f.shop.color)} shopfront`;
  const bits: string[] = [];
  const has = (e: string) => (f.extras as string[]).includes(e);
  if (has('baskets') || has('boxes')) bits.push('flowers');
  if (has('lanterns')) bits.push('lanterns');
  if (has('clock')) bits.push('a projecting clock');
  if (has('sign')) bits.push('a hanging sign');
  if (has('ivy')) bits.push('ivy');
  if (has('awning')) bits.push('a striped awning');
  if (f.shop.layout.includes('A')) bits.push('an arched gateway');
  const tail = bits.length ? `, with ${bits.slice(0, -1).join(', ')}${bits.length > 1 ? ' and ' : ''}${bits[bits.length - 1]}` : '';
  return `Illustration of ${name}: a ${STOREY_WORDS[f.storeys]} ${mat} building with ${front} and ${letters} lettering reading “${f.fascia.text}”${tail}.`;
}
