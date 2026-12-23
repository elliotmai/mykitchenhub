// src/events/print/printCards.js
// The cards for one event day: one per menu line, plus any added by hand.
// Pure functions. What's saved on the event (printables[dayId]) is the words
// and the look; the menu stays the source of which dishes there are.

import { COURSES, PRESETS, cleanTheme } from './printTheme';

const clip = (v, max) => String(v ?? '').slice(0, max);

// Phrases whose words would otherwise read as an allergen they don't hold.
const NOT_ALLERGENS =
  /\b(?:cocoa|shea|apple) butter\b|\bcream of tartar\b|\b(?:dairy|gluten|egg|nut)[- ]free\b(?: \w+)?|\bvegan \w+|\brice (?:noodles?|flour|paper)\b|\bcorn ?(?:flour|starch|tortillas?)\b|\beggplants?\b/g;
const PLANT_DAIRY =
  /\b(coconut|almond|oat|soy|rice|cashew|peanut|nut) (?:milk|butter|cream|yogurt|flour)\b/g;

const CONTAINS = [
  [
    'dairy',
    /\b(milk|buttermilk|butter|\w*cheese|cream|creme|yogurts?|yoghurt|parmesan|mozzarella|cheddar|feta|ricotta|mascarpone|provolone|brie|gouda|paneer|queso|ghee|whey|half-and-half|half and half|ranch|alfredo|ice cream|pudding|custard)\b/,
  ],
  ['egg', /\b(eggs?|egg whites?|egg yolks?|yolks?|mayonnaise|mayo|meringue|ladyfingers?)\b/],
  [
    'gluten',
    /\b(flour|bread|breadcrumbs?|panko|pasta|spaghetti|macaroni|penne|lasagna|noodles?|tortillas?|pie crusts?|crusts?|dough|biscuits?|buns?|rolls?|crackers?|cookies?|cake mix|ladyfingers?|couscous|barley|wheat|croutons|stuffing|pretzels?|oreos?|soy sauce|beer)\b/,
  ],
  ['peanuts', /\bpeanuts?\b/],
  [
    'nuts',
    /\b(nuts?|almonds?|pecans?|walnuts?|cashews?|pistachios?|hazelnuts?|macadamias?|pralines?|nutella|pesto)\b/,
  ],
  ['soy', /\b(soy|soya|tofu|edamame|miso|tempeh|teriyaki)\b/],
  ['sesame', /\b(sesame|tahini|hummus)\b/],
  ['fish', /\b(salmon|tuna|cod|tilapia|halibut|trout|anchov(?:y|ies)|fish|worcestershire)\b/],
  [
    'shellfish',
    /\b(shrimps?|prawns?|crabs?|crabmeat|lobsters?|scallops?|clams?|oysters?|mussels?)\b/,
  ],
  ['pork', /\b(pork|bacon|ham|prosciutto|pancetta|chorizo|brats?|bratwurst|salami|pepperoni)\b/],
  ['beef', /\b(beef|brisket|steaks?|chuck|sirloin|prime rib)\b/],
  ['chicken', /\bchicken\b/],
  ['turkey', /\bturkey\b/],
];

// Drink by any of its names, and the kitchen words that only sound like it:
// red wine vinegar, vanilla extract, ginger ale, "alcohol-free wine", beer brats.
const BOOZE =
  /\b(wine|beer|ale|stout|lager|vodka|rum|bourbon|whiske?y|scotch|brandy|cognac|port|sherry|marsala|vermouth|tequila|mezcal|gin|sake|liqueur|schnapps|triple sec|cointreau|kahl[uú]a|amaretto|kirsch|champagne|prosecco|hard cider)\b/i;
const NOT_BOOZE =
  /(red|white|rice|apple cider)?[ -]*(wine|sherry|champagne|beer|rum|cider)?[ -]*(vinegar|extract)|ginger ale|root beer|ginger beer|(alcohol[- ]free|non-?alcoholic) \w+|beer[- ]can|beer brats?/gi;
const ALCOHOL = 'alcohol';

const isBoozy = (name) =>
  BOOZE.test(
    name
      // "Kirsch (or cherry juice as a substitute)" is still kirsch, and
      // "apple juice (substitute for rum)" is not.
      .replace(/\([^)]*sub[^)]*\)/gi, '')
      .replace(NOT_BOOZE, '')
  );

/** True when a card's own words say there is alcohol in the dish. */
export const hasAlcohol = (card) => /\balcohol\b(?![- ]free)/i.test(card?.contains ?? '');

/**
 * "dairy, egg": what the ingredient names say a dish contains. It is a word
 * match, not a promise, so '' means "nothing recognized", never "none".
 */
export function containsOf(recipe) {
  const names = (recipe?.ingredients || []).map((i) => String(i?.name ?? i ?? '').toLowerCase());
  const text = names.join(' | ').replace(NOT_ALLERGENS, ' ').replace(PLANT_DAIRY, '$1');
  return [
    ...CONTAINS.filter(([, re]) => re.test(text)).map(([name]) => name),
    ...(names.some(isBoozy) ? [ALCOHOL] : []),
  ].join(', ');
}

