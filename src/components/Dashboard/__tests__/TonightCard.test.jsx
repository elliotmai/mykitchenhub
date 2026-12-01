import React from 'react';

import TonightCard, { todaysMeals } from '../TonightCard';
import { renderWithProviders, screen } from '../../../test-utils';

const WEEK = [
  { key: '2026-11-30', isToday: false },
  { key: '2026-12-01', isToday: true },
];

describe('todaysMeals', () => {
  it("returns only today's meals, in the order they are eaten", () => {
    const meals = todaysMeals(WEEK, {
      '2026-11-30': [{ id: 'a', recipeName: 'Yesterday', mealType: 'dinner' }],
      '2026-12-01': [
        { id: 'b', recipeName: 'Chili', mealType: 'dinner' },
        { id: 'c', recipeName: 'Oats', mealType: 'breakfast' },
        { id: 'd', recipeName: '   ', mealType: 'lunch' },
      ],
    });
    expect(meals.map((m) => m.recipeName)).toEqual(['Oats', 'Chili']);
  });

  it('is empty when the week does not include today', () => {
    expect(todaysMeals([{ key: 'x', isToday: false }], { x: [{ recipeName: 'A' }] })).toEqual([]);
  });
});

describe('TonightCard', () => {
  it("leads with today's meal and links into the plan", () => {
    renderWithProviders(
      <TonightCard
        weekDays={WEEK}
        entriesByDay={{
          '2026-12-01': [{ id: 'b', recipeName: 'Chili', mealType: 'dinner', servings: 4 }],
        }}
      />
    );
    expect(screen.getByRole('heading', { name: 'Chili' })).toBeInTheDocument();
    expect(screen.getByText('Dinner, 4 servings')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /open today in the plan/i })).toHaveAttribute(
      'href',
      '/meal-plan'
    );
  });

  it('offers to plan a meal when nothing is planned today', () => {
    renderWithProviders(<TonightCard weekDays={WEEK} entriesByDay={{}} />);
    expect(screen.getByText('Nothing planned yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /plan a meal/i })).toHaveAttribute(
      'href',
      '/meal-plan'
    );
  });
});
