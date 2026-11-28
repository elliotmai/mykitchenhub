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
const { prepAheadTips } = require('../board/prepAhead');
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

/**
 * Steps worth doing ahead: thaw the meat the night before, brown the ground
 * beef for two dinners at once, marinate, blind-bake a crust, start a dough,
 * cook one pot of rice. Never chopping or seasoning (../board/prepAhead.js).
 */
function deriveBatchCooking(entries, context = {}) {
  const recipesById = Object.fromEntries((context.recipes || []).map((r) => [r.id, r]));
  return prepAheadTips(entries, { inventory: context.inventory || [], recipesById }).map(
    ({ entryIds, ...tip }) => tip
  );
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

// ---------------------------------------------------------------------------
// When in the week: the chef's use-first order (the guide's 1.2, 1.3, 2.5)
// ---------------------------------------------------------------------------

/**
 * Bought on the weekly shop, these want cooking within a day or two: fish
 * and shellfish, ground meat, raw poultry, berries, tender herbs, salad
 * greens, mushrooms, fresh pasta.
 */
const SPOILS_FAST =
  /\b(fish|salmon|cod|tilapia|halibut|haddock|trout|snapper|sea bass|shrimp|prawns?|scallops?|mussels?|clams?|crab|ground (?:beef|pork|turkey|chicken|lamb)|mince|chicken (?:breasts?|thighs?|drumsticks?|wings?)|whole chicken|berry|berries|strawberr(?:y|ies)|raspberr(?:y|ies)|blueberr(?:y|ies)|basil|cilantro|dill|lettuce|salad greens|mixed greens|arugula|mushrooms?|fresh pasta)\b/;

/**
 * Bought in a bunch, a carton or a can and rarely used up by one recipe:
 * a second meal that uses the rest is the single biggest saving there is.
 */
const COMES_IN_PACKS =
  /\b(cilantro|parsley|basil|dill|mint|ginger|celery|lemons?|limes?|buttermilk|heavy cream|sour cream|ricotta|coconut milk|cabbage|scallions?|green onions?|spinach|kale|mushrooms?|bell peppers?|tortillas?|tomato paste|fresh mozzarella)\b/;

/**
 * The jar, tin and spice-rack forms of those words, which keep for months:
 * fish sauce, dried basil, a dill pickle, cream of mushroom soup, smoked or
 * frozen salmon.
 */
const KEEPS =
  /\b(sauce|dried|dry|soup|pickles?|pickled|paste|pesto|extract|powder(?:ed)?|seasoning|salt|flakes|oil|vinegar|canned|tinned|jarred|smoked|frozen|stock|broth|bouillon)\b/;

/** The spice-rack and bottled forms of pack-sized things: ground ginger, lemon pepper, celery salt. */
const NOT_A_PACK =
  /\b(ground|dried|dry|powder(?:ed)?|salt|seeds?|extract|oil|juice|flakes|seasoning|candied|crystallized|pickled|jarred)\b|(?<!bell )\bpeppers?\b|(?<!tomato )\bpaste\b/;

/** Fresh food that wants cooking within a day or two of the shop. */
const spoilsFast = (name) => SPOILS_FAST.test(name) && !KEEPS.test(name);

/** Bought in a bunch, carton or can that one recipe rarely finishes. */
const comesInPacks = (name) => COMES_IN_PACKS.test(name) && !NOT_A_PACK.test(name);

const dayNumber = (key) => {
  const [y, m, d] = String(key).split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1) / 86400000;
};

/** Whole days from `from` to `to`, both YYYY-MM-DD. */
const daysBetween = (from, to) => Math.round(dayNumber(to) - dayNumber(from));

/** Up to `cap`, each worth `each`. */
const capped = (count, each, cap) => Math.min(count * each, cap);

/**
 * How much better (or worse) this recipe is on this particular day.
 *
 * - Rescue is day-aware: the spinach that goes off tomorrow only counts for a
 *   meal cooked by then, and counts most on the first two days.
 * - Fish, ground meat and tender herbs bought on the weekly shop are cooked
 *   early in the week (a nudge on the first two days), not on day five.
 * - A recipe that finishes the cilantro or the cream another meal already
 *   needs buying gets a nudge.
 *
 * @param {object} recipe
 * @param {function} lookup     - from makeStockLookup
 * @param {number} offset       - days from today to the meal, for what is
 *                                already in the kitchen and going off
 * @param {Set<string>} buying  - pack-sized things the week's meals already buy
 * @param {number} [fromShop]   - days from the week's shop to the meal, for
 *                                fresh food bought on it (default: offset)
 * @returns {{ delta: number, shares: string[] }}
 */
