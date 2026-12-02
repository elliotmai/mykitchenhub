// The day card is where a cook actually moves dinner around and ticks it off,
// so these tests are written around those two actions.

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import DayCard, { DRAG_TYPE } from '../DayCard';
import { buildWeekDays } from '../../../hooks/useMealPlan';
import { makeMealPlanEntry } from '../../../test-utils/factories';

const days = buildWeekDays('2026-08-10', '2026-08-12');
const monday = days[0];

/** A DataTransfer-alike, since jsdom does not implement one. */
const dataTransfer = (initial = {}) => {
  const store = { ...initial };
  return {
    data: store,
    setData: (type, value) => {
      store[type] = value;
    },
    getData: (type) => store[type] ?? '',
  };
};

const renderDay = (props = {}) =>
  render(
    <DayCard
      day={monday}
      entries={[]}
      onAdd={jest.fn()}
      onOpen={jest.fn()}
      onCook={jest.fn()}
      onDropMeal={jest.fn()}
      {...props}
    />
  );

describe('DayCard content', () => {
  it('names the day and its date', () => {
    renderDay();
    expect(screen.getByText('Mon')).toBeInTheDocument();
    expect(screen.getByText(/10/)).toBeInTheDocument();
  });

  it('offers to add a meal when nothing is planned', () => {
    renderDay();
    expect(screen.getByText('Add a meal')).toBeInTheDocument();
  });

  it('lists the meals with their type and servings', () => {
    renderDay({
      entries: [makeMealPlanEntry({ recipeName: 'Sheet Pan Salmon', servings: 4 })],
    });

    expect(screen.getByText('Sheet Pan Salmon')).toBeInTheDocument();
    expect(screen.getByText('Dinner, 4 servings')).toBeInTheDocument();
  });

  it('shows the recipe photo and cooking time from the library', () => {
    const recipe = {
      id: 'r1',
      name: 'Salmon',
      imageUrl: 'https://x/salmon.jpg',
      prepTime: 10,
      cookTime: 25,
    };
    const { container } = renderDay({
      entries: [makeMealPlanEntry({ recipeId: 'r1', recipeName: 'Salmon', servings: 2 })],
      recipesById: new Map([['r1', recipe]]),
    });

    expect(screen.getByText('Dinner, 2 servings, 35 min')).toBeInTheDocument();
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://x/salmon.jpg');
  });

  it('uses the singular for a meal for one', () => {
    renderDay({ entries: [makeMealPlanEntry({ servings: 1 })] });
    expect(screen.getByText(/, 1 serving$/)).toBeInTheDocument();
  });

  it('says where a meal came from when it was not scheduled by hand', () => {
    renderDay({ entries: [makeMealPlanEntry({ source: 'hellofresh' })] });
    expect(screen.getByText('From your HelloFresh box')).toBeInTheDocument();
  });

  it('explains a waste-prevention suggestion', () => {
    renderDay({ entries: [makeMealPlanEntry({ source: 'waste-prevention' })] });
    expect(screen.getByText(/about to expire/)).toBeInTheDocument();
  });

  it("names the Let's Eat day a meal came from", () => {
    renderDay({
      entries: [makeMealPlanEntry({ source: 'lets-eat', letsEat: { dayName: 'Thanksgiving' } })],
    });
    expect(screen.getByText("From Let's Eat: Thanksgiving")).toBeInTheDocument();
  });

  it('marks today', () => {
    renderDay({ day: days.find((d) => d.isToday) });
    expect(screen.getByText('Today')).toBeInTheDocument();
  });
});

