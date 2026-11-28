// Tapping a meal on the plan opens this: the recipe at a glance, and every
// other thing you can do to the meal.

import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import MealPreviewSheet from '../MealPreviewSheet';
import { buildWeekDays } from '../../../hooks/useMealPlan';
import { makeMealPlanEntry, makeRecipe } from '../../../test-utils/factories';

const days = buildWeekDays('2026-08-10', '2026-08-12');

const renderSheet = (props = {}) => {
  const handlers = {
    onHide: jest.fn(),
    onCook: jest.fn(),
    onMove: jest.fn(),
    onEdit: jest.fn(),
    onRemove: jest.fn(),
  };
  render(
    <MemoryRouter>
      <MealPreviewSheet days={days} {...handlers} {...props} />
    </MemoryRouter>
  );
  return handlers;
};

const entry = makeMealPlanEntry({
  id: 'e1',
  recipeId: 'r1',
  recipeName: 'Sheet Pan Salmon',
  date: '2026-08-10',
  servings: 3,
});
const recipe = makeRecipe({
  id: 'r1',
  name: 'Sheet Pan Salmon',
  prepTime: 10,
  cookTime: 15,
  ingredients: [{ name: 'salmon', quantity: 2, unit: 'fillet' }],
  instructions: ['Heat the oven.', 'Roast 15 minutes.'],
});

describe('MealPreviewSheet', () => {
  it('shows nothing while closed', () => {
    renderSheet({ entry: null });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('previews the recipe: time, ingredients and steps', () => {
    renderSheet({ entry, recipe });

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Sheet Pan Salmon')).toBeInTheDocument();
    expect(screen.getByText('25 min')).toBeInTheDocument();
    expect(screen.getByText('2 fillet salmon')).toBeInTheDocument();
    expect(screen.getByText('Roast 15 minutes.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Full recipe/ })).toHaveAttribute(
      'href',
      '/recipes?recipe=r1'
    );
  });

  it('marks the meal cooked', async () => {
    const { onCook } = renderSheet({ entry, recipe });
    await userEvent.click(screen.getByRole('button', { name: /Mark cooked/ }));
    expect(onCook).toHaveBeenCalledWith(entry);
  });

  it('moves the meal with the keyboard, not just by dragging', async () => {
    const { onMove } = renderSheet({ entry, recipe });
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Move Sheet Pan Salmon to another day' }),
      '2026-08-13'
    );
    expect(onMove).toHaveBeenCalledWith(entry, '2026-08-13');
  });

  it('hands the whole entry back to edit and remove', async () => {
    const { onEdit, onRemove } = renderSheet({ entry, recipe });
    await userEvent.click(screen.getByRole('button', { name: 'Edit Sheet Pan Salmon' }));
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'e1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove Sheet Pan Salmon' }));
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ id: 'e1' }));
  });

  it('works for a meal with no recipe', () => {
    renderSheet({ entry: { ...entry, recipeId: null, recipeName: 'Takeout' }, recipe: null });
    expect(screen.getByText(/no recipe attached/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Start cooking/ })).not.toBeInTheDocument();
  });

  it.each(['cooked', 'skipped'])(
    'can still remove a meal that is %s, but not move it',
    async (status) => {
      const { onRemove } = renderSheet({ entry: { ...entry, status }, recipe });
      // Logging the wrong meal otherwise leaves a card with no way off the board.
      await userEvent.click(screen.getByRole('button', { name: 'Remove Sheet Pan Salmon' }));
      expect(onRemove).toHaveBeenCalled();
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Mark cooked/ })).not.toBeInTheDocument();
    }
  );

  it('opens cook mode from Start cooking', async () => {
    renderSheet({ entry, recipe });
    await userEvent.click(screen.getByRole('button', { name: /Start cooking/ }));
    expect(screen.queryByRole('button', { name: /Mark cooked/ })).not.toBeInTheDocument();
  });
});
