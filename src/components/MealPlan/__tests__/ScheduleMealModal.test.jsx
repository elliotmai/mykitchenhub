// Picking what to cook: the modal reads the shared recipe library and hands
// the meal plan a schema-valid entry, ingredients included.

import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import ScheduleMealModal, {
  PAGE_SIZE,
  recipeLabel,
  ingredientsForServings,
  recipeIngredients,
  recipeIngredientsFor,
  resetRecipePickerCache,
} from '../ScheduleMealModal';
import * as fs from '../../../test-utils/mocks/firestore';
import { asDocs, makeRecipe } from '../../../test-utils/factories';

const renderModal = (props = {}) =>
  render(
    <ScheduleMealModal
      show
      onHide={jest.fn()}
      onSave={jest.fn(async () => ({ success: true }))}
      date="2026-08-12"
      {...props}
    />
  );

/** Put recipes behind the one-shot getDocs the modal makes on open. */
const withRecipes = (recipes) => fs.getDocs.mockResolvedValue(fs.__querySnapshot(asDocs(recipes)));

describe('recipeLabel', () => {
  it('prefers `name`, the field the rules require', () => {
    expect(recipeLabel({ name: 'Salmon', title: 'Old Title' })).toBe('Salmon');
  });

  it('falls back to `title` for older fixtures', () => {
    expect(recipeLabel({ title: 'Sheet Pan Salmon' })).toBe('Sheet Pan Salmon');
  });

  it('never renders an empty option', () => {
    expect(recipeLabel({})).toBe('Untitled recipe');
    expect(recipeLabel(null)).toBe('Untitled recipe');
  });
});

describe('recipeIngredients', () => {
  it('normalises names so the shopping list and inventory can match them', () => {
    const ingredients = recipeIngredients({
      ingredients: [{ name: 'Salmon Fillet', quantity: '2', unit: 'fillet' }],
    });

    expect(ingredients).toEqual([
      { name: 'Salmon Fillet', normalized: 'salmon fillet', quantity: 2, unit: 'fillet' },
    ]);
  });

  it('copes with a recipe that lists no ingredients', () => {
    expect(recipeIngredients({})).toEqual([]);
  });
});

beforeEach(() => resetRecipePickerCache());

/** The row button for a recipe or dish, by its name. */
const row = (name) => screen.findByRole('button', { name: new RegExp(`^${name}`) });
const searchBox = () => screen.getByLabelText('What are you cooking?');

