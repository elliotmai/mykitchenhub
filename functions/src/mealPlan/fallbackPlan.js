// functions/src/mealPlan/fallbackPlan.js
// The library planner: a week of dinners picked from the household's own
// recipes, with no AI involved.
//
// This is the default "Plan my week". It reads every recipe, keeps the ones
// that fit the cook's restrictions and the kinds of food they asked for, and
// ranks them by how much of each recipe the kitchen already holds (Always
// Have staples count as always in stock) and how much of what is about to go
// off it would use. It is also what the cook gets when the AI is asked for and
// cannot be reached.

const { normalize, namesMatch } = require('./planContext');
const { deriveShoppingList } = require('./parsePlan');
const { makeFrom, stockKeys } = require('../board/homemade');
const { ingredientKey } = require('../board/ingredientMeasure');
const {
  isDinner,
  meetsRestrictions,
  avoidsIngredients,
  matchesKinds,
  kindLabels,
  restrictionLabels,
} = require('./options');

/** Ingredients nobody keeps on an inventory list. */
const ALWAYS_AVAILABLE = new Set([
  'water',
  'ice',
  'ice cubes',
  'boiling water',
  'warm water',
  'cold water',
]);

/**
 * Index the kitchen once so each recipe can ask "do we have this, and is it
 * about to go off?" A staple answers for its own name and every name it also
 * covers.
 */
function makeStockLookup(inventory = []) {
  const items = inventory.map((item) => ({
    names: [item.normalized || normalize(item.name), ...(item.alsoCovers || [])].filter(Boolean),
    inStock: item.alwaysHave === true || (Number(item.quantity) || 0) > 0,
    daysUntilExpiry: item.alwaysHave === true ? null : (item.daysUntilExpiry ?? null),
  }));
  // What can be made from the kitchen (buttermilk from milk and a lemon)
  // counts as on hand too — functions/src/board/homemade.js.
  const keys = stockKeys(
    inventory.filter((item) => item.alwaysHave === true || (Number(item.quantity) || 0) > 0)
  );
  const inStock = (key) => keys.has(key);
  return (ingredient) => {
    const name = ingredient.normalized || normalize(ingredient.name);
    if (ALWAYS_AVAILABLE.has(name)) return { have: true, daysUntilExpiry: null };
    const found = findItem(name);
    if (found) return found;
    const key = ingredientKey(name);
    if (key && (keys.has(key) || makeFrom(key, inStock)))
      return { have: true, daysUntilExpiry: null };
    return { have: false };
  };

  function findItem(name) {
    let best = null;
    items.forEach((item) => {
      if (!item.inStock || !item.names.some((n) => namesMatch(name, n))) return;
      if (
        !best ||
        (item.daysUntilExpiry !== null &&
          (best.daysUntilExpiry === null || item.daysUntilExpiry < best.daysUntilExpiry))
      ) {
        best = item;
      }
    });
    return best ? { have: true, daysUntilExpiry: best.daysUntilExpiry } : null;
  }
}

/** How much of this recipe the kitchen already holds, 0 to 1. */
function coverage(recipe, lookup) {
  const ingredients = recipe.ingredients || [];
  if (!ingredients.length) return 0;
  return ingredients.filter((i) => lookup(i).have).length / ingredients.length;
}

/**
 * How useful is this recipe this week?
 *
 * Ingredients expiring sooner are worth the most; anything already in the
 * kitchen counts too, since it saves a shop. Kept with its old signature for
 * the callers that pass `expiring` and `inventory` separately.
 */
function scoreRecipe(recipe, expiring, inventory) {
  const urgency = new Map(
    expiring.map((item) => [item.normalized, Math.max(1, 8 - (item.daysUntilExpiry ?? 7))])
  );
  const urgencyByKey = new Map();
  urgency.forEach((value, name) => {
    const key = ingredientKey(name);
    if (key) urgencyByKey.set(key, Math.max(value, urgencyByKey.get(key) ?? 0));
  });
  const stocked = new Set(inventory.map((item) => item.normalized));
  const stock = stockKeys(inventory);
  const inStock = (key) => stock.has(key);

  return recipe.ingredients.reduce((score, ingredient) => {
    if (urgency.has(ingredient.normalized)) return score + urgency.get(ingredient.normalized);
    if (stocked.has(ingredient.normalized)) return score + 0.5;
    if (stock.has(ingredientKey(ingredient.normalized))) return score + 0.5;
    const made = makeFrom(ingredient.normalized, inStock, (key) => urgencyByKey.has(key));
    if (!made) return score;
    const rescue = Math.max(0, ...made.uses.map((key) => urgencyByKey.get(key) ?? 0));
    return score + (rescue || 0.5);
  }, 0);
}

