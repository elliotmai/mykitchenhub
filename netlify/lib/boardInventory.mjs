/*
 * Putting a shop away through the board API, for Hive's chatbot (Fridge-Board
 * netlify/lib/actions/kitchen.mjs, kitchen_add_inventory): someone photographs
 * a grocery receipt in a Claude chat, Claude reads the lines, and this adds
 * them to the kitchen.
 *
 *   POST /api/board/inventory
 *     { items: [{ name, quantity?, unit?, price?, itemId?, location?, receipt? }],
 *       store?, dryRun?, key?, shoppingIds? }
 *     → { lines: [...], shopping: [{ id, name }] }  (dryRun: what it would do)
 *
 * Each line is written the way the shopping list's cart writes it
 * (src/components/MealPlan/usePutAway.js with src/utils/putAway.js):
 *
 *   - Food the kitchen already keeps (same ingredient, a unit that converts,
 *     not a staple) is topped up where it lives, as its own batch with its
 *     own expiry, like useInventory.restockItem.
 *   - A staple ("always have") that matches by name or by what it also covers
 *     gets the purchase too, without an expiry date.
 *   - Anything else is a new item in the default storage of the kind it keeps
 *     best in, like useInventory.addItem.
 *
 * `itemId` (from the chatbot's pantry listing) picks the item to top up when
 * the name alone wouldn't find it; `location` (a storage location's label or
 * a type: fridge, freezer, pantry) overrides where a new item goes.
 *
 * Typed shopping items for the same food (src/utils/shoppingMatch.js) come
 * off the list, as "Add to kitchen" takes them off in the app; ticking them
 * as bought would park food that is already put away in the Cart. Lines the week's meals put on the list need nothing: the list is
 * worked out on every read, so with the food in the kitchen it counts as had.
 *
 * `key` makes a retry safe: new items get ids from it and a top-up records
 * it in the purchase, so the same key never adds the same line twice.
 */
import { batchSummary, addBatch, itemBatches } from '../../src/utils/stockBatches.js';
import { defaultLocationFor, locationName, putAwayDefaults } from '../../src/utils/putAway.js';
import { canonicalUnit, convertQuantity, ingredientKey } from '../../src/utils/ingredientMeasure.js';
import { SHELF_LIFE_SOURCES, calcExpiresAt, resolveShelfLifeDays } from '../../src/utils/shelfLife.js';
import { typedItemsCoveredBy } from '../../src/utils/shoppingMatch.js';

const KEY = /^[A-Za-z0-9_-]{8,40}$/;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const TYPES = ['fridge', 'freezer', 'pantry'];
const MAX_LINES = 80;

const fail = (status, error) => ({ status, body: { error } });
const round = (n) => Math.round(Number(n) * 100) / 100;
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const capitalizeFirst = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const user = (db, uid) => db.collection('users').doc(uid);
const docsOf = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

/** One receipt line as sent, cleaned; or an error string. */
export function cleanLine(raw) {
  if (!raw || typeof raw !== 'object') return 'Each item must be an object.';
  const name = text(raw.name, 120);
  if (!name) return 'Each item needs a name.';
  const quantity = raw.quantity === undefined || raw.quantity === null ? 1 : Number(raw.quantity);
  if (!(Number.isFinite(quantity) && quantity > 0 && quantity <= 1000)) {
    return `${name}: quantity must be more than 0.`;
  }
  const price = raw.price === undefined || raw.price === null || raw.price === '' ? null : Number(raw.price);
  if (price !== null && !(Number.isFinite(price) && price >= 0 && price < 10000)) return `${name}: price must be a number.`;
  const itemId = raw.itemId ? String(raw.itemId) : null;
  if (itemId && !ID.test(itemId)) return `${name}: itemId is not an inventory id.`;
  return {
    name,
    quantity: round(quantity),
    unit: text(raw.unit, 20),
    price,
    itemId,
    location: text(raw.location, 60),
    receipt: text(raw.receipt, 120),
  };
}

/** Does `item` (a staple) stand for `key`, by its own name or what it also covers? */
const stapleCovers = (item, key) =>
  item?.alwaysHave === true &&
  (ingredientKey(item.normalized || item.name) === key ||
    (Array.isArray(item.alsoCovers) ? item.alsoCovers : []).some((n) => ingredientKey(n) === key));

/** A storage location by its label (any case) or, failing that, by type. */
export function locationFrom(locations, wanted) {
  const w = String(wanted || '').trim().toLowerCase();
  if (!w) return null;
  const byLabel = locations.find((l) => locationName(l).toLowerCase() === w);
  if (byLabel) return byLabel;
  const type = TYPES.find((t) => w === t || w.includes(t));
  return type ? defaultLocationFor(locations, type) : null;
}

