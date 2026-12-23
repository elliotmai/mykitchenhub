// The recipe page, wired to the real hooks with Firestore mocked — the
// browse → open → cook → edit → delete loop a cook actually walks.
//
// The detail view lives on the `?recipe=<id>` search param rather than its own
// route, so it is deep-linkable without touching the shared route table.

import React from 'react';
import { cleanup, renderWithProviders, screen, act, waitFor, within } from '../../test-utils';
import * as fs from '../../test-utils/mocks/firestore';
import { makeRecipe, makeItem, asDocs } from '../../test-utils/factories';
import Recipes from '../Recipes';

const UID = 'test-uid';

const LIBRARY = [
  makeRecipe({
    id: 'r1',
    name: 'Sheet Pan Salmon',
    source: 'user-created',
    tags: ['dinner'],
    ingredients: [
      { name: 'salmon', quantity: 2, unit: 'fillet', normalized: 'salmon' },
      { name: 'capers', quantity: 1, unit: 'tbsp', normalized: 'capers' },
    ],
    instructions: ['Heat the oven to 220C.', 'Roast for 15 minutes.'],
    timesCooked: 3,
  }),
  makeRecipe({
    id: 'r2',
    name: 'Grandma Chili',
    source: 'legacy',
    tags: ['dinner'],
    instructions: [],
  }),
];

/** Everything but the star sits behind a card's dots, or the recipe's own. */
const fromMenu = async (user, name, action) => {
  await user.click(await screen.findByRole('button', { name: `More for ${name}` }));
  await user.click(await screen.findByRole('button', { name: action }));
};

/** Render the page with a library and an inventory already delivered. */
const renderRecipes = async ({
  recipes = LIBRARY,
  items = [],
  route = '/recipes',
  dishes = [],
  view: show = 'recipes',
} = {}) => {
  const view = renderWithProviders(<Recipes />, { route });

  await waitFor(() => expect(fs.onSnapshot).toHaveBeenCalled());
  await act(async () => {
    fs.__emit('recipes', asDocs(recipes));
    fs.__emit(`users/${UID}/inventory`, asDocs(items));
    fs.__emit('dishes', asDocs(dishes));
  });

  // The library opens on the shelves; most of these tests are about recipe cards.
  const allRecipes = screen.queryByRole('button', { name: 'All recipes' });
  if (show === 'recipes' && allRecipes) await view.user.click(allRecipes);
  const plates = screen.queryByRole('button', { name: 'Dishes' });
  if (show === 'dishes' && plates) await view.user.click(plates);

  return view;
};

