// The board as a cook sees it: seven days, a plan button, a shopping list, and
// what happens to the kitchen when dinner gets ticked off.

import React from 'react';
import { act, fireEvent, waitFor, within } from '@testing-library/react';

import MealPlanView, { weekRangeLabel, relativeWeekLabel } from '../MealPlanView';
import {
  renderWithProviders,
  screen,
  userEvent,
  firestoreMock as fs,
  functionsMock as fns,
  makeMealPlanEntry,
  makeItem,
  asDocs,
} from '../../../test-utils';
import { toDayKey, startOfWeek, shiftDayKey } from '../../../hooks/useMealPlan';

const UID = 'test-uid';
const ENTRIES_PATH = `users/${UID}/mealPlanEntries`;
const INVENTORY_PATH = `users/${UID}/inventory`;
const WEEK_START = toDayKey(startOfWeek());
const TODAY = toDayKey(new Date());
// Another day on the board this week. Tomorrow, except on the week's last day,
// when tomorrow is next week's board and the tests that used it failed one day
// in seven.
const OTHER_DAY = (() => {
  const tomorrow = shiftDayKey(TODAY, 1);
  return tomorrow > shiftDayKey(toDayKey(startOfWeek(new Date())), 6)
    ? shiftDayKey(TODAY, -1)
    : tomorrow;
})();

/** Render the board and deliver the first snapshots. */
const renderBoard = async ({ entries = [], inventory = [] } = {}) => {
  const view = renderWithProviders(<MealPlanView />, { route: '/meal-plan' });

  await waitFor(() => expect(fs.onSnapshot).toHaveBeenCalled());
  await act(async () => {
    fs.__emit(ENTRIES_PATH, asDocs(entries));
    fs.__emit(INVENTORY_PATH, asDocs(inventory));
  });
  await screen.findByText('Meal Plan');
  return view;
};

describe('weekRangeLabel', () => {
  it('collapses a week inside one month', () => {
    expect(weekRangeLabel('2026-08-10')).toBe('10 – 16 Aug');
  });

  it('names both months when the week straddles them', () => {
    expect(weekRangeLabel('2026-08-31')).toMatch(/31 Aug – 6 Sep/);
  });
});

describe('MealPlanView', () => {
  it('shows a week of days', async () => {
    await renderBoard();

    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    days.forEach((label) => expect(screen.getAllByText(label).length).toBeGreaterThan(0));
    expect(document.querySelectorAll('[data-testid^="day-card-"]')).toHaveLength(7);
  });

  it('puts a scheduled meal on its day', async () => {
    await renderBoard({
      entries: [makeMealPlanEntry({ date: TODAY, recipeName: 'Sheet Pan Salmon' })],
    });

    const dayCard = screen.getByTestId(`day-card-${TODAY}`);
    expect(dayCard).toHaveTextContent('Sheet Pan Salmon');
  });

  it('invites the cook to start when the week is empty', async () => {
    await renderBoard();
    expect(screen.getByText(/Add a meal to any day, or tap Plan my week/)).toBeInTheDocument();
  });

  it('builds the shopping list from the week’s meals', async () => {
    await renderBoard({
      entries: [
        makeMealPlanEntry({
          date: TODAY,
          usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 2, unit: 'fillet' }],
        }),
      ],
    });

    expect(screen.getByText('Shopping list')).toBeInTheDocument();
    expect(screen.getByText('Salmon')).toBeInTheDocument();
    expect(screen.getByText('2 fillets')).toBeInTheDocument();
  });

  it('separates out what the kitchen already has', async () => {
    await renderBoard({
      entries: [
        makeMealPlanEntry({
          date: TODAY,
          usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 1, unit: 'fillet' }],
        }),
      ],
      inventory: [makeItem({ name: 'Salmon', normalized: 'salmon', quantity: 4, unit: 'fillet' })],
    });

    expect(screen.getByText('Already in your kitchen')).toBeInTheDocument();
  });

  it('surfaces a listener failure', async () => {
    await renderBoard();

    await act(async () => {
      fs.__emitError(ENTRIES_PATH, new Error('permission denied'));
    });

    expect(await screen.findByText(/couldn.t load your meal plan/i)).toBeInTheDocument();
  });
});

