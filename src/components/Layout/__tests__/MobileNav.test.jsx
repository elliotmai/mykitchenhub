// The bottom tab bar a phone gets: the same places as the top bar on a laptop.

import React from 'react';

import MobileNav from '../MobileNav';
import { NAV_ITEMS, PARTNER_NAV_ITEMS } from '../navItems';
import { renderWithProviders, screen, within } from '../../../test-utils';

const mockKitchen = { active: null };
jest.mock('../../Auth/HouseholdGate', () => ({
  ...jest.requireActual('../../Auth/HouseholdGate'),
  useKitchen: () => mockKitchen,
}));

const renderNav = (props = {}, { route = '/meal-plan' } = {}) =>
  renderWithProviders(<MobileNav {...props} />, { route });

const bar = () => screen.getByRole('navigation', { name: 'Primary' });
const tabs = () =>
  within(bar())
    .getAllByRole('link')
    .map((a) => a.textContent);

afterEach(() => {
  mockKitchen.active = null;
});

describe('MobileNav', () => {
  it('goes to the week, recipes, shopping, food and events in one tap', () => {
    renderNav();

    expect(tabs()).toEqual(['Week', 'Recipes', 'Shopping', 'Food', 'Events']);
    NAV_ITEMS.forEach(({ short, label, path }) => {
      expect(within(bar()).getByRole('link', { name: short || label })).toHaveAttribute(
        'href',
        path
      );
    });
  });

  it('marks the page you are on', () => {
    renderNav({}, { route: '/recipes' });

    expect(within(bar()).getByRole('link', { name: 'Recipes' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(within(bar()).getByRole('link', { name: 'Food' })).not.toHaveAttribute('aria-current');
  });

  it.each([
    ['/waste-alerts', 'Food'],
    ['/analytics', 'Shopping'],
  ])('lights the tab a page belongs to: %s is under %s', (route, name) => {
    renderNav({}, { route });

    expect(within(bar()).getByRole('link', { name })).toHaveClass('mobile-nav__link--active');
  });

  it('counts food about to go off on Food at home, up to nine', () => {
    renderNav({ alertCount: 12 });

    expect(within(bar()).getByText('9+')).toBeInTheDocument();
  });

  it('shows an event partner events, recipes and shopping, and no trace of the rest', () => {
    mockKitchen.active = { id: 'kitchen-1', name: 'Sam' };
    renderNav({ alertCount: 4 }, { route: '/events' });

    expect(tabs()).toEqual(['Events', 'Recipes', 'Shopping']);
    expect(PARTNER_NAV_ITEMS).toHaveLength(3);
  });

  it('stays at five tabs: a sixth cannot hold 44px on a 360px screen', () => {
    expect(NAV_ITEMS.length).toBeLessThanOrEqual(5);
  });
});
