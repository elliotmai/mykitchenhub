/*
 * The meal plan and typed shopping items through the board API, for Hive's
 * chatbot (Fridge-Board netlify/lib/actions/kitchen.mjs):
 *
 *   POST   /api/board/meals        { date, mealType?, recipeId?, recipeName?, servings?, notes?, key, dryRun? }
 *          → { meal } (dryRun: what it would save) — plan a meal
 *   POST   /api/board/meals/{id}   { date?, mealType?, servings?, notes?, status? } → { meal, before }
 *   DELETE /api/board/meals/{id}   → { removed }
 *   DELETE /api/board/shopping/{item:id} → { removed }  (typed items only)
 *
 * A meal is saved exactly as the meal plan's own Schedule sheet saves it
 * (src/hooks/useMealPlan.js scheduleMeal, updateMeal, rescheduleMeal,
 * removeMeal), including the shopping it needs (usesIngredients, scaled as
 * ScheduleMealModal.jsx recipeIngredientsFor does), so the week's shopping
 * list picks it up. Who is calling is ../lib/kitchenAuth.mjs; `db` is their
 * household's kitchen (src/backend/serverDb.js), so nothing here can reach
 * another household.
 */
import { scaleForShopping, servingsFactor } from '../../src/utils/recipeScale.js';

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'];
export const STATUSES = ['planned', 'cooked', 'skipped'];
const KEY = /^[A-Za-z0-9_-]{8,40}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[A-Za-z0-9_-]{1,80}$/;

const fail = (status, error) => ({ status, body: { error } });
const isDay = (d) => typeof d === 'string' && DAY.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;

/** The ingredient shape a meal plan entry stores (ScheduleMealModal.jsx recipeIngredients). */
const recipeIngredients = (recipe) =>
  (recipe?.ingredients || []).map((ingredient) => ({
    name: ingredient.name ?? '',
    normalized: (ingredient.normalized ?? ingredient.name ?? '').toString().trim().toLowerCase(),
    quantity: Number(ingredient.quantity) || 0,
    unit: ingredient.unit ?? '',
  }));

/** A recipe's shopping for `servings` (ScheduleMealModal.jsx recipeIngredientsFor). */
export const shoppingFor = (recipe, servings) =>
  scaleForShopping(recipeIngredients(recipe), servingsFactor(recipe, servings));

/** A meal as the chatbot sees it. */
export const mealView = (id, m) => ({
  id,
  date: m.date,
  mealType: m.mealType,
  recipeId: m.recipeId || null,
  recipeName: m.recipeName,
  servings: m.servings,
  status: m.status || 'planned',
  notes: m.notes || '',
});

const entries = (db, uid) => db.collection('users').doc(uid).collection('mealPlanEntries');

async function recipeOf(db, id) {
  if (!id) return null;
  if (!ID.test(String(id))) return undefined;
  const snap = await db.collection('recipes').doc(String(id)).get();
  return snap.exists ? { id: snap.id ?? String(id), ...snap.data() } : undefined;
}

/** Plan a meal. With a recipeId the name and shopping come from the recipe. */
export async function addMeal({ db, uid, body, serverTimestamp }) {
  if (!isDay(body.date)) return fail(400, 'date must be YYYY-MM-DD.');
  const mealType = body.mealType ?? 'dinner';
  if (!MEAL_TYPES.includes(mealType)) return fail(400, `mealType must be one of ${MEAL_TYPES.join(', ')}.`);
  const servings = body.servings === undefined ? null : Number(body.servings);
  if (servings !== null && !(Number.isFinite(servings) && servings > 0 && servings <= 100)) return fail(400, 'servings must be more than 0.');
  if (!body.dryRun && !KEY.test(String(body.key ?? ''))) return fail(400, 'key must be 8 to 40 letters, digits, _ or -.');

  const recipe = await recipeOf(db, body.recipeId);
  if (recipe === undefined) return fail(404, 'No such recipe.');
  const recipeName = String(recipe?.name || body.recipeName || '').trim().slice(0, 200);
  if (!recipeName) return fail(400, 'Give the meal a recipeId or a recipeName.');
  const serves = servings ?? (Number(recipe?.servings) > 0 ? Number(recipe.servings) : 2);

  const meal = {
    date: body.date,
    mealType,
    recipeId: recipe?.id ?? null,
    recipeName,
    servings: serves,
    status: 'planned',
    source: 'manual',
    cookedAt: null,
    usesIngredients: recipe ? shoppingFor(recipe, serves) : [],
    batchGroup: null,
    notes: String(body.notes ?? '').trim().slice(0, 1000),
    planId: null,
  };
  if (body.dryRun) return { status: 200, body: { meal: mealView(null, meal), shopping: meal.usesIngredients.length } };

  const id = `hive_${body.key}`;
  const ref = entries(db, uid).doc(id);
  const seen = await ref.get();
  if (!seen.exists) await ref.set({ ...meal, createdAt: serverTimestamp() });
  return { status: 200, body: { meal: mealView(id, seen.exists ? seen.data() : meal), created: !seen.exists } };
}