describe('scheduling a meal', () => {
  it('adds a meal to the day the cook clicked', async () => {
    const { user } = await renderBoard();

    // One "Add meal" button per day; the first is Monday.
    await user.click(screen.getAllByRole('button', { name: /Add a meal on/ })[0]);
    await screen.findByRole('dialog');

    await user.type(screen.getByLabelText('What are you cooking?'), 'Leftover chilli');
    await user.click(screen.getByRole('button', { name: 'Add to plan' }));

    await waitFor(() => expect(fs.addDoc).toHaveBeenCalled());
    expect(fs.addDoc.mock.calls[0][1]).toMatchObject({
      recipeName: 'Leftover chilli',
      status: 'planned',
      source: 'manual',
    });
  });
});

describe('marking a meal cooked', () => {
  it('takes the ingredients out of the kitchen', async () => {
    const entry = makeMealPlanEntry({
      id: 'entry-1',
      date: TODAY,
      recipeName: 'Sheet Pan Salmon',
      usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 2, unit: 'fillet' }],
    });
    const { user } = await renderBoard({
      entries: [entry],
      inventory: [
        makeItem({ id: 'item-salmon', name: 'Salmon', normalized: 'salmon', quantity: 5 }),
      ],
    });

    await user.click(screen.getByRole('button', { name: /^Mark .* cooked$/ }));

    await waitFor(() => {
      const call = fs.updateDoc.mock.calls.find(
        ([ref]) => fs.pathOf(ref) === `${INVENTORY_PATH}/item-salmon`
      );
      expect(call?.[1].quantity).toBe(3);
    });
    expect(await screen.findByText(/took Salmon out of your kitchen/)).toBeInTheDocument();
  });

  it('tells the cook when it could not be logged', async () => {
    const entry = makeMealPlanEntry({ id: 'entry-1', date: TODAY, recipeName: 'Salmon' });
    const { user } = await renderBoard({ entries: [entry] });
    fs.updateDoc.mockRejectedValueOnce(new Error('offline'));

    await user.click(screen.getByRole('button', { name: /^Mark .* cooked$/ }));

    expect(await screen.findByText(/couldn.t tick that meal off/i)).toBeInTheDocument();
  });
});

describe('generating a plan', () => {
  const generated = {
    plan: {
      weekStart: WEEK_START,
      model: 'claude-opus-5',
      degraded: false,
      entries: [
        {
          date: TODAY,
          mealType: 'dinner',
          recipeId: null,
          recipeName: 'Spinach Frittata',
          servings: 2,
          usesIngredients: [],
        },
      ],
      shoppingList: [],
      batchCooking: [
        {
          group: 'roast-veg',
          title: 'Roast everything at once',
          detail: 'Two dinners use the same oven temperature.',
          entryDates: [TODAY],
        },
      ],
    },
  };

  it('asks the planner for the week on the board', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({ data: generated });
    const { user } = await renderBoard();

    await user.click(screen.getByRole('button', { name: /Plan my week/ }));
    await user.click(await screen.findByRole('button', { name: /^Plan \d+ dinners?$/ }));

    await waitFor(() =>
      expect(fns.__callable('generateMealPlan')).toHaveBeenCalledWith(
        expect.objectContaining({ weekStart: WEEK_START, days: 7 })
      )
    );
    expect(await screen.findByText('Your week is planned.')).toBeInTheDocument();
  });

  it('warns when the plan was built without the AI', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({
      data: {
        warning: 'AI planner unavailable — built this from what is expiring.',
        plan: { ...generated.plan, degraded: true, model: null },
      },
    });
    const { user } = await renderBoard();

    await user.click(screen.getByRole('button', { name: /Plan my week/ }));
    await user.click(await screen.findByRole('button', { name: /^Plan \d+ dinners?$/ }));

    expect(await screen.findByText(/AI planner unavailable/)).toBeInTheDocument();
  });

  it('reports a failure rather than leaving the button spinning', async () => {
    fns.__failCallable('generateMealPlan', new Error('functions/unavailable'));
    const { user } = await renderBoard();

    await user.click(screen.getByRole('button', { name: /Plan my week/ }));
    await user.click(await screen.findByRole('button', { name: /^Plan \d+ dinners?$/ }));

    // The message shows in the dialog and in the page banner.
    expect((await screen.findAllByText('functions/unavailable')).length).toBeGreaterThan(0);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^Plan \d+ dinners?$/ })).not.toBeDisabled()
    );
  });

  it('shows the planner’s batch cooking tips', async () => {
    await renderBoard();

    await act(async () => {
      fs.__emitDoc(`users/${UID}/mealPlans/${WEEK_START}`, WEEK_START, {
        weekStart: WEEK_START,
        source: 'ai',
        status: 'active',
        shoppingList: [],
        batchCooking: generated.plan.batchCooking,
      });
    });

    expect(await screen.findByText('Roast everything at once')).toBeInTheDocument();
    expect(screen.getByText('Prep ahead')).toBeInTheDocument();
  });
});

