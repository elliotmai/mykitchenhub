// src/components/Layout/MobileNav.jsx
// Bottom tabs for phones and tablets: the same places as the top bar on a
// wide screen (navItems.js). display:none above the breakpoint.

import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useKitchen } from '../Auth/HouseholdGate';
import { isNavItemActive, navItemsFor } from './navItems';
import './MobileNav.css';

const MobileNav = ({ alertCount = 0 }) => {
  const { active } = useKitchen();
  const { pathname } = useLocation();
  return (
    <nav className="mobile-nav" aria-label="Primary">
      <ul className="mobile-nav__list">
        {navItemsFor(active).map((item) => {
          const lit = isNavItemActive(item, pathname);
          const count = item.counts === 'alerts' ? alertCount : 0;
          return (
            <li key={item.path} className="mobile-nav__item">
              {/* Not a NavLink: that only marks its own address, and Food is also lit on the use-it-up page. */}
              <Link
                to={item.path}
                className={`mobile-nav__link ${lit ? 'mobile-nav__link--active' : ''}`}
                aria-current={lit ? 'page' : undefined}
              >
                <span className="mobile-nav__icon-wrap">
                  <item.icon size={23} strokeWidth={2} aria-hidden="true" />
                  {count > 0 ? (
                    <span className="mobile-nav__badge" aria-hidden="true">
                      {count > 9 ? '9+' : count}
                    </span>
                  ) : null}
                </span>
                <span className="mobile-nav__label">{item.short || item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

export default MobileNav;
