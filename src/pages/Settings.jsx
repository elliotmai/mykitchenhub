// src/pages/Settings.jsx
// Settings, grouped the way people look for them: your account, how the
// kitchen plans and warns, and the household and devices around it.
//
// Each section has its own address (/settings#meal-planning), so other
// screens can link straight to the one they mean — "Change defaults" in
// Plan my week does.

import React, { useCallback, useEffect, useState } from 'react';
import { Form, Button, Row, Col, Alert, Spinner } from 'react-bootstrap';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  User,
  Lock,
  MapPin,
  Bell,
  Tv,
  Plug,
  Users,
  UtensilsCrossed,
  AlarmClock,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import useStorageLocations from '../hooks/useStorageLocations';
import { StorageLocationsList } from '../components/StorageLocations';
import { SmsAlertSettings } from '../components/WasteAlerts';
import { ConnectedApps } from '../components/ConnectedApps';
import { isKioskDevice, setKioskDevice } from '../utils/kioskMode';
import HouseholdSettings from '../components/Auth/HouseholdSettings';
import { useKitchen } from '../components/Auth/HouseholdGate';
import { MealPlanSettings, PrepReminderSettings, SettingsSection } from '../components/Settings';
import './Settings.css';

// ─── Section constants ───────────────────────────────────────────────────────
const SECTIONS = {
  PROFILE: 'profile',
  PASSWORD: 'password',
  MEAL_PLANNING: 'meal-planning',
  PREP_REMINDERS: 'prep-reminders',
  LOCATIONS: 'locations',
  ALERTS: 'alerts',
  DISPLAY: 'display',
  APPS: 'apps',
  HOUSEHOLD: 'household',
};

/** The sidebar, in groups. Each item's id is also its #address. */
const NAV_GROUPS = [
  {
    heading: 'Account',
    items: [
      { id: SECTIONS.PROFILE, label: 'Profile', icon: User },
      { id: SECTIONS.PASSWORD, label: 'Password', icon: Lock },
    ],
  },
  {
    heading: 'Kitchen',
    items: [
      { id: SECTIONS.MEAL_PLANNING, label: 'Meal planning', icon: UtensilsCrossed },
      { id: SECTIONS.PREP_REMINDERS, label: 'Prep reminders', icon: AlarmClock },
      { id: SECTIONS.LOCATIONS, label: 'Storage Locations', icon: MapPin },
      { id: SECTIONS.ALERTS, label: 'Waste Alerts', icon: Bell },
    ],
  },
  {
    heading: 'Household & devices',
    items: [
      { id: SECTIONS.HOUSEHOLD, label: 'Household', icon: Users },
      { id: SECTIONS.DISPLAY, label: 'Fridge Display', icon: Tv },
      { id: SECTIONS.APPS, label: 'Connected apps', icon: Plug },
    ],
  },
];

