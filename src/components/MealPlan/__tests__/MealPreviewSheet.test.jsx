// Tapping a meal on the plan opens this: the recipe at a glance, and every
// other thing you can do to the meal.

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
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
  servings: 3,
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

  it('shows the amounts for the meal, not the recipe', () => {
    const forTwo = makeRecipe({
      id: 'r1',
      name: 'Sheet Pan Salmon',
      servings: 2,
      ingredients: [
        { name: 'salmon', quantity: 2, unit: 'fillet', text: '2 salmon fillets' },
        { name: 'olive oil', quantity: 2, unit: 'tbsp', text: '2 tbsp olive oil' },
      ],
      instructions: ['Roast 15 minutes.'],
    });
    renderSheet({ entry: { ...entry, servings: 4 }, recipe: forTwo });

    expect(screen.getByTestId('meal-scaled')).toHaveTextContent(
      'For 4 servings. The recipe makes 2.'
    );
    expect(screen.getByText('4 salmon fillets')).toBeInTheDocument();
    expect(screen.getByText('¼ cup olive oil')).toBeInTheDocument();
  });

  it('shows a recipe that does not say what it serves as written', () => {
    const unsized = makeRecipe({
      id: 'r1',
      name: 'Sheet Pan Salmon',
      servings: null,
      servingsText: '',
      ingredients: [{ name: 'salmon', quantity: 2, unit: 'fillet', text: '2 salmon fillets' }],
      instructions: ['Roast 15 minutes.'],
    });
    renderSheet({ entry: { ...entry, servings: 4 }, recipe: unsized });

    expect(screen.queryByTestId('meal-scaled')).not.toBeInTheDocument();
    expect(screen.queryByText(/The recipe makes/)).not.toBeInTheDocument();
    expect(screen.getByText('2 salmon fillets')).toBeInTheDocument();
    expect(screen.queryByText('4 salmon fillets')).not.toBeInTheDocument();
  });

  it('shows the recipe as written when the meal feeds the same number', () => {
    renderSheet({ entry, recipe });
    expect(screen.queryByTestId('meal-scaled')).not.toBeInTheDocument();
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

  describe('leftovers, once it is cooked', () => {
    const cooked = { ...entry, recipeName: 'Beef Chili', status: 'cooked', cookedAt: null };

    it('offers to put the rest in the fridge, with the eat-by and freeze-by days', async () => {
      const onSaveLeftovers = jest.fn().mockResolvedValue(undefined);
      renderSheet({
        entry: cooked,
        recipe,
        leftoverServings: 2,
        onSaveLeftovers,
        onFinishLeftovers: jest.fn(),
      });
      const offer = screen.getByTestId('leftovers-offer');
      expect(offer).toHaveTextContent(
        /Cooked Beef Chili keeps until \w{3}, \w{3} \d+ in the fridge/
      );
      expect(offer).toHaveTextContent(/Freeze it by \w{3}, \w{3} \d+ and it keeps 2 to 3 months/);
      expect(offer).toHaveTextContent(/within 2 hours/);
      await userEvent.click(screen.getByRole('button', { name: 'More servings left' }));
      await userEvent.click(screen.getByRole('button', { name: 'Put in the fridge' }));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Put in the fridge' })).not.toBeDisabled()
      );
      expect(onSaveLeftovers).toHaveBeenCalledWith(cooked, 3);
    });

    it('shows the leftovers once they are in the fridge', async () => {
      const onFinishLeftovers = jest.fn().mockResolvedValue({ success: true });
      renderSheet({
        entry: cooked,
        recipe,
        leftoverItem: {
          id: 'i1',
          quantity: 2,
          unit: 'servings',
          expiresAt: new Date(2026, 11, 3, 12),
          notes: 'Not eating it by then? Freeze it by Mon, Nov 30 and it keeps 2 to 3 months.',
        },
        onSaveLeftovers: jest.fn(),
        onFinishLeftovers,
      });
      expect(screen.getByTestId('leftovers-saved')).toHaveTextContent(
        '2 servings in the fridge. Eat by Thu, Dec 3.'
      );
      await userEvent.click(screen.getByRole('button', { name: 'Finished the leftovers' }));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Finished the leftovers' })).not.toBeDisabled()
      );
      expect(onFinishLeftovers).toHaveBeenCalledWith('i1');
    });

    it('does not offer them again once they are finished', () => {
      renderSheet({
        entry: { ...cooked, leftoversSavedAt: new Date(2026, 10, 29, 20) },
        recipe,
        onSaveLeftovers: jest.fn(),
        onFinishLeftovers: jest.fn(),
      });
      expect(screen.getByTestId('leftovers-done')).toHaveTextContent(
        'All eaten or cleared out of the fridge.'
      );
      expect(screen.queryByRole('button', { name: 'Put in the fridge' })).not.toBeInTheDocument();
    });

    it('says fried food is for today instead', () => {
      renderSheet({
        entry: { ...cooked, recipeName: 'Fried Chicken' },
        recipe,
        onSaveLeftovers: jest.fn(),
        onFinishLeftovers: jest.fn(),
      });
      expect(screen.getByText(/Best the day it is made/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Put in the fridge' })).not.toBeInTheDocument();
    });

    it('is not offered before the meal is cooked', () => {
      renderSheet({ entry, recipe, onSaveLeftovers: jest.fn(), onFinishLeftovers: jest.fn() });
      expect(screen.queryByTestId('leftovers-offer')).not.toBeInTheDocument();
    });
  });
});
