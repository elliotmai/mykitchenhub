// The shell every signed-in page renders inside.
//
// The alert count is the thing worth testing here. The layout works it out
// itself, from the same hook the Use it up page reads, so the top bar, the
// bottom tabs and that page cannot disagree.

import React from 'react';

import AppLayout from '../AppLayout';
import {
  renderWithProviders,
  screen,
  waitFor,
  act,
  within,
  firestoreMock as fs,
} from '../../../test-utils';
import { asDocs, makeItem, makeLocation, daysFromNow } from '../../../test-utils/factories';

let mockKitchen = { active: null, shares: [], own: 'h1' };
jest.mock('../../Auth/HouseholdGate', () => ({
  ...jest.requireActual('../../Auth/HouseholdGate'),
  useKitchen: () => mockKitchen,
}));

const UID = 'test-uid';

const LOCATIONS = [makeLocation({ id: 'loc-fridge', label: 'Main Fridge', type: 'fridge' })];

/**
 * Renders the shell with a kitchen in it.
 *
 * @param {Array} items - inventory documents to deliver to the listener
 */
const renderLayout = async ({ items = [] } = {}) => {
  const view = renderWithProviders(<AppLayout />, { route: '/meal-plan' });

  await waitFor(() => expect(fs.__listenerCount(`users/${UID}/inventory`)).toBeGreaterThan(0));

  await act(async () => {
    fs.__emit(`users/${UID}/storageLocations`, asDocs(LOCATIONS));
    fs.__emit(`users/${UID}/inventory`, asDocs(items));
  });

  return view;
};

/** Two things going off within the alert window, and one that is fine. */
const KITCHEN_WITH_TWO_URGENT = [
  makeItem({ id: 'a', name: 'Old Yogurt', locationType: 'fridge', expiresAt: daysFromNow(-1) }),
  makeItem({ id: 'b', name: 'Salmon', locationType: 'fridge', expiresAt: daysFromNow(1) }),
  makeItem({ id: 'c', name: 'Rice', locationType: 'pantry', expiresAt: daysFromNow(300) }),
];

/** The top bar and the bottom tabs, which both count food going off. */
const foodLinks = () => screen.getAllByRole('link', { name: /Food/ });

describe('AppLayout alert count', () => {
  it('counts what is about to go off on Food at home, in both bars', async () => {
    await renderLayout({ items: KITCHEN_WITH_TWO_URGENT });

    expect(await screen.findByRole('link', { name: /Food at home 2 to use soon/ })).toHaveAttribute(
      'href',
      '/inventory'
    );
    expect(foodLinks()).toHaveLength(2);
    foodLinks().forEach((link) => expect(within(link).getByText('2')).toBeInTheDocument());
  });

  it('shows no count at all when nothing is going off', async () => {
    await renderLayout({
      items: [makeItem({ id: 'c', name: 'Rice', expiresAt: daysFromNow(300) })],
    });

    foodLinks().forEach((link) => expect(link).not.toHaveTextContent(/\d/));
  });
});

describe('AppLayout top bar', () => {
  it('keeps the place for Hive’s own button, first in the bar', async () => {
    const { container } = await renderLayout();

    const bar = container.querySelector('.app-navbar__container');
    expect(bar.firstElementChild).toHaveAttribute('data-hive-slot');
  });

  it('has one way to Settings, and no menu to open', async () => {
    await renderLayout();

    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
    expect(screen.queryByRole('button', { name: /menu/i })).not.toBeInTheDocument();
  });
});

describe('AppLayout What’s New', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    mockKitchen = { active: null, shares: [], own: 'h1' };
  });

  it('tells the household what changed', async () => {
    await renderLayout();

    expect(await screen.findByText("What's new")).toBeInTheDocument();
  });

  it('is not shown to an event partner, whose pages it does not match', async () => {
    mockKitchen = {
      active: { shareId: 's1', kind: 'partner', household: 'h2' },
      shares: [],
      own: null,
    };
    renderWithProviders(<AppLayout />, { route: '/events' });

    expect(await screen.findAllByRole('link', { name: 'Events' })).not.toHaveLength(0);
    expect(screen.queryByText("What's new")).not.toBeInTheDocument();
  });
});
