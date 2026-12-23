// Adding something to the shopping list that no recipe asked for.
//
// The rest of that list is derived: buildShoppingList() computes it from the
// week's meals minus the kitchen, and a tick on one of those lines is kept on
// the week's own document (boughtKeys), not as an item. These specs are mostly
// about the half that has documents behind it — every assertion is confirmed
// in the database, through real row-level security, not just on screen.

const { test, expect, fillUntilEnabled } = require('./fixtures');
const {
  shoppingItem,
  shoppingItems,
  seedMealPlanEntry,
  mealPlanWeeks,
  inventoryItem,
} = require('./kitchen-db');

/** `YYYY-MM-DD` in local time — the format meal plan entries use. */
const toDayKey = (date) => {
  const pad = (v) => String(v).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const TODAY = toDayKey(new Date());

/** Poll the database until the item exists, then hand it back. */
const storedItem = async (name) => {
  await expect
    .poll(async () => Boolean(await shoppingItem(name)), {
      message: `waiting for "${name}" to reach the database`,
      timeout: 10_000,
    })
    .toBe(true);
  return shoppingItem(name);
};

/** A named line on the list. */
const lineFor = (page, name) => page.locator('.shop-line').filter({ hasText: name });

const tickFor = (page, name) => page.getByRole('button', { name: `Got ${name}` });

/** Opens the sheet that changes a typed line. */
const changeLine = async (page, name) => {
  await lineFor(page, name).locator('.shop-line__more').click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByLabel('Name', { exact: true })).toBeVisible();
  return sheet;
};

/**
 * Type an item into the list and wait for it to land in the database. `typed`
 * is what goes in the box, amount and all; `name` is what it should be called.
 *
 * Returns only once the write has settled, which is also what makes a reload
 * safe afterwards: a navigation issued while a write is still in flight is
 * the case that hangs rather than fails (see TESTING.md).
 */
const addItem = async (page, { name, typed = name }) => {
  const field = page.getByLabel('Add something to the shopping list');
  const addButton = page.getByRole('button', { name: /^Add$/ });

  // The box is React-controlled: a value typed before the page has settled can
  // be lost, and then the button never enables.
  await fillUntilEnabled(field, addButton, typed);
  await addButton.click();

  // `.first()` because this helper is also used for the duplicate case, where
  // the same name is deliberately on both halves of the list.
  await expect(lineFor(page, name).first()).toBeVisible();
  return storedItem(name);
};