/**
 * The library planner's score: share of the recipe already in the kitchen
 * (out of 10), plus what it rescues from going off, plus a nudge for family
 * favourites, plus a little noise so planning twice gives a different week.
 */
function scoreForPlan(recipe, lookup, random = Math.random) {
  const ingredients = recipe.ingredients || [];
  let rescue = 0;
  ingredients.forEach((ingredient) => {
    const found = lookup(ingredient);
    if (found.have && found.daysUntilExpiry !== null && found.daysUntilExpiry <= 7) {
      rescue += Math.max(1, 8 - Math.max(found.daysUntilExpiry, 0));
    }
  });
  const favourite = Math.min(Number(recipe.timesCooked) || 0, 5) * 0.3;
  return coverage(recipe, lookup) * 10 + rescue + favourite + random() * 1.5;
}

/** Does this recipe break a restriction, allergy, or dislike written as free text? */
function isExcluded(recipe, preferences) {
  const banned = [
    ...(preferences.dietaryRestrictions || []),
    ...(preferences.allergies || []),
    ...(preferences.dislikedIngredients || []),
  ]
    .map(normalize)
    .filter(Boolean);

  if (!banned.length) return false;

  const haystack = [
    ...recipe.ingredients.map((i) => i.normalized),
    ...(recipe.tags || []).map(normalize),
    normalize(recipe.name),
  ];

  return banned.some((term) => haystack.some((value) => value.includes(term)));
}

/** Suggest cooking sessions for meals on different days sharing an ingredient. */
function deriveBatchCooking(entries) {
  const byIngredient = new Map();
  entries.forEach((entry) => {
    entry.usesIngredients.forEach((ingredient) => {
      if (!byIngredient.has(ingredient.normalized)) {
        byIngredient.set(ingredient.normalized, { name: ingredient.name, entries: [] });
      }
      byIngredient.get(ingredient.normalized).entries.push(entry);
    });
  });

  const tips = [];
  byIngredient.forEach(({ name, entries: members }, key) => {
    const dates = [...new Set(members.map((m) => m.date))].sort();
    if (dates.length < 2) return;
    // With a short recipe library the same meal lands on several days; "prep
    // onion once, it's used in Curry and Curry" is not a tip worth reading.
    if (new Set(members.map((m) => m.recipeName)).size < 2) return;
    tips.push({
      group: key,
      title: `Prep ${name} once`,
      detail: `${name} is used in ${members
        .map((m) => m.recipeName)
        .join(
          ' and '
        )}. Do all the chopping on ${dates[0]} and the later meal comes together fast.`,
      entryDates: dates,
    });
  });

  return tips.slice(0, 3);
}

/** A recipe's ingredients scaled from what it serves to what the day needs. */
function scaledIngredients(recipe, servings) {
  const base = Number(recipe.servings) > 0 ? Number(recipe.servings) : servings;
  const factor = servings / base;
  return (recipe.ingredients || []).map((ingredient) => ({
    ...ingredient,
    quantity: Math.round((Number(ingredient.quantity) || 0) * factor * 100) / 100,
  }));
}

const MAIN_PROTEINS = ['beef', 'pork', 'poultry', 'fish', 'shellfish', 'lamb', 'no meat'];
const proteinOf = (recipe) =>
  MAIN_PROTEINS.find((tag) => (recipe.tags || []).map(normalize).includes(tag)) || null;

/**
 * The recipes the cook could be served this week, best first, and whether
 * the kinds of food asked for had to be loosened to find any.
 */
