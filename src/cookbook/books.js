// src/cookbook/books.js
// Which cookbook a recipe is in.
//
// A recipe remembers where it came from as words ("Betty Crocker website
// printout"), a link, or how it got here (HelloFresh, Let's Eat). This turns
// that into the household's shelf: a book for every source with enough
// recipes to fill one, a recipe tin for the handwritten cards, a drinks book,
// a folder of clippings for the one-offs, and "Our own recipes" for the rest.
//
// Pure, so it is easy to trust and to test. Nothing here is saved.

import { normalizeTags } from '../utils/tags';

/** The handwritten cards live in the recipe tin, not on the shelf. */
export const TIN = 'tin';
export const OURS = 'ours';
export const CLIPPINGS = 'clippings';
export const DRINKS = 'drinks';

/** A source with fewer recipes than this goes in the clippings folder. */
export const BOOK_MIN = 8;

const HANDWRITTEN =
  /hand-?written|index card|sticky note|recipe card \(photo\)|family recipes card/i;
const DRINK_TAGS = new Set([
  'drink',
  'drinks',
  'cocktail',
  'cocktails',
  'beverage',
  'beverages',
  'margarita',
  'margaritas',
  'mocktail',
]);
const DRINK_SOURCE = /cocktail|spirit|\bbar (?:card|sheet)/i;

/**
 * Books whose covers we know. `match` reads the source's name, `host` its
 * link. Colors are the cloth (`cover`), the lettering on it (`ink`), and the
 * accent used on its white pages (`accent`, always readable on white).
 */
const KNOWN = [
  {
    id: 'bread-machine',
    match: /bread machine cookbook/i,
    title: 'The No-Fuss Bread Machine Cookbook',
    short: 'No-Fuss Bread Machine Cookbook',
    byline: 'Michelle Anderson',
    cover: '#7a3b22',
    ink: '#fff1e6',
    accent: '#7a3b22',
    height: 0.97,
  },
  {
    id: 'hellofresh',
    match: /hello ?fresh/i,
    host: /hellofresh\./,
    title: 'HelloFresh',
    byline: 'Every card from your boxes',
    cover: '#86b83a',
    ink: '#17320c',
    accent: '#3f6b12',
    height: 0.84,
  },
  {
    id: 'natashas-kitchen',
    match: /natasha.?s kitchen/i,
    host: /natashaskitchen\./,
    title: "Natasha's Kitchen",
    byline: 'natashaskitchen.com',
    cover: '#7dbccd',
    ink: '#0d3340',
    accent: '#14596c',
    height: 0.88,
  },
  {
    id: 'betty-crocker',
    match: /betty crocker/i,
    host: /bettycrocker\./,
    title: 'Betty Crocker',
    byline: 'bettycrocker.com',
    cover: '#cf3420',
    ink: '#ffffff',
    accent: '#b32a18',
    height: 0.8,
  },
  {
    id: 'pioneer-woman',
    match: /pioneer woman/i,
    host: /thepioneerwoman\./,
    title: 'The Pioneer Woman',
    byline: 'Ree Drummond',
    cover: '#12716f',
    ink: '#e9fbf6',
    accent: '#0e5f5d',
    height: 0.9,
  },
  {
    id: 'dont-go-bacon-my-heart',
    match: /go bacon my heart/i,
    host: /dontgobaconmyheart\./,
    title: "Don't Go Bacon My Heart",
    byline: 'dontgobaconmyheart.co.uk',
    cover: '#22344f',
    ink: '#fde3dc',
    accent: '#22344f',
    height: 0.95,
  },
  {
    id: 'family-food-on-the-table',
    match: /family food on the table/i,
    host: /familyfoodonthetable\./,
    title: 'Family Food on the Table',
    byline: 'familyfoodonthetable.com',
    cover: '#e9743a',
    ink: '#36120a',
    accent: '#a8420f',
    height: 0.83,
  },
  {
    id: 'wholesome-dish',
    match: /wholesome dish/i,
    host: /thewholesomedish\./,
    title: 'The Wholesome Dish',
    byline: 'Amanda Finks',
    cover: '#235440',
    ink: '#e4f3da',
    accent: '#235440',
    height: 0.91,
  },
  {
    id: 'taste-of-home',
    match: /taste of home/i,
    host: /tasteofhome\./,
    title: 'Taste of Home',
    byline: 'tasteofhome.com',
    cover: '#f6dfe3',
    ink: '#a3202a',
    accent: '#a3202a',
    height: 0.78,
  },
  {
    id: 'allrecipes',
    match: /all ?recipes/i,
    host: /allrecipes\./,
    title: 'Allrecipes',
    byline: 'allrecipes.com',
    cover: '#b9502e',
    ink: '#fff0e8',
    accent: '#a03f1f',
    height: 0.87,
  },
  {
    id: 'lets-eat',
    title: "Let's Eat",
    byline: 'Carried over from the old app',
    cover: '#5b7f95',
    ink: '#ffffff',
    accent: '#33566b',
    height: 0.82,
  },
];