test.describe('manual shopping list items', () => {
  test.beforeEach(async ({ authedPage }) => {
    await authedPage.goto('/shopping-list', { waitUntil: 'domcontentloaded' });
    await expect(authedPage.getByRole('heading', { level: 1, name: 'Shopping' })).toBeVisible();
  });

  test('adds an item no recipe asked for, in the documented shape', async ({
    authedPage: page,
  }) => {
    // Unique per run: a worker's account is reused across the specs in it.
    const name = `E2E Batteries ${Date.now()}`;

    const stored = await addItem(page, { name });

    expect(stored).toMatchObject({
      name,
      normalized: name.toLowerCase(),
      // How many is optional: left blank, none is stored.
      quantity: null,
      unit: '',
      status: 'pending',
      source: 'manual',
      boughtAt: null,
    });
    expect(stored.createdAt).toBeTruthy();

    // The fields that belong to a derived row and not to this one. A `false`
    // here would claim a needed-versus-on-hand comparison was made, and for
    // batteries there is nothing to compare.
    expect(stored).not.toHaveProperty('haveInInventory');
    expect(stored).not.toHaveProperty('onHand');
    // Not week-bound: nothing ties it to the week it was typed in.
    expect(stored).not.toHaveProperty('weekId');
  });

  test('reads the amount out of what a cook typed', async ({ authedPage: page }) => {
    const name = `E2E Carrots ${Date.now()}`;

    const stored = await addItem(page, { name, typed: `2 lb ${name}` });

    expect(stored).toMatchObject({ quantity: 2, unit: 'lb' });
    await expect(lineFor(page, name)).toContainText('2 lb');
  });

  test('survives a reload — the derived half of the list cannot', async ({ authedPage: page }) => {
    const name = `E2E Kitchen Roll ${Date.now()}`;
    await addItem(page, { name });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: 'Shopping' })).toBeVisible();

    // Rendered from the database this time, not from the state the form left
    // behind — which is the entire point of the collection.
    await expect(page.getByText(name)).toBeVisible();
  });

  test('does not vanish when the week rolls over', async ({ authedPage: page }) => {
    // A derived row belongs to the week whose meals produced it. "Buy batteries"
    // does not, so moving the board must not take it off the list.
    const name = `E2E Bin Bags ${Date.now()}`;
    await addItem(page, { name });

    await page.getByRole('button', { name: 'Next week' }).click();
    await expect(page).toHaveURL(/week=/);
    await expect(page.getByText(name)).toBeVisible();

    await page.getByRole('button', { name: 'This week' }).click();
    await expect(page).not.toHaveURL(/week=/);
    await expect(page.getByText(name)).toBeVisible();
  });

  test('ticks an item off without deleting it, and puts it back', async ({ authedPage: page }) => {
    const name = `E2E Birthday Cake ${Date.now()}`;
    await addItem(page, { name });

    await tickFor(page, name).click();

    await expect
      .poll(async () => (await shoppingItem(name))?.status, { timeout: 10_000 })
      .toBe('bought');

    // Marked, not removed — a mis-tap in a shop has to be undoable.
    const bought = await shoppingItem(name);
    expect(bought).toBeTruthy();
    expect(bought.boughtAt).toBeTruthy();
    expect(bought.createdAt).toBeTruthy();
    await expect(page.getByText(/^\d+ in the cart$/)).toBeVisible();

    await page.getByRole('button', { name: `Put ${name} back on the list` }).click();

    await expect
      .poll(async () => (await shoppingItem(name))?.status, { timeout: 10_000 })
      .toBe('pending');
    expect((await shoppingItem(name)).boughtAt).toBeNull();
  });

  test('ticking off never restamps when the item was written down', async ({
    authedPage: page,
  }) => {
    // The emulator runs the real firestore.rules, which pin `createdAt` on
    // update. A tick that re-sent it would be refused here even though test
    // mode would wave it through in production today.
    const name = `E2E Foil ${Date.now()}`;
    const stored = await addItem(page, { name });
    const writtenDown = stored.createdAt;

    await tickFor(page, name).click();

    await expect
      .poll(async () => (await shoppingItem(name))?.status, { timeout: 10_000 })
      .toBe('bought');
    expect((await shoppingItem(name)).createdAt.toMillis()).toBe(writtenDown.toMillis());
  });

  test('clears what was typed and bought, leaving what is still to buy', async ({
    authedPage: page,
  }) => {
    const stamp = Date.now();
    const boughtName = `E2E Sponges ${stamp}`;
    const keptName = `E2E Washing Up Liquid ${stamp}`;

    await addItem(page, { name: keptName });
    await addItem(page, { name: boughtName });

    await tickFor(page, boughtName).click();
    await expect
      .poll(async () => (await shoppingItem(boughtName))?.status, { timeout: 10_000 })
      .toBe('bought');

    await page.getByRole('button', { name: 'Put it away' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Clear what you typed in without putting it away' })
      .click();

    await expect
      .poll(async () => Boolean(await shoppingItem(boughtName)), { timeout: 10_000 })
      .toBe(false);
    // The one still to buy is untouched — "clear" means the cart, not the list.
    expect(await shoppingItem(keptName)).toBeTruthy();
    await expect(page.getByText(keptName)).toBeVisible();
  });

  test('puts a bought item away in the kitchen, and takes it off the list', async ({
    authedPage: page,
  }) => {
    const name = `E2E Sponges ${Date.now()}`;
    await addItem(page, { name, typed: `3 ${name}` });

    await tickFor(page, name).click();
    await expect
      .poll(async () => (await shoppingItem(name))?.status, { timeout: 10_000 })
      .toBe('bought');

    await page.getByRole('button', { name: 'Put it away' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByLabel(`How much ${name}`)).toHaveValue('3');
    await sheet.getByLabel(`Where ${name} goes`).selectOption({ label: 'Pantry' });
    await sheet.getByRole('button', { name: /^Put away/ }).click();
    await expect(sheet).toHaveCount(0);

    await expect
      .poll(async () => Boolean(await inventoryItem(name)), { timeout: 10_000 })
      .toBe(true);
    expect(await inventoryItem(name)).toMatchObject({ quantity: 3, locationType: 'pantry' });
    await expect
      .poll(async () => Boolean(await shoppingItem(name)), { timeout: 10_000 })
      .toBe(false);
  });

  test('removes an item outright', async ({ authedPage: page }) => {
    const name = `E2E Cling Film ${Date.now()}`;
    await addItem(page, { name });

    const sheet = await changeLine(page, name);
    await sheet.getByRole('button', { name: 'Take it off' }).click();

    await expect
      .poll(async () => Boolean(await shoppingItem(name)), { timeout: 10_000 })
      .toBe(false);
    await expect(page.getByText(name)).toHaveCount(0);
  });

  test('shows a typed item and the week’s own line for it, without merging them', async ({
    authedPage: page,
  }) => {
    // Merging is not obviously right: the typed quantity means "a bottle" and
    // the derived one came out of a recipe in grams, so one number cannot be
    // both. The list shows two lines and says they are the same thing.
    const stamp = Date.now();
    const ingredient = `E2E Cream ${stamp}`;

    await seedMealPlanEntry({
      date: TODAY,
      recipeName: `E2E Creamy Dinner ${stamp}`,
      usesIngredients: [
        { name: ingredient, normalized: ingredient.toLowerCase(), quantity: 200, unit: 'g' },
      ],
    });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(lineFor(page, ingredient)).toContainText('7 oz');

    await addItem(page, { name: ingredient });

    await expect(lineFor(page, ingredient)).toHaveCount(2);
    await expect(lineFor(page, ingredient).getByText(/meals need it too/)).toBeVisible();
    // The derived line keeps the amount it was computed with: 200 g, as a US
    // kitchen reads it.
    await expect(lineFor(page, ingredient).filter({ hasText: '7 oz' })).toHaveCount(1);
  });

  test('ticks off a line the week computed on the week, not as an item', async ({
    authedPage: page,
  }) => {
    // A derived row has no document of its own. Its tick is kept on the
    // week's mealPlans document (boughtKeys, keyed by ingredient and kind of
    // measure), so it belongs to that week; making a shopping item for it
    // would put the same line on the list twice.
    const stamp = Date.now();
    const ingredient = `E2E Paprika ${stamp}`;

    await seedMealPlanEntry({
      date: TODAY,
      recipeName: `E2E Spiced Dinner ${stamp}`,
      usesIngredients: [
        { name: ingredient, normalized: ingredient.toLowerCase(), quantity: 3, unit: 'tsp' },
      ],
    });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText(ingredient)).toBeVisible();

    await tickFor(page, ingredient).click();
    await expect(
      page.getByRole('button', { name: `Put ${ingredient} back on the list` })
    ).toHaveAttribute('aria-pressed', 'true');

    const normalized = ingredient.toLowerCase();
    await expect
      .poll(
        async () =>
          (await mealPlanWeeks()).some((week) =>
            (week.boughtKeys || []).some((key) => key.startsWith(`${normalized}|`))
          ),
        { message: `waiting for the tick on "${ingredient}" to reach the week`, timeout: 10_000 }
      )
      .toBe(true);

    // And no item appeared for it.
    const stored = await shoppingItems();
    expect(stored.some((item) => item.name.toLowerCase() === normalized)).toBe(false);
  });

  test('corrects a typed line in place, keeping the document it already had', async ({
    authedPage: page,
  }) => {
    const name = `E2E Mlik ${Date.now()}`;
    const stored = await addItem(page, { name, typed: `1 ${name}` });

    const sheet = await changeLine(page, name);
    const corrected = name.replace('Mlik', 'Milk');
    await sheet.getByLabel('Name', { exact: true }).fill(corrected);
    await sheet.getByLabel('Amount').fill('2');
    await sheet.getByLabel('Counted in').fill('gallon');
    await sheet.getByRole('button', { name: /^Save$/ }).click();
    await expect(sheet).toHaveCount(0);

    const after = await storedItem(corrected);
    expect(after).toMatchObject({
      id: stored.id,
      name: corrected,
      // Rewritten alongside the name, or the week's own line for milk would
      // stop matching it and the list would show two.
      normalized: corrected.toLowerCase(),
      quantity: 2,
      unit: 'gallon',
      source: 'manual',
    });
    // The rules pin it, and an edit is exactly the write that would try.
    expect(after.createdAt).toEqual(stored.createdAt);

    // The misspelling is gone, not sitting beside the correction.
    expect(await shoppingItem(name)).toBeUndefined();
  });

  test('will not save an edit that blanks the name', async ({ authedPage: page }) => {
    const name = `E2E Cling Film ${Date.now()}`;
    await addItem(page, { name });

    const sheet = await changeLine(page, name);
    await sheet.getByLabel('Name', { exact: true }).fill('   ');
    await sheet.getByRole('button', { name: /^Save$/ }).click();

    // It says what is wrong and stays open.
    await expect(sheet.getByRole('alert')).toBeVisible();
    expect(await shoppingItem(name)).toMatchObject({ name });
  });

  test('refuses a line with no name, without spending a write', async ({ authedPage: page }) => {
    const before = (await shoppingItems()).length;

    const add = page.getByRole('button', { name: /^Add$/ });
    await expect(add).toBeDisabled();

    await page.getByLabel('Add something to the shopping list').fill('   ');
    await expect(add).toBeDisabled();

    expect((await shoppingItems()).length).toBe(before);
  });
});