function dayFit(recipe, lookup, offset, buying = new Set(), fromShop = offset) {
  let delta = 0;
  let late = 0;
  let early = 0;
  const shares = [];
  (recipe.ingredients || []).forEach((ingredient) => {
    const name = ingredient.normalized || normalize(ingredient.name);
    const found = lookup(ingredient);
    if (found.have) {
      const d = found.daysUntilExpiry;
      if (d === null || d > 7) return;
      // scoreForPlan counted this for any day; take it back if it will be gone.
      const counted = Math.max(1, 8 - Math.max(d, 0));
      if (offset > Math.max(d, 0)) delta -= counted;
      else if (d <= 1 && offset <= 1) delta += 2;
      return;
    }
    if (spoilsFast(name)) {
      if (fromShop >= 3) late += 1;
      else if (fromShop <= 1) early += 1;
    }
    const key = ingredientKey(name);
    if (comesInPacks(name) && key && buying.has(key) && !shares.includes(key)) {
      shares.push(key);
    }
  });
  delta -= capped(late, 1.5, 4);
  delta += capped(early, 0.5, 1.5);
  delta += capped(shares.length, 1.5, 3);
  return { delta, shares };
}

/** The pack-sized things a list of ingredients would need buying. */
const packsToBuy = (ingredients, lookup) =>
  (ingredients || [])
    .filter((ingredient) => ingredient && !lookup(ingredient).have)
    .map((ingredient) => ingredient.normalized || normalize(ingredient.name))
    .filter(comesInPacks)
    .map(ingredientKey)
    .filter(Boolean);

/**
 * The dinners the week already has and keeps: meals scheduled by hand, a
 * HelloFresh box, and (when the library fills the days the AI left empty)
 * the AI's own picks. Their bunches and cartons are bought either way.
 */
const keptMeals = (context) => [
  ...(context.existingEntries || []).filter(
    (entry) => entry.kept !== false && entry.status !== 'cooked' && entry.status !== 'skipped'
  ),
  ...(context.plannedEntries || []),
];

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

  const { ranked, loosenedKinds, lookup } = rankCandidates(context, random);
  const today = /^\d{4}-\d{2}-\d{2}$/.test(String(context.today || ''))
    ? context.today
    : openDays[0];

  // Fresh food is bought on the week's shop: today when the week has begun,
  // otherwise its first open day. Planning next week on a Saturday must not
  // make Monday "three days after the shop".
  const shopDay = today > openDays[0] ? today : openDays[0];

  const used = new Set();
  // Bunches, cartons and cans the week already buys, for a second meal to finish.
  const buying = new Set(
    keptMeals(context).flatMap((entry) => packsToBuy(entry.usesIngredients, lookup))
  );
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
    const offset = Math.max(0, daysBetween(today, date));
    const fromShop = Math.max(0, daysBetween(shopDay, date));
    const best = fresh
      .map((c) => {
        const fit = dayFit(c.recipe, lookup, offset, buying, fromShop);
        return {
          c,
          fit,
          s:
            c.score +
            fit.delta -
            (previousProtein && proteinOf(c.recipe) === previousProtein ? 2 : 0),
        };
      })
      .sort((a, b) => b.s - a.s)[0] || { c: fresh[0], fit: { shares: [] } };
    const pick = best.c;
    used.add(pick.recipe.id);
    previousProtein = proteinOf(pick.recipe);
    packsToBuy(pick.recipe.ingredients, lookup).forEach((key) => buying.add(key));

    const percent = Math.round(pick.coverage * 100);
    const shared = best.fit.shares.length
      ? `Shares the ${best.fit.shares.join(' and ')} with another meal this week.`
      : '';
    return {
      date,
      mealType: 'dinner',
      recipeId: pick.recipe.id,
      recipeName: pick.recipe.name,
      servings,
      usesIngredients: scaledIngredients(pick.recipe, servings),
      batchGroup: null,
      notes: [percent > 0 ? `You have ${percent}% of the ingredients.` : '', shared]
        .filter(Boolean)
        .join(' '),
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
    batchCooking: deriveBatchCooking(entries, context),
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
  dayFit,
  daysBetween,
  spoilsFast,
  comesInPacks,
};
