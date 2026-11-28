// functions/src/mealPlan/parsePlan.js
// Turn whatever the model returned into a plan the client can write — 7.2.
//
// Structured outputs constrain the shape, not the semantics: the model can
// still name a day outside the week, plan on a day HelloFresh owns, or ask for
// zero servings. Those entries are dropped here rather than failing a security
// rule at write time.

const { MEAL_TYPES } = require('./planSchema');
const { isUsefulPrepTip } = require('../board/prepAhead');
const { meetsRestrictions, avoidsIngredients, clampServings, isDinner } = require('./options');
const { isDayKey, normalize, namesMatch } = require('./planContext');

/** Pull JSON out of a response, tolerating a code fence or surrounding prose. */
function extractJson(raw) {
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;

  const withoutFence = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(withoutFence);
  } catch (err) {
    const start = withoutFence.indexOf('{');
    const end = withoutFence.lastIndexOf('}');
    if (start === -1 || end <= start) return null;
    try {
      return JSON.parse(withoutFence.slice(start, end + 1));
    } catch (innerErr) {
      return null;
    }
  }
}

const cleanIngredients = (ingredients) =>
  (Array.isArray(ingredients) ? ingredients : [])
    .map((ingredient) => ({
      name: String(ingredient?.name ?? '').trim(),
      normalized: normalize(ingredient?.normalized || ingredient?.name),
      quantity: Number(ingredient?.quantity) || 0,
      unit: String(ingredient?.unit ?? '').trim(),
    }))
    .filter((ingredient) => ingredient.normalized);

/**
 * Two quantities only add up when they are counted the same way.
 *
 * "2 cups flour" plus "200 g flour" is not "202 cups flour", so the list is
 * keyed on ingredient *and* unit. Mirrors buildShoppingList in
 * src/hooks/useMealPlan.js, which builds the same list from the client.
 */
const stockKey = (name, unit) => `${normalize(name)}|${normalize(unit)}`;

/**
 * Index the kitchen so a lookup can tell "a different measure" from
 * "no measure recorded".
 */
function indexStock(inventory) {
  const byNameAndUnit = new Map();
  const unitlessByName = new Map();
  const byName = new Map();

  inventory.forEach((item) => {
    const name = normalize(item.normalized || item.name);
    const quantity = Number(item.quantity) || 0;
    const add = (map, key) => map.set(key, (map.get(key) ?? 0) + quantity);

    add(byNameAndUnit, stockKey(name, item.unit));
    add(byName, name);
    if (!normalize(item.unit)) add(unitlessByName, name);
  });

  /**
   * How much of this ingredient the kitchen has, in the unit asked for.
   *
   * A jar measured in bags does not cover a recipe measured in grams. An item
   * stored with no unit at all is a different case — that is a gap in the
   * record, not a different substance, so it still counts.
   */
  return (name, unit) => {
    if (!normalize(unit)) return byName.get(normalize(name)) ?? 0;
    return (
      (byNameAndUnit.get(stockKey(name, unit)) ?? 0) + (unitlessByName.get(normalize(name)) ?? 0)
    );
  };
}