const KNOWN_SECTIONS = new Set(Object.values(SECTIONS));
const sectionFromHash = (hash) => {
  const id = String(hash || '').replace(/^#/, '');
  return KNOWN_SECTIONS.has(id) ? id : SECTIONS.PROFILE;
};

const Settings = () => {
  // Per-device, so it is read from localStorage rather than the profile: the
  // tablet on the fridge and the phone in a pocket are the same account.
  const [kioskDevice, setKioskDeviceState] = useState(isKioskDevice);

  const { user, userProfile, updateUserProfile, updateUserPassword } = useAuth();
  const {
    locations,
    loading: locationsLoading,
    createLocation,
    updateLocation,
    deleteLocation,
  } = useStorageLocations();

  // ─── Active section ──────────────────────────────────────────────────────
  const { active } = useKitchen();
  const location = useLocation();
  const navigate = useNavigate();
  const [activeSection, setActiveSectionState] = useState(() => sectionFromHash(location.hash));

  // Follow the address: a link to /settings#meal-planning, or Back.
  useEffect(() => {
    setActiveSectionState(sectionFromHash(location.hash));
  }, [location.hash]);

  const setActiveSection = useCallback(
    (id) => {
      setActiveSectionState(id);
      navigate({ hash: id === SECTIONS.PROFILE ? '' : id }, { replace: true });
    },
    [navigate]
  );

  // ─── Profile form state ──────────────────────────────────────────────────
  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [phoneNumber, setPhoneNumber] = useState(userProfile?.preferences?.phoneNumber || '');
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileError, setProfileError] = useState('');

  // ─── Password form state ─────────────────────────────────────────────────
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const [pwSuccess, setPwSuccess] = useState('');
  const [pwError, setPwError] = useState('');

  // ─── Profile submit ──────────────────────────────────────────────────────
  const handleProfileUpdate = async (e) => {
    e.preventDefault();
    setProfileLoading(true);
    setProfileError('');
    setProfileSuccess('');

    const result = await updateUserProfile({
      displayName,
      preferences: { ...userProfile?.preferences, phoneNumber },
    });

    setProfileLoading(false);
    if (result.success) setProfileSuccess('Profile updated successfully!');
    else setProfileError(result.error);
  };

  // ─── Password submit ─────────────────────────────────────────────────────
  const handlePasswordUpdate = async (e) => {
    e.preventDefault();

    if (newPassword !== confirmPassword) {
      setPwError('Passwords do not match');
      return;
    }
    if (newPassword.length < 6) {
      setPwError('Password must be at least 6 characters');
      return;
    }

    setPwLoading(true);
    setPwError('');
    setPwSuccess('');

    const result = await updateUserPassword(currentPassword, newPassword);

    setPwLoading(false);
    if (result.success) {
      setPwSuccess('Password updated successfully!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } else {
      setPwError(result.error);
    }
  };

  // ─── Storage location handlers ───────────────────────────────────────────
  const handleAddLocation = (data) => createLocation(data);

  const handleEditLocation = (locationId, data) => updateLocation(locationId, data);

  const handleDeleteLocation = (locationId) => deleteLocation(locationId);

  // ─── Render ──────────────────────────────────────────────────────────────
  return (
    <div className="settings-page">
      <h1 className="h3 mb-4">Settings</h1>
      <p className="settings-page__intro">
        Your account, how the kitchen plans meals and warns you about food, and the devices around
        it.
      </p>

      <Row>
        {/* Sidebar nav: grouped on wide screens, a row of pills on phones */}
        <Col md={3} className="mb-3 mb-md-0">
          <nav className="settings-nav" aria-label="Settings sections">
            {NAV_GROUPS.map((group) => (
              <div key={group.heading} className="settings-nav__group">
                <div className="settings-nav__heading">{group.heading}</div>
                {group.items.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    className="settings-nav__item"
                    aria-current={activeSection === id ? 'true' : undefined}
                    onClick={() => setActiveSection(id)}
                  >
                    <Icon size={16} aria-hidden="true" /> {label}
                    {id === SECTIONS.LOCATIONS && locations.length > 0 && (
                      <span className="settings-nav__badge">{locations.length}</span>
                    )}
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </Col>

        {/* Content panel */}
        <Col md={9}>
          {/* ── Profile ─────────────────────────────────────────────────── */}
          {activeSection === SECTIONS.PROFILE && (
            <SettingsSection
              icon={User}
              title="Profile"
              description={<>Signed in as {user?.email}</>}
            >
              {profileSuccess && (
                <Alert variant="success" className="py-2">
                  {profileSuccess}
                </Alert>
              )}
              {profileError && (
                <Alert variant="danger" className="py-2">
                  {profileError}
                </Alert>
              )}

              <Form onSubmit={handleProfileUpdate}>
                <Form.Group className="mb-3">
                  <Form.Label>Display Name</Form.Label>
                  <Form.Control
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your name"
                  />
                </Form.Group>
                <Form.Group className="mb-4">
                  <Form.Label>
                    Phone Number <span className="text-muted">(for SMS alerts)</span>
                  </Form.Label>
                  <Form.Control
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+1 (555) 000-0000"
                  />
                </Form.Group>
                <Button type="submit" variant="primary" disabled={profileLoading}>
                  {profileLoading ? (
                    <>
                      <Spinner size="sm" className="me-2" />
                      Saving…
                    </>
                  ) : (
                    'Save Changes'
                  )}
                </Button>
              </Form>
            </SettingsSection>
          )}

          {/* ── Password ────────────────────────────────────────────────── */}
          {activeSection === SECTIONS.PASSWORD && (
            <SettingsSection icon={Lock} title="Change Password">
              {pwSuccess && (
                <Alert variant="success" className="py-2">
                  {pwSuccess}
                </Alert>
              )}
              {pwError && (
                <Alert variant="danger" className="py-2">
                  {pwError}
                </Alert>
              )}

              <Form onSubmit={handlePasswordUpdate}>
                <Form.Group className="mb-3">
                  <Form.Label>Current Password</Form.Label>
                  <Form.Control
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                </Form.Group>
                <Form.Group className="mb-3">
                  <Form.Label>New Password</Form.Label>
                  <Form.Control
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </Form.Group>
                <Form.Group className="mb-4">
                  <Form.Label>Confirm New Password</Form.Label>
                  <Form.Control
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </Form.Group>
                <Button type="submit" variant="primary" disabled={pwLoading}>
                  {pwLoading ? (
                    <>
                      <Spinner size="sm" className="me-2" />
                      Updating…
                    </>
                  ) : (
                    'Update Password'
                  )}
                </Button>
              </Form>
            </SettingsSection>
          )}

          {/* ── Meal planning ───────────────────────────────────────────── */}
          {activeSection === SECTIONS.MEAL_PLANNING && (
            <SettingsSection
              icon={UtensilsCrossed}
              title="Meal planning"
              description="What “Plan my week” starts from. You can still change anything each time you plan."
            >
              <MealPlanSettings />
            </SettingsSection>
          )}

          {/* ── Prep reminders ──────────────────────────────────────────── */}
          {activeSection === SECTIONS.PREP_REMINDERS && (
            <SettingsSection
              icon={AlarmClock}
              title="Prep reminders"
              description="A phone ping when a planned dinner needs something done ahead, and when to start cooking."
            >
              <PrepReminderSettings />
            </SettingsSection>
          )}

          {/* ── Storage Locations ───────────────────────────────────────── */}
          {activeSection === SECTIONS.LOCATIONS && (
            <SettingsSection
              icon={MapPin}
              title="Storage Locations"
              description="Manage where you store food. Default locations cannot be deleted."
            >
              <StorageLocationsList
                locations={locations}
                loading={locationsLoading}
                onAdd={handleAddLocation}
                onEdit={handleEditLocation}
                onDelete={handleDeleteLocation}
              />
            </SettingsSection>
          )}

          {/* ── Waste Alerts ────────────────────────────────────────────── */}
          {activeSection === SECTIONS.ALERTS && (
            <SettingsSection
              icon={Bell}
              title="Waste Alerts"
              description="A daily nudge about food that is about to go off."
            >
              <SmsAlertSettings preferences={userProfile?.preferences} onSave={updateUserProfile} />
            </SettingsSection>
          )}

          {/* ── Fridge Display ──────────────────────────────────────────── */}
          {activeSection === SECTIONS.DISPLAY && (
            <SettingsSection
              icon={Tv}
              title="Fridge Display"
              description="Turn a spare tablet into a board on the fridge door."
            >
              <p className="text-muted">
                The board shows what needs eating first and what is planned for tonight, in type you
                can read from across the kitchen. It stays live on its own — there is nothing to
                refresh.
              </p>

              <Button as={Link} to="/kiosk" variant="primary" className="mb-4">
                Open the board
              </Button>

              <Form.Check
                type="switch"
                id="kiosk-device-switch"
                label="Use this device as the fridge display"
                checked={kioskDevice}
                onChange={(e) => {
                  setKioskDevice(e.target.checked);
                  setKioskDeviceState(e.target.checked);
                }}
              />
              <small className="text-muted d-block mt-2">
                With this on, this device drifts back to the board a couple of minutes after anyone
                stops using it — so a half-finished form is never what greets the next person. It
                only affects this device; your phone is unaffected.
              </small>
            </SettingsSection>
          )}

          {/* ── Household ───────────────────────────────────────────────── */}
          {activeSection === SECTIONS.HOUSEHOLD && (
            <SettingsSection icon={Users} title="Household">
              {active ? (
                <p className="mb-0 text-muted">
                  You’re planning with {active.household}. Its household settings are theirs to
                  change.
                </p>
              ) : (
                <HouseholdSettings />
              )}
            </SettingsSection>
          )}

          {/* ── Connected apps ──────────────────────────────────────────── */}
          {activeSection === SECTIONS.APPS && (
            <SettingsSection
              icon={Plug}
              title="Connected apps"
              description="Let another of your apps, like Fridge Board, read this one."
            >
              <ConnectedApps />
            </SettingsSection>
          )}
        </Col>
      </Row>
    </div>
  );
};

export default Settings;
