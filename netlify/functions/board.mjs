/*
 * The board API Hive's fridge board reads (Fridge-Board netlify/functions/board.mjs):
 *   GET  /api/board                 today's meals, recipes, use-soon and shopping
 *   POST /api/board/shopping        { name } → add a typed item
 *   POST /api/board/shopping/{id}   { bought } → tick it off, or back
 *   GET  /api/board/timers          the household's cooking timers
 *   POST /api/board/timers          { label, minutes, key? } → start one
 *   POST /api/board/timers/{id}     { stop: true } → stop (or silence) one
 *   POST /api/board/recipe-page     { url } → a page's recipe, or a reel's caption
 *   POST /api/board/recipes         { markdown, key?, imageUrl?, dryRun? } → add one
 *                                   (both: ../lib/boardRecipes.mjs, for Hive's chatbot)
 *   POST   /api/board/meals         { date, mealType?, recipeId?, recipeName?, servings?, key } → plan one
 *   POST   /api/board/meals/{id}    { date?, mealType?, servings?, notes?, status? } → change one
 *   DELETE /api/board/meals/{id}    → take it off the plan
 *   DELETE /api/board/shopping/{id} → delete a typed item
 *                                   (all: ../lib/boardMeals.mjs, for Hive's chatbot)
 *   POST   /api/board/inventory    { items, store?, key, dryRun?, shoppingIds? } → put a shop away
 *                                   (../lib/boardInventory.mjs, receipts through Hive's chatbot)
 *   POST   /api/board/inventory/remove { items: [{ itemId, remove?, take?, setTo? }], reason?, key, dryRun? }
 *                                   → take food out (../lib/boardInventoryRemove.mjs)
 * Routes and answers are functions/src/board/board.js (timers: below); who is
 * calling is ../lib/kitchenAuth.mjs. Server to server: no CORS on purpose.
 */
import boardModule from '../../functions/src/board/board.js';
import { authenticateBoard } from '../lib/kitchenAuth.mjs';
import { service } from '../lib/kitchen.mjs';
import { fromRow, newTimerRow } from '../../src/timers/timerLogic.js';
import { addRecipe, sameRecipe } from '../lib/boardRecipes.mjs';
import { mealsRoute } from '../lib/boardMeals.mjs';
import { addInventory } from '../lib/boardInventory.mjs';
import { removeInventory } from '../lib/boardInventoryRemove.mjs';
import fieldValueModule from '../../functions/src/utils/fieldValue.js';
import { recipeFromUrl } from './recipe-web.mjs';

const { handleBoardRequest } = boardModule;
const { FieldValue } = fieldValueModule;

const reply = (status, body) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

/** The timers routes, for the caller's own household only. */
async function timers(req, rest) {
  let who;
  try {
    who = await authenticateBoard(req.headers.get('authorization') || '');
  } catch {
    return reply(401, { error: 'Unauthorized' });
  }
  const table = () => service().schema('kitchen').from('timers');
  const hid = who.db.householdId;
  const list = async () => {
    const { data, error } = await table()
      .select('id, key, label, duration_s, ends_at')
      .eq('household_id', hid)
      .order('ends_at');
    if (error) throw new Error(error.message);
    return (data || []).map(fromRow);
  };

  if (req.method === 'GET' && !rest) return reply(200, { timers: await list() });
  if (req.method !== 'POST') return reply(404, { error: 'Not found.' });
  const body = await req.json().catch(() => ({}));

  if (!rest) {
    const row = newTimerRow({
      label: body.label,
      minutes: body.minutes,
      seconds: body.seconds,
      key: body.key,
    });
    if (!row) return reply(400, { error: 'minutes must be between a second and a day.' });
    const { data, error } = await table()
      .insert({ ...row, household_id: hid, created_by: who.uid })
      .select('id, key, label, duration_s, ends_at')
      .single();
    if (error) throw new Error(error.message);
    return reply(200, { timer: fromRow(data) });
  }
  if (body.stop !== true) return reply(400, { error: 'stop must be true.' });
  const { error } = await table()
    .delete()
    .eq('household_id', hid)
    .eq('id', decodeURIComponent(rest));
  if (error) return reply(404, { error: 'No such timer.' });
  return reply(200, { ok: true });
}