/**
 * `quantity unit` from a receipt, in the item's own unit. `note` says so when
 * the units don't convert and the number was taken as it is.
 */
function inItemUnit(line, item) {
  const from = line.unit;
  const to = item.unit || '';
  if (!from || !to || from.toLowerCase() === to.toLowerCase()) return { quantity: line.quantity, note: '' };
  if (canonicalUnit(from) && canonicalUnit(to)) {
    const converted = convertQuantity(line.quantity, from, to);
    if (converted !== null) return { quantity: round(converted), note: '' };
  }
  return { quantity: line.quantity, note: `the receipt says ${line.quantity} ${from}; counted as ${line.quantity} ${to}` };
}

/**
 * What one line would do: top up an item, add to a staple, or make a new item.
 *
 * @returns {{ action: 'top-up'|'staple'|'new', item?, quantity, unit, location, note } | { error }}
 */
export function planLine(line, { inventory = [], locations = [] } = {}) {
  const placeOf = (item) => locations.find((l) => l.id === item.locationId) || null;
  const placeName = (item) => locationName(placeOf(item)) || item.locationName || item.locationType || '';

  if (line.itemId) {
    const item = inventory.find((i) => i.id === line.itemId);
    if (!item) return { error: `${line.name}: no inventory item ${line.itemId}.` };
    const { quantity, note } = inItemUnit(line, item);
    return { action: item.alwaysHave === true ? 'staple' : 'top-up', item, quantity, unit: item.unit || '', location: placeName(item), note };
  }

  const override = line.location ? locationFrom(locations, line.location) : null;
  if (line.location && !override) return { error: `${line.name}: no storage location called "${line.location}".` };

  const base = putAwayDefaults({ name: line.name, quantity: line.quantity, unit: line.unit }, { inventory, locations });
  // Topped up only where it already lives, as the cart does.
  if (base.topUp && (!override || override.id === base.topUp.locationId)) {
    const { quantity, note } = inItemUnit(line, base.topUp);
    return { action: 'top-up', item: base.topUp, quantity, unit: base.topUp.unit || '', location: placeName(base.topUp), note };
  }

  const key = ingredientKey(line.name);
  const staple = key && !override ? inventory.find((i) => stapleCovers(i, key)) : null;
  if (staple) {
    const { quantity, note } = inItemUnit(line, staple);
    return { action: 'staple', item: staple, quantity, unit: staple.unit || '', location: placeName(staple), note };
  }

  const location = override || locations.find((l) => l.id === base.locationId) || null;
  if (!location) {
    return { error: `${line.name}: add a ${base.locationType} under Storage locations in KitchenHub first, so it has somewhere to go.` };
  }
  return { action: 'new', quantity: line.quantity, unit: line.unit, location: locationName(location), locationId: location.id, locationType: location.type, note: '' };
}

/**
 * Pending typed shopping items for the same food as any line: by the
 * receipt's name or the inventory item it joins, matched the way the shopping
 * list matches food (src/utils/shoppingMatch.js), so "yellow onions" ticks a
 * typed "onions".
 */
export function shoppingMatches(lines, plans, manualItems = []) {
  const names = [];
  lines.forEach((line, n) => {
    names.push(line.name);
    const item = plans[n]?.item;
    if (item) names.push(item.normalized || item.name);
  });
  return typedItemsCoveredBy(names, manualItems).map((s) => ({ id: `item:${s.id}`, name: s.name }));
}

/** The line as the chatbot shows it. */
const lineView = (line, plan) =>
  plan.error
    ? { name: line.name, receipt: line.receipt, error: plan.error }
    : {
        name: line.name,
        receipt: line.receipt,
        action: plan.action,
        itemId: plan.item?.id || null,
        itemName: plan.item?.name || null,
        quantity: plan.quantity,
        unit: plan.unit,
        location: plan.location,
        price: line.price,
        note: plan.note || '',
      };

