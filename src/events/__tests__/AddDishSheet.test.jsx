// A recipe already on the day's menu is greyed out; the row says why.
import React from 'react';
import { renderWithProviders, screen } from '../../test-utils';
import AddDishSheet from '../AddDishSheet';

const dishes = [
  { id: 'd1', name: 'Mac and Cheese', recipes: [{ id: 'r1', name: 'Butter Chicken Mac' }] },
];

describe('AddDishSheet', () => {
  it('says "Already on the menu" on a recipe that is already added', () => {
    const day = { menu: [{ recipeId: 'r1', label: 'Butter Chicken Mac' }] };
    renderWithProviders(
      <AddDishSheet day={day} dishes={dishes} onAdd={jest.fn()} onHide={jest.fn()} />
    );

    expect(screen.getAllByText('Already on the menu').length).toBeGreaterThan(0);
  });

  it('does not say it on a recipe that is not on the menu yet', () => {
    renderWithProviders(
      <AddDishSheet day={{ menu: [] }} dishes={dishes} onAdd={jest.fn()} onHide={jest.fn()} />
    );

    expect(screen.queryByText('Already on the menu')).not.toBeInTheDocument();
  });
});