function rankCandidates(context, random = Math.random) {
  const { recipes, inventory, preferences } = context;
  const { kinds = [], restrictions = [], avoid = [] } = context.options || {};
  const lookup = makeStockLookup(inventory);

  const allowed = recipes.filter(
    (recipe) =>
      isDinner(recipe) &&
      meetsRestrictions(recipe, restrictions) &&
      avoidsIngredients(recipe, avoid) &&
      !isExcluded(recipe, preferences)
  );
  let pool = allowed.filter((recipe) => matchesKinds(recipe, kinds));
  const loosenedKinds = kinds.length > 0 && pool.length === 0 && allowed.length > 0;
  if (loosenedKinds) pool = allowed;

  const ranked = pool
    .map((recipe) => ({
      recipe,
      score: scoreForPlan(recipe, lookup, random),
      coverage: coverage(recipe, lookup),
    }))
    .sort((a, b) => b.score - a.score || a.recipe.name.localeCompare(b.recipe.name));

  return { ranked, loosenedKinds, lookup };
}

/**
 * Build a week from the library.
 *
 * @param {object} context - from collectPlanContext()
 * @param {object} [deps]
 * @param {Function} [deps.random] - injected in tests
 * @returns {{ entries, shoppingList, batchCooking, notes }|null}
 */
function buildFallbackPlan(context, { random = Math.random } = {}) {
  const { openDays, expiring = [], inventory } = context;
  if (!openDays.length) return null;

  const servingsFor = (date) =>
    context.servingsByDay?.[date] || context.preferences.defaultServings || 2;

  const { ranked, loosenedKinds } = rankCandidates(context, random);

  const used = new Set();
  let previousProtein = null;
  const entries = openDays.map((date, index) => {
    const servings = servingsFor(date);
    // A day can add its own restrictions (a guest who does not eat beef).
    const dayRules = context.restrictionsByDay?.[date] || [];
    const pool = dayRules.length
      ? ranked.filter(({ recipe }) => meetsRestrictions(recipe, dayRules))
      : ranked;

    if (!pool.length) {
      // No usable recipes at all — still give the cook a nudge toward the
      // ingredient that is about to be thrown away.
      const urgent = expiring[index % Math.max(expiring.length, 1)];
      return {
        date,
        mealType: 'dinner',
        recipeId: null,
        recipeName: urgent ? `Use up the ${urgent.name}` : 'Cook something simple',
        servings,
        usesIngredients: urgent
          ? [
              {
                name: urgent.name,
                normalized: urgent.normalized,
                quantity: 1,
                unit: urgent.unit || '',
              },
            ]
          : [],
        batchGroup: null,
        notes: ranked.length
          ? `None of your recipes also fits this day's restrictions (${restrictionLabels(dayRules).join(', ')}).`
          : 'No recipe in your library fits these choices.',
      };
    }

    // Best recipe not used yet this week, nudged away from serving the same
    // protein two nights running. Once the library runs out, repeats are fine.
    if (used.size >= ranked.length) used.clear();
    let fresh = pool.filter(({ recipe }) => !used.has(recipe.id));
    if (!fresh.length) fresh = pool;
    const pick =
      fresh
        .map((c) => ({
          c,
          s: c.score - (previousProtein && proteinOf(c.recipe) === previousProtein ? 2 : 0),
        }))
        .sort((a, b) => b.s - a.s)[0]?.c || fresh[0];
    used.add(pick.recipe.id);
    previousProtein = proteinOf(pick.recipe);

    const percent = Math.round(pick.coverage * 100);
    return {
      date,
      mealType: 'dinner',
      recipeId: pick.recipe.id,
      recipeName: pick.recipe.name,
      servings,
      usesIngredients: scaledIngredients(pick.recipe, servings),
      batchGroup: null,
      notes: percent > 0 ? `You have ${percent}% of the ingredients.` : '',
    };
  });

  const notes = [
    'Picked from your recipes, favouring what is already in your kitchen.',
    loosenedKinds
      ? `None of your recipes matched ${kindLabels(context.options.kinds).join(', ')}, so any kind of dinner was allowed.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    entries,
    shoppingList: deriveShoppingList(entries, inventory),
    batchCooking: deriveBatchCooking(entries),
    notes,
  };
}

module.exports = {
  buildFallbackPlan,
  buildLibraryPlan: buildFallbackPlan,
  rankCandidates,
  makeStockLookup,
  namesMatch,
  coverage,
  scoreRecipe,
  scoreForPlan,
  isExcluded,
  deriveBatchCooking,
  scaledIngredients,
};