const OWN = {
  id: OURS,
  title: 'Our own recipes',
  byline: 'Added by you',
  cover: '#fbfdf9',
  ink: '#2f5d46',
  accent: '#2f5d46',
  height: 0.92,
};
const DRINKS_BOOK = {
  id: DRINKS,
  title: 'Drinks',
  byline: 'Margaritas and other good ideas',
  cover: '#e7728f',
  ink: '#3b0716',
  accent: '#a22a4b',
  height: 0.86,
};
const CLIPPINGS_BOOK = {
  id: CLIPPINGS,
  title: 'Clippings',
  byline: 'Printouts, emails and single pages',
  cover: '#e9b9a6',
  ink: '#4a1c12',
  accent: '#8f3a22',
  height: 0.82,
  folder: true,
};
const TIN_BOOK = {
  id: TIN,
  title: 'Handwritten cards',
  byline: 'The recipe tin',
  cover: '#2f5d46',
  ink: '#ffffff',
  accent: '#2f5d46',
  height: 0.8,
};

/** Cloth for books we have not met: [cover, ink, accent]. */
const CLOTH = [
  ['#5a2f3a', '#fbe6ea', '#7b3547'],
  ['#3c4a52', '#eaf1f4', '#3c4a52'],
  ['#a5283a', '#ffffff', '#a5283a'],
  ['#6a3d7a', '#f6eafa', '#6a3d7a'],
  ['#b7d7c2', '#15402b', '#24603f'],
  ['#1f5d7a', '#e6f4fa', '#1f5d7a'],
  ['#e8a28c', '#451a0d', '#96401f'],
  ['#43613a', '#eff6e6', '#43613a'],
];

const hash = (text) => {
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
};

const hostOf = (url) => {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '').toLowerCase() : '';
  } catch {
    return '';
  }
};

/** "Simply Recipes website printout (2021)" → "Simply Recipes". */
export const cleanSource = (name) =>
  String(name ?? '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(
      /\b(?:web ?site|web|blog|online)?\s*(?:print-?out|screenshot|printed page|page)\b/gi,
      ' '
    )
    .replace(/\b(?:web ?site|blog|\.com)\b/gi, ' ')
    .replace(/\b(?:19|20)\d\d\b/g, ' ')
    .replace(/[\s,:;–-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** "typed printout", "printed recipe card": says how it was kept, not where from. */
const NO_NAME = /^(?:typed|printed|a|the|recipe|sheet|card|copy|unknown|photo|pdf|email|\s)*$/i;

const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

/** What a source would be called on a spine: { id, title } or null. */
const sourceOf = (recipe) => {
  const name = String(recipe?.sourceName ?? '').trim();
  const host = hostOf(recipe?.sourceUrl);
  const known = KNOWN.find((k) => (name && k.match?.test(name)) || (host && k.host?.test(host)));
  if (known) return known;
  if (recipe?.source === 'hellofresh') return KNOWN.find((k) => k.id === 'hellofresh');
  const title = cleanSource(name);
  if (title && !NO_NAME.test(title)) return { id: `src-${slug(title)}`, title, byline: host };
  if (host) return { id: `src-${slug(host)}`, title: host, byline: '' };
  if (!name && recipe?.source === 'legacy') return KNOWN.find((k) => k.id === 'lets-eat');
  return null;
};

const isDrink = (recipe) =>
  DRINK_SOURCE.test(String(recipe?.sourceName ?? '')) ||
  normalizeTags(recipe?.tags).some((t) => DRINK_TAGS.has(t));

/** A handwritten card: it belongs in the tin. */
export const isHandwritten = (recipe) => HANDWRITTEN.test(String(recipe?.sourceName ?? ''));

const byName = (a, b) => String(a.name ?? '').localeCompare(String(b.name ?? ''));

/** The picture on the front: a favorite's, else the most cooked, else the first there is. */
const coverPhoto = (recipes) =>
  recipes
    .filter((r) => r.imageUrl)
    .sort(
      (a, b) =>
        Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)) ||
        (b.timesCooked ?? 0) - (a.timesCooked ?? 0)
    )[0]?.imageUrl || null;