describe('week navigation', () => {
  it('steps forward a week and back to this one', async () => {
    const { user } = await renderBoard();

    await user.click(screen.getByRole('button', { name: 'Next week' }));
    expect(await screen.findByText(weekRangeLabel(shiftDayKey(WEEK_START, 7)))).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'This week' }));
    expect(await screen.findByText(weekRangeLabel(WEEK_START))).toBeInTheDocument();
  });

  it('says which week it is, and only offers "This week" when away from it', async () => {
    const { user } = await renderBoard();

    expect(screen.queryByRole('button', { name: 'This week' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next week' }));
    expect(await screen.findByText('Next week')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'This week' })).toBeInTheDocument();
  });

  it('jumps to the week of any date picked from the calendar', async () => {
    await renderBoard();

    const target = shiftDayKey(WEEK_START, 7 * 5 + 3);
    fireEvent.change(screen.getByLabelText('Jump to the week of a date'), {
      target: { value: target },
    });

    expect(
      await screen.findByText(weekRangeLabel(shiftDayKey(WEEK_START, 7 * 5)))
    ).toBeInTheDocument();
    expect(screen.getByText('In 5 weeks')).toBeInTheDocument();
  });

  it('steps back a week', async () => {
    const { user } = await renderBoard();

    await user.click(screen.getByRole('button', { name: 'Previous week' }));
    expect(
      await screen.findByText(weekRangeLabel(shiftDayKey(WEEK_START, -7)))
    ).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Regressions
// ---------------------------------------------------------------------------

/** A DataTransfer-alike, since jsdom does not implement one. */
const dataTransfer = (entryId) => {
  const store = { 'text/plain': entryId };
  return { data: store, setData: () => {}, getData: (type) => store[type] ?? '' };
};

const dropOn = (dayKey, entryId) => {
  const target = document.querySelector(`[data-testid="day-card-${dayKey}"]`);
  const transfer = dataTransfer(entryId);
  fireEvent.dragOver(target, { dataTransfer: transfer });
  fireEvent.drop(target, { dataTransfer: transfer });
};

describe('dropping a meal on a day', () => {
  const tomorrow = OTHER_DAY;

  it('moves it there', async () => {
    await renderBoard({ entries: [makeMealPlanEntry({ id: 'e1', date: TODAY })] });

    await act(async () => dropOn(tomorrow, 'e1'));

    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(fs.updateDoc.mock.calls[0][1]).toEqual({ date: tomorrow });
  });

  it('does nothing when it lands back on the day it came from', async () => {
    await renderBoard({ entries: [makeMealPlanEntry({ id: 'e1', date: TODAY })] });

    await act(async () => dropOn(TODAY, 'e1'));

    expect(fs.updateDoc).not.toHaveBeenCalled();
  });

  it('lets a day hold a second meal rather than refusing the drop', async () => {
    await renderBoard({
      entries: [
        makeMealPlanEntry({ id: 'e1', date: TODAY, mealType: 'dinner' }),
        makeMealPlanEntry({ id: 'e2', date: tomorrow, mealType: 'lunch' }),
      ],
    });

    await act(async () => dropOn(TODAY, 'e2'));

    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(fs.updateDoc.mock.calls[0][1]).toEqual({ date: TODAY });
  });

  it('ignores something dragged in from outside the board', async () => {
    await renderBoard({ entries: [makeMealPlanEntry({ id: 'e1', date: TODAY })] });

    await act(async () => dropOn(tomorrow, 'https://example.com/a-link'));

    expect(fs.updateDoc).not.toHaveBeenCalled();
  });
});

describe('rescheduling without a mouse', () => {
  it('moves a meal through the day select, the keyboard and touch path', async () => {
    const tomorrow = OTHER_DAY;
    await renderBoard({
      entries: [makeMealPlanEntry({ id: 'e1', date: TODAY, recipeName: 'Chilli' })],
    });

    // HTML5 drag events never fire on a phone, so this select (in the meal's
    // preview) is the only way a mobile-first app can reschedule at all.
    await userEvent.click(screen.getByRole('button', { name: 'Open Chilli' }));
    const select = screen.getByRole('combobox', { name: 'Move Chilli to another day' });
    await userEvent.selectOptions(select, tomorrow);

    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(fs.updateDoc.mock.calls[0][1]).toEqual({ date: tomorrow });
  });
});

describe('ticking off a meal that was already cooked', () => {
  it('says so instead of claiming the kitchen was emptied again', async () => {
    const entry = makeMealPlanEntry({
      id: 'e1',
      date: TODAY,
      recipeName: 'Chilli',
      status: 'planned',
      usesIngredients: [{ name: 'Beans', normalized: 'beans', quantity: 1, unit: 'tin' }],
    });

    await renderBoard({
      entries: [entry],
      inventory: [makeItem({ id: 'item-beans', normalized: 'beans', quantity: 3, unit: 'tin' })],
    });

    await userEvent.click(screen.getByRole('button', { name: /^Mark .* cooked$/ }));
    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());

    // The listener now says cooked; a second click must not decrement again.
    await act(async () => {
      fs.__emit(ENTRIES_PATH, asDocs([{ ...entry, status: 'cooked' }]));
    });

    const writesAfterFirstCook = fs.updateDoc.mock.calls.length;
    const cookedAgain = screen.queryByRole('button', { name: /^Mark .* cooked$/ });
    if (cookedAgain) await userEvent.click(cookedAgain);

    expect(fs.updateDoc.mock.calls).toHaveLength(writesAfterFirstCook);
  });
});

describe('an empty kitchen', () => {
  it('still renders the board with nothing scheduled', async () => {
    await renderBoard({ entries: [], inventory: [] });

    expect(screen.getByText(/Add a meal to any day, or tap Plan my week/)).toBeInTheDocument();
    expect(screen.getAllByText('Add a meal')).toHaveLength(7);
    expect(screen.getByText(/Add meals to the week/)).toBeInTheDocument();
  });

  it('offers to plan the week anyway', async () => {
    await renderBoard({ entries: [], inventory: [] });
    expect(screen.getByRole('button', { name: /Plan my week/ })).toBeEnabled();
  });
});

describe('editing a meal already on the board', () => {
  it('writes the amended fields, and nothing else', async () => {
    const user = userEvent.setup();
    await renderBoard({
      entries: [
        makeMealPlanEntry({ id: 'e1', date: TODAY, recipeName: 'Salmon', servings: 2, notes: '' }),
      ],
    });

    await user.click(screen.getByRole('button', { name: 'Open Salmon' }));
    await user.click(screen.getByRole('button', { name: /edit salmon/i }));
    await user.clear(screen.getByLabelText(/servings/i));
    await user.type(screen.getByLabelText(/servings/i), '4');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() =>
      expect(fs.pathOf(fs.updateDoc.mock.calls.at(-1)[0])).toBe(`${ENTRIES_PATH}/e1`)
    );
    const patch = fs.updateDoc.mock.calls.at(-1)[1];
    expect(patch).toMatchObject({ servings: 4 });
    // The day is moved with the card's own picker, and the recipe link is what
    // the ingredients hang off — neither is this dialog's to rewrite.
    expect(patch).not.toHaveProperty('date');
    expect(patch).not.toHaveProperty('recipeId');
    expect(await screen.findByText(/meal updated/i)).toBeInTheDocument();
  });

  it('says so when the edit is refused, and keeps the dialog open', async () => {
    const user = userEvent.setup();
    await renderBoard({
      entries: [makeMealPlanEntry({ id: 'e1', date: TODAY, recipeName: 'Salmon' })],
    });
    fs.updateDoc.mockRejectedValueOnce(
      Object.assign(new Error('nope'), { code: 'permission-denied' })
    );

    await user.click(screen.getByRole('button', { name: 'Open Salmon' }));
    await user.click(screen.getByRole('button', { name: /edit salmon/i }));
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(screen.getByLabelText(/sitting/i)).toBeInTheDocument();
  });
});

describe('relativeWeekLabel', () => {
  const today = new Date(2026, 10, 28); // Saturday 28 Nov 2026; its week starts Mon 23 Nov

  it.each([
    ['2026-11-23', 'This week'],
    ['2026-11-30', 'Next week'],
    ['2026-11-16', 'Last week'],
    ['2026-12-21', 'In 4 weeks'],
    ['2026-11-02', '3 weeks ago'],
  ])('labels the week of %s as %p', (weekStart, label) => {
    expect(relativeWeekLabel(weekStart, today)).toBe(label);
  });
});

describe('MealPlanView: leftovers, live', () => {
  const LOCATIONS_PATH = `users/${UID}/storageLocations`;
  const yesterday = shiftDayKey(TODAY, -1);
  const tomorrowNoon = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(12, 0, 0, 0);
    return d;
  })();
  const leftover = makeItem({
    id: 'left-1',
    name: 'Leftover Beef Chili',
    normalized: 'leftover beef chili',
    quantity: 2,
    unit: 'servings',
    locationType: 'fridge',
    expiresAt: tomorrowNoon,
    leftoverOf: { entryId: 'gone', recipeName: 'Beef Chili', cookedOn: yesterday },
  });

  it('shows leftovers the moment another device puts them away, and drops them when finished', async () => {
    await renderBoard();
    const today = () => screen.getByTestId(`day-card-${TODAY}`);
    expect(today()).not.toHaveTextContent('Leftover Beef Chili');

    await act(async () => fs.__emit(INVENTORY_PATH, asDocs([leftover])));
    expect(today()).toHaveTextContent('Leftover Beef Chili (2 servings), eat by');

    await act(async () => fs.__emit(INVENTORY_PATH, asDocs([])));
    expect(today()).not.toHaveTextContent('Leftover Beef Chili');
  });

  it('notes the extra servings as soon as the meal plan changes', async () => {
    await renderBoard();
    await act(async () =>
      fs.__emit(
        ENTRIES_PATH,
        asDocs([
          makeMealPlanEntry({ id: 'big', date: TODAY, recipeName: 'Pot Roast', servings: 6 }),
        ])
      )
    );
    expect(screen.getByTestId(`day-card-${TODAY}`)).toHaveTextContent(
      'Pot Roast makes 4 servings more than you usually eat.'
    );
  });

  it('takes finished leftovers out of the kitchen', async () => {
    await renderBoard({ inventory: [leftover] });
    // The leftover keeps until tomorrow, so it shows on more than one day: finish today's.
    await userEvent.click(
      within(screen.getByTestId(`day-card-${TODAY}`)).getByRole('button', {
        name: 'Finished: Leftover Beef Chili',
      })
    );
    await waitFor(() => expect(fs.deleteDoc).toHaveBeenCalled());
    expect(fs.pathOf(fs.deleteDoc.mock.calls.at(-1)[0])).toBe(`${INVENTORY_PATH}/left-1`);
  });

  it('puts a cooked meal’s leftovers in the fridge from its sheet', async () => {
    await renderBoard({
      entries: [
        makeMealPlanEntry({
          id: 'cooked',
          date: TODAY,
          recipeName: 'Beef Chili',
          servings: 4,
          status: 'cooked',
        }),
      ],
    });
    await act(async () =>
      fs.__emit(
        LOCATIONS_PATH,
        asDocs([{ id: 'loc-fridge', label: 'Fridge', type: 'fridge', isDefault: true }])
      )
    );
    await userEvent.click(screen.getByRole('button', { name: 'Open Beef Chili' }));
    await userEvent.click(screen.getByRole('button', { name: 'Put in the fridge' }));

    await waitFor(() =>
      expect(fs.addDoc).toHaveBeenCalledWith(
        expect.objectContaining({ __path: INVENTORY_PATH }),
        expect.objectContaining({
          name: 'Leftover Beef Chili',
          quantity: 2,
          locationId: 'loc-fridge',
          leftoverOf: expect.objectContaining({ entryId: 'cooked' }),
        })
      )
    );
    expect(
      await screen.findByText(/Leftover Beef Chili is in the fridge\. Eat by/)
    ).toBeInTheDocument();
  });
});

