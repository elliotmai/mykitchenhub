// functions/src/mealPlan/generateMealPlan.js
// Build a week of meals for the signed-in cook.
//
// Two ways in:
//   - /api/generateMealPlan (netlify/functions/generate-meal-plan.mjs): the
//     library planner only. Fast, no AI, answers inside Netlify's limit.
//   - /api/generateMealPlanAI (generate-meal-plan-ai.mjs, a background
//     function): the same choices, but Claude mixes new recipes in. It writes
//     its answer to users/<uid>/mealPlanJobs/<jobId> for the screen to pick up.
//
// Neither writes the plan itself. The client does, through the normal rules,
// so a generated plan is validated exactly like one scheduled by hand — see
// src/hooks/useMealPlan.js.

const { collectPlanContext, isDayKey, startOfWeek, toDayKey } = require('./planContext');
const { buildPrompt } = require('./buildPrompt');
const { parsePlan, deriveShoppingList } = require('./parsePlan');
const { buildFallbackPlan, rankCandidates, deriveBatchCooking } = require('./fallbackPlan');

/** The AI's prep tips first, then ours for anything it missed; four at most. */
const mergeTips = (fromAI, derived) => {
  const seen = new Set(fromAI.map((tip) => tip.group));
  return [...fromAI, ...derived.filter((tip) => !seen.has(tip.group))].slice(0, 4);
};
const { createClient, requestPlan } = require('./anthropicClient');
const { readOptions } = require('./options');

const MAX_DAYS = 14;

const NO_KEY_WARNING =
  'The AI is not set up on this site, so this week was picked from your own recipes.';
const FAILED_WARNING =
  'The AI could not be reached, so this week was picked from your own recipes.';
const FULL_WARNING = 'Every day this week already has a meal planned.';
const ALL_SKIPPED_WARNING = 'Every day you left to plan is skipped or already has a dinner.';

/**
 * Generate a plan for one user.
 *
 * @param {object}   options
 * @param {string}   options.uid
 * @param {string}   [options.weekStart] - `YYYY-MM-DD`, defaults to this week
 * @param {number}   [options.days]      - defaults to 7
 * @param {object}   options.db          - the household's kitchen
 * @param {object}   [options.choices]   - what the cook asked for (./options.js readOptions)
 * @param {boolean}  [options.useAI]     - mix in new recipes from Claude
 * @param {object|null} [options.client] - Anthropic client; null degrades to the
 *                                         library planner. Tests always inject one.
 * @param {Function} [options.random]    - injected in tests
 */
async function generatePlanForUser({
  uid,
  weekStart,
  days = 7,
  db,
  choices = {},
  useAI = false,
  client,
  random = Math.random,
} = {}) {
  if (!uid) throw new Error('A user id is required to plan meals.');
  if (!db) throw new Error('A database is required to plan meals.');

  const start = isDayKey(weekStart) ? weekStart : toDayKey(startOfWeek());
  const dayCount = Math.min(Math.max(Number(days) || 7, 1), MAX_DAYS);
  const options = readOptions(choices);

  const context = await collectPlanContext(db, uid, start, dayCount, new Date(), options);

  const empty = (warning) => ({
    plan: {
      weekStart: start,
      model: null,
      degraded: false,
      entries: [],
      shoppingList: [],
      batchCooking: [],
      notes: '',
    },
    warning,
  });

  if (!context.openDays.length) {
    return empty(context.skippedDays.length ? ALL_SKIPPED_WARNING : FULL_WARNING);
  }

  const library = (warning = null, degraded = false) => {
    const plan = buildFallbackPlan(context, { random });
    if (!plan) return { plan: null, warning };
    return { plan: { weekStart: start, model: null, degraded, ...plan }, warning };
  };

  if (!useAI) return library();

  const planner = client === undefined ? createClient() : client;
  if (!planner) return library(NO_KEY_WARNING, true);

  const { ranked } = rankCandidates(context, random);

  let response;
  try {
    response = await requestPlan(planner, buildPrompt(context, ranked));
  } catch (err) {
    // Log the shape of the failure, never the payload or the credential.
    console.error('Meal plan generation failed:', err?.status || err?.code || err?.name || 'error');
    return library(FAILED_WARNING, true);
  }

  const parsed = parsePlan(response.raw, context);
  if (!parsed) {
    console.error('Meal plan generation returned an unusable plan');
    return library(FAILED_WARNING, true);
  }

  // A day the model skipped or filled with something unusable still gets a
  // dinner, from the library.
  const planned = new Set(parsed.entries.map((entry) => entry.date));
  const missing = context.openDays.filter((date) => !planned.has(date));
  let entries = parsed.entries;
  if (missing.length) {
    const usedIds = new Set(entries.map((entry) => entry.recipeId).filter(Boolean));
    const filler = buildFallbackPlan(
      {
        ...context,
        openDays: missing,
        recipes: context.recipes.filter((recipe) => !usedIds.has(recipe.id)),
        // What the AI's meals buy, so a filled day can finish their cilantro.
        plannedEntries: parsed.entries,
      },
      { random }
    );
    entries = [...entries, ...(filler?.entries || [])].sort((a, b) => a.date.localeCompare(b.date));
  }

  return {
    plan: {
      weekStart: start,
      model: response.model,
      degraded: false,
      ...parsed,
      entries,
      shoppingList: deriveShoppingList(entries, context.inventory),
      batchCooking: mergeTips(parsed.batchCooking, deriveBatchCooking(entries, context)),
    },
    warning: null,
  };
}

module.exports = {
  generatePlanForUser,
  MAX_DAYS,
  NO_KEY_WARNING,
  FAILED_WARNING,
  FULL_WARNING,
  ALL_SKIPPED_WARNING,
};