const bind = (look, recipes) => {
  const h = hash(look.id);
  const [cover, ink, accent] = CLOTH[h % CLOTH.length];
  return {
    cover,
    ink,
    accent,
    height: 0.8 + (h % 16) / 100,
    byline: '',
    folder: false,
    ...look,
    short: look.short || look.title,
    // A fuller book is a thicker one.
    width: Math.round(44 + Math.min(18, Math.sqrt(recipes.length) * 1.35)),
    count: recipes.length,
    photo: coverPhoto(recipes),
    recipes,
  };
};

/**
 * The household's cookbooks.
 *
 * @param {object[]} recipes
 * @returns {{ books: object[], tin: object|null, bookOf: (id: string) => object|null }}
 *   `books` in shelf order (fullest first, the clippings and drinks last),
 *   each with its recipes A to Z; `tin` holds the handwritten cards.
 */
export const shelveRecipes = (recipes = []) => {
  const sources = new Map();
  const placed = new Map();
  const put = (id, look, recipe) => {
    if (!placed.has(id)) placed.set(id, { look, recipes: [] });
    placed.get(id).recipes.push(recipe);
  };

  const rest = [];
  for (const recipe of recipes) {
    if (isHandwritten(recipe)) {
      put(TIN, TIN_BOOK, recipe);
      continue;
    }
    const source = sourceOf(recipe);
    if (source) {
      if (!sources.has(source.id)) sources.set(source.id, { look: source, recipes: [] });
      sources.get(source.id).recipes.push(recipe);
    }
    rest.push([recipe, source]);
  }

  for (const [recipe, source] of rest) {
    const full = source && sources.get(source.id).recipes.length >= BOOK_MIN;
    if (full && !DRINK_SOURCE.test(source.title)) put(source.id, source, recipe);
    else if (isDrink(recipe)) put(DRINKS, DRINKS_BOOK, recipe);
    else if (recipe.sourceName || recipe.sourceUrl) put(CLIPPINGS, CLIPPINGS_BOOK, recipe);
    else if (source) put(source.id, source, recipe);
    else put(OURS, OWN, recipe);
  }

  const bound = [...placed.values()].map(({ look, recipes: list }) =>
    bind(look, [...list].sort(byName))
  );
  const last = (b) => (b.id === CLIPPINGS ? 2 : b.id === DRINKS ? 1 : 0);
  const books = bound
    .filter((b) => b.id !== TIN)
    .sort((a, b) => last(a) - last(b) || b.count - a.count || a.title.localeCompare(b.title));
  const tin = bound.find((b) => b.id === TIN) || null;

  const owner = new Map();
  bound.forEach((b) => b.recipes.forEach((r) => owner.set(r.id, b)));
  return { books, tin, bookOf: (id) => owner.get(id) || null };
};

/**
 * Books onto shelves: as many as fit across, then the next shelf.
 *
 * @param {object[]} books
 * @param {number}   room - how wide a shelf is, in px
 * @param {object}   [size]
 * @param {number}   [size.scale] - spine width multiplier
 * @param {number}   [size.gap]
 */
export const fillShelves = (books, room, { scale = 1, gap = 3 } = {}) => {
  const shelves = [[]];
  let x = 0;
  for (const book of books) {
    const w = Math.round(book.width * scale);
    if (x + w > room && x > 0) {
      shelves.push([]);
      x = 0;
    }
    shelves[shelves.length - 1].push({ book, width: w });
    x += w + gap;
  }
  return books.length ? shelves : [];
};

/**
 * A book's pages. A recipe takes two: what goes in, then what to do. Opened
 * flat, the two face each other.
 */
export const pagesOf = (book) => [
  { type: 'cover', key: 'cover' },
  { type: 'title', key: 'title' },
  { type: 'contents', key: 'contents' },
  ...book.recipes.flatMap((r) => [
    { type: 'ingredients', key: `${r.id}:a`, id: r.id },
    { type: 'method', key: `${r.id}:b`, id: r.id },
  ]),
];