describe('DayCard actions', () => {
  it('adds a meal on this day', async () => {
    const onAdd = jest.fn();
    renderDay({ onAdd });

    await userEvent.click(screen.getByRole('button', { name: /Add a meal on Mon 10/ }));
    expect(onAdd).toHaveBeenCalledWith('2026-08-10');
  });

  it('marks a meal cooked with one tap', async () => {
    const onCook = jest.fn();
    const entry = makeMealPlanEntry({ recipeName: 'Sheet Pan Salmon' });
    renderDay({ entries: [entry], onCook });

    await userEvent.click(screen.getByRole('button', { name: 'Mark Sheet Pan Salmon cooked' }));
    expect(onCook).toHaveBeenCalledWith(entry);
  });

  it('opens the meal when its tile is tapped', async () => {
    const onOpen = jest.fn();
    const entry = makeMealPlanEntry({ recipeName: 'Sheet Pan Salmon' });
    renderDay({ entries: [entry], onOpen });

    await userEvent.click(screen.getByRole('button', { name: 'Open Sheet Pan Salmon' }));
    expect(onOpen).toHaveBeenCalledWith(entry);
  });

  it('offers no cook tick once a meal is cooked', () => {
    renderDay({ entries: [makeMealPlanEntry({ status: 'cooked', recipeName: 'Salmon' })] });

    expect(screen.getByText('Cooked')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark Salmon cooked' })).not.toBeInTheDocument();
  });
});

describe('DayCard drag and drop', () => {
  it('carries the entry id when a meal starts being dragged', () => {
    const entry = makeMealPlanEntry({ id: 'entry-7' });
    renderDay({ entries: [entry] });

    const transfer = dataTransfer();
    fireEvent.dragStart(screen.getByTestId('meal-entry-entry-7'), { dataTransfer: transfer });

    expect(transfer.getData(DRAG_TYPE)).toBe('entry-7');
  });

  it('reschedules the dropped meal onto this day', () => {
    const onDropMeal = jest.fn();
    renderDay({ onDropMeal });

    fireEvent.drop(screen.getByTestId('day-card-2026-08-10'), {
      dataTransfer: dataTransfer({ [DRAG_TYPE]: 'entry-7' }),
    });

    expect(onDropMeal).toHaveBeenCalledWith('entry-7', '2026-08-10');
  });

  it('falls back to text/plain, which is what some browsers hand over', () => {
    const onDropMeal = jest.fn();
    renderDay({ onDropMeal });

    fireEvent.drop(screen.getByTestId('day-card-2026-08-10'), {
      dataTransfer: dataTransfer({ 'text/plain': 'entry-9' }),
    });

    expect(onDropMeal).toHaveBeenCalledWith('entry-9', '2026-08-10');
  });

  it('ignores a drop that carries nothing', () => {
    const onDropMeal = jest.fn();
    renderDay({ onDropMeal });

    fireEvent.drop(screen.getByTestId('day-card-2026-08-10'), { dataTransfer: dataTransfer() });
    expect(onDropMeal).not.toHaveBeenCalled();
  });

  it('does not let a cooked meal be dragged away', () => {
    renderDay({ entries: [makeMealPlanEntry({ id: 'entry-1', status: 'cooked' })] });
    expect(screen.getByTestId('meal-entry-entry-1')).toHaveAttribute('draggable', 'false');
  });
});

// ---------------------------------------------------------------------------
// Regressions
// ---------------------------------------------------------------------------

describe('a meal that is no longer for dinner', () => {
  it('shows a skipped meal as settled rather than still on the menu', () => {
    renderDay({ entries: [makeMealPlanEntry({ recipeName: 'Chilli', status: 'skipped' })] });

    expect(screen.getByText('Skipped')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cooked$/ })).not.toBeInTheDocument();
  });

  it('cannot be dragged to another day', () => {
    const { container } = renderDay({
      entries: [makeMealPlanEntry({ id: 'e1', status: 'skipped' })],
    });

    expect(container.querySelector('[data-testid="meal-entry-e1"]')).toHaveAttribute(
      'draggable',
      'false'
    );
  });
});

describe('while one meal is being logged', () => {
  const twoMeals = [
    makeMealPlanEntry({ id: 'a', recipeName: 'Chilli' }),
    makeMealPlanEntry({ id: 'b', recipeName: 'Soup' }),
  ];

  it('only that meal’s button waits', () => {
    renderDay({ entries: twoMeals, busyEntryId: 'a' });

    const buttons = screen.getAllByRole('button', { name: /^Mark .* cooked$/ });
    expect(buttons[0]).toBeDisabled();
    expect(buttons[1]).toBeEnabled();
  });
});

