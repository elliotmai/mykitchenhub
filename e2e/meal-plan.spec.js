// Planning the week end to end: put a meal on a day, let the planner fill a
// week, and tick dinner off — each one confirmed in Firestore, through the real
// security rules, not just on screen.

const { test, expect } = require('./fixtures');
const {
  mealPlanEntry,
  mealPlanWeek,
  seedMealPlanEntry,
  seedInventoryItem,
  inventoryItemById,
} = require('./kitchen-db');

/** `YYYY-MM-DD` in local time — the format meal plan entries use. */
const toDayKey = (date) => {
  const pad = (v) => String(v).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const shiftDayKey = (key, days) => {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return toDayKey(date);
};

const TODAY = toDayKey(new Date());

/** Poll Firestore until the entry exists, then hand it back. */
const storedEntry = async (recipeName) => {
  await expect
    .poll(async () => Boolean(await mealPlanEntry(recipeName)), {
      message: `waiting for "${recipeName}" to reach Firestore`,
      timeout: 10_000,
    })
    .toBe(true);
  return mealPlanEntry(recipeName);
};

/** The Monday of the week a day is in: the board runs Monday to Sunday. */
const MONDAY = (() => {
  const now = new Date();
  return shiftDayKey(TODAY, -((now.getDay() + 6) % 7));
})();

/** A meal's plate on the board. */
const plateFor = (page, recipeName) =>
  page.locator('[data-testid^="meal-entry-"]').and(page.getByRole('button', { name: recipeName }));

/**
 * Picks a meal's plate, and hands back the panel about it.
 *
 * From the keyboard, because specs share an account: with several dinners on
 * one evening the plates sit on top of each other, and which one is uppermost
 * is not what these specs are about.
 */
const openMeal = async (page, recipeName) => {
  const plate = plateFor(page, recipeName);
  await expect(plate).toBeVisible();
  await plate.press('Enter');
  const meal = page.getByTestId('week-meal');
  await expect(meal.getByRole('heading', { name: recipeName })).toBeVisible();
  return meal;
};

/** Opens "Move, change or remove" for a meal. */
const changeMeal = async (page, recipeName) => {
  const meal = await openMeal(page, recipeName);
  await meal.getByRole('button', { name: `Change ${recipeName}` }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Name on the plan')).toBeVisible();
  return sheet;
};

const nextWeeks = async (page, count) => {
  for (let i = 0; i < count; i += 1) {
    await page.getByRole('button', { name: 'Next week' }).click();
  }
};

/** Poll Firestore until the week document exists, then hand it back. */
const storedWeek = async (weekStart) => {
  await expect
    .poll(async () => Boolean(await mealPlanWeek(weekStart)), {
      message: `waiting for the ${weekStart} week document to reach Firestore`,
      timeout: 10_000,
    })
    .toBe(true);
  return mealPlanWeek(weekStart);
};

/**
 * Stub the AI planner at the network boundary.
 *
 * The callable posts to the functions emulator, which the E2E run does not
 * start — and a real call would cost money. The stub answers with the callable
 * envelope (`{ result: ... }`) and builds its days from the week the client
 * actually asked for, so the request is verified as well as the response.
 */
/** Open "Plan my week" and plan the week with the dialog's defaults. */
const planWeek = async (page, opener = /Plan my week/) => {
  await page.getByRole('button', { name: opener }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /^Plan \d+ dinners?$/ }).click();
  await expect(dialog).toHaveCount(0);
};

const stubPlanner = async (page, recipeNames) => {
  await page.unroute('**/generateMealPlan').catch(() => {});
  await page.route('**/generateMealPlan', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'POST, OPTIONS',
          'access-control-allow-headers': 'content-type, authorization',
        },
      });
      return;
    }

    const body = JSON.parse(route.request().postData() || '{}');
    const weekStart = body?.data?.weekStart;

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        result: {
          warning: null,
          plan: {
            weekStart,
            model: 'claude-opus-5',
            degraded: false,
            entries: recipeNames.map((recipeName, index) => ({
              date: shiftDayKey(weekStart, index),
              mealType: 'dinner',
              recipeId: null,
              recipeName,
              servings: 2,
              usesIngredients: [],
              batchGroup: null,
              notes: '',
            })),
            shoppingList: [],
            batchCooking: [
              {
                group: 'roast',
                title: 'Roast both trays together',
                detail: 'Two dinners this week use the same oven temperature.',
                entryDates: [weekStart, shiftDayKey(weekStart, 1)],
              },
            ],
            notes: '',
          },
        },
      }),
    });
  });
};

