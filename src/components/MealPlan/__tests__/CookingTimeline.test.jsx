// The cooking timeline sheet: serve time in, the day's steps out, by phase.

import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';

import CookingTimeline, { serveDate } from '../CookingTimeline';
import DayCard from '../DayCard';
import { buildWeekDays } from '../../../hooks/useMealPlan';
import { makeMealPlanEntry, makeRecipe } from '../../../test-utils/factories';

const chicken = makeRecipe({
  id: 'chicken',
  name: 'Grilled Chicken',
  instructions: ['Marinate the chicken overnight.', 'Grill 12 minutes, turning once.'],
});
const potatoes = makeRecipe({
  id: 'potatoes',
  name: 'Roast Potatoes',
  instructions: ['Cut the potatoes into chunks.', 'Toss with oil and roast at 425°F 40 minutes.'],
});

it('reads a serve time on a local day', () => {
  expect(serveDate('2026-12-05', '18:30')).toEqual(new Date(2026, 11, 5, 18, 30));
  expect(serveDate('2026-12-05', '')).toBeNull();
  expect(serveDate('', '18:30')).toBeNull();
});

describe('CookingTimeline', () => {
  const renderSheet = () =>
    render(
      <CookingTimeline
        show
        onHide={jest.fn()}
        dayKey="2026-12-05"
        dayLabel="Saturday, 5 December"
        recipes={[chicken, potatoes]}
      />
    );

  it('plans back from the serve time, by phase, with the long wait first', () => {
    renderSheet();
    expect(
      screen.getByRole('heading', { name: 'Timeline for Saturday, 5 December' })
    ).toBeVisible();
    expect(screen.getByLabelText('Eat at')).toHaveValue('18:30');
    expect(screen.getByTestId('timeline-first-wait')).toHaveTextContent(
      /Start this first, by Fri .*Marinate the chicken overnight \(Grilled Chicken\)/
    );
    expect(screen.getByRole('heading', { name: 'The day before' })).toBeInTheDocument();
    expect(screen.getByText('Heat the oven to 425°F')).toBeInTheDocument();
    expect(screen.getAllByText('Walk away').length).toBeGreaterThan(0);
    expect(screen.getByText(/Times marked “about” are guesses/)).toBeInTheDocument();
  });

  it('moves the whole plan when the serve time changes', () => {
    renderSheet();
    const summary = () => screen.getByText(/to eat at/).textContent;
    const before = summary();
    fireEvent.change(screen.getByLabelText('Eat at'), { target: { value: '19:30' } });
    expect(summary()).not.toBe(before);
    expect(summary()).toMatch(/to eat at 7:30/);
  });

  it('says what to do when nothing has steps', () => {
    render(
      <CookingTimeline
        show
        onHide={jest.fn()}
        dayKey="2026-12-05"
        dayLabel="Saturday"
        recipes={[makeRecipe({ name: 'Takeout', instructions: [] })]}
      />
    );
    expect(screen.getByText(/None of these meals have steps saved/)).toBeInTheDocument();
  });
});

describe('the day card opens it', () => {
  const [day] = buildWeekDays('2026-11-30', '2026-11-30');
  const byId = new Map([[chicken.id, chicken]]);

  it('offers the timeline for a day with a recipe to cook', () => {
    const onTimeline = jest.fn();
    render(
      <DayCard
        day={day}
        entries={[makeMealPlanEntry({ id: 'e1', recipeId: 'chicken', date: day.key })]}
        recipesById={byId}
        onAdd={jest.fn()}
        onTimeline={onTimeline}
      />
    );
    const card = screen.getByTestId(`day-card-${day.key}`);
    fireEvent.click(within(card).getByRole('button', { name: /Plan the cooking for Mon/ }));
    expect(onTimeline).toHaveBeenCalledWith(day, [chicken]);
  });

  it('not for a day with nothing left to cook', () => {
    render(
      <DayCard
        day={day}
        entries={[
          makeMealPlanEntry({ id: 'e1', recipeId: 'chicken', date: day.key, status: 'cooked' }),
        ]}
        recipesById={byId}
        onAdd={jest.fn()}
        onTimeline={jest.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: /Plan the cooking/ })).not.toBeInTheDocument();
  });
});

describe('CookingTimeline on an overloaded day', () => {
  it('leads with what can be done sooner', () => {
    render(
      <CookingTimeline
        show
        onHide={jest.fn()}
        dayKey="2026-12-02"
        dayLabel="Wednesday, 2 December"
        recipes={[chicken, potatoes]}
        makeAhead={{
          handsOn: 95,
          capacity: 60,
          tips: [
            {
              id: 'p:potatoes',
              recipeName: 'Roast Potatoes',
              title: 'Par-boil the potatoes',
              when: 'on Tuesday',
              detail: 'Rough them up, chill them, and roast them on the day.',
              saves: 15,
            },
          ],
        }}
      />
    );
    const ahead = screen.getByTestId('timeline-make-ahead');
    expect(within(ahead).getByRole('heading', { name: 'Lighten the day' })).toBeInTheDocument();
    expect(ahead).toHaveTextContent('About 1 hr 35 min of this is hands-on.');
    expect(ahead).toHaveTextContent(
      'Par-boil the potatoes on Tuesday (Roast Potatoes). Rough them up'
    );
  });

  it('says nothing extra on an ordinary day', () => {
    render(
      <CookingTimeline
        show
        onHide={jest.fn()}
        dayKey="2026-12-02"
        dayLabel="Wednesday"
        recipes={[chicken]}
      />
    );
    expect(screen.queryByTestId('timeline-make-ahead')).not.toBeInTheDocument();
  });
});
