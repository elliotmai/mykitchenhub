// functions/src/mealPlan/options.js
// What the cook can ask of "Plan my week": which kinds of food, which
// restrictions, how many servings each day, which days to skip.
//
// Restrictions lean on the diet tags the database keeps on every recipe
// (kitchen.recipe_diet_tags: beef, pork, poultry, fish, shellfish, lamb,
// no meat, and the "-free" allergen tags), so a recipe is judged by the same
// labels the cook sees in the recipe list. The ids here are what the client
// sends; src/config/mealPlanOptions.js holds the matching labels.

/**
 * Each restriction either requires a tag ("gluten-free") or forbids one
 * ("no pork" forbids "pork"). `avoidWords` is the fallback for a recipe the
 * tagger has not reached yet, and the instruction handed to the AI.
 */
const RESTRICTIONS = {
  vegetarian: { requires: 'no meat', label: 'Vegetarian (no meat or fish)' },
  'no-beef': { forbids: 'beef', label: 'No beef' },
  'no-pork': { forbids: 'pork', label: 'No pork' },
  'no-poultry': { forbids: 'poultry', label: 'No chicken or turkey' },
  'no-fish': { forbids: 'fish', label: 'No fish' },
  'no-shellfish': { forbids: 'shellfish', label: 'No shellfish' },
  'no-lamb': { forbids: 'lamb', label: 'No lamb' },
  'dairy-free': { requires: 'dairy-free', label: 'Dairy-free' },
  'egg-free': { requires: 'egg-free', label: 'Egg-free' },
  'gluten-free': { requires: 'gluten-free', label: 'Gluten-free' },
  'nut-free': { requires: 'nut-free', label: 'Nut-free' },
  'soy-free': { requires: 'soy-free', label: 'Soy-free' },
  'sesame-free': { requires: 'sesame-free', label: 'Sesame-free' },
};

/**
 * Kinds of food, each matched by any of its tags. Cuisines and dish types
 * both count, so "Pasta" and "Italian" can be picked together.
 */
const FOOD_KINDS = {
  american: { tags: ['american'], label: 'American' },
  italian: { tags: ['italian', 'pasta', 'pizza'], label: 'Italian' },
  mexican: { tags: ['mexican', 'latin american'], label: 'Mexican' },
  asian: { tags: ['asian', 'chinese', 'japanese', 'filipino'], label: 'Asian' },
  indian: { tags: ['indian'], label: 'Indian' },
  mediterranean: { tags: ['mediterranean', 'greek'], label: 'Mediterranean' },
  comfort: { tags: ['casserole', 'slow cooker', 'potatoes', 'meatballs'], label: 'Comfort food' },
  pasta: { tags: ['pasta'], label: 'Pasta' },
  soup: { tags: ['soup'], label: 'Soups' },
  salad: { tags: ['salad'], label: 'Salads' },
  seafood: { tags: ['fish', 'shellfish', 'seafood'], label: 'Seafood' },
  chicken: { tags: ['poultry', 'chicken'], label: 'Chicken' },
  beef: { tags: ['beef'], label: 'Beef' },
  pork: { tags: ['pork'], label: 'Pork' },
  vegetarian: { tags: ['no meat', 'vegetarian'], label: 'Meatless' },
  quick: { tags: ['quick', 'air fryer', 'hellofresh'], label: 'Quick' },
};

/**
 * Tags that mark a recipe as something other than a dinner. A recipe with one
 * of these is left out of a dinner plan unless it is also tagged as a meal.
 */
const NOT_A_DINNER = [
  'bread',
  'bread machine',
  'sourdough',
  'dessert',
  'cookie',
  'bar cookie',
  'cake',
  'pie',
  'cheesecake',
  'candy',
  'cocktail',
  'drink',
  'sauce',
  'dip',
  'condiment',
  'dressing',
  'spread',
  'canning',
  'snack',
  'appetizer',
  'side',
  'breakfast',
  'brunch',
];
const MEAL_TAGS = ['main', 'soup', 'salad', 'pasta', 'casserole', 'pizza', 'slow cooker'];

/**
 * Parts of a meal rather than a meal: never a dinner on their own, whatever
 * else they are tagged. "Alfredo" is tagged pasta as well as sauce, and a
 * plan that serves a bowl of sauce is no plan.
 */
const COMPONENT_TAGS = [
  'sauce',
  'dressing',
  'condiment',
  'spread',
  'dip',
  'marinade',
  'seasoning',
  'frosting',
  'relish',
  'pickles',
  'baking mix',
  'canning',
  'drink',
  'cocktail',
  'alcohol',
  'non-food',
  'dog treat',
];
/** The same, read from the name, for recipes nobody has tagged. */
const COMPONENT_NAME =
  /\b(sauce|dressing|vinaigrette|gravy|glaze|marinade|rub|seasoning|spice blend|spice mix|frosting|icing|syrup|aioli|relish|stock|broth)$/i;

