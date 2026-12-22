// src/events/printables.js
// Place cards and menus for printing. Pure functions: the cards for an event
// day (dish cards from its menu, name cards from its guests), the "Contains"
// line read off a recipe's ingredients, and the look (theme) a card takes.
// The tent layout is in PrintCards.jsx; the AI theme is /api/eventTheme.

export const CARD_FONTS = ['serif', 'sans', 'display', 'script', 'mono'];

/** Font stacks by name, so a theme is only ever a name, never CSS. */
export const FONT_STACKS = {
  serif: 'Georgia, "Times New Roman", serif',
  sans: '"Figtree Variable", "Helvetica Neue", Arial, sans-serif',
  display: '"Bricolage Grotesque Variable", "Arial Black", sans-serif',
  script: '"Brush Script MT", "Segoe Script", cursive',
  mono: '"Courier New", monospace',
};

export const DEFAULT_THEME = Object.freeze({
  name: 'Plain',
  bg: '#ffffff',
  ink: '#22302a',
  accent: '#2f5d46',
  font: 'serif',
});

const HEX = /^#[0-9a-f]{6}$/i;

/** Any theme (from the AI or from storage) as a safe one: hex colors, a known font. */
export function cleanTheme(theme = {}) {
  const t = theme && typeof theme === 'object' ? theme : {};
  const color = (v, fallback) => (HEX.test(String(v ?? '').trim()) ? String(v).trim() : fallback);
  return {
    name:
      String(t.name ?? '')
        .trim()
        .slice(0, 60) || DEFAULT_THEME.name,
    bg: color(t.bg, DEFAULT_THEME.bg),
    ink: color(t.ink, DEFAULT_THEME.ink),
    accent: color(t.accent, DEFAULT_THEME.accent),
    font: CARD_FONTS.includes(t.font) ? t.font : DEFAULT_THEME.font,
  };
}

const ALLERGENS = [
  ['dairy', /\b(milk|butter|cheese|cream|yogurt|yoghurt|parmesan|mozzarella|cheddar|ghee|whey)\b/],
  [
    'gluten',
    /\b(flour|bread|breadcrumbs?|pasta|noodles?|tortillas?|crust|biscuits?|cornbread|bun|buns|couscous|soy sauce)\b/,
  ],
  ['eggs', /\b(eggs?|mayonnaise|mayo)\b/],
  ['nuts', /\b(almonds?|pecans?|walnuts?|cashews?|pistachios?|hazelnuts?|peanuts?)\b/],
  ['soy', /\b(soy|tofu|edamame|miso)\b/],
  ['fish', /\b(salmon|tuna|cod|anchov(?:y|ies)|fish)\b/],
  ['shellfish', /\b(shrimp|crab|lobster|scallops?|clams?|oysters?)\b/],
  ['pork', /\b(pork|bacon|ham|sausage|ribs|prosciutto)\b/],
  ['sesame', /\b(sesame|tahini)\b/],
];

const ingredientText = (i) => String(i?.name ?? i ?? '').toLowerCase();

/** "dairy, eggs": what a recipe's ingredients say it contains. '' when nothing matches. */
export function containsOf(recipe) {
  const text = (recipe?.ingredients || []).map(ingredientText).join(' | ');
  return ALLERGENS.filter(([, re]) => re.test(text))
    .map(([name]) => name)
    .join(', ');
}

let counter = 0;
const newId = () => `c${Date.now().toString(36)}${(counter++).toString(36)}`;

/** One blank-able card. */
export const makeCard = (
  { title = '', description = '', contains = '', unchecked = false } = {},
  makeId = newId
) => ({
  id: makeId(),
  // True when there were no ingredients to read, so a blank Contains line means "not checked".
  ...(unchecked ? { unchecked: true } : {}),
  title: String(title).trim().slice(0, 80),
  description: String(description).trim().slice(0, 200),
  contains: String(contains).trim().slice(0, 100),
});

/** Dish cards for one day's menu: a name, the recipe's own short line, and what it contains. */
export const dishCards = (menu = [], makeId = newId) =>
  menu.map(({ label, recipe }) =>
    makeCard(
      {
        title: label,
        description: recipe?.description || '',
        contains: containsOf(recipe),
        unchecked: !(recipe?.ingredients || []).length,
      },
      makeId
    )
  );

/** Name cards from the guest list: split on commas, "and", semicolons and new lines. */
export const guestCards = (guests = '', makeId = newId) =>
  [
    ...new Set(
      String(guests)
        .split(/[,;\n]+|\s+and\s+/i)
        .map((g) => g.trim())
        .filter(Boolean)
    ),
  ]
    .slice(0, 60)
    .map((title) => makeCard({ title }, makeId));

/** Cards for `kind` ('dishes' | 'guests' | 'both') on a day. */
export function cardsFor(kind, { guests = '', menu = [] } = {}, makeId = newId) {
  const dishes = kind === 'guests' ? [] : dishCards(menu, makeId);
  const people = kind === 'dishes' ? [] : guestCards(guests, makeId);
  return [...dishes, ...people];
}

/** What AI themes keep: the text of each card by position. */
export const applyTexts = (cards, texts = []) =>
  cards.map((c, i) => {
    const t = texts[i];
    if (!t) return c;
    return {
      ...c,
      title: String(t.title || c.title)
        .trim()
        .slice(0, 80),
      description: String(t.description ?? c.description)
        .trim()
        .slice(0, 200),
    };
  });

/** Cards in rows of six per landscape page (three wide, two deep). */
export const PER_PAGE = 6;
export const pages = (cards) => {
  const out = [];
  for (let i = 0; i < cards.length; i += PER_PAGE) out.push(cards.slice(i, i + PER_PAGE));
  return out;
};