/** Write one planned line. Returns false when the key says it was already written. */
async function writeLine({ db, uid, line, plan, key, store, serverTimestamp }) {
  const now = new Date();
  const purchase = {
    addedAt: now,
    quantity: plan.quantity,
    unit: plan.unit || '',
    price: line.price ?? null,
    store: store || '',
    key,
    source: 'receipt',
  };
  const items = user(db, uid).collection('inventory');

  if (plan.action === 'new') {
    const ref = items.doc(`hive_${key}`);
    if ((await ref.get()).exists) return false;
    const days = resolveShelfLifeDays(line.name, plan.locationType);
    const name = capitalizeFirst(line.name);
    await ref.set({
      name,
      normalized: name.toLowerCase(),
      quantity: plan.quantity,
      unit: plan.unit || '',
      locationId: plan.locationId,
      locationType: plan.locationType,
      addedAt: serverTimestamp(),
      expiresAt: calcExpiresAt(plan.locationType, days),
      shelfLifeDays: days,
      shelfLifeSource: SHELF_LIFE_SOURCES.DEFAULT,
      notes: '',
      alwaysHave: false,
      alsoCovers: [],
      source: 'manual',
      purchaseHistory: [purchase],
      totalTimesPurchased: 1,
    });
    return true;
  }

  // Read it fresh: two lines for the same food top up one after the other.
  const ref = items.doc(plan.item.id);
  const snap = await ref.get();
  if (!snap.exists) throw new Error(`${plan.item.name} is no longer in the kitchen`);
  const existing = { id: plan.item.id, ...snap.data() };
  const history = Array.isArray(existing.purchaseHistory) ? existing.purchaseHistory : [];
  if (history.some((p) => p && p.key === key)) return false;

  const staple = existing.alwaysHave === true;
  const days = Number(existing.shelfLifeDays) || resolveShelfLifeDays(existing.name, existing.locationType);
  const batches = addBatch(itemBatches(existing), {
    quantity: plan.quantity,
    addedAt: now,
    expiresAt: staple ? null : calcExpiresAt(existing.locationType, days),
  });
  const summary = batchSummary(batches);
  await ref.update({
    quantity: summary.quantity,
    expiresAt: staple ? null : summary.expiresAt,
    batches,
    purchaseHistory: [...history, purchase],
    totalTimesPurchased: (Number(existing.totalTimesPurchased) || 1) + 1,
    updatedAt: serverTimestamp(),
  });
  return true;
}

/** POST /api/board/inventory for the caller's own household (`db`). */
export async function addInventory({ db, uid, body, serverTimestamp }) {
  if (!Array.isArray(body.items) || !body.items.length) return fail(400, 'items must list at least one thing.');
  if (body.items.length > MAX_LINES) return fail(400, `At most ${MAX_LINES} items at a time.`);
  if (!body.dryRun && !KEY.test(String(body.key ?? ''))) return fail(400, 'key must be 8 to 40 letters, digits, _ or -.');
  const lines = [];
  for (const raw of body.items) {
    const line = cleanLine(raw);
    if (typeof line === 'string') return fail(400, line);
    lines.push(line);
  }
  const store = text(body.store, 80);

  const me = user(db, uid);
  const [inventorySnap, locationSnap, shoppingSnap] = await Promise.all([
    me.collection('inventory').get(),
    me.collection('storageLocations').get(),
    me.collection('shoppingItems').get(),
  ]);
  const inventory = docsOf(inventorySnap);
  const locations = docsOf(locationSnap);
  const manualItems = docsOf(shoppingSnap);

  const plans = lines.map((line) => planLine(line, { inventory, locations }));
  const views = lines.map((line, n) => lineView(line, plans[n]));
  const matched = shoppingMatches(lines, plans, manualItems);

  if (body.dryRun) return { status: 200, body: { lines: views, shopping: matched } };

  const bad = views.find((v) => v.error);
  if (bad) return fail(400, bad.error);

  let written = 0;
  for (const [n, line] of lines.entries()) {
    // One at a time, so two lines for the same food add up.
    // eslint-disable-next-line no-await-in-loop
    if (await writeLine({ db, uid, line, plan: plans[n], key: `${body.key}-${n}`, store, serverTimestamp })) written += 1;
  }

  // The draft's own list when it has one, so what was shown is what is ticked.
  const wanted = Array.isArray(body.shoppingIds) ? new Set(body.shoppingIds.map(String)) : null;
  const toTick = wanted
    ? manualItems.filter((s) => wanted.has(`item:${s.id}`) && s.status !== 'bought').map((s) => ({ id: `item:${s.id}`, name: s.name }))
    : matched;
  for (const s of toTick) {
    // eslint-disable-next-line no-await-in-loop
    // Off the list rather than ticked into the Cart, which holds what was
    // picked up but not yet put away: this food is in the kitchen now, as
    // the app's "Add to kitchen" treats a typed line (usePutAway).
    await me.collection('shoppingItems').doc(s.id.slice('item:'.length)).delete();
  }

  return { status: 200, body: { lines: views, shopping: toTick, written } };
}
