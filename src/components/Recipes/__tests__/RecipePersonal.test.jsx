// Favorites, renaming and "Our notes" on the recipe page.

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import RecipeDetail from '../../../pages/RecipeDetail';
import { makeRecipe } from '../../../test-utils/factories';

const setup = (overrides = {}, props = {}) => {
  const handlers = {
    onRename: jest.fn().mockResolvedValue({ success: true }),
    onToggleFavorite: jest.fn(),
    onSaveNotes: jest.fn().mockResolvedValue({ success: true }),
    ...props,
  };
  const recipe = makeRecipe({ id: 'r1', name: 'Chili', source: 'legacy', ...overrides });
  render(<RecipeDetail recipe={recipe} onBack={jest.fn()} {...handlers} />);
  return { user: userEvent.setup(), ...handlers, recipe };
};

describe('favorite', () => {
  it('stars a recipe and shows when it is a favorite', async () => {
    const { user, onToggleFavorite, recipe } = setup();
    const star = screen.getByRole('button', { name: 'Add to favorites' });
    expect(star).toHaveAttribute('aria-pressed', 'false');
    await user.click(star);
    expect(onToggleFavorite).toHaveBeenCalledWith(recipe);
  });

  it('reads as a favorite when it is one', () => {
    setup({ favorite: true });
    expect(screen.getByRole('button', { name: 'Favorite' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });
});

describe('rename', () => {
  it('renames any recipe, even one it did not add', async () => {
    const { user, onRename, recipe } = setup();
    await user.click(screen.getByRole('button', { name: 'Rename Chili' }));
    const input = screen.getByLabelText('Recipe name');
    await user.clear(input);
    await user.type(input, 'Halloween Chili{Enter}');
    await waitFor(() => expect(onRename).toHaveBeenCalledWith(recipe, 'Halloween Chili'));
    await waitFor(() => expect(screen.queryByLabelText('Recipe name')).not.toBeInTheDocument());
  });

  it('will not save a blank name', async () => {
    const { user, onRename } = setup();
    await user.click(screen.getByRole('button', { name: 'Rename Chili' }));
    await user.clear(screen.getByLabelText('Recipe name'));
    await user.click(screen.getByRole('button', { name: 'Save name' }));
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Give the recipe a name.');
  });

  it('keeps the box open and says why when the save fails', async () => {
    const { user } = setup(
      {},
      { onRename: jest.fn().mockResolvedValue({ success: false, error: 'Offline.' }) }
    );
    await user.click(screen.getByRole('button', { name: 'Rename Chili' }));
    await user.type(screen.getByLabelText('Recipe name'), '!{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Offline.');
    expect(screen.getByLabelText('Recipe name')).toBeInTheDocument();
  });

  it('cancels with Escape', async () => {
    const { user, onRename } = setup();
    await user.click(screen.getByRole('button', { name: 'Rename Chili' }));
    await user.type(screen.getByLabelText('Recipe name'), 'x{Escape}');
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Chili' })).toBeInTheDocument();
  });
});

describe('our notes', () => {
  it('adds a note', async () => {
    const { user, onSaveNotes, recipe } = setup();
    await user.click(screen.getByRole('button', { name: /Add a note/ }));
    await user.type(screen.getByLabelText(/Our notes/), 'Brought to Halloween 2004, big hit');
    await user.click(screen.getByRole('button', { name: 'Save note' }));
    await waitFor(() =>
      expect(onSaveNotes).toHaveBeenCalledWith(recipe, 'Brought to Halloween 2004, big hit')
    );
  });

  it('shows a saved note and edits it', async () => {
    const { user, onSaveNotes } = setup({ ourNotes: 'Big hit at Halloween' });
    expect(screen.getByRole('heading', { name: 'Our notes' })).toBeInTheDocument();
    expect(screen.getByText('Big hit at Halloween')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit note' }));
    const box = screen.getByLabelText(/Our notes/);
    expect(box).toHaveValue('Big hit at Halloween');
    await user.type(box, '. Double it.');
    await user.click(screen.getByRole('button', { name: 'Save note' }));
    await waitFor(() =>
      expect(onSaveNotes.mock.calls[0][1]).toBe('Big hit at Halloween. Double it.')
    );
  });

  it('offers nothing to add when it cannot save', () => {
    render(<RecipeDetail recipe={makeRecipe({ name: 'Chili' })} onBack={jest.fn()} />);
    expect(screen.queryByRole('button', { name: /Add a note/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /favorites/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rename/ })).not.toBeInTheDocument();
  });
});