/** The recipe routes, for the caller's own household only. */
async function recipes(req, route) {
  if (req.method !== 'POST') return reply(404, { error: 'Not found.' });
  let who;
  try {
    who = await authenticateBoard(req.headers.get('authorization') || '');
  } catch {
    return reply(401, { error: 'Unauthorized' });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return reply(400, { error: 'Body must be a JSON object.' });

  if (route === 'recipe-page') {
    try {
      return reply(200, await recipeFromUrl({ data: { url: body.url } }));
    } catch (err) {
      return reply(422, { error: err.message || 'That page could not be read.' });
    }
  }

  const hid = who.db.householdId;
  const docs = () => service().schema('kitchen').from('docs');
  const store = {
    async findByName(name) {
      const { data, error } = await docs()
        .select('path, data->>name')
        .eq('household_id', hid)
        .like('path', 'recipes/%')
        .ilike('data->>name', `%${String(name).replace(/[%_\\]/g, ' ').trim().slice(0, 60)}%`)
        .limit(20);
      if (error) throw new Error(error.message);
      const hit = (data || []).find((r) => sameRecipe(r.name, name));
      return hit ? { id: hit.path.slice('recipes/'.length), name: hit.name } : null;
    },
    async insert(id, data) {
      const { data: rows, error } = await docs()
        .upsert({ household_id: hid, path: `recipes/${id}`, data }, { onConflict: 'household_id,path', ignoreDuplicates: true })
        .select('path');
      if (error) throw new Error(error.message);
      return (rows || []).length > 0;
    },
  };
  const out = await addRecipe({
    body,
    uid: who.uid,
    store,
    newId: () => crypto.randomUUID().replace(/-/g, '').slice(0, 20),
  });
  return reply(out.status, out.body);
}

/** The meal plan routes, and deleting a typed shopping item, for the caller's own household. */
async function meals(req, rest) {
  let who;
  try {
    who = await authenticateBoard(req.headers.get('authorization') || '');
  } catch {
    return reply(401, { error: 'Unauthorized' });
  }
  const body = req.method === 'POST' ? await req.json().catch(() => null) : {};
  if (!body || typeof body !== 'object') return reply(400, { error: 'Body must be a JSON object.' });
  const out = await mealsRoute({
    db: who.db,
    uid: who.uid,
    method: req.method,
    rest,
    body,
    serverTimestamp: FieldValue.serverTimestamp,
  });
  return reply(out.status, out.body);
}

/** Putting a shop away (a receipt), for the caller's own household. */
async function inventory(req, removing = false) {
  if (req.method !== 'POST') return reply(404, { error: 'Not found.' });
  let who;
  try {
    who = await authenticateBoard(req.headers.get('authorization') || '');
  } catch {
    return reply(401, { error: 'Unauthorized' });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return reply(400, { error: 'Body must be a JSON object.' });
  const out = await (removing ? removeInventory : addInventory)({
    db: who.db,
    uid: who.uid,
    body,
    serverTimestamp: FieldValue.serverTimestamp,
  });
  return reply(out.status, out.body);
}

export default async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/board/, '') || '/';
  if (/^\/inventory(\/remove)?\/?$/.test(path)) {
    try {
      return await inventory(req, /remove/.test(path));
    } catch (err) {
      console.error('board inventory failed:', err.message);
      return reply(500, { error: 'Internal error.' });
    }
  }
  const mealRoute = path.match(/^\/meals(?:\/([^/]+))?\/?$/);
  const shoppingDelete = req.method === 'DELETE' && path.match(/^\/shopping\/([^/]+)\/?$/);
  if (mealRoute || shoppingDelete) {
    let id;
    try {
      id = decodeURIComponent((mealRoute || shoppingDelete)[1] || '');
    } catch {
      return reply(404, { error: 'Not found.' });
    }
    try {
      return await meals(req, mealRoute ? { kind: 'meals', id } : { kind: 'shopping', id });
    } catch (err) {
      console.error('board meals failed:', err.message);
      return reply(500, { error: 'Internal error.' });
    }
  }
  const recipeRoute = path.match(/^\/(recipe-page|recipes)\/?$/);
  if (recipeRoute) {
    try {
      return await recipes(req, recipeRoute[1]);
    } catch (err) {
      console.error('board recipes failed:', err.message);
      return reply(500, { error: 'Internal error.' });
    }
  }
  const timerRoute = path.match(/^\/timers(?:\/([^/]+))?\/?$/);
  if (timerRoute) {
    try {
      return await timers(req, timerRoute[1]);
    } catch (err) {
      console.error('board timers failed:', err.message);
      return reply(500, { error: 'Internal error.' });
    }
  }

  const text = req.method === 'GET' ? '' : await req.text();
  const result = await handleBoardRequest({
    db: null,
    method: req.method,
    path,
    headers: { authorization: req.headers.get('authorization') || '' },
    body: undefined,
    rawBody: Buffer.from(text),
    authenticate: authenticateBoard,
  });
  return reply(result.status, result.body);
};

export const config = { path: ['/api/board', '/api/board/*'] };
