// The board API's remove route (netlify/lib/boardInventoryRemove.mjs), for Hive's chatbot.
import {
  removeInventory,
  cleanRemoval,
  planRemoval,
} from '../../../netlify/lib/boardInventoryRemove.mjs';

/** An in-memory stand-in for the household db (src/backend/serverDb.js). */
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
    async get() {
      const rows = [...docs.entries()].filter(
        ([p]) => p.startsWith(`${base}/`) && !p.slice(base.length + 1).includes('/')
      );
      return { docs: rows.map(([p, d]) => ({ id: p.split('/').pop(), data: () => ({ ...d }) })) };
    },
  });
  return { docs, collection: (c) => coll(c) };
}
const ts = () => 'TS';
const U = 'users/u';
const day = (n) => new Date(Date.UTC(2026, 11, n));
const seed = () => ({
  [`${U}/inventory/squash`]: { name: 'Squash', quantity: 3, unit: 'pieces' },
  [`${U}/inventory/milk`]: {
    name: 'Milk',
    quantity: 3,
    unit: 'gallons',
    batches: [
      { quantity: 1, addedAt: day(1), expiresAt: day(8) },
      { quantity: 2, addedAt: day(5), expiresAt: day(12) },
    ],
  },
  [`${U}/inventory/salt`]: { name: 'Salt', quantity: 2, unit: 'boxes', alwaysHave: true },
});
const run = (db, body) => removeInventory({ db, uid: 'u', body, serverTimestamp: ts });

test('cleanRemoval wants exactly one of remove, take or setTo', () => {
  expect(cleanRemoval({ itemId: 'a' })).toMatch(/exactly one/);
  expect(cleanRemoval({ itemId: 'a', remove: true, take: 1 })).toMatch(/exactly one/);
  expect(cleanRemoval({ itemId: 'a', take: 0 })).toMatch(/more than 0/);
  expect(cleanRemoval({ itemId: 'a', setTo: -1 })).toMatch(/0 or more/);
  expect(cleanRemoval({ itemId: 'a', setTo: 0 })).toEqual({ itemId: 'a', mode: 'set', amount: 0 });
});

test('planRemoval deletes at zero except for a staple', () => {
  const item = { quantity: 2 };
  expect(planRemoval({ mode: 'take', amount: 5 }, item).action).toBe('delete');
  expect(planRemoval({ mode: 'take', amount: 5 }, { ...item, alwaysHave: true })).toMatchObject({
    action: 'reduce',
    after: 0,
    kept: true,
  });
  expect(planRemoval({ mode: 'set', amount: 2 }, item).action).toBe('none');
});

test('a dry run says what would happen and writes nothing', async () => {
  const db = fakeDb(seed());
  const before = new Map(db.docs);
  const out = await run(db, {
    items: [
      { itemId: 'squash', remove: true },
      { itemId: 'ghost', take: 1 },
    ],
    dryRun: true,
  });
  expect(out.status).toBe(200);
  expect(out.body.lines[0]).toMatchObject({ name: 'Squash', action: 'delete' });
  expect(out.body.lines[1]).toMatchObject({ missing: true, action: 'none' });
  expect(db.docs).toEqual(before);
});

test('remove deletes the item; a retry with the same key is harmless', async () => {
  const db = fakeDb(seed());
  const body = {
    items: [{ itemId: 'squash', remove: true }],
    key: 'abcd1234',
    reason: 'composted',
  };
  expect((await run(db, body)).body.changed).toBe(1);
  expect(db.docs.has(`${U}/inventory/squash`)).toBe(false);
  expect((await run(db, body)).body.changed).toBe(0);
});

test('lowering the amount comes off the soonest-expiring batch first and logs the reason', async () => {
  const db = fakeDb(seed());
  const body = { items: [{ itemId: 'milk', take: 1.5 }], key: 'abcd1234', reason: 'spoiled' };
  await run(db, body);
  const milk = db.docs.get(`${U}/inventory/milk`);
  expect(milk.quantity).toBe(1.5);
  expect(milk.batches.map((b) => b.quantity)).toEqual([1.5]);
  expect(milk.removals[0]).toMatchObject({ from: 3, to: 1.5, reason: 'spoiled' });
  // Same key again: setTo is what we want, and a repeat take must not double up.
  await run(db, body);
  expect(db.docs.get(`${U}/inventory/milk`).quantity).toBe(1.5);
});

test('a staple at zero stays; a plain item at zero goes', async () => {
  const db = fakeDb(seed());
  await run(db, {
    items: [
      { itemId: 'salt', setTo: 0 },
      { itemId: 'squash', setTo: 0 },
    ],
    key: 'abcd1234',
  });
  expect(db.docs.get(`${U}/inventory/salt`).quantity).toBe(0);
  expect(db.docs.has(`${U}/inventory/squash`)).toBe(false);
});

test('needs a key to write, and one choice per item', async () => {
  const db = fakeDb(seed());
  expect((await run(db, { items: [{ itemId: 'milk', take: 1 }] })).status).toBe(400);
  expect(
    (
      await run(db, {
        items: [
          { itemId: 'milk', take: 1 },
          { itemId: 'milk', take: 1 },
        ],
        key: 'abcd1234',
      })
    ).status
  ).toBe(400);
});
