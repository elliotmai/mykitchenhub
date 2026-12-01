// The board API's receipt route (netlify/lib/boardInventory.mjs), for Hive's chatbot.
import { addInventory, cleanLine, locationFrom } from '../../../netlify/lib/boardInventory.mjs';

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
const seed = () => ({
  [`${U}/storageLocations/f`]: { label: 'Inside Fridge', type: 'fridge', order: 0 },
  [`${U}/storageLocations/z`]: { label: 'Inside Freezer', type: 'freezer', order: 0 },
  [`${U}/storageLocations/p`]: { label: 'Kitchen Cabinets', type: 'pantry', order: 0 },
  [`${U}/storageLocations/s`]: { label: 'Spice Cabinet', type: 'pantry', order: 1 },
  [`${U}/inventory/milk`]: {
    name: 'Milk',
    normalized: 'milk',
    quantity: 1,
    unit: 'gallons',
    locationId: 'f',
    locationType: 'fridge',
    shelfLifeDays: 7,
    purchaseHistory: [],
    totalTimesPurchased: 1,
  },
  [`${U}/inventory/salt`]: {
    name: 'Kosher Salt',
    normalized: 'salt',
    quantity: 1,
    unit: 'boxes',
    locationId: 's',
    locationType: 'pantry',
    alwaysHave: true,
    alsoCovers: ['sea salt'],
  },
  [`${U}/shoppingItems/a`]: { name: 'milk', normalized: 'milk', status: 'pending' },
  [`${U}/shoppingItems/b`]: { name: 'bread', normalized: 'bread', status: 'pending' },
});
const receipt = [
  { name: 'milk', quantity: 1, unit: 'gallons', price: 3.48, receipt: 'GV WHL MLK GAL' },
  { name: 'sea salt', receipt: 'SEA SALT' },
  { name: 'frozen peas', quantity: 2, unit: 'bags', receipt: 'GV PEAS' },
];

test('a dry run says what each receipt line would do, and writes nothing', async () => {
  const db = fakeDb(seed());
  const before = new Map(db.docs);
  const out = await addInventory({
    db,
    uid: 'u',
    body: { items: receipt, dryRun: true },
    serverTimestamp: ts,
  });
  expect(out.status).toBe(200);
  expect(out.body.lines).toEqual([
    expect.objectContaining({
      action: 'top-up',
      itemId: 'milk',
      quantity: 1,
      unit: 'gallons',
      location: 'Inside Fridge',
      receipt: 'GV WHL MLK GAL',
    }),
    expect.objectContaining({
      action: 'staple',
      itemId: 'salt',
      itemName: 'Kosher Salt',
      location: 'Spice Cabinet',
    }),
    expect.objectContaining({
      action: 'new',
      quantity: 2,
      unit: 'bags',
      location: 'Inside Freezer',
    }),
  ]);
  expect(out.body.shopping).toEqual([{ id: 'item:a', name: 'milk' }]);
  expect(db.docs).toEqual(before);
});

test('confirming tops up, records the staple, adds the new item and ticks the list, once per key', async () => {
  const db = fakeDb(seed());
  const body = { items: receipt, key: 'abcdefgh12', store: 'Walmart' };
  const out = await addInventory({ db, uid: 'u', body, serverTimestamp: ts });
  expect(out.status).toBe(200);
  expect(out.body.written).toBe(3);
  const milk = db.docs.get(`${U}/inventory/milk`);
  expect(milk.quantity).toBe(2);
  expect(milk.batches).toHaveLength(2);
  expect(milk.totalTimesPurchased).toBe(2);
  expect(milk.purchaseHistory).toEqual([
    expect.objectContaining({ quantity: 1, price: 3.48, store: 'Walmart', key: 'abcdefgh12-0' }),
  ]);
  const salt = db.docs.get(`${U}/inventory/salt`);
  expect(salt.quantity).toBe(2);
  expect(salt.expiresAt).toBeNull();
  const peas = db.docs.get(`${U}/inventory/hive_abcdefgh12-2`);
  expect(peas).toMatchObject({
    name: 'Frozen peas',
    quantity: 2,
    unit: 'bags',
    locationId: 'z',
    locationType: 'freezer',
  });
  // Off the list, not parked in the Cart: the milk is in the fridge now.
  expect(db.docs.has(`${U}/shoppingItems/a`)).toBe(false);
  expect(db.docs.get(`${U}/shoppingItems/b`).status).toBe('pending');

  const again = await addInventory({ db, uid: 'u', body, serverTimestamp: ts });
  expect(again.body.written).toBe(0);
  expect(db.docs.get(`${U}/inventory/milk`).quantity).toBe(2);
});