test.describe('stores', () => {
  test('groups the list by store, and remembers where a thing is bought', async ({
    authedPage: page,
  }) => {
    const stamp = Date.now();
    const store = `E2E Mart ${stamp}`;
    const name = `E2E Olives ${stamp}`;

    await page.goto('/shopping-list', { waitUntil: 'domcontentloaded' });
    await addItem(page, { name });

    await page.getByRole('button', { name: /^(Edit|Add your) stores$/ }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Add a store').fill(store);
    await sheet.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(sheet.getByRole('button', { name: `Remove ${store}` })).toBeVisible();
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toHaveCount(0);

    // Nothing says where it is bought yet.
    await expect(
      page.getByRole('region', { name: /^No store yet/ }).locator('.shop-line', { hasText: name })
    ).toBeVisible();

    await lineFor(page, name).locator('.shop-line__more').click();
    await page.getByRole('dialog').getByRole('button', { name: store }).click();
    const group = page.getByRole('region', { name: new RegExp(`^${store}`) });
    await expect(group.locator('.shop-line', { hasText: name })).toBeVisible();

    // Still there after a reload: it was stored, not just moved on screen.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(group.locator('.shop-line', { hasText: name })).toBeVisible();

    // One store at a time, for standing in it.
    await page.getByRole('button', { name: new RegExp(`^${store}`) }).click();
    await expect(page.locator('.shop-store')).toHaveCount(1);
    await expect(lineFor(page, name)).toBeVisible();

    // Leave the kitchen without stores, as the other specs expect it.
    await page.getByRole('button', { name: 'Edit stores' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: `Remove ${store}` })
      .click();
    await expect(page.getByRole('dialog').getByText(store)).toHaveCount(0);
  });
});