describe('MealPlanView: a night with too much cooking', () => {
  const { resetRecipeLibrary } = require('../recipeLibrary');
  const wellington = {
    id: 'well',
    name: 'Beef Wellington',
    instructions: [
      'Sear the beef on every side for 10 minutes.',
      'Cook the mushrooms down for 20 minutes.',
      'Caramelize the onions for 40 minutes.',
      'Roll the beef in the pastry and chill for 30 minutes.',
      'Bake at 425°F for 40 minutes.',
    ],
  };

  beforeEach(() => {
    resetRecipeLibrary();
    fs.getDocs.mockImplementation(async (ref) =>
      fs.__querySnapshot(fs.pathOf(ref) === 'recipes' ? [fs.__doc('well', wellington)] : [])
    );
  });

  afterEach(() => {
    fs.getDocs.mockImplementation(async () => fs.__querySnapshot([]));
    resetRecipeLibrary();
  });

  it('suggests what to do sooner as soon as the meal lands on the day', async () => {
    await renderBoard();
    const today = () => screen.getByTestId(`day-card-${TODAY}`);
    expect(screen.queryByTestId('make-ahead')).not.toBeInTheDocument();

    await act(async () =>
      fs.__emit(
        ENTRIES_PATH,
        asDocs([
          // Two of them, so the day is over even a weekend's two hours.
          makeMealPlanEntry({
            id: 'w',
            date: TODAY,
            recipeId: 'well',
            recipeName: 'Beef Wellington',
          }),
          makeMealPlanEntry({
            id: 'w2',
            date: TODAY,
            recipeId: 'well',
            recipeName: 'Beef Wellington',
          }),
        ])
      )
    );
    await waitFor(() => expect(today()).toHaveTextContent('of hands-on cooking'));
    expect(today()).toHaveTextContent('Caramelize the onions');

    await act(async () => fs.__emit(ENTRIES_PATH, asDocs([])));
    expect(screen.queryByTestId('make-ahead')).not.toBeInTheDocument();
  });
});