test.describe('meal plan', () => {
  test.beforeEach(async ({ authedPage }) => {
    await authedPage.goto('/meal-plan', { waitUntil: 'domcontentloaded' });
    await expect(authedPage.getByTestId('week-board')).toBeVisible();
  });

  test('shows a week of days, Monday to Sunday, with today picked', async ({
    authedPage: page,
  }) => {
    const board = page.getByTestId('week-board');
    const days = board.getByRole('button', {
      name: /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d/,
    });
    await expect(days).toHaveCount(7);
    await expect(days.first()).toHaveAccessibleName(/^Monday/);
    await expect(days.last()).toHaveAccessibleName(/^Sunday/);
    await expect(board.getByRole('button', { name: /, today/ })).toHaveCount(1);

    await expect(page.getByTestId('day-detail').getByRole('heading', { level: 2 })).toContainText(
      'Today'
    );
  });

  test('schedules a meal that reaches the database in the documented shape', async ({
    authedPage: page,
  }) => {
    // Unique per run: specs share one seeded account and run in parallel. A
    // week nothing else plans, so the evening it is put on is free.
    const recipeName = `E2E Dinner ${Date.now()}`;
    await nextWeeks(page, 6);
    const wednesday = shiftDayKey(MONDAY, 6 * 7 + 2);

    await page
      .getByRole('button', { name: `Add dinner on Wednesday ${Number(wednesday.slice(-2))}` })
      .click();

    const modal = page.locator('.modal.show');
    await expect(modal).toBeVisible();
    await modal.getByLabel('What are you cooking?').fill(recipeName);
    await modal.getByRole('button', { name: 'Add to plan' }).click();
    await expect(modal).not.toBeVisible();

    await expect(plateFor(page, recipeName)).toHaveAccessibleName(
      `Wednesday dinner: ${recipeName}`
    );

    // On screen is not proof: a write that violates a security rule renders
    // locally just the same. Read it back from outside the browser.
    const stored = await storedEntry(recipeName);
    expect(stored).toMatchObject({
      date: wednesday,
      mealType: 'dinner',
      recipeName,
      servings: 2,
      status: 'planned',
      source: 'manual',
    });
    expect(stored.createdAt).toBeTruthy();
  });

  test('marks a meal cooked and takes its ingredients out of the kitchen', async ({
    authedPage: page,
  }) => {
    const stamp = Date.now();
    const ingredientName = `E2E Spinach ${stamp}`;
    const recipeName = `E2E Dinner To Make ${stamp}`;

    const itemId = await seedInventoryItem({ name: ingredientName, quantity: 3, unit: 'bag' });
    await seedMealPlanEntry({
      date: TODAY,
      recipeName,
      usesIngredients: [
        {
          name: ingredientName,
          normalized: ingredientName.toLowerCase(),
          quantity: 2,
          unit: 'bag',
        },
      ],
    });

    await page.reload({ waitUntil: 'domcontentloaded' });
    const meal = await openMeal(page, recipeName);
    await meal.getByRole('button', { name: `Mark ${recipeName} cooked` }).click();

    await expect
      .poll(async () => (await mealPlanEntry(recipeName))?.status, { timeout: 10_000 })
      .toBe('cooked');

    // The point of the feature: the kitchen knows the food was eaten.
    await expect
      .poll(async () => (await inventoryItemById(itemId))?.quantity, { timeout: 10_000 })
      .toBe(1);

    // The inventory rules pin addedAt — a decrement that rewrote it would be
    // rejected in production even though it renders fine here.
    const item = await inventoryItemById(itemId);
    expect(item.addedAt).toBeTruthy();
  });

  test('generates a week from the planner and stores it', async ({
    authedPage: page,
  }, testInfo) => {
    // Regenerating clears the previous AI plan for the same week, so each
    // project plans a different week and the two runs cannot delete each
    // other's entries.
    const weeksAhead = testInfo.project.name === 'mobile-chromium' ? 2 : 1;
    const stamp = Date.now();
    const recipeNames = [`E2E Planned A ${stamp}`, `E2E Planned B ${stamp}`];

    await stubPlanner(page, recipeNames);

    await nextWeeks(page, weeksAhead);

    await planWeek(page);

    await expect(plateFor(page, recipeNames[0])).toBeVisible();
    await expect(plateFor(page, recipeNames[1])).toBeVisible();

    const stored = await storedEntry(recipeNames[0]);
    expect(stored).toMatchObject({ status: 'planned', source: 'ai', servings: 2 });
    expect(stored.planId).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // The new meals are on the board to be judged, with one tap to keep them.
    const fresh = page.getByTestId('new-plan');
    await expect(fresh).toContainText('2 new meals on the board');
    await fresh.getByRole('button', { name: 'Keep them' }).click();
    await expect(fresh).toHaveCount(0);
    await expect(plateFor(page, recipeNames[0])).toBeVisible();

    // 7.3 — the batch cooking tip the planner returned is shown to the cook.
    await expect(page.getByText('Roast both trays together')).toBeVisible();
  });

  test('moves a meal to another day', async ({ authedPage: page }) => {
    const recipeName = `E2E Movable ${Date.now()}`;

    // Seeded on the *first* day of the week, not on today: seeding on today and
    // moving to tomorrow has nowhere to go on a Sunday, and a test that skips
    // itself one day in seven reads exactly like one that passes.
    const from = MONDAY;
    const to = shiftDayKey(MONDAY, 1);

    await seedMealPlanEntry({ date: from, recipeName });
    await page.reload({ waitUntil: 'domcontentloaded' });

    const sheet = await changeMeal(page, recipeName);
    await sheet.getByRole('button', { name: /^Tuesday lunch/ }).click();

    await expect
      .poll(
        async () => {
          const entry = await mealPlanEntry(recipeName);
          return `${entry?.date} ${entry?.mealType}`;
        },
        { timeout: 10_000 }
      )
      .toBe(`${to} lunch`);

    // And its plate is on the day it was moved to, not just stored against it.
    await expect(plateFor(page, recipeName)).toHaveAccessibleName(`Tuesday lunch: ${recipeName}`);
  });

  test('amends a meal already on the board, without moving or renaming it away', async ({
    authedPage: page,
  }) => {
    const recipeName = `E2E Amendable ${Date.now()}`;
    await seedMealPlanEntry({ date: MONDAY, recipeName, servings: 2, mealType: 'dinner' });
    await page.reload({ waitUntil: 'domcontentloaded' });

    const sheet = await changeMeal(page, recipeName);
    const before = await mealPlanEntry(recipeName);
    await sheet.getByRole('button', { name: 'more servings' }).click();
    await sheet.getByRole('button', { name: 'more servings' }).click();
    await sheet.getByLabel('Note').fill('Double the sauce');
    await sheet.getByRole('button', { name: /^Save$/ }).click();
    await expect(sheet).toHaveCount(0);

    await expect
      .poll(async () => (await mealPlanEntry(recipeName))?.servings, { timeout: 10_000 })
      .toBe(4);

    const after = await mealPlanEntry(recipeName);
    expect(after).toMatchObject({
      id: before.id,
      recipeName,
      servings: 4,
      notes: 'Double the sauce',
      // Moving is a button of its own; saving must not have quietly taken the
      // day or the meal along.
      mealType: 'dinner',
      date: MONDAY,
    });
    // Pinned by the rules — an update that re-stamps it is refused outright,
    // so a green here also proves the write actually landed.
    expect(after.createdAt).toEqual(before.createdAt);

    // Still the same plate, now reading as it was amended.
    const meal = await openMeal(page, recipeName);
    await expect(meal.getByText('Double the sauce')).toBeVisible();
    await expect(meal.getByText(/^Dinner for 4/)).toBeVisible();
  });

  test('regenerates a week it has already planned', async ({ authedPage: page }, testInfo) => {
    // The emulator runs the real firestore.rules, and `mealPlans` pins
    // createdAt on update. A regeneration that re-stamps it is refused here
    // even though production's test mode would wave it through today.
    const weeksAhead = testInfo.project.name === 'mobile-chromium' ? 4 : 3;
    const stamp = Date.now();
    const first = [`E2E First Plan ${stamp}`];
    const second = [`E2E Second Plan ${stamp}`];

    await nextWeeks(page, weeksAhead);

    await stubPlanner(page, first);
    await planWeek(page);
    await expect(plateFor(page, first[0])).toBeVisible();

    const stored = await storedEntry(first[0]);
    const weekStart = stored.planId;
    // generatePlan writes the entries first and the week document after, so
    // an entry landing does not mean the week has.
    const created = (await storedWeek(weekStart)).createdAt;
    expect(created).toBeTruthy();

    // "Try others" is right there while the first plan is being judged.
    await stubPlanner(page, second);
    await planWeek(page, 'Try others');

    await expect(plateFor(page, second[0])).toBeVisible();
    await expect(plateFor(page, first[0])).toHaveCount(0);

    // Read it back from outside the browser: the second write went through the
    // rules, and the week kept the creation date it started with.
    const replanned = await storedEntry(second[0]);
    expect(replanned).toMatchObject({ source: 'ai', status: 'planned', planId: weekStart });

    const week = await storedWeek(weekStart);
    expect(week.createdAt.toMillis()).toBe(created.toMillis());
    expect(week.weekStart).toBe(weekStart);
  });

  test('does not empty the kitchen twice for one dinner', async ({ authedPage: page }) => {
    const stamp = Date.now();
    const ingredientName = `E2E Rice ${stamp}`;
    const recipeName = `E2E Dinner Once Only ${stamp}`;

    const itemId = await seedInventoryItem({ name: ingredientName, quantity: 5, unit: 'cup' });
    await seedMealPlanEntry({
      date: TODAY,
      recipeName,
      usesIngredients: [
        {
          name: ingredientName,
          normalized: ingredientName.toLowerCase(),
          quantity: 2,
          unit: 'cup',
        },
      ],
    });

    await page.reload({ waitUntil: 'domcontentloaded' });
    const meal = await openMeal(page, recipeName);
    await meal.getByRole('button', { name: `Mark ${recipeName} cooked` }).click();

    await expect
      .poll(async () => (await inventoryItemById(itemId))?.quantity, { timeout: 10_000 })
      .toBe(3);

    // Once cooked, there is no second button to press — and the quantity stays
    // where the first click left it rather than sliding to 1.
    await expect(meal.locator('.week-meal__done')).toHaveText('Cooked');
    await expect(meal.getByRole('button', { name: `Mark ${recipeName} cooked` })).toHaveCount(0);

    await page.waitForTimeout(1000);
    expect((await inventoryItemById(itemId)).quantity).toBe(3);
  });

  test('keeps a cooked meal removable', async ({ authedPage: page }) => {
    const recipeName = `E2E Mislogged ${Date.now()}`;

    await seedMealPlanEntry({ date: TODAY, recipeName });
    await page.reload({ waitUntil: 'domcontentloaded' });

    const meal = await openMeal(page, recipeName);
    await meal.getByRole('button', { name: `Mark ${recipeName} cooked` }).click();
    await expect(meal.locator('.week-meal__done')).toHaveText('Cooked');

    // Ticking off the wrong meal must not leave a plate with no way off the board.
    const sheet = await changeMeal(page, recipeName);
    await sheet.getByRole('button', { name: `Remove ${recipeName}` }).click();

    await expect
      .poll(async () => Boolean(await mealPlanEntry(recipeName)), { timeout: 10_000 })
      .toBe(false);
  });

  test('removes a meal, with undo', async ({ authedPage: page }) => {
    const recipeName = `E2E Unwanted ${Date.now()}`;

    await seedMealPlanEntry({ date: TODAY, recipeName });
    await page.reload({ waitUntil: 'domcontentloaded' });

    const sheet = await changeMeal(page, recipeName);
    await sheet.getByRole('button', { name: `Remove ${recipeName}` }).click();

    const plate = plateFor(page, recipeName);
    await expect(plate).toHaveCount(0);
    await expect
      .poll(async () => Boolean(await mealPlanEntry(recipeName)), { timeout: 10_000 })
      .toBe(false);

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(plate).toHaveCount(1);
    await expect
      .poll(async () => Boolean(await mealPlanEntry(recipeName)), { timeout: 10_000 })
      .toBe(true);
  });
});
