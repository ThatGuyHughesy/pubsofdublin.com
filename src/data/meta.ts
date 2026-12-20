/** Plain labels and colours, safe to import from browser scripts (no zod). */

export const AREAS = {
  'old-city': { label: 'Old City', blurb: 'Temple Bar, Dame St, Fleet St & the Liberties', color: '#c9a24b' },
  grafton: { label: 'Grafton Quarter', blurb: 'Grafton St, George’s St, Baggot St & Merrion', color: '#b4473a' },
  southside: { label: 'Southside', blurb: 'Camden St, Portobello, Ranelagh, Ballsbridge & Rathfarnham', color: '#4f8a6b' },
  northside: { label: 'Northside', blurb: 'Capel St, Smithfield, Stoneybatter, Glasnevin & beyond', color: '#5b7fb8' },
  'coast-hills': { label: 'Coast & Hills', blurb: 'Howth, Dalkey and the Dublin mountains', color: '#9a7bb5' },
} as const;

export const TAGS = {
  'live-music': 'Live music',
  'trad-session': 'Trad session',
  snug: 'Snug',
  'beer-garden': 'Beer garden',
  food: 'Food',
  'victorian-interior': 'Victorian interior',
  sports: 'Sports',
  'late-bar': 'Late bar',
} as const;

export const SCORE_LABELS = {
  pint: 'Pint',
  atmosphere: 'Atmosphere',
  heritage: 'Heritage',
  music: 'Music',
  cosiness: 'Cosiness',
} as const;