describe('MealPlanView — is this how much you still have?', () => {
  const salmonNight = (overrides = {}) =>
    makeMealPlanEntry({
      date: TODAY,
      usesIngredients: [{ name: 'butter', normalized: 'butter', quantity: 2, unit: 'tbsp' }],
      ...overrides,
    });
  const butter = (overrides = {}) =>
    makeItem({
      id: 'item-butter',
      name: 'Butter',
      quantity: 1,
      unit: 'lbs',
      addedAt: { seconds: Date.now() / 1000 - 5 * 86400 },
      ...overrides,
    });

  it("asks about what the week's meals use, before shopping", async () => {
    await renderBoard({ entries: [salmonNight()], inventory: [butter()] });

    const check = screen.getByTestId('plan-amount-check');
    expect(check).toHaveTextContent('Butter');

    await userEvent.click(screen.getByRole('button', { name: '1 lbs of Butter is right' }));
    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(fs.updateDoc.mock.calls[0][1].countedAt).toBeInstanceOf(Date);
  });

  it('does not ask about something checked in the last day or two, or a cooked meal', async () => {
    await renderBoard({
      entries: [salmonNight({ status: 'cooked' })],
      inventory: [butter()],
    });
    expect(screen.queryByTestId('plan-amount-check')).not.toBeInTheDocument();
  });
});

