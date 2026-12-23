// src/components/Layout/Navbar.jsx
// The top bar: Hive's button, the name, the five places (wide screens only)
// a kitchen timer and the gear.
//
// There is no sidebar: inside Hive it stood next to Hive's own. On phones and
// tablets the same five places are the bottom tabs (MobileNav).

import React from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Settings, Timer } from 'lucide-react';
import { useKitchen } from '../Auth/HouseholdGate';
import KitchenSwitcher from '../../sharing/KitchenSwitcher';
import { useOptionalTimers } from '../../timers/TimersProvider';
import { isDone, timerText } from '../../timers/timerLogic';
import { isNavItemActive, navItemsFor } from './navItems';
import './Navbar.css';
import '../../pwa-safe-area.css';

/**
 * Navbar
 *
 * @param {number} alertCount - how much food is about to go off, shown on
 *   Food at home
 */
const Navbar = ({ alertCount = 0 }) => {
  const { active } = useKitchen();
  const { pathname } = useLocation();
  const items = navItemsFor(active);
  const timers = useOptionalTimers();
  // The one that rings first is the one worth seeing from any page.
  const running = (timers?.timers || [])
    .filter((t) => !isDone(t, timers.now))
    .sort((a, b) => a.endsAt - b.endsAt);

  return (
    <header className="app-navbar">
      <div className="app-navbar__container">
        {/* Inside Hive: Hive's button goes here and Hive drops its own bar (hive-chrome.js, loaded in index.html). Empty otherwise. */}
        <span data-hive-slot className="app-navbar__hive" />
        <Link to={items[0].path} className="app-navbar__brand">
          KitchenHub
        </Link>

        <nav className="app-navbar__tabs" aria-label="Main navigation">
          {items.map((item) => {
            const lit = isNavItemActive(item, pathname);
            const count = item.counts === 'alerts' ? alertCount : 0;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`app-navbar__tab ${lit ? 'app-navbar__tab--active' : ''}`}
                aria-current={lit ? 'page' : undefined}
              >
                <item.icon size={20} aria-hidden="true" />
                {item.label}
                {count > 0 ? (
                  <span className="app-navbar__count">
                    {count > 9 ? '9+' : count}
                    <span className="visually-hidden"> to use soon</span>
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="app-navbar__right">
          <KitchenSwitcher className="app-navbar__switcher" />
          {timers?.available ? (
            <button
              type="button"
              className={`app-navbar__icon-btn${running.length ? ' app-navbar__timer' : ''}`}
              aria-label={
                running.length
                  ? `Timers. ${running[0].label}, ${timerText(running[0], timers.now)} left`
                  : 'Start a timer'
              }
              title={running.length ? 'Timers' : 'Start a timer'}
              onClick={() => timers.setAdding(true)}
            >
              <Timer size={running.length ? 18 : 22} aria-hidden="true" />
              {running.length ? <b>{timerText(running[0], timers.now)}</b> : null}
              {running.length > 1 ? <span aria-hidden="true">+{running.length - 1}</span> : null}
            </button>
          ) : null}
          <NavLink to="/settings" className="app-navbar__icon-btn" aria-label="Settings">
            <Settings size={22} aria-hidden="true" />
          </NavLink>
        </div>
      </div>
    </header>
  );
};

export default Navbar;
