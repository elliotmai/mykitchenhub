// The recipe loop, against a real build, a real Supabase stack and real
// row-level security: browse the library, add a recipe, edit it, cook it,
// delete it.
//
// Every write is read back from the database rather than trusted from the
// screen. The UI renders its own writes optimistically, so a write the
// database refused looks identical on screen until you read it back from
// outside the browser.

const { test, expect } = require('./fixtures');
const { recipesHaveRecipe, recipeByName } = require('./kitchen-db');

/** Opens the one Add sheet, chooses to type it, then fills and submits the form. */
const addRecipe = async (page, name, { servings = '2' } = {}) => {
  await page.getByRole('button', { name: 'Add recipe' }).first().click();
  await page.getByRole('button', { name: 'Type it in myself' }).click();
  await expect(page.getByPlaceholder('e.g. Sheet Pan Salmon')).toBeVisible();

  const modal = page.locator('.modal.show');
  await expect(modal).toBeVisible();

  await modal.getByPlaceholder('e.g. Sheet Pan Salmon').fill(name);
  await modal.getByLabel('Servings', { exact: true }).fill(servings);
  await modal.getByLabel('Ingredient 1 name', { exact: true }).fill('salmon');
  await modal.getByLabel('Ingredient 1 quantity', { exact: true }).fill('2');
  await modal.getByLabel('Step 1', { exact: true }).fill('Roast at 220C for 15 minutes.');
  await modal.getByLabel('Add a tag', { exact: true }).fill('weeknight');
  await modal.getByLabel('Add a tag', { exact: true }).press('Enter');

  await modal.getByRole('button', { name: 'Add Recipe' }).click();

  // A new recipe is then offered a dish and a cover photo (RecipeFinish);
  // the defaults are fine here.
  const finish = page.getByRole('dialog', { name: `${name} is saved` });
  await expect(finish).toBeVisible();
  await finish.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.modal.show')).toHaveCount(0);

  // It then opens on its own page; the specs carry on from the list.
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page).toHaveURL(/\?recipe=/);
  await page.goto('/recipes', { waitUntil: 'domcontentloaded' });
  await showAllRecipes(page);
};

/** Shows every recipe on its own card, rather than as books on shelves. */
const showAllRecipes = async (page) => {
  const all = page.getByRole('button', { name: 'All recipes' });
  await all.click();
  await expect(all).toHaveAttribute('aria-pressed', 'true');
};

/** Asserts whether a recipe reached the database, read from outside the browser. */
const expectStored = async (name, shouldExist) => {
  await expect
    .poll(() => recipesHaveRecipe(name), {
      message: `waiting for "${name}" to ${shouldExist ? 'appear in' : 'disappear from'} the database`,
      timeout: 10_000,
    })
    .toBe(shouldExist);
};

/** The card for a named recipe. */
const cardFor = (page, name) => page.locator('.recipe-card').filter({ hasText: name });

/** Picks something from a card's "More" menu. */
const fromCardMenu = async (page, name, choice) => {
  await cardFor(page, name)
    .getByRole('button', { name: `More for ${name}` })
    .click();
  await cardFor(page, name).getByRole('button', { name: choice, exact: true }).click();
};

/** Opens a recipe from its card. */
const openRecipe = (page, name) =>
  cardFor(page, name).getByRole('button', { name, exact: true }).click();

