// src/pages/Settings.jsx
// Settings: one list of everything that isn't one of the five places in the
// bar, and a page for each.
//
// Each page has its own address (/settings#meal-planning), so other screens
// can link straight to the one they mean, and Back goes back to the list.
//
// Someone planning events with this household gets their own name, password and
// way out, and no sign that there is more.

import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlarmClock,
  ArrowLeft,
  Bug,
  CalendarDays,
  ChevronRight,
  Clock,
  ExternalLink,
  Home,
  Lock,
  LogOut,
  Monitor,
  PackageOpen,
  PartyPopper,
  Plug,
  Receipt,
  Refrigerator,
  Smartphone,
  Sparkles,
  User,
} from 'lucide-react';

import { useAuth } from '../hooks/useAuth';
import useStorageLocations from '../hooks/useStorageLocations';
import HouseholdSettings from '../components/Auth/HouseholdSettings';
import { useKitchen } from '../components/Auth/HouseholdGate';
import { ConnectedApps } from '../components/ConnectedApps';
import {
  DisplaySettings,
  MealPlanSettings,
  NewsSettings,
  PasswordSettings,
  PhoneSettings,
  PrepReminderSettings,
  ProfileSettings,
} from '../components/Settings';
import { StorageLocationsList } from '../components/StorageLocations';
import { SmsAlertSettings } from '../components/WasteAlerts';
import KitchenSwitcher from '../sharing/KitchenSwitcher';
import ShareControls from '../sharing/ShareControls';
import './Settings.css';

const REPORT_URL = 'https://ticketbooth.netlify.app/';

const Places = () => {
  const { locations, loading, createLocation, updateLocation, deleteLocation } =
    useStorageLocations();
  return (
    <StorageLocationsList
      locations={locations}
      loading={loading}
      onAdd={createLocation}
      onEdit={updateLocation}
      onDelete={deleteLocation}
    />
  );
};

const Alerts = () => {
  const { userProfile, updateUserProfile } = useAuth();
  return <SmsAlertSettings preferences={userProfile?.preferences} onSave={updateUserProfile} />;
};

/** `id` is a page's #address; a row with `to` or `href` goes somewhere else. */
const GROUPS = [
  {
    heading: 'The kitchen',
    rows: [
      {
        id: 'meal-planning',
        icon: CalendarDays,
        title: 'Meal planning',
        about: 'How many people, what to avoid',
        lead: 'Plan my week starts from these. You can still change them each time.',
        Page: MealPlanSettings,
      },
      {
        id: 'prep-reminders',
        icon: AlarmClock,
        title: 'Prep reminders',
        about: 'Thaw, prep and start-cooking alerts',
        Page: PrepReminderSettings,
      },
      {
        id: 'locations',
        icon: Refrigerator,
        title: 'Storage places',
        about: 'Your fridges, freezers and cabinets',
        Page: Places,
      },
      {
        id: 'alerts',
        icon: Clock,
        title: 'Use-it-up alerts',
        about: 'Food close to its date',
        Page: Alerts,
      },
      {
        to: '/hellofresh',
        icon: PackageOpen,
        title: 'HelloFresh',
        about: 'Add a delivery, see past ones',
      },
      { to: '/analytics', icon: Receipt, title: 'Spending', about: 'What you buy, and where' },
    ],
  },
  {
    heading: 'People and screens',
    rows: [
      {
        id: 'household',
        icon: Home,
        title: 'Household',
        about: 'Who shares this kitchen',
        Page: HouseholdSettings,
      },
      {
        id: 'event-partners',
        icon: PartyPopper,
        title: 'Event partners',
        about: 'People who plan events with you',
        lead: 'They see your events, the recipes and the shopping list for them, and nothing else.',
        Page: () => (
          <ShareControls
            kind="partner"
            what="plan all your events with you and use your recipe book"
          />
        ),
      },
      {
        id: 'display',
        icon: Monitor,
        title: 'Fridge display',
        about: 'The big screen on the fridge',
        Page: DisplaySettings,
      },
      {
        id: 'apps',
        icon: Plug,
        title: 'Connected apps',
        about: 'What can read this kitchen',
        Page: ConnectedApps,
      },
      {
        id: 'phone',
        icon: Smartphone,
        title: 'On your phone',
        about: 'Home screen, and sharing recipes to it',
        Page: PhoneSettings,
      },
    ],
  },
  {
    heading: 'You',
    partner: true,
    rows: [
      {
        id: 'profile',
        icon: User,
        title: 'Profile',
        partner: true,
        Page: ProfileSettings,
      },
      { id: 'password', icon: Lock, title: 'Password', partner: true, Page: PasswordSettings },
      { id: 'whats-new', icon: Sparkles, title: 'What’s new', Page: NewsSettings },
      { href: REPORT_URL, icon: Bug, title: 'Report a problem', partner: true },
    ],
  },
];

const RowInside = ({ icon: Icon, title, about, away }) => {
  const Tail = away ? ExternalLink : ChevronRight;
  return (
    <>
      <Icon size={24} aria-hidden="true" />
      <span>
        {title}
        {about && <small>{about}</small>}
      </span>
      <Tail size={20} aria-hidden="true" className="settings-list__go" />
    </>
  );
};

const Settings = () => {
  const { user, logout } = useAuth();
  const { active, shares = [], own } = useKitchen();
  const { hash } = useLocation();
  const partner = Boolean(active);

  const groups = GROUPS.map((group) => ({
    ...group,
    rows: group.rows.filter((row) => !partner || row.partner),
  })).filter((group) => group.rows.length);
  const page = groups.flatMap((g) => g.rows).find((row) => row.id && `#${row.id}` === hash);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page?.id]);

  if (page) {
    const { Page } = page;
    return (
      <div className="settings settings--page">
        <Link to="/settings" className="page-back">
          <ArrowLeft size={20} aria-hidden="true" /> All settings
        </Link>
        <h1>{page.title}</h1>
        {page.lead && <p className="settings__lead">{page.lead}</p>}
        <Page {...(page.id === 'profile' ? { nameOnly: partner } : {})} />
      </div>
    );
  }

  const severalKitchens = shares.length > 1 || (own && shares.length > 0);

  return (
    <div className="settings">
      <div className="page-top">
        <h1>Settings</h1>
      </div>
      <div className="settings__groups">
        {groups.map((group) => (
          <section key={group.heading} aria-label={group.heading}>
            {!partner && <h2>{group.heading}</h2>}
            <ul className="settings-list">
              {group.rows.map((row) => (
                <li key={row.title}>
                  {row.href ? (
                    <a href={row.href} target="_blank" rel="noopener noreferrer">
                      <RowInside {...row} away />
                    </a>
                  ) : (
                    <Link to={row.to || { hash: row.id }}>
                      <RowInside {...row} />
                    </Link>
                  )}
                </li>
              ))}
              {group.partner && (
                <li>
                  <button type="button" onClick={logout}>
                    <LogOut size={24} aria-hidden="true" />
                    <span>
                      Sign out
                      {user?.email && <small>{user.email}</small>}
                    </span>
                  </button>
                </li>
              )}
            </ul>
            {group.partner && severalKitchens && (
              <div className="settings__kitchen">
                <h2>Which kitchen</h2>
                <KitchenSwitcher />
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
};

export default Settings;