/** Change a planned meal: move it, resize it, retype it, note it, mark it cooked or skipped. */
export async function changeMeal({ db, uid, id, body, serverTimestamp }) {
  if (!ID.test(String(id))) return fail(404, 'No such meal.');
  const ref = entries(db, uid).doc(id);
  const snap = await ref.get();
  if (!snap.exists) return fail(404, 'No such meal.');
  const before = snap.data();
  const patch = {};
  if (body.date !== undefined) {
    if (!isDay(body.date)) return fail(400, 'date must be YYYY-MM-DD.');
    patch.date = body.date;
  }
  if (body.mealType !== undefined) {
    if (!MEAL_TYPES.includes(body.mealType)) return fail(400, `mealType must be one of ${MEAL_TYPES.join(', ')}.`);
    patch.mealType = body.mealType;
  }
  if (body.notes !== undefined) patch.notes = String(body.notes).trim().slice(0, 1000);
  if (body.servings !== undefined) {
    const servings = Number(body.servings);
    if (!(Number.isFinite(servings) && servings > 0 && servings <= 100)) return fail(400, 'servings must be more than 0.');
    if (servings !== Number(before.servings)) {
      patch.servings = servings;
      const recipe = await recipeOf(db, before.recipeId);
      if (recipe) patch.usesIngredients = shoppingFor(recipe, servings);
      else if (Array.isArray(before.usesIngredients) && before.usesIngredients.length && Number(before.servings) > 0) {
        patch.usesIngredients = scaleForShopping(before.usesIngredients, servings / Number(before.servings));
      }
    }
  }
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) return fail(400, `status must be one of ${STATUSES.join(', ')}.`);
    patch.status = body.status;
    patch.cookedAt = body.status === 'cooked' ? serverTimestamp() : null;
  }
  if (!Object.keys(patch).length) return { status: 200, body: { meal: mealView(id, before), before: mealView(id, before), unchanged: true } };
  await ref.update(patch);
  return { status: 200, body: { meal: mealView(id, { ...before, ...patch }), before: mealView(id, before) } };
}

/** Take a meal off the plan. */
export async function removeMeal({ db, uid, id }) {
  if (!ID.test(String(id))) return fail(404, 'No such meal.');
  const ref = entries(db, uid).doc(id);
  const snap = await ref.get();
  if (!snap.exists) return { status: 200, body: { removed: null } };
  await ref.delete();
  return { status: 200, body: { removed: mealView(id, snap.data()) } };
}

/** Delete a typed shopping item (`item:<id>`), as the list's own remove does. */
export async function removeShopping({ db, uid, id }) {
  const m = /^item:([A-Za-z0-9_-]{1,80})$/.exec(String(id));
  if (!m) return fail(400, 'Only typed items (item:…) can be removed; a line from a meal goes when the meal does, or tick it off.');
  const ref = db.collection('users').doc(uid).collection('shoppingItems').doc(m[1]);
  const snap = await ref.get();
  if (!snap.exists) return { status: 200, body: { removed: null } };
  await ref.delete();
  return { status: 200, body: { removed: { id, name: snap.data().name } } };
}

/** Route one request under /api/board/meals or DELETE /api/board/shopping/{id}. */
export async function mealsRoute({ db, uid, method, rest, body, serverTimestamp }) {
  if (rest.kind === 'shopping') {
    if (method !== 'DELETE') return fail(404, 'Not found.');
    return removeShopping({ db, uid, id: rest.id });
  }
  if (!rest.id) return method === 'POST' ? addMeal({ db, uid, body, serverTimestamp }) : fail(404, 'Not found.');
  if (method === 'POST') return changeMeal({ db, uid, id: rest.id, body, serverTimestamp });
  if (method === 'DELETE') return removeMeal({ db, uid, id: rest.id });
  return fail(404, 'Not found.');
}
