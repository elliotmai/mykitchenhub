// "Plan my week": the choices it starts from, and exactly what it sends.

import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import GeneratePlanModal from '../GeneratePlanModal';
import { buildWeekDays } from '../../../hooks/useMealPlan';
import { MEAL_PLAN_DEFAULTS, readMealPlanPrefs } from '../../../config/mealPlanOptions';

const WEEK = '2026-11-30'; // a Monday
// "Today" before the week starts, so no day counts as past.
const weekDays = buildWeekDays(WEEK, '2026-11-28');

const setup = ({ prefs = { ...MEAL_PLAN_DEFAULTS }, entriesByDay = {}, result } = {}) => {
  const onGenerate = jest.fn(async () => result || { success: true, planned: 7 });
  const onHide = jest.fn();
  render(
    <MemoryRouter>
      <GeneratePlanModal
        show
        onHide={onHide}
        onGenerate={onGenerate}
        weekDays={weekDays}
        entriesByDay={entriesByDay}
        prefs={prefs}
      />
    </MemoryRouter>
  );
  return { onGenerate, onHide, user: userEvent.setup() };
};

const sent = (onGenerate) => onGenerate.mock.calls[0][0];

it('starts from 2 servings, no restrictions and no AI', async () => {
  const { onGenerate, user } = setup();

  await user.click(screen.getByRole('button', { name: 'Plan 7 dinners' }));

  const choices = sent(onGenerate);
  expect(Object.values(choices.days).every((d) => d.servings === 2 && !d.skip)).toBe(true);
  expect(choices.restrictions).toEqual([]);
  expect(choices.kinds).toEqual([]);
  expect(choices.useAI).toBe(false);
});

it('starts from the cook’s saved defaults', async () => {
  const prefs = readMealPlanPrefs({
    preferences: {
      mealPlan: {
        defaultServings: 4,
        restrictions: ['no-pork'],
        kinds: ['italian'],
        useAI: true,
        skipWeekdays: [5],
      },
    },
  });
  const { onGenerate, user } = setup({ prefs });

  expect(screen.getByRole('button', { name: /No pork/ })).toHaveAttribute('aria-pressed', 'true');
  await user.click(screen.getByRole('button', { name: 'Plan 6 dinners' }));

  const choices = sent(onGenerate);
  expect(choices.days['2026-12-04'].skip).toBe(true); // Friday
  expect(choices.days['2026-11-30'].servings).toBe(4);
  expect(choices.restrictions).toEqual(['no-pork']);
  expect(choices.kinds).toEqual(['italian']);
  expect(choices.useAI).toBe(true);
});

it('skips a day, changes one day’s servings, and picks kinds and restrictions', async () => {
  const { onGenerate, user } = setup();

  await user.click(screen.getByRole('checkbox', { name: /Wed/ }));
  await user.click(screen.getByRole('button', { name: /More servings on Mon/i }));
  await user.click(screen.getByRole('button', { name: 'Mexican' }));
  await user.click(screen.getByRole('button', { name: 'Gluten-free' }));
  await user.type(screen.getByLabelText(/Leave out these ingredients/), 'olives, Mushrooms');
  await user.click(screen.getByLabelText(/Find new recipes with AI/));
  await user.click(screen.getByRole('button', { name: 'Plan 6 dinners' }));

  const choices = sent(onGenerate);
  expect(choices.days['2026-12-02'].skip).toBe(true);
  expect(choices.days['2026-11-30'].servings).toBe(3);
  expect(choices.kinds).toEqual(['mexican']);
  expect(choices.restrictions).toEqual(['gluten-free']);
  expect(choices.avoid).toEqual(['olives', 'mushrooms']);
  expect(choices.useAI).toBe(true);
});

it('sets every day’s servings at once', async () => {
  const { onGenerate, user } = setup();

  await user.click(screen.getByRole('button', { name: /More servings every day/i }));
  await user.click(screen.getByRole('button', { name: 'Plan 7 dinners' }));

  expect(Object.values(sent(onGenerate).days).every((d) => d.servings === 3)).toBe(true);
});

it('leaves a night you planned yourself alone', () => {
  setup({
    entriesByDay: {
      '2026-12-01': [{ id: 'm', mealType: 'dinner', source: 'manual', recipeName: 'Lasagna' }],
    },
  });

  expect(screen.getByText('Already planned: Lasagna')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Plan 6 dinners' })).toBeInTheDocument();
});

it('keeps the dialog open and says why when planning fails', async () => {
  const { onHide, user } = setup({ result: { success: false, error: 'No recipes fit.' } });

  await user.click(screen.getByRole('button', { name: 'Plan 7 dinners' }));

  expect(await screen.findByText('No recipes fit.')).toBeInTheDocument();
  expect(onHide).not.toHaveBeenCalled();
});

it('closes with the result when the week is planned', async () => {
  const { onHide, user } = setup({ result: { success: true, planned: 7, newRecipes: 2 } });

  await user.click(screen.getByRole('button', { name: 'Plan 7 dinners' }));

  await waitFor(() =>
    expect(onHide).toHaveBeenCalledWith({ success: true, planned: 7, newRecipes: 2 })
  );
});

it('cannot plan a week with every day switched off', async () => {
  const { user } = setup();
  const list = screen.getByRole('list');
  for (const toggle of within(list).getAllByRole('checkbox')) {
    // eslint-disable-next-line no-await-in-loop
    await user.click(toggle);
  }
  expect(screen.getByRole('button', { name: 'Plan 0 dinners' })).toBeDisabled();
});

it('adds a restriction for one day only, on top of the week’s', async () => {
  const { onGenerate, user } = setup();

  await user.click(screen.getByRole('button', { name: 'Gluten-free' }));
  const tuesday = screen.getByRole('button', { name: 'Restrictions for Tue' });
  expect(tuesday).toHaveAttribute('aria-expanded', 'false');
  await user.click(tuesday);

  const chips = screen.getByRole('group', { name: 'Restrictions on Tue' });
  // The week already asks for gluten-free, so the day does not offer it again.
  expect(within(chips).queryByRole('button', { name: 'Gluten-free' })).not.toBeInTheDocument();
  await user.click(within(chips).getByRole('button', { name: 'No beef' }));
  expect(screen.getByRole('button', { name: 'Restrictions for Tue: No beef' })).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Plan 7 dinners' }));

  const choices = sent(onGenerate);
  expect(choices.restrictions).toEqual(['gluten-free']);
  expect(choices.days['2026-12-01'].restrictions).toEqual(['no-beef']);
  expect(choices.days['2026-11-30'].restrictions).toEqual([]);
});
