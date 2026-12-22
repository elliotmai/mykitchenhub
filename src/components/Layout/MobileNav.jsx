// src/components/Layout/MobileNav.jsx
// Bottom tab bar for phones.
//
// The five places a cook moves between: home, what's in the kitchen, what to
// cook, what's planned, and what to buy. Meal plan and Shopping used to hide
// behind "More" (the 2026-11 audit's top phone finding) while Alerts had a tab
// of its own, even though the bell in the header already carries that count
// and goes to the same page. So the bell takes Alerts, and the header's menu
// button (always visible on phones) takes what "More" did.
//
// Desktop is untouched: the sidebar is always visible there, so a second copy
// of the same links would be noise. This whole component is display:none above
// the sidebar breakpoint.

import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Home, Package, BookOpen, CalendarDays, CalendarHeart, ShoppingCart } from 'lucide-react';
import { useKitchen } from '../Auth/HouseholdGate';
import './MobileNav.css';

/**
 * The tabs, in thumb order.
 *
 * Five is the ceiling: a sixth on a 360px screen leaves each one under the
 * 44px minimum that e2e/mobile.spec.js enforces.
 */
export const MOBILE_NAV_ITEMS = [
  { path: '/dashboard', icon: Home, label: 'Home' },
  { path: '/inventory', icon: Package, label: 'Inventory' },
  { path: '/recipes', icon: BookOpen, label: 'Recipes' },
  // Events shares this tab: PlanSwitch at the top of both pages flips between them.
  { path: '/meal-plan', icon: CalendarDays, label: 'Plan', alsoActive: ['/events'] },
  { path: '/shopping-list', icon: ShoppingCart, label: 'Shopping' },
];

/** MobileNav */
const MobileNav = () => {
  const { active } = useKitchen();
  const { pathname } = useLocation();
  // A shared kitchen offers the event side of the app only.
  const items = active
    ? [
        { path: '/events', icon: CalendarHeart, label: 'Events' },
        { path: '/recipes', icon: BookOpen, label: 'Recipes' },
        { path: '/shopping-list', icon: ShoppingCart, label: 'Shopping' },
      ]
    : MOBILE_NAV_ITEMS;
  return (
    <nav className="mobile-nav" aria-label="Primary">
      <ul className="mobile-nav__list">
        {items.map((item) => (
          <li key={item.path} className="mobile-nav__item">
            <NavLink
              to={item.path}
              className={({ isActive }) => {
                const lit = isActive || (item.alsoActive || []).some((p) => pathname.startsWith(p));
                return `mobile-nav__link ${lit ? 'mobile-nav__link--active' : ''}`;
              }}
            >
              <span className="mobile-nav__icon-wrap">
                <item.icon size={22} strokeWidth={2} aria-hidden="true" />
              </span>
              <span className="mobile-nav__label">{item.label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
};

export default MobileNav;