const MAX_SERVINGS = 20;
const DEFAULT_SERVINGS = 2;

const clean = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase();

const knownIds = (list, table) => [
  ...new Set((Array.isArray(list) ? list : []).map(clean).filter((id) => id in table)),
];

const clampServings = (value, fallback = DEFAULT_SERVINGS) => {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(n, MAX_SERVINGS);
};

/**
 * Tidy what the client sent. Unknown ids are dropped rather than refused, so
 * an older screen talking to a newer function still plans a week.
 *
 * @param {object} raw
 * @param {object} [raw.days]          - { 'YYYY-MM-DD': { servings, skip, restrictions } };
 *   a day's restrictions apply on top of the week's, to that dinner only
 * @param {string[]} [raw.kinds]
 * @param {string[]} [raw.restrictions]
 * @param {string[]|string} [raw.avoid] - ingredients to leave out
 * @param {boolean} [raw.useAI]
 * @param {number} [raw.defaultServings]
 */
function readOptions(raw = {}) {
  // Null when the screen did not say: the Settings default is used then.
  const defaultServings = clampServings(raw.defaultServings, null);
  const days = {};
  if (raw.days && typeof raw.days === 'object') {
    Object.entries(raw.days).forEach(([date, value]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      days[date] = {
        servings: clampServings(value?.servings, defaultServings),
        skip: Boolean(value?.skip),
        restrictions: knownIds(value?.restrictions, RESTRICTIONS),
      };
    });
  }
  const avoidList = Array.isArray(raw.avoid) ? raw.avoid : String(raw.avoid ?? '').split(',');
  return {
    days,
    kinds: knownIds(raw.kinds, FOOD_KINDS),
    restrictions: knownIds(raw.restrictions, RESTRICTIONS),
    avoid: [...new Set(avoidList.map(clean).filter(Boolean))].slice(0, 30),
    useAI: Boolean(raw.useAI),
    defaultServings,
  };
}

const tagsOf = (recipe) => new Set((recipe.tags || []).map(clean));

/** Is this recipe something you'd serve as dinner? */
function isDinner(recipe) {
  const tags = tagsOf(recipe);
  // Someone said it is a main ("Flank Steak Marinade", meant as the steak).
  if (tags.has('main')) return true;
  if (COMPONENT_TAGS.some((tag) => tags.has(tag))) return false;
  // "Pork Chops with Mustard Sauce" is a meal; "Mustard Sauce" is not.
  const name = String(recipe.name || '').trim();
  if (COMPONENT_NAME.test(name) && !/\b(with|and|&|over|in)\b/i.test(name)) return false;
  if (MEAL_TAGS.some((tag) => tags.has(tag))) return true;
  return !NOT_A_DINNER.some((tag) => tags.has(tag));
}

/** Does the recipe honour every restriction? */
function meetsRestrictions(recipe, restrictionIds = []) {
  const tags = tagsOf(recipe);
  return restrictionIds.every((id) => {
    const rule = RESTRICTIONS[id];
    if (!rule) return true;
    if (rule.requires) return tags.has(rule.requires);
    return !tags.has(rule.forbids);
  });
}

/** Does the recipe leave out every ingredient the cook wants to avoid? */
function avoidsIngredients(recipe, avoid = []) {
  if (!avoid.length) return true;
  const haystack = [
    clean(recipe.name),
    ...(recipe.ingredients || []).map((i) => clean(i.normalized || i.name)),
  ];
  return !avoid.some((word) => haystack.some((value) => value.includes(word)));
}

/** Is the recipe one of the kinds asked for? No kinds means anything goes. */
function matchesKinds(recipe, kindIds = []) {
  if (!kindIds.length) return true;
  const tags = tagsOf(recipe);
  return kindIds.some((id) => (FOOD_KINDS[id]?.tags || []).some((tag) => tags.has(tag)));
}

const restrictionLabels = (ids) => ids.map((id) => RESTRICTIONS[id]?.label).filter(Boolean);
const kindLabels = (ids) => ids.map((id) => FOOD_KINDS[id]?.label).filter(Boolean);

module.exports = {
  RESTRICTIONS,
  FOOD_KINDS,
  NOT_A_DINNER,
  MEAL_TAGS,
  DEFAULT_SERVINGS,
  MAX_SERVINGS,
  readOptions,
  clampServings,
  isDinner,
  meetsRestrictions,
  avoidsIngredients,
  matchesKinds,
  restrictionLabels,
  kindLabels,
};
