// src/components/Layout/Navbar.jsx
// Top navigation bar with the user menu.
//
// On phones and tablets the bottom tab bar holds the five main pages, and the
// pages it has no room for live in this menu (under the avatar), so there is
// no hamburger and drawer as a second, overlapping way round the app.
// Responsive design with dropdown for user actions

import React, { useState } from 'react';
// eslint-disable-next-line
import { Navbar as BSNavbar, Container, Nav, Dropdown, Badge } from 'react-bootstrap';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ChefHat,
  Bell,
  Settings,
  LogOut,
  AlertTriangle,
  CalendarHeart,
  Truck,
  BarChart3,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { SHARED_PATHS, useKitchen } from '../Auth/HouseholdGate';
import './Navbar.css';
import KitchenSwitcher from '../../sharing/KitchenSwitcher';
import '../../pwa-safe-area.css';

/**
 * Navbar Component
 *
 * Top navigation bar with:
 * - Logo and app name
 * - On phones and tablets, the pages the bottom bar has no room for
 * - Notifications indicator
 * - User menu with profile and logout
 *
 * @param {number} alertCount - Number of active alerts to display
 */
/** Pages the bottom tab bar has no room for, offered in the menu below lg. */
export const MENU_PAGES = [
  { path: '/waste-alerts', label: 'Waste Alerts', icon: AlertTriangle },
  { path: '/events', label: 'Events', icon: CalendarHeart },
  { path: '/hellofresh', label: 'HelloFresh', icon: Truck },
  { path: '/analytics', label: 'Analytics', icon: BarChart3 },
];

const Navbar = ({ alertCount = 0 }) => {
  // A shared kitchen offers the event side of the app only.
  const { active } = useKitchen();
  const menuPages = MENU_PAGES.filter((p) => !active || SHARED_PATHS.includes(p.path));
  const { user, userProfile, logout } = useAuth();
  const navigate = useNavigate();
  // eslint-disable-next-line
  const location = useLocation();
  const [showDropdown, setShowDropdown] = useState(false);

  /**
   * Handle logout
   */
  const handleLogout = async () => {
    const result = await logout();
    if (result.success) {
      navigate('/login');
    }
  };

  /**
   * Get user display name
   */
  const getDisplayName = () => {
    if (userProfile?.displayName) return userProfile.displayName;
    if (user?.displayName) return user.displayName;
    if (user?.email) return user.email.split('@')[0];
    return 'User';
  };

  /**
   * Get user initials for avatar
   */
  const getInitials = () => {
    const name = getDisplayName();
    const parts = name.split(' ');
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  return (
    <BSNavbar className="app-navbar" expand="lg" fixed="top">
      <Container fluid className="app-navbar__container">
        {/* Inside Hive: Hive's button goes here and Hive drops its own bar (hive-chrome.js, loaded in index.html). Empty otherwise. */}
        <span data-hive-slot className="app-navbar__hive" />
        {/* Logo / Brand */}
        <BSNavbar.Brand as={Link} to="/dashboard" className="app-navbar__brand">
          <div className="app-navbar__logo">
            <ChefHat size={24} strokeWidth={1.5} />
          </div>
          <span className="app-navbar__name d-none d-sm-inline">MyKitchenHub</span>
        </BSNavbar.Brand>

        {/* Right Side Items */}
        <div className="app-navbar__right">
          <KitchenSwitcher className="d-none d-sm-block" />
          {/* Notifications */}
          {!active && (
            <button
              type="button"
              className="app-navbar__icon-btn"
              onClick={() => navigate('/waste-alerts')}
              aria-label={
                alertCount > 0
                  ? `${alertCount} ${alertCount === 1 ? 'item' : 'items'} going off, see waste alerts`
                  : 'Waste alerts'
              }
            >
              <Bell size={20} />
              {alertCount > 0 && (
                <Badge pill bg="danger" className="app-navbar__badge">
                  {alertCount > 9 ? '9+' : alertCount}
                </Badge>
              )}
            </button>
          )}

          {/* User Menu */}
          <Dropdown show={showDropdown} onToggle={(show) => setShowDropdown(show)} align="end">
            <Dropdown.Toggle
              as="button"
              className="app-navbar__user-btn"
              id="user-dropdown"
              aria-label="Menu"
            >
              <div className="app-navbar__avatar">{getInitials()}</div>
              <span className="app-navbar__user-name d-none d-md-inline">{getDisplayName()}</span>
            </Dropdown.Toggle>

            <Dropdown.Menu className="app-navbar__dropdown">
              <div className="app-navbar__dropdown-header">
                <div className="app-navbar__dropdown-avatar">{getInitials()}</div>
                <div className="app-navbar__dropdown-info">
                  <div className="app-navbar__dropdown-name">{getDisplayName()}</div>
                  <div className="app-navbar__dropdown-email">{user?.email}</div>
                </div>
              </div>

              <Dropdown.Divider />

              <div className="app-navbar__dropdown-switcher d-sm-none">
                <KitchenSwitcher />
              </div>

              {menuPages.map(({ path, label, icon: Icon }) => (
                <Dropdown.Item
                  key={path}
                  as={Link}
                  to={path}
                  className="app-navbar__dropdown-item d-lg-none"
                >
                  <Icon size={16} aria-hidden="true" />
                  {label}
                  {path === '/waste-alerts' && alertCount > 0 ? (
                    <span className="app-navbar__dropdown-count">
                      {alertCount > 9 ? '9+' : alertCount}
                    </span>
                  ) : null}
                </Dropdown.Item>
              ))}

              <Dropdown.Item as={Link} to="/settings" className="app-navbar__dropdown-item">
                <Settings size={16} aria-hidden="true" />
                Settings
              </Dropdown.Item>

              <Dropdown.Divider />

              <Dropdown.Item
                onClick={handleLogout}
                className="app-navbar__dropdown-item app-navbar__dropdown-item--danger"
              >
                <LogOut size={16} />
                Sign Out
              </Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown>
        </div>
      </Container>
    </BSNavbar>
  );
};

export default Navbar;
