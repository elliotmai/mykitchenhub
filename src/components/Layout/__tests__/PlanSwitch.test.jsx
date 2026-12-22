import React from 'react';
import PlanSwitch from '../PlanSwitch';
import { renderWithProviders, screen } from '../../../test-utils';

describe('PlanSwitch', () => {
  it('switches between the week and Events', () => {
    renderWithProviders(<PlanSwitch />, { route: '/events' });
    const nav = screen.getByRole('navigation', { name: 'Planning' });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /this week/i })).toHaveAttribute('href', '/meal-plan');
    expect(screen.getByRole('link', { name: /events/i })).toHaveAttribute('aria-current', 'page');
  });
});
