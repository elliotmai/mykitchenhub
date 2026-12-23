// src/events/print/printTheme.js
// What a printed card's look is made of. A theme is only ever names and hex
// colors from the lists here, never CSS or drawings, so anything the AI (or a
// saved event) hands us can be checked. Shared by the app and by
// netlify/lib/eventTheme.mjs, so keep it plain JavaScript with no imports.

/** Display fonts by name: a CSS stack, its weight and the largest title size (inches). */
export const DISPLAY_FONTS = {
  blackletter: { stack: "'UnifrakturCook', serif", weight: 700, size: 0.5 },
  bodoni: { stack: "'Bodoni Moda', Georgia, serif", weight: 600, size: 0.4 },
  varsity: { stack: "'Graduate', serif", weight: 400, size: 0.32 },
  storybook: { stack: "'Mountains of Christmas', cursive", weight: 700, size: 0.48 },
  script: { stack: "'Great Vibes', cursive", weight: 400, size: 0.5 },
  comic: { stack: "'Bangers', sans-serif", weight: 400, size: 0.46 },
  western: { stack: "'Rye', serif", weight: 400, size: 0.36 },
  rounded: { stack: "'Fredoka', sans-serif", weight: 600, size: 0.42 },
  roman: { stack: "'Cinzel', serif", weight: 600, size: 0.36 },
};

export const BODY_FONTS = {
  condensed: "'Barlow Semi Condensed', Arial, sans-serif",
  serif: "'Bodoni Moda', Georgia, serif",
  sans: "'Hanken Grotesk Variable', Arial, sans-serif",
};

/** frame: a double border. jersey: a numbered sports jersey. */
export const LAYOUTS = ['frame', 'jersey'];
/** The band along the bottom of a framed card. */
export const STRIPS = ['none', 'gingham', 'stripes'];

/** Decorations by name: icons from the Game Icons library (motifs.json). */
export const MOTIFS = (
  'acorn american-football-ball american-football-helmet anchor asian-lantern baby-bottle ' +
  'balloons barn baseball-bat baseball-glove basketball-ball bat bee beer-stein bookshelf ' +
  'butterfly cactus cake-slice campfire camping-tent candle-skull candles castle cherry ' +
  'chili-pepper clover clapperboard coffee-cup cow cowboy-boot crown diamond-ring dragon-head ' +
  'easter-egg farm-tractor feather fern firework-rocket flower-emblem flowers ghost graduate-cap ' +
  'grapes guitar heart-wings hearts hockey horse-head horseshoe joystick lemon lotus-flower ' +
  'maple-leaf maracas monstera-leaf mountains musical-notes nautilus-shell oak-leaf palm-tree ' +
  'paper-lantern party-hat party-popper pig pine-tree pizza-slice popcorn pumpkin ' +
  'pumpkin-lantern rabbit ringed-planet ringing-bell rocket rooster rose sailboat snowflake-1 ' +
  'snowflake-2 snowman soccer-ball sombrero spider-web strawberry sun sunflower surf-board ' +
  'tacos trophy-cup wheat whistle wine-glass witch-flight'
).split(' ');

export const COURSES = ['Appetizers', 'Mains', 'Entree', 'Sides', 'Dips', 'Sweets', 'Drinks'];

const PLAIN = {
  name: 'Garden',
  layout: 'frame',
  bg: '#ffffff',
  bg2: '#ffffff',
  ink: '#1c2420',
  title: '#2f5d46',
  accent: '#2f5d46',
  frame: '#2f5d46',
  strip: 'none',
  stripColor: '#2f5d46',
  displayFont: 'bodoni',
  bodyFont: 'sans',
  motifs: ['fern', 'fern'],
  motifColors: ['#2f5d46', '#5d8a72', '#8a3b2a'],
};

