// functions/src/mealPlan/buildPrompt.js
// The prompt behind "Plan my week" with "Find new recipes with AI" ticked.
//
// The library has already been filtered by the cook's restrictions and kinds
// of food (./fallbackPlan.js rankCandidates), so the model only ever sees
// recipes it is allowed to pick. It is asked to mix those with a few new
// recipes the household does not have yet.

const { EXPIRING_WITHIN_DAYS } = require('./planContext');
const { restrictionLabels, kindLabels, RESTRICTIONS } = require('./options');
const { makeFrom, stockKeys } = require('../board/homemade');
const { ingredientKey } = require('../board/ingredientMeasure');

/** How many library recipes the model is shown, best first. */
const CANDIDATE_LIMIT = 80;

const SYSTEM_PROMPT = `You plan a household's dinners for the week.

You get the days to plan with how many people eat each day, the household's restrictions, the kinds of food they asked for, what is in their kitchen, and a shortlist of their own recipes that already fit those restrictions.

Priorities, in order:
1. Respect every restriction and allergy without exception, in library picks and new recipes alike.
2. Use ingredients that expire soonest before they are wasted.
3. Favour meals the kitchen can mostly make already. "Always have" staples (spices, oils, flour, broth and the like) are always in stock.
4. Keep to the kinds of food asked for, and vary the week: avoid the same main protein or cuisine two nights running.
5. Include the number of new recipes asked for. A new recipe is one that is not in the shortlist: a real, well-known dish a home cook can make on a weeknight, written out fully.

Rules:
- Plan exactly one dinner for each day you are given, and nothing on any other day.
- Use the day keys exactly as given, in YYYY-MM-DD form, and the servings given for that day.
- A day marked "this day also" has extra restrictions (a guest, say) that apply to that day's dinner on top of the household's. The shortlist was not filtered for them, so check its tags: a recipe tagged beef, pork, poultry, fish, shellfish or lamb has that meat, and a "-free" tag shown means the recipe is free of it.
- For a library pick, set isNewRecipe to false, copy its id into recipeId, and leave newRecipe's lists empty and its times 0.
- Every dinner is a complete meal: a main with its protein or substance, plus whatever it needs to be a plate (pasta, rice, bread, a vegetable). Never a sauce, dressing, dip, spice blend, bread or side on its own. If a sauce is worth using, make it part of a full dish, such as chicken alfredo with broccoli rather than "Alfredo".
- For a new recipe, set isNewRecipe to true and recipeId to "", and fill newRecipe: a one-sentence description, every ingredient with a quantity and unit for the day's servings, numbered-step instructions (one step per string, no numbers), prep and cook minutes, and a few lowercase tags such as the cuisine and "main".
- usesIngredients lists what the meal uses, scaled to the day's servings, so the kitchen's inventory can be updated when it is cooked.
- batchGroup is a short lowercase slug shared by meals on different days that can be prepped in one session, or "".
- batchCooking lists steps worth doing ahead of time, each in one sentence a cook can act on: thaw frozen meat in the fridge the night before, brown ground meat for two dinners in one pan, marinate overnight, blind-bake a crust the day before, start a dough so it can rise, cook one pot of rice for two dinners, soak dried beans. Never chopping, slicing, measuring, or anything about salt, spices or other staples. Leave it empty if nothing is worth doing ahead.
- notes on an entry is at most one short sentence on why it was picked (for example what it uses up).
- An ingredient listed under CAN BE MADE FROM THE KITCHEN counts as on hand: a recipe that needs it is as cookable as one whose ingredients are all in stock.`;

const listOrNone = (values, none = 'none') => (values && values.length ? values.join(', ') : none);

const formatExpiring = (expiring) => {
  if (!expiring.length) return 'Nothing is close to expiring.';
  return expiring
    .map((item) => {
      const when =
        item.daysUntilExpiry < 0
          ? `expired ${Math.abs(item.daysUntilExpiry)} days ago`
          : item.daysUntilExpiry === 0
            ? 'expires today'
            : `expires in ${item.daysUntilExpiry} days`;
      return `- ${item.name} (${item.quantity} ${item.unit}, ${when})`;
    })
    .join('\n');
};

const formatInventory = (inventory) => {
  const stocked = inventory.filter((item) => !item.alwaysHave && item.quantity > 0);
  if (!stocked.length) return 'Nothing tracked beyond the staples.';
  return stocked.map((item) => `- ${item.name}: ${item.quantity} ${item.unit}`.trim()).join('\n');
};

const formatStaples = (inventory) => {
  const staples = inventory.filter((item) => item.alwaysHave);
  if (!staples.length) return 'None listed.';
  return staples
    .map((item) => {
      const covers = item.alsoCovers && item.alsoCovers.length;
      return `- ${item.name}: always stocked${
        covers ? ` (also counts as ${item.alsoCovers.join(', ')})` : ''
      }`;
    })
    .join('\n');
};

