// The first screen, against a real build, a real database and real row-level
// security: the week of meals, and what it says about the rest of the kitchen.
//
// The seed (e2e/global-setup.js) gives the account three items — one expired,
// one due tomorrow, one that keeps for months. Specs share that one account,
// so any collection another spec writes to may hold whatever ran first: assert
// against the database, or against a floor, never against an exact count you
// did not create.
//
// Everything beside the week is fed by a collection somebody else writes, so a
// unit test can only prove it renders the shape it was told to expect. Writing
// through the page that owns the collection and reading it here is what proves
// the two halves agree.

const { test, expect, addInventoryItem } = require('./fixtures');
const { recipeCount, seedRecipe, seedShoppingItem, deleteShoppingItem } = require('./kitchen-db');

const openWeek = async (page) => {
  await page.goto('/meal-plan', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: 'Plan my week' })).toBeVisible();
};

/** How many the Food at home tab says to use soon. "9+" reads as 9. */
const foodToUseSoon = async (page) => {
  const count = page
    .getByRole('navigation', { name: 'Main navigation' })
    .locator('.app-navbar__count');
  await expect(count).toBeVisible({ timeout: 15_000 });
  return parseInt(await count.innerText(), 10);
};

/** How many recipes the cookbook says it searches. */
const cookbookCount = async (page) => {
  await page.goto('/recipes', { waitUntil: 'domcontentloaded' });
  const box = page.getByLabel('Search recipes');
  await expect(box).toHaveAttribute('placeholder', /^Search \d+ recipes$/, { timeout: 15_000 });
  return Number((await box.getAttribute('placeholder')).match(/\d+/)[0]);
};

test.describe('this week', () => {
  test('is what opens, from the front door and from the old address', async ({
    authedPage: page,
  }) => {
    for (const path of ['/', '/dashboard']) {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await expect(page).toHaveURL(/\/meal-plan/);
      await expect(page.getByRole('button', { name: 'Plan my week' })).toBeVisible();
    }
  });

  test('names the week it is showing', async ({ authedPage: page }) => {
    await openWeek(page);

    // "Aug 10 – 16", or "Aug 31 – Sep 6" across a month end.
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      /[A-Z][a-z]{2} \d{1,2} – ([A-Z][a-z]{2} )?\d{1,2}/
    );
  });

  test('says which food to eat first, worst first', async ({ authedPage: page }) => {
    await openWeek(page);

    // The seed guarantees two: Old Yogurt went out of date two days ago, Fresh
    // Salmon is due tomorrow. Other specs add their own, so this is a floor.
    const list = page.locator('.week-aside__box', { hasText: 'Eat these first' });
    await expect(list.getByRole('listitem').nth(1)).toBeVisible({ timeout: 20_000 });

    const late = await list
      .getByRole('listitem')
      .evaluateAll((rows) => rows.map((row) => row.classList.contains('is-late')));
    expect(late[0]).toBe(true);
    // Everything out of date comes before anything that is not.
    expect(late).toEqual([...late].sort((a, b) => Number(b) - Number(a)));

    await list.getByRole('link').click();
    await expect(page).toHaveURL(/\/waste-alerts/);
  });

  test('agrees with "Use it up" about how much is close to its date', async ({
    authedPage: page,
  }) => {
    // Two screens, one number, counted in two different places.
    test.setTimeout(120_000);

    await expect
      .poll(
        async () => {
          await page.goto('/waste-alerts', { waitUntil: 'domcontentloaded' });
          await expect(page.getByTestId('expiring-item').first()).toBeVisible({ timeout: 15_000 });
          const listed = await page.getByTestId('expiring-item').count();
          return (await foodToUseSoon(page)) - Math.min(listed, 9);
        },
        {
          // Specs run in parallel, so an item can be added between the two
          // reads. Polling lets that settle; a real disagreement never does.
          message: 'waiting for the two screens to report the same count',
          timeout: 60_000,
        }
      )
      .toBe(0);
  });

  test('shows what is still to buy, and opens the list', async ({ authedPage: page }) => {
    const name = `E2E Week Errand ${Date.now()}`;
    const id = await seedShoppingItem({ name });

    try {
      await openWeek(page);
      const box = page.locator('.week-aside__box', { hasText: 'Still to buy' });
      await expect(box).toContainText(/\d/);

      await box.getByRole('link').click();
      await expect(page).toHaveURL(/\/shopping-list/);
      await expect(page.getByText(name)).toBeVisible();
    } finally {
      await deleteShoppingItem(id);
    }
  });

  test('counts food added on the food page as food in the kitchen', async ({
    authedPage: page,
  }) => {
    // "Eat these first" is fed by a collection the food page owns, so the food
    // page is what writes it here.
    const before = await (async () => {
      await page.goto('/kiosk', { waitUntil: 'domcontentloaded' });
      const footer = page.locator('.kiosk__footer');
      await expect(footer).toContainText(/\d+ items/, { timeout: 20_000 });
      return parseInt(await footer.innerText(), 10);
    })();

    await addInventoryItem(page, { name: `E2E Counted Item ${Date.now()}` });

    await page.goto('/kiosk', { waitUntil: 'domcontentloaded' });
    await expect
      .poll(async () => parseInt(await page.locator('.kiosk__footer').innerText(), 10), {
        timeout: 20_000,
      })
      .toBeGreaterThan(before);
  });

  test('the cookbook counts what the database has', async ({ authedPage: page }) => {
    // Polled rather than read once: a recipe written by another spec between
    // the two reads leaves them one apart until the next load. A real mismatch
    // never settles.
    test.setTimeout(120_000);

    await expect
      .poll(async () => (await cookbookCount(page)) - (await recipeCount()), {
        message: 'waiting for the cookbook to match the database',
        timeout: 60_000,
      })
      .toBe(0);

    // And it is that database it is reading: write one, and the number moves.
    const before = await cookbookCount(page);
    await seedRecipe({ name: `E2E Counted Recipe ${Date.now()}` });
    await expect
      .poll(() => cookbookCount(page), {
        message: 'waiting for the cookbook to notice a new recipe',
        timeout: 60_000,
      })
      .toBeGreaterThan(before);
  });

  test('fits a phone screen without sideways scrolling', async ({ authedPage: page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await openWeek(page);
    await expect(page.getByTestId('week-board')).toBeVisible();

    const overflows = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
    );

    expect(overflows).toBe(false);
  });
});
