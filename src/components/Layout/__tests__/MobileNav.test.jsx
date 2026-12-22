// The bottom tab bar a phone gets instead of two taps through the drawer.

import React from 'react';

import MobileNav, { MOBILE_NAV_ITEMS } from '../MobileNav';
import { renderWithProviders, screen, userEvent, within } from '../../../test-utils';

const renderNav = (props = {}, { route = '/dashboard' } = {}) => {
  const view = renderWithProviders(<MobileNav {...props} />, { route });
  return { ...view, user: userEvent.setup() };
};

const bar = () => screen.getByRole('navigation', { name: 'Primary' });

describe('MobileNav', () => {
  it('offers a one-tap link to each of the pages a cook moves between', () => {
    renderNav();

    MOBILE_NAV_ITEMS.forEach(({ label, path }) => {
      expect(within(bar()).getByRole('link', { name: label })).toHaveAttribute('href', path);
    });
  });

  it('puts Meal plan and Shopping one tap away on a phone', () => {
    renderNav();

    expect(within(bar()).getByRole('link', { name: 'Plan' })).toHaveAttribute('href', '/meal-plan');
    expect(within(bar()).getByRole('link', { name: 'Shopping' })).toHaveAttribute(
      'href',
      '/shopping-list'
    );
  });

  it('marks the page you are on', () => {
    renderNav({}, { route: '/recipes' });

    expect(within(bar()).getByRole('link', { name: 'Recipes' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(within(bar()).getByRole('link', { name: 'Inventory' })).not.toHaveAttribute(
      'aria-current'
    );
  });

  it('lights the Plan tab on Events, which shares it', () => {
    renderNav({}, { route: '/events' });

    expect(within(bar()).getByRole('link', { name: 'Plan' })).toHaveClass(
      'mobile-nav__link--active'
    );
  });

  it('stays at five tabs — a sixth cannot hold 44px on a 360px screen', () => {
    // The bar is the one place where the touch-target floor is a layout
    // constraint rather than a style, so it is asserted rather than commented.
    expect(MOBILE_NAV_ITEMS.length).toBeLessThanOrEqual(5);
  });
});
