// The core loop the app exists for: see what's in the kitchen, add to it,
// and know what's about to go off. Exercised against real Firestore rules.

const { test, expect, addInventoryItem } = require('./fixtures');
const {
  inventoryHasItem,
  inventoryItem,
  seedInventoryItem,
  shoppingItem,
  deleteShoppingItem,
} = require('./kitchen-db');

/** A named food's row. */
const rowFor = (page, name) => page.locator('.food-row').filter({ hasText: name });

/** Opens a food, which shows its container and what can happen to it. */
const openFood = async (page, name) => {
  const row = rowFor(page, name);
  await row.locator('.food-row__head').click();
  await expect(row.getByRole('group', { name: `What happened to the ${name}?` })).toBeVisible();
  return row;
};

/** Fills and submits the "Add food" form, already on the food page. */
const addItem = (page, name, quantity = '1') =>
  addInventoryItem(page, { name, quantity, navigate: false });

/**
 * Asserts whether an item reached Firestore, read straight from the emulator.
 *
 * The UI renders its own writes optimistically, so an item on screen does not
 * prove the write was accepted — one that violates a security rule looks
 * identical until it's read back from outside the browser.
 */
const expectStoredInFirestore = async (itemName, shouldExist) => {
  await expect
    .poll(() => inventoryHasItem(itemName), {
      message: `waiting for "${itemName}" to ${shouldExist ? 'appear in' : 'disappear from'} Firestore`,
      timeout: 10_000,
    })
    .toBe(shouldExist);
};

test.describe('inventory', () => {
  test.beforeEach(async ({ authedPage }) => {
    await authedPage.goto('/inventory', { waitUntil: 'domcontentloaded' });
    await expect(authedPage.getByRole('heading', { name: 'Food at home' })).toBeVisible();
  });

  test('lists the seeded food on its shelves', async ({ authedPage: page }) => {
    await expect(rowFor(page, 'Old Yogurt')).toBeVisible();
    await expect(rowFor(page, 'Fresh Salmon')).toBeVisible();
    await expect(rowFor(page, 'Basmati Rice')).toBeVisible();
  });

  test('says in words how soon food goes off, and keeps quiet about the rest', async ({
    authedPage: page,
  }) => {
    await expect(rowFor(page, 'Old Yogurt').locator('.is-soon')).toHaveText(/past|ago|yesterday/i);
    await expect(rowFor(page, 'Fresh Salmon').locator('.is-soon')).toHaveText(/today|tomorrow/i);
    await expect(rowFor(page, 'Basmati Rice').locator('.is-soon')).toHaveCount(0);
  });

  test('finds food by name', async ({ authedPage: page }) => {
    await page.getByLabel('Find food').fill('salmon');

    await expect(rowFor(page, 'Fresh Salmon')).toBeVisible();
    await expect(page.getByText('Basmati Rice')).not.toBeVisible();
  });

  test('adds an item that reaches Firestore in the documented shape', async ({
    authedPage: page,
  }) => {
    // Unique per run: specs share one seeded account and run in parallel.
    const itemName = `Test Butter ${Date.now()}`;

    await addItem(page, itemName, '2');

    await expect(rowFor(page, itemName)).toBeVisible();
    // A write that passes client validation but violates a security rule still
    // renders locally, so confirm it actually reached the database.
    await expectStoredInFirestore(itemName, true);

    // The fields the security rules require on create. `source` in particular
    // was previously written as `addedBy`, which the rules reject.
    const stored = await inventoryItem(itemName);
    expect(stored).toMatchObject({
      name: itemName,
      normalized: itemName.toLowerCase(),
      quantity: 2,
      locationType: expect.stringMatching(/^(fridge|freezer|pantry)$/),
      source: 'manual',
    });
    expect(stored.locationId).toBeTruthy();
    expect(stored.addedAt).toBeTruthy();
  });

  test('uses, refills and replaces food, and each one is stored', async ({ authedPage: page }) => {
    const itemName = `E2E Eggs ${Date.now()}`;
    await seedInventoryItem({
      name: itemName,
      quantity: 6,
      unit: 'each',
      expiresAt: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
    });
    const stored = async () => (await inventoryItem(itemName))?.quantity;

    const row = await openFood(page, itemName);
    const acts = row.getByRole('group', { name: /What happened to/ });

    await acts.getByRole('button', { name: /^Use / }).click();
    await expect.poll(stored, { timeout: 10_000 }).toBeLessThan(6);
    const afterUse = await stored();
    // The row says the same as the database, without a reload.
    await expect(row.locator('.food-row__amount')).toHaveText(`${afterUse} left`);

    await acts.getByRole('button', { name: 'Refill' }).click();
    await expect.poll(stored, { timeout: 10_000 }).toBeGreaterThan(afterUse);

    // And back to the start: every one of these can be taken back.
    await row.getByRole('button', { name: 'Type the amount' }).click();
    await row.getByLabel('How much is left?').fill('2');
    await row.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(stored, { timeout: 10_000 }).toBe(2);

    await acts.getByRole('button', { name: 'Replace' }).click();
    await expect.poll(stored, { timeout: 10_000 }).toBeGreaterThan(2);
  });

  test('tosses food, and Undo puts it back', async ({ authedPage: page }) => {
    const itemName = `Doomed Item ${Date.now()}`;

    await addItem(page, itemName);
    await expect(rowFor(page, itemName)).toHaveCount(1);

    const row = await openFood(page, itemName);
    await row.getByRole('button', { name: 'Toss' }).click();

    await expect(rowFor(page, itemName)).toHaveCount(0);
    await expectStoredInFirestore(itemName, false);

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(rowFor(page, itemName)).toHaveCount(1);
    await expectStoredInFirestore(itemName, true);
  });

  test('puts food that ran out on the shopping list', async ({ authedPage: page }) => {
    const itemName = `E2E Last Butter ${Date.now()}`;
    await seedInventoryItem({
      name: itemName,
      quantity: 1,
      unit: 'each',
      expiresAt: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
    });

    const row = await openFood(page, itemName);
    await row.getByRole('button', { name: 'Type the amount' }).click();
    await row.getByLabel('How much is left?').fill('0');
    await row.getByRole('button', { name: 'Save', exact: true }).click();
    await row.getByRole('button', { name: 'Put it on the list' }).click();

    await expect
      .poll(async () => Boolean(await shoppingItem(itemName)), { timeout: 10_000 })
      .toBe(true);

    // The fridge board's spec counts this account's whole list.
    await deleteShoppingItem((await shoppingItem(itemName)).id);
  });
});
