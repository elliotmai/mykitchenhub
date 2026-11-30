// The board API's meal plan routes (netlify/lib/boardMeals.mjs), for Hive's chatbot.
import {
  addMeal,
  changeMeal,
  mealsRoute,
  removeMeal,
  removeShopping,
} from '../../../netlify/lib/boardMeals.mjs';

/** A tiny in-memory stand-in for the household db (src/backend/serverDb.js). */
function fakeDb(seed = {}) {
  const docs = new Map(Object.entries(seed));
  const ref = (path) => ({
    id: path.split('/').pop(),
    async get() {
      const d = docs.get(path);
      return { exists: d !== undefined, id: path.split('/').pop(), data: () => d && { ...d } };
    },
    async set(v) {
      docs.set(path, { ...v });
    },
    async update(v) {
      docs.set(path, { ...docs.get(path), ...v });
    },
    async delete() {
      docs.delete(path);
    },
  });
  const coll = (base) => ({
    doc: (id) => ({ ...ref(`${base}/${id}`), collection: (c) => coll(`${base}/${id}/${c}`) }),
  });
  return { docs, collection: (c) => coll(c) };
}
const ts = () => 'TS';
const chili = {
  name: 'Beef Chili',
  servings: 4,
  ingredients: [{ name: 'ground beef', quantity: 1, unit: 'lb' }],
};

test('plans a meal from a recipe, with the shopping it needs, once per key', async () => {
  const db = fakeDb({ 'recipes/r1': chili });
  const out = await addMeal({
    db,
    uid: 'u',
    body: { date: '2026-12-02', recipeId: 'r1', servings: 8, key: 'abcdefgh12' },
    serverTimestamp: ts,
  });
  expect(out.status).toBe(200);
  expect(out.body.meal).toMatchObject({
    id: 'hive_abcdefgh12',
    recipeName: 'Beef Chili',
    servings: 8,
    mealType: 'dinner',
    status: 'planned',
  });
  const saved = db.docs.get('users/u/mealPlanEntries/hive_abcdefgh12');
  expect(saved.usesIngredients).toEqual([
    expect.objectContaining({ normalized: 'ground beef', quantity: 2, unit: 'lb' }),
  ]);
  expect(saved.createdAt).toBe('TS');
  const again = await addMeal({
    db,
    uid: 'u',
    body: { date: '2026-12-09', recipeId: 'r1', key: 'abcdefgh12' },
    serverTimestamp: ts,
  });
  expect(again.body.created).toBe(false);
  expect(db.docs.get('users/u/mealPlanEntries/hive_abcdefgh12').date).toBe('2026-12-02');
});

test('a dry run saves nothing; bad input is refused', async () => {
  const db = fakeDb({ 'recipes/r1': chili });
  const dry = await addMeal({
    db,
    uid: 'u',
    body: { date: '2026-12-02', recipeName: 'Tacos', dryRun: true },
    serverTimestamp: ts,
  });
  expect(dry.body.meal).toMatchObject({ recipeName: 'Tacos', servings: 2, recipeId: null });
  expect(db.docs.size).toBe(1);
  expect(
    (await addMeal({ db, uid: 'u', body: { date: '2 Dec', recipeName: 'x', key: 'abcdefgh12' } }))
      .status
  ).toBe(400);
  expect(
    (
      await addMeal({
        db,
        uid: 'u',
        body: { date: '2026-12-02', recipeId: 'nope', key: 'abcdefgh12' },
      })
    ).status
  ).toBe(404);
  expect(
    (await addMeal({ db, uid: 'u', body: { date: '2026-12-02', recipeName: 'x' } })).status
  ).toBe(400);
});

test('moves, resizes and marks a meal, saying what it was', async () => {
  const db = fakeDb({
    'recipes/r1': chili,
    'users/u/mealPlanEntries/m1': {
      date: '2026-12-02',
      mealType: 'dinner',
      recipeId: 'r1',
      recipeName: 'Beef Chili',
      servings: 4,
      status: 'planned',
    },
  });
  const out = await changeMeal({
    db,
    uid: 'u',
    id: 'm1',
    body: { date: '2026-12-03', servings: 2 },
    serverTimestamp: ts,
  });
  expect(out.body.before.date).toBe('2026-12-02');
  expect(out.body.meal).toMatchObject({ date: '2026-12-03', servings: 2 });
  expect(db.docs.get('users/u/mealPlanEntries/m1').usesIngredients[0].quantity).toBe(0.5);
  await changeMeal({ db, uid: 'u', id: 'm1', body: { status: 'cooked' }, serverTimestamp: ts });
  expect(db.docs.get('users/u/mealPlanEntries/m1').cookedAt).toBe('TS');
  expect((await changeMeal({ db, uid: 'u', id: 'm9', body: {} })).status).toBe(404);
});

test('removes a meal or a typed item, and says so once', async () => {
  const db = fakeDb({
    'users/u/mealPlanEntries/m1': { date: '2026-12-02', recipeName: 'Soup' },
    'users/u/shoppingItems/s1': { name: 'Milk' },
  });
  expect((await removeMeal({ db, uid: 'u', id: 'm1' })).body.removed.recipeName).toBe('Soup');
  expect((await removeMeal({ db, uid: 'u', id: 'm1' })).body.removed).toBe(null);
  expect((await removeShopping({ db, uid: 'u', id: 'item:s1' })).body.removed.name).toBe('Milk');
  expect((await removeShopping({ db, uid: 'u', id: 'meal:milk' })).status).toBe(400);
  expect(
    (await mealsRoute({ db, uid: 'u', method: 'GET', rest: { kind: 'meals', id: '' }, body: {} }))
      .status
  ).toBe(404);
});