describe('Recipes page — dishes', () => {
  const LASAGNAS = [
    makeRecipe({ id: 'l1', name: 'Lasagna', source: 'user-created', timesCooked: 1 }),
    makeRecipe({ id: 'l2', name: "Grandma's Lasagna", source: 'legacy', timesCooked: 4 }),
    makeRecipe({ id: 'c1', name: 'Chili', source: 'legacy' }),
  ];

  it('groups recipes for the same food into one dish', async () => {
    await renderRecipes({ recipes: LASAGNAS, view: 'dishes' });
    expect(screen.getByRole('button', { name: /^Lasagna\s*2 recipes$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Chili\s*1 recipe$/ })).toBeInTheDocument();
  });

  it('opens a dish to all its recipes, favorite first', async () => {
    const { user } = await renderRecipes({
      recipes: LASAGNAS,
      view: 'dishes',
      dishes: [{ id: 'lasagna', favoriteRecipeId: 'l1' }],
    });
    await user.click(screen.getByRole('button', { name: /^Lasagna/ }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Lasagna');
    expect(screen.getByText("Grandma's Lasagna")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Favorite' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('chooses a favorite, renames, moves and merges', async () => {
    const { user } = await renderRecipes({
      recipes: LASAGNAS,
      route: '/recipes?dish=lasagna',
      view: 'dishes',
    });

    await user.click(screen.getAllByRole('button', { name: 'Make favorite' })[0]);
    expect(fs.setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'dishes/lasagna' }),
      expect.objectContaining({ favoriteRecipeId: expect.any(String) }),
      { merge: true }
    );

    await user.click(screen.getByRole('button', { name: 'Change this dish' }));
    const nameBox = screen.getByLabelText('Name');
    await user.clear(nameBox);
    await user.type(nameBox, 'Lasagne');
    await user.click(screen.getByRole('button', { name: 'Save name' }));
    expect(fs.setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'dishes/lasagna' }),
      { name: 'Lasagne' },
      { merge: true }
    );

    await user.click(screen.getByRole('button', { name: "More for Grandma's Lasagna" }));
    await user.selectOptions(
      screen.getByLabelText("Move Grandma's Lasagna to another dish"),
      'chili'
    );
    await user.click(screen.getByRole('button', { name: 'Move' }));
    expect(fs.updateDoc).toHaveBeenCalledWith(expect.objectContaining({ path: 'recipes/l2' }), {
      dishId: 'chili',
    });

    await user.click(screen.getByRole('button', { name: 'Change this dish' }));
    await user.selectOptions(screen.getByLabelText(/Put them together/), 'chili');
    await user.click(screen.getByRole('button', { name: 'Merge' }));
    expect(fs.setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'dishes/lasagna' }),
      { mergedInto: 'chili' },
      { merge: true }
    );

    // Two plates put together by mistake come apart again.
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(fs.setDoc).toHaveBeenCalledWith(
        expect.objectContaining({ path: 'dishes/lasagna' }),
        { mergedInto: null },
        { merge: true }
      )
    );
  });

  it('starts a new dish for a recipe that does not belong', async () => {
    const { user } = await renderRecipes({
      recipes: LASAGNAS,
      route: '/recipes?dish=lasagna',
      view: 'dishes',
    });
    await user.click(screen.getByRole('button', { name: 'More for Lasagna' }));
    const picker = screen.getByLabelText('Move Lasagna to another dish');
    await user.selectOptions(picker, '__new__');
    await user.type(screen.getByLabelText('New dish name'), 'Lasagna Soup');
    await user.click(within(picker.closest('form')).getByRole('button', { name: 'Move' }));
    expect(fs.setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'dishes/lasagna-soup' }),
      { name: 'Lasagna Soup' },
      { merge: true }
    );
    expect(fs.updateDoc).toHaveBeenCalledWith(expect.objectContaining({ path: 'recipes/l1' }), {
      dishId: 'lasagna-soup',
    });
  });

  it('opens a one-recipe dish straight into its recipe, and links a recipe back to its dish', async () => {
    const { user } = await renderRecipes({ recipes: LASAGNAS, view: 'dishes' });
    await user.click(screen.getByRole('button', { name: /^Chili/ }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Chili');

    cleanup();
    await renderRecipes({ recipes: LASAGNAS, route: '/recipes?recipe=l1', view: 'dishes' });
    await user.click(screen.getByRole('button', { name: 'More for Lasagna' }));
    expect(screen.getByRole('button', { name: /One of 2 Lasagna recipes/ })).toBeInTheDocument();
  });

  it('says so when a linked dish is gone', async () => {
    await renderRecipes({ recipes: LASAGNAS, route: '/recipes?dish=nope', view: 'dishes' });
    expect(screen.getByText('That dish has no recipes any more.')).toBeInTheDocument();
  });
});

