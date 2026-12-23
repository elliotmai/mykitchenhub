// This week as a cook sees it: a plate for every meal, the chosen day in full
// under the board, and what happens to the kitchen when dinner is ticked off.

import React from 'react';
import { act, fireEvent, waitFor, within } from '@testing-library/react';

import MealPlanView, { weekRangeLabel } from '../MealPlanView';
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
const renderBoard = async ({ entries = [], inventory = [], events = [] } = {}) => {
  const view = renderWithProviders(<MealPlanView />, { route: '/meal-plan' });

  await waitFor(() => expect(fs.onSnapshot).toHaveBeenCalled());
  await act(async () => {
    fs.__emit(ENTRIES_PATH, asDocs(entries));
    fs.__emit(INVENTORY_PATH, asDocs(inventory));
    fs.__emit('events', asDocs(events));
  });
  await screen.findByRole('button', { name: 'Plan my week' });
  return view;
};

/** The chosen day, in full under the board. */
const detail = () => screen.getByTestId('day-detail');
const plate = (id) => screen.getByTestId(`meal-entry-${id}`);
const fullDay = (key) =>
  new Date(`${key}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' });
/** In the open Change sheet: the button for a day and sitting. */
const moveTo = (key, row) =>
  within(screen.getByRole('dialog')).getByRole('button', {
    name: new RegExp(`^${fullDay(key)} ${row}`),
  });

describe('weekRangeLabel', () => {
  it('collapses a week inside one month', () => {
    expect(weekRangeLabel('2026-08-10')).toBe('Aug 10 – 16');
  });

  it('names both months when the week straddles them', () => {
    expect(weekRangeLabel('2026-08-31')).toBe('Aug 31 – Sep 6');
  });
});

describe('MealPlanView', () => {
  it('lays a table for seven days and opens on today', async () => {
    await renderBoard();

    const days = within(screen.getByTestId('week-board')).getAllByRole('button', { pressed: true });
    expect(days).toHaveLength(1);
    expect(days[0]).toHaveAccessibleName(/, today$/);
    expect(document.querySelectorAll('.week-board__day')).toHaveLength(7);
    expect(within(detail()).getByRole('heading', { name: /^Today/ })).toBeInTheDocument();
  });

  it('puts a planned meal on its day, as a plate and in full', async () => {
    await renderBoard({
      entries: [makeMealPlanEntry({ id: 'e1', date: TODAY, recipeName: 'Sheet Pan Salmon' })],
    });

    expect(plate('e1')).toHaveAccessibleName(`${fullDay(TODAY)} dinner: Sheet Pan Salmon`);
    expect(within(detail()).getByRole('heading', { name: 'Sheet Pan Salmon' })).toBeInTheDocument();
  });

  it('opens another day from the board, and steps from day to day', async () => {
    const { user } = await renderBoard({
      entries: [makeMealPlanEntry({ id: 'e1', date: OTHER_DAY, recipeName: 'Chili' })],
    });
    await user.click(plate('e1'));
    expect(within(detail()).getByRole('heading', { name: 'Chili' })).toBeInTheDocument();

    await user.click(
      within(detail()).getByRole('button', {
        name: OTHER_DAY > TODAY ? 'Day before' : 'Day after',
      })
    );
    expect(within(detail()).getByRole('heading', { name: /^Today/ })).toBeInTheDocument();
  });

  it('steps past the end of the week into the next one', async () => {
    const { user } = await renderBoard();
    const last = shiftDayKey(WEEK_START, 6);
    await user.click(
      screen.getByRole('button', { name: new RegExp(`^Sunday ${Number(last.slice(8))} `) })
    );
    await user.click(within(detail()).getByRole('button', { name: 'Day after' }));
    expect(await screen.findByText(weekRangeLabel(shiftDayKey(WEEK_START, 7)))).toBeInTheDocument();
    expect(within(detail()).getByRole('heading', { name: /^Monday/ })).toBeInTheDocument();
  });

  it('invites the cook to start when the week is empty', async () => {
    await renderBoard();
    expect(screen.getByText(/Tap a \+ to add a meal, or let Plan my week/)).toBeInTheDocument();
    expect(within(detail()).getByText('Nothing planned yet.')).toBeInTheDocument();
    expect(screen.getByText('You have everything for this week.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Plan my week' })).toBeEnabled();
  });

  it('says what is still to buy, with the way to the list', async () => {
    await renderBoard({
      entries: [
        makeMealPlanEntry({
          date: TODAY,
          usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 2, unit: 'fillet' }],
        }),
      ],
    });

    const box = screen.getByRole('heading', { name: 'Still to buy' }).closest('section');
    expect(within(box).getByText('Salmon')).toBeInTheDocument();
    expect(within(box).getByText('2 fillets')).toBeInTheDocument();
    expect(within(box).getByRole('link', { name: 'Open the list' })).toHaveAttribute(
      'href',
      '/shopping-list'
    );
  });

  it('does not ask for what the kitchen already has', async () => {
    await renderBoard({
      entries: [
        makeMealPlanEntry({
          date: TODAY,
          usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 1, unit: 'fillet' }],
        }),
      ],
      inventory: [makeItem({ name: 'Salmon', normalized: 'salmon', quantity: 4, unit: 'fillet' })],
    });

    expect(screen.getByText('You have everything for this week.')).toBeInTheDocument();
  });

  it('says what to eat first', async () => {
    await renderBoard({
      inventory: Array.from({ length: 5 }, (_, i) =>
        makeItem({ id: `i${i}`, name: `Spinach ${i}`, expiresAt: new Date() })
      ),
    });
    const box = screen.getByRole('heading', { name: 'Eat these first' }).closest('section');
    expect(within(box).getAllByRole('listitem')).toHaveLength(4);
    expect(within(box).getByRole('link', { name: 'See all 5' })).toHaveAttribute(
      'href',
      '/waste-alerts'
    );
  });

  it('keeps a line of your own about the day', async () => {
    const { user } = await renderBoard();
    await user.type(within(detail()).getByLabelText('Note for today'), 'Late soccer{Enter}');
    await waitFor(() => expect(fs.setDoc).toHaveBeenCalled());
    expect(JSON.stringify(fs.setDoc.mock.calls.at(-1)[1])).toContain('Late soccer');
  });

  it('surfaces a listener failure', async () => {
    await renderBoard();

    await act(async () => {
      fs.__emitError(ENTRIES_PATH, new Error('permission denied'));
    });

    expect(await screen.findByText(/couldn.t load your meal plan/i)).toBeInTheDocument();
  });
});

describe('adding a meal', () => {
  it('adds it to the day and sitting the cook tapped', async () => {
    const { user } = await renderBoard();

    await user.click(within(detail()).getByRole('button', { name: 'Add dinner' }));
    await screen.findByRole('dialog');

    await user.type(screen.getByLabelText('What are you cooking?'), 'Leftover chili');
    await user.click(screen.getByRole('button', { name: 'Add to plan' }));

    await waitFor(() => expect(fs.addDoc).toHaveBeenCalled());
    expect(fs.addDoc.mock.calls[0][1]).toMatchObject({
      recipeName: 'Leftover chili',
      status: 'planned',
      source: 'manual',
      date: TODAY,
      mealType: 'dinner',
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
    expect(
      await screen.findByText(/Sheet Pan Salmon cooked\. Salmon taken out of your kitchen/)
    ).toBeInTheDocument();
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

    // The new meals arrive on the board, to keep or not.
    await act(async () => {
      fs.__emit(
        ENTRIES_PATH,
        asDocs([
          makeMealPlanEntry({
            id: 'ai-1',
            date: TODAY,
            recipeName: 'Spinach Frittata',
            source: 'ai',
          }),
        ])
      );
    });
    expect(await screen.findByTestId('new-plan')).toHaveTextContent('1 new meal on the board');
    await user.click(screen.getByRole('button', { name: 'Keep them' }));
    expect(screen.queryByTestId('new-plan')).not.toBeInTheDocument();
  });

  it('takes the whole new plan back in one tap', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({ data: generated });
    const { user } = await renderBoard();
    await user.click(screen.getByRole('button', { name: /Plan my week/ }));
    await user.click(await screen.findByRole('button', { name: /^Plan \d+ dinners?$/ }));
    await act(async () => {
      fs.__emit(
        ENTRIES_PATH,
        asDocs([makeMealPlanEntry({ id: 'ai-1', date: TODAY, source: 'ai' })])
      );
    });
    await user.click(
      within(await screen.findByTestId('new-plan')).getByRole('button', { name: 'Undo' })
    );
    await waitFor(() => expect(fs.deleteDoc).toHaveBeenCalled());
    expect(fs.pathOf(fs.deleteDoc.mock.calls.at(-1)[0])).toBe(`${ENTRIES_PATH}/ai-1`);
    expect(await screen.findByText('Your week is back as it was.')).toBeInTheDocument();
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

  it('only offers "This week" when away from it', async () => {
    const { user } = await renderBoard();

    expect(screen.queryByRole('button', { name: 'This week' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next week' }));
    expect(await screen.findByRole('button', { name: 'This week' })).toBeInTheDocument();
  });

  it('jumps to the week of any date picked from the calendar', async () => {
    await renderBoard();

    const target = shiftDayKey(WEEK_START, 7 * 5 + 3);
    fireEvent.change(screen.getByLabelText('Go to the week of a date'), {
      target: { value: target },
    });

    expect(
      await screen.findByText(weekRangeLabel(shiftDayKey(WEEK_START, 7 * 5)))
    ).toBeInTheDocument();
    // The day that was asked for, not just its week.
    expect(within(detail()).getByRole('heading', { name: /^Thursday/ })).toBeInTheDocument();
  });

  it('steps back a week', async () => {
    const { user } = await renderBoard();

    await user.click(screen.getByRole('button', { name: 'Previous week' }));
    expect(
      await screen.findByText(weekRangeLabel(shiftDayKey(WEEK_START, -7)))
    ).toBeInTheDocument();
  });
});

/** jsdom has no PointerEvent, so the coordinates are put on a plain event. */
const pointer = (el, type, x, y, pointerType = 'mouse') => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { button: 0, pointerId: 1, pointerType, clientX: x, clientY: y });
  fireEvent(el, event);
};

describe('moving a plate', () => {
  // The board is 1000 wide in jsdom: 104 of labels, then seven columns.
  const column = (key) => {
    const day = Math.round((new Date(`${key}T12:00`) - new Date(`${WEEK_START}T12:00`)) / 864e5);
    return 104 + ((1000 - 128) / 7) * (day + 0.5);
  };

  const drag = (id, fromKey, toKey, pointerType) => {
    const el = plate(id);
    pointer(el, 'pointerdown', column(fromKey), 300, pointerType);
    pointer(el, 'pointermove', column(fromKey) + 12, 300, pointerType);
    pointer(el, 'pointermove', column(toKey), 300, pointerType);
    pointer(el, 'pointerup', column(toKey), 300, pointerType);
  };

  it.each(['mouse', 'touch'])('drags it to another day with a %s', async (pointerType) => {
    await renderBoard({
      entries: [makeMealPlanEntry({ id: 'e1', date: TODAY, recipeName: 'Chili' })],
    });
    await act(async () => drag('e1', TODAY, OTHER_DAY, pointerType));

    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(fs.updateDoc.mock.calls[0][1]).toMatchObject({ date: OTHER_DAY });
    expect(
      await screen.findByText(`Chili is now ${fullDay(OTHER_DAY)} dinner.`)
    ).toBeInTheDocument();
  });

  it('leaves it alone when it is put back where it was', async () => {
    await renderBoard({ entries: [makeMealPlanEntry({ id: 'e1', date: TODAY })] });
    await act(async () => drag('e1', TODAY, TODAY));
    expect(fs.updateDoc).not.toHaveBeenCalled();
  });

  it('lets a finger scroll the page over a plate', async () => {
    await renderBoard({ entries: [makeMealPlanEntry({ id: 'e1', date: TODAY })] });
    const el = plate('e1');
    pointer(el, 'pointerdown', column(TODAY), 300, 'touch');
    pointer(el, 'pointermove', column(TODAY), 330, 'touch');
    pointer(el, 'pointermove', column(OTHER_DAY), 330, 'touch');
    pointer(el, 'pointerup', column(OTHER_DAY), 330, 'touch');
    expect(fs.updateDoc).not.toHaveBeenCalled();
  });

  it('moves without dragging, from the meal’s own menu', async () => {
    const { user } = await renderBoard({
      entries: [makeMealPlanEntry({ id: 'e1', date: TODAY, recipeName: 'Chili' })],
    });
    await user.click(screen.getByRole('button', { name: 'Change Chili' }));
    await user.click(moveTo(OTHER_DAY, 'lunch'));

    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(fs.updateDoc.mock.calls[0][1]).toEqual({ date: OTHER_DAY, mealType: 'lunch' });
  });

  it('trades places with the meal that is there, and can undo or keep both', async () => {
    const { user } = await renderBoard({
      entries: [
        makeMealPlanEntry({ id: 'e1', date: TODAY, recipeName: 'Chili' }),
        makeMealPlanEntry({ id: 'e2', date: OTHER_DAY, recipeName: 'Tacos' }),
      ],
    });
    await user.click(screen.getByRole('button', { name: 'Change Chili' }));
    await user.click(moveTo(OTHER_DAY, 'dinner'));

    const moves = () =>
      fs.updateDoc.mock.calls.map(([ref, data]) => [fs.pathOf(ref).split('/').pop(), data.date]);
    await waitFor(() =>
      expect(moves()).toEqual([
        ['e1', OTHER_DAY],
        ['e2', TODAY],
      ])
    );
    expect(await screen.findByText(/and Tacos took its place/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: `Keep both on ${fullDay(OTHER_DAY)}` }));
    await waitFor(() => expect(moves().at(-1)).toEqual(['e2', OTHER_DAY]));
  });

  it('says so when it could not be moved', async () => {
    const { user } = await renderBoard({
      entries: [makeMealPlanEntry({ id: 'e1', date: TODAY, recipeName: 'Chili' })],
    });
    fs.updateDoc.mockRejectedValueOnce(new Error('offline'));
    await user.click(screen.getByRole('button', { name: 'Change Chili' }));
    await user.click(moveTo(OTHER_DAY, 'dinner'));
    expect(await screen.findByText(/couldn.t move|could not move/i)).toBeInTheDocument();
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

describe('editing a meal already on the board', () => {
  it('writes the amended fields, and nothing else', async () => {
    const user = userEvent.setup();
    await renderBoard({
      entries: [
        makeMealPlanEntry({ id: 'e1', date: TODAY, recipeName: 'Salmon', servings: 2, notes: '' }),
      ],
    });

    await user.click(screen.getByRole('button', { name: 'Change Salmon' }));
    await user.click(screen.getByRole('button', { name: /more servings/i }));
    await user.click(screen.getByRole('button', { name: /more servings/i }));
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() =>
      expect(fs.pathOf(fs.updateDoc.mock.calls.at(-1)[0])).toBe(`${ENTRIES_PATH}/e1`)
    );
    const patch = fs.updateDoc.mock.calls.at(-1)[1];
    expect(patch).toMatchObject({ servings: 4 });
    // The day has its own buttons, and the recipe link is what the ingredients
    // hang off: neither is this form's to rewrite.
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

    await user.click(screen.getByRole('button', { name: 'Change Salmon' }));
    await user.type(screen.getByLabelText('Note'), 'Use the big dish');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(screen.getByLabelText('Note')).toHaveValue('Use the big dish');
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
    const today = detail;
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
    expect(within(detail()).getByTestId('meal-portions')).toHaveTextContent('Place 4 more');
  });

  it('puts the portions to spare on another day, with their share of the shopping', async () => {
    const { user } = await renderBoard({
      entries: [
        makeMealPlanEntry({
          id: 'big',
          date: WEEK_START > TODAY ? WEEK_START : TODAY,
          recipeName: 'Pot Roast',
          servings: 6,
          usesIngredients: [{ name: 'Chuck', normalized: 'chuck', quantity: 3, unit: 'lb' }],
        }),
      ],
    });
    await user.click(within(detail()).getByRole('button', { name: /Place 4 more/ }));
    const sheet = screen.getByRole('dialog');
    const days = sheet.querySelector('.pick-row');
    await user.click(within(days).getAllByRole('button')[0]);
    await user.click(within(sheet).getByRole('button', { name: /^Put it on .* lunch$/ }));

    await waitFor(() => expect(fs.addDoc).toHaveBeenCalled());
    expect(fs.addDoc.mock.calls.at(-1)[1]).toMatchObject({ recipeName: 'Pot Roast' });
    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    const eaten = fs.addDoc.mock.calls.at(-1)[1].servings;
    expect(fs.updateDoc.mock.calls.at(-1)[1].servings).toBe(6 - eaten);
  });

  it('draws tonight’s leftovers to the day they are eaten, and ticks them as eaten', async () => {
    const first = OTHER_DAY > TODAY ? TODAY : OTHER_DAY;
    const then = first === TODAY ? OTHER_DAY : TODAY;
    const meal = (id, date, overrides = {}) =>
      makeMealPlanEntry({ id, date, recipeId: 'r1', recipeName: 'Beef Chili', ...overrides });
    const { user } = await renderBoard({ entries: [meal('a', first), meal('b', then)] });

    expect(plate('b')).toHaveAccessibleName(`${fullDay(then)} dinner: leftover Beef Chili`);
    expect(screen.getByText(/Leftovers for later/)).toBeInTheDocument();
    await user.click(plate('b'));
    expect(detail()).toHaveTextContent(`Leftovers from ${fullDay(first)}`);
    await user.click(within(detail()).getByRole('button', { name: 'We ate it' }));
    expect(await screen.findByText('Beef Chili eaten.')).toBeInTheDocument();
  });

  it('takes finished leftovers out of the kitchen', async () => {
    await renderBoard({ inventory: [leftover] });
    // The leftover keeps until tomorrow, so it shows on more than one day: finish today's.
    await userEvent.click(
      within(detail()).getByRole('button', { name: 'Finished: Leftover Beef Chili' })
    );
    await waitFor(() => expect(fs.deleteDoc).toHaveBeenCalled());
    expect(fs.pathOf(fs.deleteDoc.mock.calls.at(-1)[0])).toBe(`${INVENTORY_PATH}/left-1`);
  });

  it('puts a cooked meal’s leftovers in the fridge from the day', async () => {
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
    const today = detail;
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

describe('MealPlanView: still have this?', () => {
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

    const check = screen.getByTestId('still-have');
    expect(check).toHaveTextContent('Butter, 1 lb');

    await userEvent.click(within(check).getByRole('button', { name: 'Yes' }));
    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(fs.updateDoc.mock.calls[0][1].countedAt).toBeInstanceOf(Date);
    expect(fs.updateDoc.mock.calls[0][1]).not.toHaveProperty('quantity');
    expect(screen.queryByTestId('still-have')).not.toBeInTheDocument();
  });

  it('takes "less" as a fraction, and "all gone" as none', async () => {
    await renderBoard({
      entries: [salmonNight()],
      inventory: [butter(), butter({ id: 'item-2', name: 'Butter sticks' })],
    });
    const check = screen.getByTestId('still-have');
    await userEvent.click(within(check).getByRole('button', { name: 'Less' }));
    await userEvent.click(within(check).getByRole('button', { name: '½ lb' }));
    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(fs.updateDoc.mock.calls[0][1].quantity).toBe(0.5);
  });

  it('keeps the question and says why when it does not save', async () => {
    await renderBoard({ entries: [salmonNight()], inventory: [butter()] });
    fs.updateDoc.mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'All gone' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByTestId('still-have')).toBeInTheDocument();
  });

  it('stops asking for the day after "Not now"', async () => {
    await renderBoard({ entries: [salmonNight()], inventory: [butter()] });
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByTestId('still-have')).not.toBeInTheDocument();
    window.localStorage.clear();
  });

  it('does not ask about something checked in the last day or two, or a cooked meal', async () => {
    await renderBoard({
      entries: [salmonNight({ status: 'cooked' })],
      inventory: [butter()],
    });
    expect(screen.queryByTestId('still-have')).not.toBeInTheDocument();
  });
});

describe('removing a meal', () => {
  it('takes a meal off the plan, drops it from the list, and can undo', async () => {
    const salmon = makeMealPlanEntry({
      id: 'salmon',
      date: TODAY,
      recipeName: 'Sheet Pan Salmon',
      usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 2, unit: 'fillet' }],
    });
    const { user } = await renderBoard({ entries: [salmon] });
    expect(screen.getByText('2 fillets')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Change Sheet Pan Salmon' }));
    await user.click(screen.getByRole('button', { name: 'Remove Sheet Pan Salmon' }));

    await waitFor(() => expect(fs.deleteDoc).toHaveBeenCalled());
    expect(fs.pathOf(fs.deleteDoc.mock.calls.at(-1)[0])).toBe(`${ENTRIES_PATH}/salmon`);

    // The listener reports the meal gone: the shopping list follows.
    await act(async () => fs.__emit(ENTRIES_PATH, asDocs([])));
    expect(detail()).not.toHaveTextContent('Sheet Pan Salmon');
    expect(screen.queryByText('2 fillets')).not.toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(fs.setDoc).toHaveBeenCalled());
    const [ref, data] = fs.setDoc.mock.calls.at(-1);
    expect(fs.pathOf(ref)).toBe(`${ENTRIES_PATH}/salmon`);
    expect(data).toMatchObject({ recipeName: 'Sheet Pan Salmon', date: TODAY });
    expect(data).not.toHaveProperty('id');
  });
});

describe('events on the week', () => {
  const party = {
    id: 'party',
    name: 'Game night',
    days: [{ id: 'd1', name: 'Game night', date: TODAY, status: 'Not Started', menu: [] }],
  };

  it('is that day’s dinner, with the way to its menu, and is listed as coming up', async () => {
    await renderBoard({ events: [party] });
    expect(plate('event:party:d1')).toHaveAccessibleName(`${fullDay(TODAY)} dinner: Game night`);
    const links = screen.getAllByRole('link', { name: /Game night/ });
    links.forEach((link) => expect(link).toHaveAttribute('href', '/events?event=party'));
    expect(screen.getByRole('heading', { name: 'Coming up' })).toBeInTheDocument();
  });

  it('leaves a planned dinner on the table', async () => {
    await renderBoard({
      events: [party],
      entries: [makeMealPlanEntry({ id: 'e1', date: TODAY, recipeName: 'Chili' })],
    });
    expect(plate('e1')).toBeInTheDocument();
    expect(screen.queryByTestId('meal-entry-event:party:d1')).not.toBeInTheDocument();
  });
});