const formatCandidates = (ranked, shownFree = new Set()) => {
  if (!ranked.length)
    return 'No saved recipe fits these choices, so every dinner must be a new recipe.';
  return ranked
    .slice(0, CANDIDATE_LIMIT)
    .map(({ recipe, coverage }) => {
      const ingredients = (recipe.ingredients || []).map((i) => i.name).join('; ');
      const tags = (recipe.tags || [])
        .filter((t) => !t.endsWith('-free') || shownFree.has(t))
        .join(', ');
      return `- ${recipe.id} | ${recipe.name} | serves ${recipe.servings} | have ${Math.round(
        coverage * 100
      )}% | ${tags || 'untagged'} | ${ingredients || 'no ingredients listed'}`;
    })
    .join('\n');
};

/**
 * Shortlisted ingredients the kitchen lacks but can make from what it has, one
 * line each: "- buttermilk: whole milk + lemon (Stir 1 tbsp…)".
 */
const formatMakeable = (recipes, inventory) => {
  const stock = stockKeys(inventory);
  const inStock = (key) => stock.has(key);
  const lines = new Map();
  recipes.forEach((recipe) => {
    (recipe.ingredients || []).forEach((ingredient) => {
      const key = ingredientKey(ingredient.normalized || ingredient.name);
      if (!key || stock.has(key)) return;
      const made = makeFrom(key, inStock);
      if (made && !lines.has(made.makes)) {
        lines.set(made.makes, `- ${made.makes}: ${made.uses.join(' + ')} (${made.how})`);
      }
    });
  });
  return lines.size ? [...lines.values()].join('\n') : 'Nothing extra.';
};

/**
 * The allergen tags ("gluten-free") a day's own restrictions rely on. The
 * shortlist hides "-free" tags to stay short, since the week's restrictions
 * are already applied to it; a day's extra ones are not, so the model needs
 * to see those tags to pick for that day.
 */
const dayOnlyTags = (context) =>
  new Set(
    Object.values(context.restrictionsByDay || {})
      .flat()
      .map((id) => RESTRICTIONS[id]?.requires)
      .filter((tag) => tag && tag.endsWith('-free'))
  );

/** How many of the week's dinners should be new recipes. */
const newRecipeCount = (openDays, candidates) => {
  if (!candidates) return openDays;
  return Math.min(openDays, Math.max(1, Math.round(openDays / 3)));
};

/**
 * Build the system and user prompts from a planning context.
 *
 * @param {object} context - from collectPlanContext()
 * @param {Array}  [ranked] - from rankCandidates(); defaults to the raw library
 * @returns {{ system: string, user: string, newCount: number }}
 */
function buildPrompt(context, ranked) {
  const { preferences } = context;
  const options = context.options || {};
  const candidates = ranked || (context.recipes || []).map((recipe) => ({ recipe, coverage: 0 }));
  const newCount = newRecipeCount(
    context.openDays.length,
    Math.min(candidates.length, CANDIDATE_LIMIT)
  );

  const days = context.openDays
    .map((date) => {
      const servings = context.servingsByDay?.[date] || preferences.defaultServings;
      const extra = restrictionLabels(context.restrictionsByDay?.[date] || []);
      return `${date} (${servings} servings${extra.length ? `; this day also: ${extra.join(', ')}` : ''})`;
    })
    .join(', ');

  const restrictions = [
    ...restrictionLabels(options.restrictions || []),
    ...(preferences.dietaryRestrictions || []),
  ];
  const ruleDetail = (options.restrictions || [])
    .map((id) => RESTRICTIONS[id])
    .filter(Boolean)
    .map((rule) => (rule.forbids ? `no ${rule.forbids}` : rule.requires))
    .join(', ');

  const user = `Plan dinners for the week starting ${context.weekStart}.

DAYS TO PLAN (one dinner each): ${days || 'none'}
Do not plan anything on any other day.

HOUSEHOLD
- Restrictions: ${listOrNone(restrictions)}${ruleDetail ? ` (${ruleDetail})` : ''}
- Allergies: ${listOrNone(preferences.allergies)}
- Leave out these ingredients: ${listOrNone([...(options.avoid || []), ...(preferences.dislikedIngredients || [])])}
- Kinds of food wanted: ${listOrNone(kindLabels(options.kinds || []), 'anything')}

NEW RECIPES: include ${newCount} new recipe${newCount === 1 ? '' : 's'} the household does not have yet; take the rest from the shortlist.

EXPIRING WITHIN ${EXPIRING_WITHIN_DAYS} DAYS (use these first)
${formatExpiring(context.expiring)}

ALWAYS HAVE (staples, always in stock)
${formatStaples(context.inventory)}

EVERYTHING ELSE IN THE KITCHEN
${formatInventory(context.inventory)}

CAN BE MADE FROM THE KITCHEN (ingredient: made from)
${formatMakeable(
  candidates.slice(0, CANDIDATE_LIMIT).map((c) => c.recipe),
  context.inventory
)}

SHORTLIST OF THE HOUSEHOLD'S RECIPES (id | name | servings | share of ingredients on hand | tags | ingredients)
${formatCandidates(candidates, dayOnlyTags(context))}

Return the plan as JSON matching the required schema.`;

  return { system: SYSTEM_PROMPT, user, newCount };
}

module.exports = { buildPrompt, SYSTEM_PROMPT, CANDIDATE_LIMIT, newRecipeCount };
