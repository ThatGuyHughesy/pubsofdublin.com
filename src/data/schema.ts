import { z } from 'zod';

export { AREAS, TAGS, SCORE_LABELS } from './meta';
import { AREAS, TAGS } from './meta';

export type AreaKey = keyof typeof AREAS;
export type TagKey = keyof typeof TAGS;

const areaKeys = Object.keys(AREAS) as [AreaKey, ...AreaKey[]];
const tagKeys = Object.keys(TAGS) as [TagKey, ...TagKey[]];
const score = z.number().int().min(1).max(10);

/** Things that can decorate a façade. */
export const EXTRAS = [
  'lanterns', // wall lanterns either side of the fascia
  'baskets', // hanging flower baskets
  'boxes', // window boxes on the first floor
  'clock', // projecting clock
  'sign', // projecting hanging sign (see `sign`)
  'awning', // canvas awning over the shop windows
  'barrels', // barrels on the pavement
  'bike', // a bike leaning on the front
  'bench', // a bench out front
  'festoon', // string lights over the fascia
  'ivy', // ivy climbing the wall
  'plaque', // a small commemorative plaque
  'tiles', // tiled stallrisers
] as const;

export const ICONS = ['pint', 'stag', 'swan', 'horse', 'fiddle', 'anchor', 'star', 'key', 'boat', 'castle', 'bull', 'heart', 'cross', 'fox', 'shovel'] as const;

export const FacadeSchema = z.object({
  /** Window bays on the upper floors (sets the width). */
  bays: z.number().int().min(1).max(9),
  /** Storeys above the ground-floor pub. */
  storeys: z.number().int().min(0).max(5),
  /** Override the computed width. */
  width: z.number().optional(),
  wall: z.object({
    material: z.enum(['brick', 'render', 'stone', 'whitewash', 'tile']),
    color: z.string(),
    /** Colour of window surrounds, cornices and sills. */
    trim: z.string().optional(),
  }),
  windows: z
    .object({
      style: z.enum(['sash6', 'sash2', 'sash1', 'arched', 'casement', 'round']).default('sash2'),
      surround: z.enum(['none', 'stone', 'pediment', 'arch']).default('none'),
      frame: z.string().optional(),
    })
    .default({ style: 'sash2', surround: 'none' }),
  roof: z
    .object({
      kind: z.enum(['parapet', 'cornice', 'pitched', 'gable', 'mansard', 'hipped', 'thatch']).default('parapet'),
      chimneys: z.enum(['left', 'right', 'both', 'none']).default('both'),
      color: z.string().optional(),
    })
    .default({ kind: 'parapet', chimneys: 'both' }),
  shop: z.object({
    color: z.string(),
    /** W = window, D = door, d = side door, A = arch, w = small window, _ = plain wall. */
    layout: z.string().regex(/^[WDdAw_]+$/),
    transom: z.enum(['etched', 'stained', 'plain', 'leaded', 'none']).default('etched'),
    /** Small words on the transom glass, one per window, e.g. ["BAR", "LOUNGE"]. */
    transomText: z.array(z.string()).optional(),
    pilasters: z.string().optional(),
    stallriser: z.string().optional(),
    /** Ground floor in the wall material rather than a timber shopfront (cottages). */
    plain: z.boolean().optional(),
  }),
  fascia: z.object({
    text: z.string(),
    style: z.enum(['gold', 'cream', 'white', 'raised', 'wall', 'red', 'black']).default('gold'),
    board: z.string().optional(),
    /** Small line under or beside the name, e.g. "Est. 1198". */
    sub: z.string().optional(),
  }),
  extras: z.array(z.enum(EXTRAS)).default([]),
  awning: z.string().optional(),
  sign: z.object({ color: z.string(), icon: z.enum(ICONS) }).optional(),
  /** Hand-drawn signature feature for this pub, see lib/plate/custom.ts */
  custom: z.string().optional(),
});

export const PubSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string(),
  area: z.enum(areaKeys),
  address: z.string(),
  established: z.number().int().min(1100).max(2026).optional(),
  establishedNote: z.string().optional(),
  tags: z.array(z.enum(tagKeys)),
  scores: z.object({ pint: score, atmosphere: score, heritage: score, music: score, cosiness: score }),
  /** One line for tiles and popups. */
  blurb: z.string(),
  /** Two or three sentences for the pub page. */
  writeup: z.string(),
  facade: FacadeSchema,
  lat: z.number().optional(),
  lng: z.number().optional(),
});

export type FacadeSpec = z.input<typeof FacadeSchema>;
export type Facade = z.output<typeof FacadeSchema>;
export type PubInput = z.input<typeof PubSchema>;
export type PubData = z.output<typeof PubSchema>;