describe('ScheduleMealModal', () => {
  it('lists the whole shared library, not just the first page', async () => {
    withRecipes(
      Array.from({ length: 150 }, (_, i) =>
        makeRecipe({ id: `r${i}`, name: `Recipe ${String(i).padStart(3, '0')}` })
      )
    );
    renderModal();

    expect(await screen.findByText('All recipes (150)')).toBeInTheDocument();
    expect(fs.pathOf(fs.getDocs.mock.calls[0][0])).toBe('recipes');
    // Drawn a page at a time, but the rest are one tap away and searchable.
    expect(screen.getByRole('button', { name: /Show more/ })).toBeInTheDocument();
    await userEvent.type(searchBox(), 'recipe 149');
    expect(await row('Recipe 149')).toBeInTheDocument();
    expect(PAGE_SIZE).toBeLessThan(150);
  });

  it('schedules a library recipe with its ingredients attached in two taps', async () => {
    withRecipes([
      makeRecipe({
        id: 'r1',
        name: 'Sheet Pan Salmon',
        ingredients: [{ name: 'Salmon', quantity: 2, unit: 'fillet' }],
      }),
    ]);
    const onSave = jest.fn(async () => ({ success: true }));
    renderModal({ onSave });

    await userEvent.click(await row('Sheet Pan Salmon'));
    await userEvent.click(screen.getByRole('button', { name: 'Add to plan' }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        date: '2026-08-12',
        mealType: 'dinner',
        servings: 2,
        recipeId: 'r1',
        recipeName: 'Sheet Pan Salmon',
        usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 2, unit: 'fillet' }],
      })
    );
  });

  it('finds recipes by ingredient and forgives a typo', async () => {
    withRecipes([
      makeRecipe({ id: 'r1', name: 'Weeknight Lasagna', ingredients: [{ name: 'ricotta' }] }),
      makeRecipe({ id: 'r2', name: 'Chicken Curry', ingredients: [{ name: 'chicken thighs' }] }),
    ]);
    renderModal();
    await row('Chicken Curry');

    await userEvent.type(searchBox(), 'ricota');
    expect(await row('Weeknight Lasagna')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Chicken Curry/ })).not.toBeInTheDocument();

    await userEvent.clear(searchBox());
    await userEvent.type(searchBox(), 'chiken');
    expect(await row('Chicken Curry')).toBeInTheDocument();
  });

  it('filters by meat (any of) and allergens (all of)', async () => {
    withRecipes([
      makeRecipe({ id: 'b', name: 'Beef Stew', tags: ['beef', 'gluten-free', 'dairy-free'] }),
      makeRecipe({ id: 'p', name: 'Roast Chicken', tags: ['poultry', 'gluten-free'] }),
      makeRecipe({ id: 'f', name: 'Fish Tacos', tags: ['fish', 'dairy-free'] }),
    ]);
    renderModal();
    await row('Beef Stew');

    const meats = screen.getByRole('group', { name: 'Filter recipes' });
    await userEvent.click(within(meats).getByRole('button', { name: 'Beef' }));
    await userEvent.click(within(meats).getByRole('button', { name: 'Poultry' }));
    expect(screen.getByText('2 matches')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Fish Tacos/ })).not.toBeInTheDocument();

    const allergens = screen.getByRole('group', { name: 'Allergens' });
    await userEvent.click(within(allergens).getByRole('button', { name: 'Dairy-free' }));
    expect(screen.getByText('1 match')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Beef Stew/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('All recipes (3)')).toBeInTheDocument();
  });

  it('keeps favourites at the top and saves a new one on the recipe', async () => {
    withRecipes([
      makeRecipe({ id: 'a', name: 'Apple Pie' }),
      makeRecipe({ id: 'z', name: 'Zucchini Bake', favorite: true }),
    ]);
    renderModal();

    const favourites = (await screen.findByText('Favourites', { selector: 'h3' })).parentElement;
    expect(within(favourites).getByRole('button', { name: /^Zucchini Bake/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Favourite Apple Pie' }));
    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(fs.pathOf(fs.updateDoc.mock.calls[0][0])).toBe('recipes/a');
    expect(fs.updateDoc.mock.calls[0][1]).toEqual({ favorite: true });
    expect(within(favourites).getByRole('button', { name: /^Apple Pie/ })).toBeInTheDocument();
  });

  it('shows what was planned recently', async () => {
    withRecipes([
      makeRecipe({ id: 'r1', name: 'Taco Night' }),
      makeRecipe({ id: 'r2', name: 'Pancakes' }),
    ]);
    fs.getDocs.mockImplementation(async (target) =>
      String(fs.pathOf(target?.col ?? target)).includes('mealPlanEntries')
        ? fs.__querySnapshot([fs.__doc('e1', { date: '2026-08-01', recipeId: 'r1' })])
        : fs.__querySnapshot(
            asDocs([
              makeRecipe({ id: 'r1', name: 'Taco Night' }),
              makeRecipe({ id: 'r2', name: 'Pancakes' }),
            ])
          )
    );
    renderModal({ uid: 'test-uid' });

    const recent = (await screen.findByText('Recently planned')).parentElement;
    expect(within(recent).getByRole('button', { name: /^Taco Night/ })).toBeInTheDocument();
    expect(within(recent).queryByRole('button', { name: /^Pancakes/ })).not.toBeInTheDocument();
  });

  it('uses the recipe when the typed name is exactly one', async () => {
    withRecipes([makeRecipe({ id: 'r1', name: 'Miso Soup' })]);
    const onSave = jest.fn(async () => ({ success: true }));
    renderModal({ onSave });
    await row('Miso Soup');

    await userEvent.type(searchBox(), 'miso soup');
    await userEvent.click(screen.getByRole('button', { name: 'Add to plan' }));

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ recipeId: 'r1', recipeName: 'Miso Soup' })
      )
    );
  });

  it('picks the best match on Enter', async () => {
    withRecipes([
      makeRecipe({ id: 'r1', name: 'Banana Bread' }),
      makeRecipe({ id: 'r2', name: 'Bread Pudding' }),
    ]);
    renderModal();
    await row('Banana Bread');

    await userEvent.type(searchBox(), 'banana{Enter}');
    expect(screen.getByRole('button', { name: /^Banana Bread/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('accepts a meal that is not in the library at all', async () => {
    withRecipes([]);
    const onSave = jest.fn(async () => ({ success: true }));
    renderModal({ onSave });

    await userEvent.type(await screen.findByLabelText('What are you cooking?'), 'Takeout');
    expect(screen.getByText(/saves “Takeout” as its own meal/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add to plan' }));

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ recipeName: 'Takeout', recipeId: null, usesIngredients: [] })
      )
    );
  });

  it('asks for a name rather than saving an empty meal', async () => {
    withRecipes([]);
    const onSave = jest.fn();
    renderModal({ onSave });

    await userEvent.click(await screen.findByRole('button', { name: 'Add to plan' }));

    expect(await screen.findByText(/Choose a recipe/)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('lets the cook change the day, the meal and the servings', async () => {
    withRecipes([]);
    const onSave = jest.fn(async () => ({ success: true }));
    renderModal({ onSave });

    await userEvent.type(await screen.findByLabelText('What are you cooking?'), 'Porridge');
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-08-14' } });
    await userEvent.click(screen.getByRole('radio', { name: 'Breakfast' }));
    await userEvent.click(screen.getByRole('button', { name: 'More servings' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add to plan' }));

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ date: '2026-08-14', mealType: 'breakfast', servings: 3 })
      )
    );
  });

  it('closes once the meal is saved', async () => {
    withRecipes([]);
    const onHide = jest.fn();
    renderModal({ onHide, onSave: async () => ({ success: true }) });

    await userEvent.type(await screen.findByLabelText('What are you cooking?'), 'Soup');
    await userEvent.click(screen.getByRole('button', { name: 'Add to plan' }));

    await waitFor(() => expect(onHide).toHaveBeenCalled());
  });

  it('keeps the modal open and shows why when the write is rejected', async () => {
    withRecipes([]);
    const onHide = jest.fn();
    renderModal({ onHide, onSave: async () => ({ success: false, error: 'permission denied' }) });

    await userEvent.type(await screen.findByLabelText('What are you cooking?'), 'Soup');
    await userEvent.click(screen.getByRole('button', { name: 'Add to plan' }));

    expect(await screen.findByText('permission denied')).toBeInTheDocument();
    expect(onHide).not.toHaveBeenCalled();
  });

  it('still lets a cook plan when the recipe library cannot be read', async () => {
    fs.getDocs.mockRejectedValue(new Error('offline'));
    renderModal();

    expect(await screen.findByLabelText('What are you cooking?')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Regressions
// ---------------------------------------------------------------------------

describe('the recipe library the picker can actually see', () => {
  it('lists a legacy recipe that only carries `title`', async () => {
    // Ordering by `name` server-side drops documents missing that field, so a
    // library synced from legacy would show up empty however many recipes it has.
    withRecipes([
      makeRecipe({ id: 'r1', name: 'Sheet Pan Salmon' }),
      { id: 'r2', title: 'Grandma’s Stew', ingredients: [] },
    ]);
    renderModal();

    expect(await row('Grandma’s Stew')).toBeInTheDocument();
    expect(await row('Sheet Pan Salmon')).toBeInTheDocument();
  });

  it('sorts what it found by the name the cook reads', async () => {
    withRecipes([
      makeRecipe({ id: 'r1', name: 'Zucchini Bake' }),
      { id: 'r2', title: 'Apple Crumble', ingredients: [] },
      makeRecipe({ id: 'r3', name: 'Miso Soup' }),
    ]);
    renderModal();

    await row('Apple Crumble');
    const labels = [...document.querySelectorAll('.meal-pick__name')].map((n) => n.textContent);
    expect(labels).toEqual(['Apple Crumble', 'Miso Soup', 'Zucchini Bake']);
  });

  it('opens instantly the second time, from the library it already read', async () => {
    withRecipes([makeRecipe({ id: 'r1', name: 'Sheet Pan Salmon' })]);
    const { unmount } = renderModal();
    await row('Sheet Pan Salmon');
    unmount();

    fs.getDocs.mockImplementation(() => new Promise(() => {}));
    renderModal();
    expect(screen.getByRole('button', { name: /^Sheet Pan Salmon/ })).toBeInTheDocument();
    expect(screen.queryByText('Loading your recipes…')).not.toBeInTheDocument();
  });
});

describe('planning a dish', () => {
  const lasagnas = [
    makeRecipe({
      id: 'l1',
      name: 'Lasagna',
      ingredients: [{ name: 'pasta', quantity: 1, unit: 'box' }],
    }),
    makeRecipe({
      id: 'l2',
      name: "Grandma's Lasagna",
      timesCooked: 9,
      ingredients: [{ name: 'ricotta', quantity: 1, unit: 'tub' }],
    }),
  ];

  beforeEach(() => {
    fs.getDocs.mockImplementation(async (target) =>
      String(fs.pathOf(target?.col ?? target)).startsWith('dishes')
        ? fs.__querySnapshot([])
        : fs.__querySnapshot(asDocs(lasagnas))
    );
  });

  it('offers a dish with several recipes, decided when cooking, using its favourite for shopping', async () => {
    const onSave = jest.fn(async () => ({ success: true }));
    renderModal({ onSave });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /choose which when cooking/ }));
    await user.click(screen.getByRole('button', { name: 'Add to plan' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        recipeId: null,
        dishId: 'lasagna',
        recipeName: 'Lasagna',
        usesIngredients: [expect.objectContaining({ name: 'ricotta' })],
      })
    );
  });

  it('opens the dish to the version that was searched for', async () => {
    const onSave = jest.fn(async () => ({ success: true }));
    renderModal({ onSave });
    const user = userEvent.setup();
    await screen.findByRole('button', { name: /choose which when cooking/ });

    await user.type(searchBox(), 'grandma');
    await user.click(await row("Grandma's Lasagna"));
    await user.click(screen.getByRole('button', { name: 'Add to plan' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ recipeId: 'l2', recipeName: "Grandma's Lasagna" })
    );
  });
});

describe('ScheduleMealModal beyond this week', () => {
  it('puts a meal on a day weeks ahead', async () => {
    withRecipes([]);
    const onSave = jest.fn(async () => ({ success: true }));
    renderModal({ onSave });

    await userEvent.type(await screen.findByLabelText('What are you cooking?'), 'Turkey');
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-09-24' } });
    await userEvent.click(screen.getByRole('button', { name: 'Add to plan' }));

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ date: '2026-09-24' }))
    );
  });
});

describe('shopping for the servings planned', () => {
  const recipe = makeRecipe({
    servings: 4,
    ingredients: [
      { name: 'rice', normalized: 'rice', quantity: 2, unit: 'cup' },
      { name: 'salt', normalized: 'salt', quantity: 1, unit: 'tsp' },
    ],
  });

  it('buys a recipe for 4 at 1½× when it is planned for 6', () => {
    expect(recipeIngredientsFor(recipe, 6).map((i) => i.quantity)).toEqual([3, 1.5]);
    expect(recipeIngredientsFor(recipe, 4).map((i) => i.quantity)).toEqual([2, 1]);
  });

  it('rebuilds the list from the recipe when the servings change', () => {
    const entry = { servings: 2, usesIngredients: recipeIngredients(recipe) };
    expect(ingredientsForServings(entry, 2, recipe)).toBeNull();
    expect(ingredientsForServings(entry, 8, recipe).map((i) => i.quantity)).toEqual([4, 2]);
  });

  it('rescales the saved list when the recipe is not in the library', () => {
    const entry = {
      servings: 2,
      usesIngredients: [{ name: 'tofu', normalized: 'tofu', quantity: 1, unit: 'lb' }],
    };
    expect(ingredientsForServings(entry, 3, null)).toEqual([
      { name: 'tofu', normalized: 'tofu', quantity: 1.5, unit: 'lb' },
    ]);
    expect(ingredientsForServings({ servings: 2, usesIngredients: [] }, 3, null)).toBeNull();
  });

  describe('a recipe that does not say what it serves', () => {
    const unsized = makeRecipe({
      servings: null,
      servingsText: '',
      ingredients: [{ name: 'rice', normalized: 'rice', quantity: 2, unit: 'cup' }],
    });

    it('is bought as written, not multiplied by the head count', () => {
      expect(recipeIngredientsFor(unsized, 4).map((i) => i.quantity)).toEqual([2]);
    });

    it('stays as written when the meal changes servings', () => {
      const entry = { servings: 4, usesIngredients: recipeIngredients(unsized) };
      expect(ingredientsForServings(entry, 8, unsized).map((i) => i.quantity)).toEqual([2]);
    });
  });
});
