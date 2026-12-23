// One recipe in the grid. The card is where the delete rule becomes visible:
// only recipes *this* cook added show a delete button, because those are the
// only ones the security rules let them delete. `recipes` is a shared library,
// so `source: 'user-created'` is not enough on its own — it says a cook added
// it, not which cook.

import React from 'react';
import { renderWithProviders, screen, makeRecipe } from '../../../test-utils';
import userEvent from '@testing-library/user-event';
import RecipeCard from '../RecipeCard';

const ME = 'test-uid';
const ANOTHER_COOK = 'someone-else-uid';

const render = (props = {}) =>
  renderWithProviders(<RecipeCard recipe={makeRecipe()} currentUid={ME} {...props} />);

// Everything but the name and the star sits behind the dots.
const openMenu = (name) =>
  userEvent.click(screen.getByRole('button', { name: `More for ${name}` }));

describe('RecipeCard', () => {
  it('opens the recipe when the name or the card body is tapped', async () => {
    const onView = jest.fn();
    render({ recipe: makeRecipe({ name: 'Sheet Pan Salmon' }), onView });

    await userEvent.click(screen.getByText('Sheet Pan Salmon'));

    expect(onView).toHaveBeenCalledTimes(1);
  });

  it('shows the recipe name', () => {
    render({ recipe: makeRecipe({ name: 'Sheet Pan Salmon' }) });

    expect(screen.getByText('Sheet Pan Salmon')).toBeInTheDocument();
  });

  it('shows total time and how often it has been cooked', () => {
    render({
      recipe: makeRecipe({ prepTime: 10, cookTime: 15, timesCooked: 7 }),
      onCook: jest.fn(),
    });

    expect(screen.getByText(/25 min/)).toBeInTheDocument();
    expect(screen.getByText(/Cooked 7×/)).toBeInTheDocument();
  });

  it('leaves the time out entirely when the recipe has none recorded', () => {
    render({ recipe: makeRecipe({ prepTime: null, cookTime: null }) });

    expect(screen.queryByText(/min/)).not.toBeInTheDocument();
  });

  it('shows the photo when there is one', () => {
    render({ recipe: makeRecipe({ name: 'Salmon', imageUrl: 'https://img.test/a.jpg' }) });

    expect(screen.getByAltText('Salmon')).toHaveAttribute('src', 'https://img.test/a.jpg');
  });

  it('renders without a photo rather than a broken image', () => {
    render({ recipe: makeRecipe({ imageUrl: null }) });

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('records a cook from the grid, without opening the recipe', async () => {
    const onCook = jest.fn();
    const onView = jest.fn();
    const recipe = makeRecipe({ name: 'Pasta' });
    render({ recipe, onCook, onView });

    await openMenu('Pasta');
    await userEvent.click(screen.getByRole('button', { name: 'I cooked this' }));

    expect(onCook).toHaveBeenCalledWith(recipe);
    expect(onView).not.toHaveBeenCalled();
  });

  it('offers edit and delete for a recipe the user created', async () => {
    render({
      recipe: makeRecipe({ name: 'Mine', source: 'user-created', createdBy: ME }),
      onEdit: jest.fn(),
      onDelete: jest.fn(),
    });

    await openMenu('Mine');
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  // The library is shared, so another cook's recipe is still `user-created`.
  // Editing it is allowed — anyone may fix a typo — but deleting it is not,
  // and the rules refuse it, so the button must not be there to press.
  it("offers edit but not delete on another cook's recipe", async () => {
    render({
      recipe: makeRecipe({ name: 'Theirs', source: 'user-created', createdBy: ANOTHER_COOK }),
      onEdit: jest.fn(),
      onDelete: jest.fn(),
    });

    await openMenu('Theirs');
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('offers no delete on a user-created recipe that names no author', async () => {
    // Seeded and imported recipes carry no `createdBy`; the rules make them
    // undeletable, so the card must not offer the control.
    const orphan = makeRecipe({ name: 'Seeded', source: 'user-created' });
    delete orphan.createdBy;

    render({ recipe: orphan, onEdit: jest.fn(), onDelete: jest.fn() });

    await openMenu('Seeded');
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('offers no delete before the signed-in cook is known', () => {
    render({
      recipe: makeRecipe({ name: 'Mine', source: 'user-created', createdBy: ME }),
      currentUid: null,
      onDelete: jest.fn(),
    });

    // With nothing to offer there are no dots at all.
    expect(screen.queryByRole('button', { name: 'More for Mine' })).not.toBeInTheDocument();
  });

  // The rules only allow deleting `source: 'user-created'`, so offering the
  // button on anything else would be an invitation to a failed write.
  it.each(['legacy', 'spoonacular', 'hellofresh', 'ai-generated'])(
    'hides edit and delete for a %s recipe',
    (source) => {
      render({
        recipe: makeRecipe({ name: 'Theirs', source }),
        onEdit: jest.fn(),
        onDelete: jest.fn(),
      });

      expect(screen.queryByRole('button', { name: 'More for Theirs' })).not.toBeInTheDocument();
    }
  );

  it('renders nothing rather than crashing without a recipe', () => {
    renderWithProviders(<RecipeCard recipe={null} />);

    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });
});