test('itemId picks the item and location overrides where a new one goes', async () => {
  const db = fakeDb(seed());
  const out = await addInventory({
    db,
    uid: 'u',
    body: {
      dryRun: true,
      items: [
        { name: 'GV 2% reduced fat', itemId: 'milk' },
        { name: 'chicken thighs', quantity: 3, unit: 'lb', location: 'freezer' },
      ],
    },
    serverTimestamp: ts,
  });
  expect(out.body.lines[0]).toMatchObject({ action: 'top-up', itemName: 'Milk' });
  expect(out.body.lines[1]).toMatchObject({ action: 'new', location: 'Inside Freezer' });
});

test('units that do not convert are counted as they are, with a note', async () => {
  const db = fakeDb(seed());
  const out = await addInventory({
    db,
    uid: 'u',
    body: { dryRun: true, items: [{ name: 'milk', itemId: 'milk', quantity: 2, unit: 'cartons' }] },
    serverTimestamp: ts,
  });
  expect(out.body.lines[0].note).toMatch(/counted as 2 gallons/);
});

test('refuses bad input and unknown items', async () => {
  const db = fakeDb(seed());
  const run = (body) => addInventory({ db, uid: 'u', body, serverTimestamp: ts });
  expect((await run({ items: [] })).status).toBe(400);
  expect((await run({ items: [{ name: 'eggs' }] })).status).toBe(400); // no key
  expect(
    (await run({ items: [{ name: 'eggs', itemId: 'nope' }], key: 'abcdefgh12' })).body.error
  ).toMatch(/no inventory item/);
  expect(cleanLine({ name: 'x', quantity: -1 })).toMatch(/quantity/);
  expect(cleanLine({ name: '' })).toMatch(/name/);
});

test('a location by label or type', () => {
  const locs = [
    { id: 'a', label: 'Silver Freezer', type: 'freezer', order: 1 },
    { id: 'b', label: 'Inside Freezer', type: 'freezer', order: 0 },
  ];
  expect(locationFrom(locs, 'silver freezer').id).toBe('a');
  expect(locationFrom(locs, 'freezer').id).toBe('b');
  expect(locationFrom(locs, 'garage')).toBeNull();
});

test('a receipt line ticks typed items for the same food, not only the same name', async () => {
  const db = fakeDb({
    ...seed(),
    [`${U}/shoppingItems/c`]: { name: 'Onions', normalized: 'onions', status: 'pending' },
    [`${U}/shoppingItems/d`]: {
      name: 'green onions',
      normalized: 'green onions',
      status: 'pending',
    },
  });
  const out = await addInventory({
    db,
    uid: 'u',
    body: { items: [{ name: 'Yellow onions', quantity: 3, unit: 'lb' }], key: 'onions1234' },
    serverTimestamp: ts,
  });
  expect(out.status).toBe(200);
  expect(out.body.shopping).toEqual([{ id: 'item:c', name: 'Onions' }]);
  expect(db.docs.has(`${U}/shoppingItems/c`)).toBe(false);
  expect(db.docs.get(`${U}/shoppingItems/d`).status).toBe('pending');
});