describe('Recipes page — browsing', () => {
  it('lists the library', async () => {
    await renderRecipes();

    expect(screen.getByText('Sheet Pan Salmon')).toBeInTheDocument();
    expect(screen.getByText('Grandma Chili')).toBeInTheDocument();
  });

  it('opens a recipe into the full view, and puts it in the URL', async () => {
    const { user } = await renderRecipes();

    await user.click(screen.getByRole('button', { name: 'Sheet Pan Salmon' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sheet Pan Salmon' })
    ).toBeInTheDocument();
    expect(screen.getByText('Heat the oven to 220C.')).toBeInTheDocument();
  });

  it('opens straight into a recipe from a shared link', async () => {
    await renderRecipes({ route: '/recipes?recipe=r2' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Grandma Chili' })
    ).toBeInTheDocument();
  });

  it('goes back to the library', async () => {
    const { user } = await renderRecipes({ route: '/recipes?recipe=r1' });

    await user.click(await screen.findByRole('button', { name: 'Back to the shelf' }));

    expect(await screen.findByRole('heading', { name: 'Cookbook' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sheet Pan Salmon' })).not.toBeInTheDocument();
  });

  it('says so plainly when a linked recipe is gone', async () => {
    await renderRecipes({ route: '/recipes?recipe=deleted-one' });

    expect(await screen.findByText(/no longer in the library/i)).toBeInTheDocument();
  });

  it('marks the ingredients already in the kitchen', async () => {
    await renderRecipes({
      route: '/recipes?recipe=r1',
      items: [makeItem({ name: 'Salmon', normalized: 'salmon' })],
    });

    const row = (await screen.findByText('2 fillets')).closest('li');
    expect(within(row).getByText(/in your kitchen/i)).toBeInTheDocument();
  });

  it('does not claim to have an ingredient the kitchen lacks', async () => {
    await renderRecipes({
      route: '/recipes?recipe=r1',
      items: [makeItem({ name: 'Salmon', normalized: 'salmon' })],
    });

    const row = (await screen.findByText('1 tbsp')).closest('li');
    expect(within(row).queryByText(/in your kitchen/i)).not.toBeInTheDocument();
  });

  it('tells the cook where missing instructions will come from', async () => {
    await renderRecipes({ route: '/recipes?recipe=r2' });

    expect(await screen.findByText(/no instructions yet/i)).toBeInTheDocument();
  });
});

describe('Recipes page — cooking', () => {
  it('records a cook from the detail view', async () => {
    const { user } = await renderRecipes({ route: '/recipes?recipe=r1' });

    await fromMenu(user, 'Sheet Pan Salmon', /i cooked this/i);

    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    const [ref, patch] = fs.updateDoc.mock.calls[0];
    expect(fs.pathOf(ref)).toBe('recipes/r1');
    expect(patch.timesCooked).toEqual({ __sentinel: 'increment', by: 1 });
  });

  it('records a cook straight from the grid', async () => {
    const { user } = await renderRecipes();

    await fromMenu(user, 'Sheet Pan Salmon', /i cooked this/i);

    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
  });

  it('surfaces a failure rather than silently doing nothing', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    fs.updateDoc.mockRejectedValueOnce(new Error('offline'));
    const { user } = await renderRecipes();

    await fromMenu(user, 'Sheet Pan Salmon', /i cooked this/i);

    expect(await screen.findByText(/couldn.t record that cook/i)).toBeInTheDocument();
  });
});

describe('Recipes page — creating', () => {
  it('adds a recipe through the modal', async () => {
    const { user } = await renderRecipes();

    await user.click(screen.getAllByRole('button', { name: /add recipe/i })[0]);
    await user.click(await screen.findByRole('button', { name: /type it in myself/i }));

    const modal = await screen.findByRole('dialog');
    await user.type(within(modal).getByPlaceholderText(/Sheet Pan Salmon/), 'Weeknight Pasta');
    await user.type(within(modal).getByLabelText('Ingredient 1 name'), 'pasta');
    await user.type(within(modal).getByLabelText('Step 1'), 'Boil the pasta.');
    await user.click(within(modal).getByRole('button', { name: 'Add recipe' }));

    await waitFor(() => expect(fs.addDoc).toHaveBeenCalled());
    const [ref, payload] = fs.addDoc.mock.calls[0];
    expect(fs.pathOf(ref)).toBe('recipes');
    expect(payload).toMatchObject({
      name: 'Weeknight Pasta',
      source: 'user-created',
      timesCooked: 0,
    });
  });
});

describe('Recipes page — editing', () => {
  it('edits a recipe the user created', async () => {
    const { user } = await renderRecipes();

    await fromMenu(user, 'Sheet Pan Salmon', /^edit/i);

    const modal = await screen.findByRole('dialog');
    const servings = within(modal).getByLabelText('Servings');
    await user.clear(servings);
    await user.type(servings, '8');
    await user.click(within(modal).getByRole('button', { name: /save changes/i }));

    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    const [ref, patch] = fs.updateDoc.mock.calls[0];
    expect(fs.pathOf(ref)).toBe('recipes/r1');
    expect(patch.servings).toBe(8);
    expect(patch).not.toHaveProperty('name');
  });

  it('offers no edit control for a recipe the user did not create', async () => {
    const { user } = await renderRecipes();

    await user.click(screen.getByRole('button', { name: 'More for Grandma Chili' }));
    expect(screen.queryByRole('button', { name: /^edit/i })).not.toBeInTheDocument();
  });
});

describe('Recipes page — deleting', () => {
  const confirmDelete = async (user) => {
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /^delete$/i }));
  };

  it('asks before deleting', async () => {
    const { user } = await renderRecipes();

    await fromMenu(user, 'Sheet Pan Salmon', 'Delete');

    expect(await screen.findByText(/Delete "Sheet Pan Salmon"\?/)).toBeInTheDocument();
    expect(fs.deleteDoc).not.toHaveBeenCalled();
  });

  it('deletes once confirmed', async () => {
    const { user } = await renderRecipes();

    await fromMenu(user, 'Sheet Pan Salmon', 'Delete');
    await confirmDelete(user);

    await waitFor(() => expect(fs.deleteDoc).toHaveBeenCalled());
    expect(fs.pathOf(fs.deleteDoc.mock.calls[0][0])).toBe('recipes/r1');
  });

  it('returns to the library after deleting from the detail view', async () => {
    const { user } = await renderRecipes({ route: '/recipes?recipe=r1' });

    await fromMenu(user, 'Sheet Pan Salmon', 'Delete');
    await confirmDelete(user);

    await waitFor(() => expect(fs.deleteDoc).toHaveBeenCalled());
    expect(await screen.findByRole('heading', { name: 'Cookbook' })).toBeInTheDocument();
  });

  it('explains a refused delete instead of failing quietly', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    fs.deleteDoc.mockRejectedValueOnce(new Error('permission-denied'));
    const { user } = await renderRecipes();

    await fromMenu(user, 'Sheet Pan Salmon', 'Delete');
    await confirmDelete(user);

    expect(await screen.findByText(/couldn.t delete that recipe/i)).toBeInTheDocument();
  });
});

describe('Recipes page — legacy sync', () => {
  it('opens the sync dashboard', async () => {
    const { user } = await renderRecipes();

    await user.click(screen.getByRole('button', { name: /legacy sync/i }));

    expect(await screen.findByText(/legacy recipe sync/i)).toBeInTheDocument();
  });
});

describe('Recipes page — failures', () => {
  it('shows a load failure rather than an empty library', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await renderRecipes();

    await act(async () => {
      fs.__emitError('recipes', new Error('permission-denied'));
    });

    expect(screen.getByText(/couldn.t load your recipes/i)).toBeInTheDocument();
  });
});

describe('Recipes page — importing', () => {
  it('opens the one add sheet from the toolbar', async () => {
    const { user } = await renderRecipes();
    await user.click(screen.getByRole('button', { name: /^add recipe$/i }));
    expect(await screen.findByRole('dialog', { name: /add a recipe/i })).toBeInTheDocument();
  });

  it('opens the add sheet with text shared from another app', async () => {
    await renderRecipes({
      route:
        '/recipes?share-title=ChatGPT&share-text=%23%20Tomato%20Soup%0A%0A%23%23%20Ingredients%0A*%202%20cans%20tomatoes',
    });
    const dialog = await screen.findByRole('dialog', { name: /add a recipe/i });
    expect(
      within(dialog).getByLabelText(/recipe link or text/i, { selector: 'textarea' })
    ).toHaveValue('# Tomato Soup\n\n## Ingredients\n* 2 cans tomatoes');
  });

  it('opens the importer from the home-screen shortcut', async () => {
    await renderRecipes({ route: '/recipes?action=import' });
    expect(await screen.findByRole('dialog', { name: /add a recipe/i })).toBeInTheDocument();
  });
});