test.describe('recipes', () => {
  test.beforeEach(async ({ authedPage }) => {
    await authedPage.goto('/recipes', { waitUntil: 'domcontentloaded' });
    await expect(authedPage.getByRole('heading', { name: 'Cookbook' })).toBeVisible();
    // The cards these specs drive are the recipes', not the books'.
    await showAllRecipes(authedPage);
  });

  test('lists the seeded recipes', async ({ authedPage: page }) => {
    await expect(page.getByText('Seeded Sheet Pan Salmon')).toBeVisible();
    await expect(page.getByText('Seeded Grandma Chili')).toBeVisible();
  });

  test('takes a book off the shelf, turns to a recipe and puts the book back', async ({
    authedPage: page,
  }) => {
    await page.getByRole('button', { name: 'Books', exact: true }).click();
    const shelves = page.getByRole('region', { name: 'Your cookbooks' });
    const spines = shelves.getByRole('button', { name: /, \d+ recipes?$/ });
    await spines.first().click();
    await expect(page).toHaveURL(/[?&]book=/);

    // A book opens at its contents; a recipe there turns to its page.
    await expect(page.getByRole('heading', { name: 'Contents' }).first()).toBeVisible();
    await page.locator('.cb-contents button').first().click();
    await expect(page).toHaveURL(/recipe=/);
    await expect(page.getByRole('list', { name: 'Ingredients' }).first()).toBeVisible();

    await page.locator('.cb-top__back').click();
    await expect(shelves).toBeVisible();
    await expect(page).not.toHaveURL(/book=|recipe=/);
  });

  test('filters the library by search term', async ({ authedPage: page }) => {
    await page.getByLabel('Search recipes').fill('chili');

    await expect(page.getByText('Seeded Grandma Chili')).toBeVisible();
    await expect(page.getByText('Seeded Sheet Pan Salmon')).not.toBeVisible();
  });

  test('opens a recipe into a shareable full view', async ({ authedPage: page }) => {
    await openRecipe(page, 'Seeded Sheet Pan Salmon');

    await expect(page.getByRole('heading', { name: 'Seeded Sheet Pan Salmon' })).toBeVisible();
    await expect(page.getByText('Heat the oven to 220C.')).toBeVisible();
    // The detail view is deep-linkable rather than modal-only.
    await expect(page).toHaveURL(/\?recipe=/);
  });

  test('adds a recipe that reaches the database in the documented shape', async ({
    authedPage: page,
  }) => {
    const name = `E2E Test Recipe ${Date.now()}`;

    await addRecipe(page, name, { servings: '4' });

    await expect(cardFor(page, name)).toBeVisible();
    await expectStored(name, true);

    const stored = await recipeByName(name);
    expect(stored).toMatchObject({
      name,
      source: 'user-created',
      servings: 4,
      difficulty: 'easy',
      timesCooked: 0,
    });
    expect(stored.ingredients[0]).toMatchObject({ name: 'salmon', normalized: 'salmon' });
    expect(stored.instructions).toEqual(['Roast at 220C for 15 minutes.']);
    expect(stored.tags).toContain('weeknight');
    expect(stored.createdAt).toBeTruthy();
  });

  test('records a cook, and the count survives a round trip', async ({ authedPage: page }) => {
    const name = `E2E Cooked Recipe ${Date.now()}`;

    await addRecipe(page, name);
    await expectStored(name, true);

    await fromCardMenu(page, name, 'I cooked this');

    await expect
      .poll(async () => (await recipeByName(name))?.timesCooked, { timeout: 10_000 })
      .toBe(1);
  });

  test('edits a recipe the cook added', async ({ authedPage: page }) => {
    const name = `E2E Edited Recipe ${Date.now()}`;

    await addRecipe(page, name, { servings: '2' });
    await expectStored(name, true);

    await fromCardMenu(page, name, 'Edit');

    const modal = page.locator('.modal.show');
    await expect(modal).toBeVisible();
    // The name can be changed here too.
    await expect(modal.getByPlaceholder('e.g. Sheet Pan Salmon')).toBeEnabled();

    await modal.getByLabel('Servings', { exact: true }).fill('8');
    await modal.getByRole('button', { name: 'Save Changes' }).click();
    await expect(modal).not.toBeVisible();

    await expect
      .poll(async () => (await recipeByName(name))?.servings, { timeout: 10_000 })
      .toBe(8);
  });

  test('deletes a recipe after confirmation', async ({ authedPage: page }) => {
    const name = `E2E Doomed Recipe ${Date.now()}`;

    await addRecipe(page, name);
    await expectStored(name, true);

    await fromCardMenu(page, name, 'Delete');

    const confirm = page.locator('.modal.show');
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: /^delete$/i }).click();

    // Wait for the dialog to actually go before looking for the recipe. Its own
    // message quotes the recipe name, so a page-wide getByText matches both the
    // card and the dialog asking about it — which fails on a strict-mode
    // violation rather than on anything being wrong.
    await expect(confirm).toBeHidden();

    await expect(cardFor(page, name)).toHaveCount(0);
    await expectStored(name, false);
  });

  // Only a recipe the cook added (`source: 'user-created'`) can be changed or
  // deleted here, so the UI must not offer those controls on any other.
  test('offers no delete control on a recipe the cook did not add', async ({
    authedPage: page,
  }) => {
    const card = cardFor(page, 'Seeded Grandma Chili');

    await expect(card).toHaveCount(1);
    await card.getByRole('button', { name: 'More for Seeded Grandma Chili' }).click();
    await expect(card.getByRole('button', { name: 'I cooked this' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  });

  test('shows the legacy sync dashboard without starting a sync', async ({ authedPage: page }) => {
    await page.getByRole('button', { name: 'Legacy Sync' }).click();

    const modal = page.locator('.modal.show');
    await expect(modal).toBeVisible();
    await expect(modal.getByText('Legacy Recipe Sync')).toBeVisible();
    // A dry run is the default, so a stray click cannot spend money.
    await expect(modal.getByLabel(/dry run/i)).toBeChecked();
  });
  test('favorites, notes and renames a recipe, and each one is stored', async ({
    authedPage: page,
  }) => {
    const name = `E2E Party Recipe ${Date.now()}`;
    const renamed = `${name} (Halloween)`;

    await addRecipe(page, name);
    await expectStored(name, true);

    await cardFor(page, name)
      .getByRole('button', { name: `Favorite ${name}` })
      .click();
    await expect.poll(async () => (await recipeByName(name))?.favorite).toBe(true);

    const favorites = page.getByRole('button', { name: /^Favorites/ });
    await favorites.click();
    await expect(cardFor(page, name)).toBeVisible();
    await expect(page.getByText('Seeded Grandma Chili')).not.toBeVisible();
    await favorites.click();

    await openRecipe(page, name);
    await page.getByRole('button', { name: /Add a note/ }).click();
    await page.getByLabel(/Our notes/).fill('Brought to Halloween 2004, big hit');
    await page.getByRole('button', { name: 'Save note' }).click();
    await expect(page.getByText('Brought to Halloween 2004, big hit')).toBeVisible();
    await expect
      .poll(async () => (await recipeByName(name))?.ourNotes)
      .toBe('Brought to Halloween 2004, big hit');

    await page.getByRole('button', { name: `Rename ${name}` }).click();
    await page.getByLabel('Recipe name').fill(renamed);
    await page.getByRole('button', { name: 'Save name' }).click();
    await expect(page.getByRole('heading', { level: 1, name: renamed })).toBeVisible();
    await expectStored(renamed, true);
  });
});
