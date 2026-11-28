// An event day with recipes on its menu can be planned as a timeline.

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import EventCard from '../EventCard';
import { makeRecipe } from '../../test-utils/factories';

const roast = makeRecipe({
  id: 'roast',
  name: 'Roast Chicken',
  instructions: ['Roast at 425°F for 1 hour.', 'Rest 15 minutes.'],
});

const event = {
  id: 'ev1',
  name: 'Christmas',
  days: [
    {
      id: 'd1',
      name: 'Christmas Day',
      date: '2026-12-25',
      status: 'planned',
      menu: [{ recipeId: 'roast' }],
    },
  ],
};

it('opens the cooking timeline for a day', () => {
  render(
    <EventCard
      event={event}
      dishes={[]}
      recipesById={{ roast }}
      onSave={jest.fn()}
      onDelete={jest.fn()}
      onShop={jest.fn()}
    />
  );
  fireEvent.click(screen.getByRole('button', { name: /Plan the cooking for Christmas Day/ }));
  expect(screen.getByRole('heading', { name: 'Timeline for Christmas Day' })).toBeInTheDocument();
  expect(screen.getByText('Roast at 425°F for 1 hour.')).toBeInTheDocument();
  expect(screen.getByText('Heat the oven to 425°F')).toBeInTheDocument();
});

it('asks for a date before planning an undated day, rather than using today', () => {
  const undated = { ...event, days: [{ ...event.days[0], date: '' }] };
  render(
    <EventCard
      event={undated}
      dishes={[]}
      recipesById={{ roast }}
      onSave={jest.fn()}
      onDelete={jest.fn()}
      onShop={jest.fn()}
    />
  );
  expect(
    screen.queryByRole('button', { name: /Plan the cooking for Christmas Day/ })
  ).not.toBeInTheDocument();
  expect(screen.getByTestId('timeline-needs-date')).toHaveTextContent(
    'Give Christmas Day a date to plan its cooking.'
  );
});