describe('DayCard notes: leftovers and an overloaded night', () => {
  it('lists the leftovers to eat, with a way to say they are finished', async () => {
    const onFinishLeftover = jest.fn();
    renderDay({
      leftovers: [
        {
          id: 'fridge:i1',
          kind: 'fridge',
          itemId: 'i1',
          name: 'Leftover Beef Chili',
          text: 'Leftover Beef Chili (2 servings), eat by Thu, Dec 3.',
        },
      ],
      onFinishLeftover,
    });
    expect(screen.getByTestId('leftover-note')).toHaveTextContent(
      'Leftover Beef Chili (2 servings), eat by Thu, Dec 3.'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Finished: Leftover Beef Chili' }));
    expect(onFinishLeftover).toHaveBeenCalledWith('i1');
  });

  it('says "Thrown out" for leftovers past their day', () => {
    renderDay({
      leftovers: [
        {
          id: 'fridge:i1',
          itemId: 'i1',
          name: 'Leftover Rice',
          urgent: true,
          expired: true,
          text: 'Leftover Rice is past its eat-by day. Throw it out.',
        },
      ],
      onFinishLeftover: jest.fn(),
    });
    expect(screen.getByRole('button', { name: 'Thrown out: Leftover Rice' })).toBeInTheDocument();
    expect(screen.getByTestId('leftover-note')).toHaveClass('is-urgent');
  });

  it('shows a planned note with nothing to tap', () => {
    renderDay({
      leftovers: [{ id: 'twice:a', kind: 'planned', text: 'Cook once for Wednesday too.' }],
      onFinishLeftover: jest.fn(),
    });
    expect(screen.getByText('Cook once for Wednesday too.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Finished/ })).not.toBeInTheDocument();
  });

  it('says how long the night is and what to do sooner', () => {
    renderDay({
      makeAhead: {
        handsOn: 95,
        capacity: 60,
        tips: [
          {
            id: 'w:onions',
            recipeName: 'Beef Wellington',
            title: 'Caramelize the onions',
            when: 'on Sunday',
            saves: 40,
          },
          {
            id: 'c:whole',
            recipeName: 'Beef Chili',
            title: 'Make the Beef Chili',
            when: 'up to 3 days ahead',
            saves: 0,
          },
        ],
      },
    });
    const block = screen.getByTestId('make-ahead');
    expect(block).toHaveTextContent(
      'About 1 hr 35 min of hands-on cooking, more than the 1 hr a weeknight usually has.'
    );
    expect(block).toHaveTextContent(
      'Caramelize the onions on Sunday, for Beef Wellington. Saves about 40 min.'
    );
    expect(block).toHaveTextContent('Make the Beef Chili up to 3 days ahead.');
    expect(block).not.toHaveTextContent('Saves about 0');
  });

  it('shows nothing extra on an ordinary day', () => {
    renderDay();
    expect(screen.queryByTestId('make-ahead')).not.toBeInTheDocument();
    expect(screen.queryByTestId('leftover-note')).not.toBeInTheDocument();
  });
});

describe('DayCard remove', () => {
  it('removes a meal straight from its tile', async () => {
    const onRemove = jest.fn();
    const entry = makeMealPlanEntry({ recipeName: 'Sheet Pan Salmon' });
    renderDay({ entries: [entry], onRemove });

    await userEvent.click(
      screen.getByRole('button', { name: 'Remove Sheet Pan Salmon from the plan' })
    );
    expect(onRemove).toHaveBeenCalledWith(entry);
  });

  it('also offers remove on a meal already cooked', () => {
    renderDay({
      entries: [makeMealPlanEntry({ recipeName: 'Beef Chili', status: 'cooked' })],
      onRemove: jest.fn(),
    });
    expect(screen.getByRole('button', { name: 'Remove Beef Chili from the plan' })).toBeEnabled();
  });
});