/** Recompute the shopping list rather than trusting the model's arithmetic. */
function deriveShoppingList(entries, inventory = []) {
  const onHandFor = indexStock(inventory.filter((item) => item.alwaysHave !== true));
  // Always Have staples cover any amount, so they never land on the list.
  const stapleNames = inventory
    .filter((item) => item.alwaysHave === true)
    .flatMap((item) => [item.normalized || normalize(item.name), ...(item.alsoCovers || [])])
    .filter(Boolean);
  const isStaple = (name) => stapleNames.some((staple) => namesMatch(name, staple));

  const needed = new Map();
  entries.forEach((entry) => {
    (entry.usesIngredients || []).forEach((ingredient) => {
      const key = stockKey(ingredient.normalized, ingredient.unit);
      const existing = needed.get(key);
      if (existing) existing.quantity += ingredient.quantity;
      else
        needed.set(key, {
          name: ingredient.name || ingredient.normalized,
          normalized: ingredient.normalized,
          quantity: ingredient.quantity,
          unit: ingredient.unit || '',
        });
    });
  });

  return [...needed.values()]
    .map((item) => {
      if (isStaple(item.normalized)) {
        return {
          ...item,
          quantity: Math.round(item.quantity * 100) / 100,
          onHand: item.quantity,
          haveInInventory: true,
          staple: true,
        };
      }
      const onHand = onHandFor(item.normalized, item.unit);
      return {
        ...item,
        quantity: Math.round(item.quantity * 100) / 100,
        onHand,
        haveInInventory: item.quantity > 0 && onHand >= item.quantity,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.unit.localeCompare(b.unit));
}

/**
 * A new recipe the model wrote out, tidied for saving to the library, or null
 * when it is not complete enough to cook from.
 */
function cleanNewRecipe(entry) {
  if (entry?.isNewRecipe === false) return null;
  const raw = entry?.newRecipe;
  if (!raw || typeof raw !== 'object') return null;
  const ingredients = cleanIngredients(raw.ingredients);
  const instructions = (Array.isArray(raw.instructions) ? raw.instructions : [])
    .map((step) => String(step ?? '').trim())
    .filter(Boolean);
  if (!ingredients.length || !instructions.length) return null;
  const minutes = (value) => Math.max(0, Math.min(Math.round(Number(value) || 0), 24 * 60));
  return {
    name: String(entry.recipeName ?? '').trim(),
    description: String(raw.description ?? '').trim(),
    ingredients,
    instructions,
    prepTime: minutes(raw.prepTime),
    cookTime: minutes(raw.cookTime),
    tags: [
      ...new Set(
        (Array.isArray(raw.tags) ? raw.tags : [])
          .map((tag) => normalize(tag))
          .filter((tag) => tag && tag.length <= 30)
      ),
    ].slice(0, 8),
  };
}

/**
 * Validate and normalise a generated plan.
 *
 * @param {object|string} raw       - parsed JSON or raw response text
 * @param {object}        context   - from collectPlanContext()
 * @returns {{ entries, shoppingList, batchCooking, notes }|null}
 */
function parsePlan(raw, context) {
  const parsed = extractJson(raw);
  if (!parsed || !Array.isArray(parsed.entries)) return null;

  const allowedDays = new Set(context.openDays);
  const options = context.options || {};
  const knownRecipes = new Map(context.recipes.map((recipe) => [recipe.id, recipe]));
  const usedDays = new Set();

  const entries = parsed.entries
    .map((entry) => {
      const date = entry?.date;
      if (!isDayKey(date) || !allowedDays.has(date)) return null;

      const mealType = MEAL_TYPES.includes(entry?.mealType) ? entry.mealType : 'dinner';
      // One dinner per day; anything beyond that is the model double-booking.
      const slot = `${date}:${mealType}`;
      if (usedDays.has(slot)) return null;
      usedDays.add(slot);

      const recipeName = String(entry?.recipeName ?? '').trim();
      if (!recipeName) return null;

      // A named recipe the library does not have is the model inventing an id;
      // keep the meal, drop the dangling reference.
      const recipeId = knownRecipes.has(entry?.recipeId) ? entry.recipeId : null;
      // The shortlist was already filtered, but the model could still name a
      // library id it was never shown. Hold it to the same restrictions.
      if (recipeId) {
        const known = knownRecipes.get(recipeId);
        if (
          !isDinner(known) ||
          !meetsRestrictions(known, [
            ...(options.restrictions || []),
            ...(context.restrictionsByDay?.[date] || []),
          ]) ||
          !avoidsIngredients(known, options.avoid)
        ) {
          return null;
        }
      }
      const newRecipe = recipeId ? null : cleanNewRecipe(entry);
      const ingredients = cleanIngredients(entry?.usesIngredients);
      // A library recipe with no ingredient list yields undefined here, which
      // Firestore rejects on write — always hand back an array.
      const fallbackIngredients =
        (recipeId ? knownRecipes.get(recipeId).ingredients : newRecipe?.ingredients) || [];

      // The cook chose the servings for each day; the model does not get a say.
      const chosen = context.servingsByDay?.[date];
      const servings = chosen
        ? clampServings(chosen)
        : Math.max(
            1,
            Math.round(Number(entry?.servings) || context.preferences.defaultServings || 2)
          );

      const batchGroup = String(entry?.batchGroup ?? '').trim();

      return {
        date,
        mealType,
        recipeId,
        recipeName,
        servings,
        usesIngredients: ingredients.length ? ingredients : fallbackIngredients,
        batchGroup: batchGroup || null,
        notes: String(entry?.notes ?? '').trim(),
        ...(newRecipe ? { newRecipe } : {}),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (!entries.length) return null;

  const plannedDates = new Set(entries.map((entry) => entry.date));
  const batchCooking = (Array.isArray(parsed.batchCooking) ? parsed.batchCooking : [])
    .map((tip) => ({
      group: String(tip?.group ?? '').trim(),
      title: String(tip?.title ?? '').trim(),
      detail: String(tip?.detail ?? '').trim(),
      entryDates: (Array.isArray(tip?.entryDates) ? tip.entryDates : []).filter((date) =>
        plannedDates.has(date)
      ),
    }))
    // A thaw or a marinade is for one dinner; "chop the onions" or "prep salt
    // once" is not worth a line, so it is dropped.
    .filter((tip) => tip.group && tip.title && tip.entryDates.length >= 1 && isUsefulPrepTip(tip));

  return {
    entries,
    shoppingList: deriveShoppingList(entries, context.inventory),
    batchCooking,
    notes: String(parsed.notes ?? '').trim(),
  };
}

module.exports = { parsePlan, extractJson, deriveShoppingList, cleanIngredients, cleanNewRecipe };