/** Ready-made looks, no AI needed. The first is what a new event starts with. */
export const PRESETS = [
  { ...PLAIN, prompt: '' },
  {
    name: 'Halloween',
    prompt: 'Spooky gothic Halloween with a picnic tablecloth',
    layout: 'frame',
    bg: '#141211',
    bg2: '#141211',
    ink: '#f3e4c8',
    title: '#f6e6c6',
    accent: '#ee7d3b',
    frame: '#c8541f',
    strip: 'gingham',
    stripColor: '#b8391b',
    displayFont: 'blackletter',
    bodyFont: 'condensed',
    motifs: ['bat', 'spider-web', 'pumpkin-lantern', 'candle-skull'],
    motifColors: ['#ee7d3b', '#d9c9ae', '#c8541f'],
  },
  {
    name: 'Harvest',
    prompt: 'Warm autumn leaves, elegant Thanksgiving dinner',
    layout: 'frame',
    bg: '#fbf3e4',
    bg2: '#fbf3e4',
    ink: '#40211a',
    title: '#6b1418',
    accent: '#a8481a',
    frame: '#a8481a',
    strip: 'none',
    stripColor: '#a8481a',
    displayFont: 'bodoni',
    bodyFont: 'serif',
    motifs: ['maple-leaf', 'oak-leaf', 'oak-leaf', 'maple-leaf', 'acorn', 'wheat'],
    motifColors: ['#c4501c', '#d98324', '#8e1c22'],
  },
  {
    name: 'Game day',
    prompt: 'Football jerseys, purple against red',
    layout: 'jersey',
    bg: '#c8102e',
    bg2: '#4b2e83',
    ink: '#ffffff',
    title: '#ffffff',
    accent: '#ffffff',
    frame: '#1c1c22',
    strip: 'none',
    stripColor: '#1c1c22',
    displayFont: 'varsity',
    bodyFont: 'condensed',
    motifs: ['american-football-ball', 'american-football-helmet', 'whistle', 'trophy-cup'],
    motifColors: ['#ffffff', '#f3c9d0', '#ffffff'],
  },
  {
    name: 'Christmas',
    prompt: 'Snowy storybook Christmas Eve, deep red and pine',
    layout: 'frame',
    bg: '#8d1622',
    bg2: '#8d1622',
    ink: '#fff3ea',
    title: '#ffffff',
    accent: '#ffd3cd',
    frame: '#f4e9e0',
    strip: 'none',
    stripColor: '#1c5a40',
    displayFont: 'storybook',
    bodyFont: 'sans',
    motifs: ['snowflake-1', 'snowflake-2', 'pine-tree', 'pine-tree', 'snowflake-2', 'ringing-bell'],
    motifColors: ['#ffffff', '#f0b9b4', '#7fb89b'],
  },
];

const HEX = /^#[0-9a-f]{6}$/i;

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio of two #rrggbb colors. */
export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/**
 * Any theme, from the AI or a saved event, made safe and readable: known
 * names, hex colors, and text dark or light enough for its background.
 */
export function cleanTheme(raw) {
  const t = raw && typeof raw === 'object' ? raw : {};
  const hex = (v, fallback) => (HEX.test(String(v ?? '').trim()) ? String(v).trim() : fallback);
  const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);
  const bg = hex(t.bg, PLAIN.bg);
  const layout = oneOf(t.layout, LAYOUTS, PLAIN.layout);
  const bg2 = layout === 'jersey' ? hex(t.bg2, bg) : bg;
  // The text has to work on both backgrounds when the cards alternate.
  const worst = (c) => Math.min(contrast(c, bg), contrast(c, bg2));
  const safe = worst('#ffffff') > worst('#1a1a1a') ? '#ffffff' : '#1a1a1a';
  const readable = (v, min) => {
    const c = hex(v, safe);
    return worst(c) >= min ? c : safe;
  };
  const motifs = (Array.isArray(t.motifs) ? t.motifs : [])
    .filter((m) => MOTIFS.includes(m))
    .slice(0, 6);
  const colors = (Array.isArray(t.motifColors) ? t.motifColors : []).slice(0, 3);
  const accent = readable(t.accent, 4.5);
  return {
    name:
      String(t.name ?? '')
        .trim()
        .slice(0, 40) || PLAIN.name,
    layout,
    bg,
    bg2,
    ink: readable(t.ink, 4.5),
    title: readable(t.title, 3),
    accent,
    frame: hex(t.frame, accent),
    strip: oneOf(t.strip, STRIPS, 'none'),
    stripColor: hex(t.stripColor, accent),
    displayFont: oneOf(t.displayFont, Object.keys(DISPLAY_FONTS), PLAIN.displayFont),
    bodyFont: oneOf(t.bodyFont, Object.keys(BODY_FONTS), PLAIN.bodyFont),
    motifs,
    motifColors: [0, 1, 2].map((i) => {
      const c = hex(colors[i], accent);
      return contrast(c, bg) >= 1.6 ? c : accent;
    }),
  };
}
