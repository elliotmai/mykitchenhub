// The waste alerts page against a real Supabase stack and real row-level security.
//
// The freeze action is the one that matters most here: it is a write the UI
// renders optimistically, so the assertions read the item back out of the
// database rather than trusting the screen.

const { test, expect } = require('./fixtures');
const {
  inventoryItem,
  inventoryItems,
  userProfile,
  seedInventoryItem,
  seedRecipe,
  deleteRecipe,
  mealPlanEntry,
} = require('./kitchen-db');

/** `YYYY-MM-DD` in local time — the format meal plan entries key days on. */
const toDayKey = (date) => {
  const pad = (v) => String(v).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const TODAY_NAME = new Date().toLocaleDateString('en-US', { weekday: 'long' });

/** Adds an inventory item straight to the database, ready to be rescued. */
const seedItem = async (
  name,
  { daysUntilExpiry = 1, quantity = 4, locationType = 'fridge' } = {}
) => {
  const expires = new Date();
  expires.setDate(expires.getDate() + daysUntilExpiry);

  await seedInventoryItem({
    name,
    quantity,
    unit: 'lbs',
    expiresAt: expires,
    locationId: locationType === 'fridge' ? 'loc-fridge' : 'loc-pantry',
    locationType,
    shelfLifeSource: 'default',
  });
};

/** Polls the database until the stored item satisfies `predicate`. */
const expectStored = async (name, predicate, message) => {
  await expect
    .poll(
      async () => {
        const stored = await inventoryItem(name);
        return stored ? predicate(stored) : false;
      },
      { message, timeout: 15_000 }
    )
    .toBe(true);
};

test.describe('waste alerts', () => {
  test.beforeEach(async ({ authedPage }) => {
    await authedPage.goto('/waste-alerts', { waitUntil: 'domcontentloaded' });
    await expect(authedPage.getByRole('heading', { name: 'Use it up' })).toBeVisible();
  });

  test('is reachable from the food page', async ({ authedPage: page }) => {
    await page.goto('/inventory', { waitUntil: 'domcontentloaded' });
    await page.locator('.app-bleed, main').locator('a[href="/waste-alerts"]').first().click();

    await expect(page).toHaveURL(/\/waste-alerts/);
    await page.getByRole('link', { name: 'Food at home' }).filter({ visible: true }).last().click();
    await expect(page).toHaveURL(/\/inventory/);
  });

  test('lists the seeded at-risk food and leaves the rest out', async ({ authedPage: page }) => {
    // Seeded in global-setup: expired yogurt, salmon due tomorrow, rice in 200 days.
    await expect(page.getByTestId('expiring-item').filter({ hasText: 'Old Yogurt' })).toBeVisible();
    await expect(
      page.getByTestId('expiring-item').filter({ hasText: 'Fresh Salmon' })
    ).toBeVisible();
    await expect(page.getByTestId('expiring-item').filter({ hasText: 'Basmati Rice' })).toHaveCount(
      0
    );
  });

  test('says how late each one is, the most urgent first', async ({ authedPage: page }) => {
    const rows = page.getByTestId('expiring-item');
    await expect(rows.filter({ hasText: 'Old Yogurt' }).locator('.is-soon')).toHaveText(
      /past|ago|yesterday/i
    );
    const names = await rows.locator('b').allInnerTexts();
    expect(names.indexOf('Old Yogurt')).toBeLessThan(names.indexOf('Fresh Salmon'));
  });

  test('offers to freeze what the freezer would save', async ({ authedPage: page }) => {
    const salmon = page.getByTestId('expiring-item').filter({ hasText: 'Fresh Salmon' });
    await expect(salmon.getByText(/^Freezing it buys about/)).toBeVisible();
    await expect(salmon.getByRole('button', { name: 'Freeze' })).toBeVisible();
  });
});

test.describe('freezer actions', () => {
  test('freezing an item moves it and pushes the expiry months out', async ({
    authedPage: page,
  }) => {
    // Unique per run: the specs share one seeded account and run in parallel.
    const itemName = `Freeze Me ${Date.now()}`;
    await seedItem(itemName, { daysUntilExpiry: 1 });

    await page.goto('/waste-alerts', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Use it up' })).toBeVisible();

    const card = page.getByTestId('expiring-item').filter({ hasText: itemName });
    await expect(card).toHaveCount(1);

    const before = await inventoryItem(itemName);
    await card.getByRole('button', { name: 'Freeze' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Freeze all of it' }).click();

    // Read it back from Firestore — a write that violates a rule still renders.
    await expectStored(
      itemName,
      (stored) => stored.locationType === 'freezer',
      `waiting for "${itemName}" to be stored in the freezer`
    );
    await expectStored(
      itemName,
      (stored) => stored.expiresAt.toMillis() > before.expiresAt.toMillis(),
      `waiting for "${itemName}" to gain shelf life from being frozen`
    );
  });

  test('freezing half leaves the other half where it was', async ({ authedPage: page }) => {
    const itemName = `Split Me ${Date.now()}`;
    await seedItem(itemName, { daysUntilExpiry: 1, quantity: 4 });

    await page.goto('/waste-alerts', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Use it up' })).toBeVisible();

    const card = page.getByTestId('expiring-item').filter({ hasText: itemName });
    await expect(card).toHaveCount(1);
    await card.getByRole('button', { name: 'Freeze' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Freeze half' }).click();

    await expect
      .poll(
        async () => {
          const copies = (await inventoryItems()).filter((d) => d.name === itemName);
          return copies.length === 2 && copies.every((c) => c.quantity === 2);
        },
        { message: `waiting for "${itemName}" to be split in two`, timeout: 15_000 }
      )
      .toBe(true);

    const copies = (await inventoryItems()).filter((d) => d.name === itemName);
    expect(copies.map((c) => c.locationType).sort()).toEqual(['freezer', 'fridge']);
  });
});

// ---------------------------------------------------------------------------
// The Phase 6 → Phase 7 seam
//
// "Put on a day" is the one place waste prevention writes a collection it
// does not own. Nothing proved the document it writes is admitted by the
// mealPlanEntries rules *and* rendered by the meal plan page — and Firestore
// is still in test mode, so a write that violates a rule succeeds today and
// starts failing at step 10.2 with no warning in between.
//
// This drives it through the UI on both sides rather than asserting on
// Firestore alone: a document that lands but never renders is just as broken
// to a cook as one that never lands.
// ---------------------------------------------------------------------------

test.describe('add to meal plan', () => {
  let recipeId;
  let recipeName;
  let itemName;

  test.beforeEach(async () => {
    // Unique per run: the specs share one account and one recipe library, and
    // run in parallel.
    const stamp = Date.now();
    itemName = `Spinach ${stamp}`;
    recipeName = `Creamed Spinach ${stamp}`;

    await seedItem(itemName, { daysUntilExpiry: 1, quantity: 1 });
    recipeId = await seedRecipe({ name: recipeName, ingredients: [itemName] });
  });

  test.afterEach(async () => {
    if (recipeId) await deleteRecipe(recipeId);
  });

  test('schedules the meal, and the meal plan page shows it', async ({ authedPage: page }) => {
    await page.goto('/waste-alerts', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Use it up' })).toBeVisible();

    const suggestion = page.getByTestId('recipe-suggestion').filter({ hasText: recipeName });
    await expect(suggestion).toHaveCount(1);
    await suggestion.getByRole('button', { name: 'Put on a day' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: new RegExp(`^${TODAY_NAME} dinner`) })
      .click();
    await expect(page.getByText(`${recipeName} is dinner on ${TODAY_NAME}.`)).toBeVisible();

    // What actually reached Firestore, through the real security rules.
    await expect
      .poll(async () => (await mealPlanEntry(recipeName))?.source, {
        message: `waiting for "${recipeName}" to reach mealPlanEntries`,
        timeout: 15_000,
      })
      .toBe('waste-prevention');

    const stored = await mealPlanEntry(recipeName);
    expect(stored.date).toBe(toDayKey(new Date()));
    expect(stored.status).toBe('planned');
    expect(stored.servings).toBeGreaterThan(0);
    // What "Mark as Cooked" will decrement — the reason Phase 7 wants it.
    expect(stored.usesIngredients.map((i) => i.normalized)).toContain(itemName.toLowerCase());

    // And now the half that Firestore cannot tell us: does Phase 7 render it?
    await page.goto('/meal-plan', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId(`meal-entry-${stored.id}`)).toHaveAccessibleName(
      `${TODAY_NAME} dinner: ${recipeName}`
    );
  });
});

test.describe('waste alert settings', () => {
  test('saves SMS preferences in the shape the alert function reads', async ({
    authedPage: page,
  }) => {
    await page.goto('/settings', { waitUntil: 'domcontentloaded' });
    await page
      .getByRole('link', { name: /Use-it-up alerts/ })
      .or(page.getByRole('button', { name: /Use-it-up alerts/ }))
      .click();

    const panel = page.getByTestId('sms-alert-settings');
    await expect(panel).toBeVisible();
    // Honest about the fact that no texting service is connected yet.
    await expect(panel.getByText(/Alerts always show up here in the app/)).toBeVisible();

    await panel.getByLabel(/Text me when food is about to go off/).check();
    await panel.getByLabel('Mobile number').fill('5551234567');
    await panel.getByRole('button', { name: 'Save alerts' }).click();

    await expect(panel.getByText('Saved.')).toBeVisible();

    await expect
      .poll(
        async () => {
          const profile = await userProfile();
          return profile?.preferences?.smsAlerts;
        },
        { message: 'waiting for the SMS preferences to reach the database', timeout: 15_000 }
      )
      .toMatchObject({ enabled: true, phoneNumber: '5551234567' });
  });
});