const COURSE_WORDS = [
  ['Drinks', /\b(drinks?|beverages?|cocktails?|mocktails?|punch|smoothies?)\b/],
  ['Sweets', /\b(desserts?|sweets?|cookies?|cakes?|cupcakes?|pies?|tarts?|brownies?|candy)\b/],
  ['Appetizers', /\b(appetizers?|starters?|snacks?|finger food|hors d'oeuvres?)\b/],
  ['Dips', /\b(dips?|salsa|guacamole)\b/],
  ['Sides', /\b(sides?|side dish(?:es)?|salads?|vegetables?|breads?|rolls?|biscuits?)\b/],
  ['Entree', /\b(entrees?|mains?|main course|main dish(?:es)?|dinner)\b/],
];

/** A course from the recipe's own tags, or its name. '' when neither says. */
export function courseOf(recipe, label = '') {
  const tags = (recipe?.tags || []).join(' | ').toLowerCase();
  const find = (text) => COURSE_WORDS.find(([, re]) => re.test(text))?.[0] || '';
  return find(tags) || find(String(label).toLowerCase());
}

/** A card with every field in bounds. `fun` is the themed name, from the AI. */
export const makeCard = (c = {}) => ({
  key: clip(c.key, 80),
  title: clip(c.title, 80),
  fun: clip(c.fun, 80),
  description: clip(c.description, 160),
  contains: clip(c.contains, 100),
  course: COURSES.includes(c.course) ? c.course : '',
  ...(c.custom ? { custom: true } : {}),
  ...(c.hidden ? { hidden: true } : {}),
});

const firstSentence = (s) => {
  const text = String(s ?? '').trim();
  const cut = text.match(/^.*?[.!?](?=\s|$)/)?.[0] || text;
  return cut.length <= 90 ? cut.replace(/\.$/, '') : '';
};

/** Cards straight off a day's menu (menuRecipes in ../eventLogic). */
export const menuCards = (menu = []) =>
  menu.map(({ label, recipe, line = {} }, i) =>
    makeCard({
      key: line.recipeId || line.dishId || `line-${line.label || i}`,
      title: label,
      description: firstSentence(recipe?.description),
      contains: containsOf(recipe),
      course: COURSES.includes(line.course) ? line.course : courseOf(recipe, label),
    })
  );

/**
 * A card saved before every kind of alcohol was looked for says the old list.
 * When that is all it says it takes the new one; words typed by hand stay.
 */
const caughtUp = (saved, fresh) =>
  hasAlcohol(fresh) && saved.contains === fresh.contains.replace(/(?:, )?alcohol$/, '')
    ? { ...saved, contains: fresh.contains }
    : saved;

/**
 * Today's menu with the saved words put back: a dish added since gets a new
 * card, one taken off the menu loses its card, and hand-made cards stay.
 */
export function mergeCards(saved, menu) {
  const kept = new Map((Array.isArray(saved) ? saved : []).map((c) => [c.key, c]));
  return [
    ...menuCards(menu).map((c) => (kept.has(c.key) ? makeCard(caughtUp(kept.get(c.key), c)) : c)),
    ...[...kept.values()].filter((c) => c.custom).map(makeCard),
  ];
}

export const newCard = (makeId = () => Math.random().toString(36).slice(2, 10)) =>
  makeCard({ key: `own-${makeId()}`, title: 'New card', custom: true });

/** The name to print: the themed one when asked for and there is one. */
export const cardName = (card, fun) => (fun && card.fun) || card.title;

/** True when a person still has to say what's in it: a blank is never "none". */
export const needsCheck = (card) => !card.contains.trim();

/** The AI's names and courses onto the cards it was given, matched by position. */
export const applyNames = (cards, sent, back = []) => {
  const byKey = new Map(sent.map((c, i) => [c.key, back[i] || {}]));
  return cards.map((c) => {
    const b = byKey.get(c.key);
    return b ? makeCard({ ...c, fun: b.fun || c.fun, course: c.course || b.course }) : c;
  });
};

/** Groups of `size`: three tents to a landscape page. */
export const chunk = (list, size = 3) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size)
  );

/** Cards by course, in serving order; those with no course come last, unnamed. */
export const byCourse = (cards) =>
  ['Appetizers', 'Dips', 'Mains', 'Entree', 'Sides', '', 'Sweets', 'Drinks']
    .map((course) => ({ course, cards: cards.filter((c) => c.course === course) }))
    .filter((g) => g.cards.length);

/** What to open with for a day: what was saved, on today's menu. */
export function openPrintables(saved, menu) {
  const s = saved && typeof saved === 'object' ? saved : {};
  return {
    theme: cleanTheme(s.theme || PRESETS[0]),
    prompt: clip(s.prompt, 300),
    fun: s.fun !== false,
    showCourse: s.showCourse !== false,
    cards: mergeCards(s.cards, menu),
  };
}