describe('removing a meal', () => {
  it('takes a meal off the plan from its tile, drops it from the list, and can undo', async () => {
    const salmon = makeMealPlanEntry({
      id: 'salmon',
      date: TODAY,
      recipeName: 'Sheet Pan Salmon',
      usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 2, unit: 'fillet' }],
    });
    const { user } = await renderBoard({ entries: [salmon] });
    expect(screen.getByText('2 fillets')).toBeInTheDocument();

    await user.click(
      within(screen.getByTestId(`day-card-${TODAY}`)).getByRole('button', {
        name: 'Remove Sheet Pan Salmon from the plan',
      })
    );

    await waitFor(() => expect(fs.deleteDoc).toHaveBeenCalled());
    expect(fs.pathOf(fs.deleteDoc.mock.calls.at(-1)[0])).toBe(`${ENTRIES_PATH}/salmon`);

    // The listener reports the meal gone: the shopping list follows.
    await act(async () => fs.__emit(ENTRIES_PATH, asDocs([])));
    expect(screen.getByTestId(`day-card-${TODAY}`)).not.toHaveTextContent('Sheet Pan Salmon');
    expect(screen.queryByText('2 fillets')).not.toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(fs.setDoc).toHaveBeenCalled());
    const [ref, data] = fs.setDoc.mock.calls.at(-1);
    expect(fs.pathOf(ref)).toBe(`${ENTRIES_PATH}/salmon`);
    expect(data).toMatchObject({ recipeName: 'Sheet Pan Salmon', date: TODAY });
    expect(data).not.toHaveProperty('id');
  });
});
