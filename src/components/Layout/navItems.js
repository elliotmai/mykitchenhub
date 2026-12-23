// src/components/Layout/navItems.js
// The five places in the app, in one list for the top bar (wide screens) and
// the bottom tabs (phones and tablets), so the two can never disagree.
//
// Everything else (HelloFresh, spending, the fridge display, the account) is
// reached from Settings, behind the gear that is always in the top bar.

import { BookOpen, CalendarDays, PartyPopper, Refrigerator, ShoppingBasket } from 'lucide-react';

const EVENTS = { path: '/events', icon: PartyPopper, label: 'Events' };
const RECIPES = { path: '/recipes', icon: BookOpen, label: 'Recipes' };
const SHOPPING = {
  path: '/shopping-list',
  icon: ShoppingBasket,
  label: 'Shopping',
  alsoActive: ['/analytics'],
};

/** Five is the ceiling: a sixth on a 360px screen leaves each under 44px. */
export const NAV_ITEMS = [
  { path: '/meal-plan', icon: CalendarDays, label: 'This week', short: 'Week' },
  RECIPES,
  SHOPPING,
  {
    path: '/inventory',
    icon: Refrigerator,
    label: 'Food at home',
    short: 'Food',
    alsoActive: ['/waste-alerts'],
    counts: 'alerts',
  },
  EVENTS,
];

/**
 * Someone planning events with this household sees these and nothing else:
 * no gray tabs, no locks, no hint that there is more.
 */
export const PARTNER_NAV_ITEMS = [EVENTS, RECIPES, SHOPPING];

export const navItemsFor = (sharedKitchen) => (sharedKitchen ? PARTNER_NAV_ITEMS : NAV_ITEMS);

export const isNavItemActive = (item, pathname) =>
  [item.path, ...(item.alsoActive || [])].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );
