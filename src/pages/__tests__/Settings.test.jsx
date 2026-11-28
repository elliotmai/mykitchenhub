// Settings, focused on the Waste Alerts panel added in 6.2. The other panels
// are covered by their own component tests; what matters here is that the SMS
// preferences are reachable and that saving writes the documented shape.

import React from 'react';

import Settings from '../Settings';
import {
  renderWithProviders,
  screen,
  waitFor,
  act,
  userEvent,
  firestoreMock as fs,
  authMock,
} from '../../test-utils';
import { asDocs, makeLocation, makeUserProfile } from '../../test-utils/factories';

const UID = 'test-uid';

const renderSettings = async (userProfile = makeUserProfile()) => {
  const view = renderWithProviders(<Settings />, {
    route: '/settings',
    user: authMock.__user({ uid: UID }),
    userProfile,
  });

  await waitFor(() => expect(fs.onSnapshot).toHaveBeenCalled());
  await act(async () => {
    fs.__emit(`users/${UID}/storageLocations`, asDocs([makeLocation({ id: 'loc-fridge' })]));
  });

  return view;
};

/** The settings sidebar renders its sections as buttons, not links. */
const section = (name) => screen.getByRole('button', { name });

describe('Settings waste alerts panel', () => {
  it('offers a Waste Alerts section', async () => {
    await renderSettings();
    expect(section(/Waste Alerts/)).toBeInTheDocument();
  });

  it('opens the SMS preferences when the section is chosen', async () => {
    await renderSettings();

    expect(screen.queryByTestId('sms-alert-settings')).not.toBeInTheDocument();

    await act(async () => {
      await userEvent.click(section(/Waste Alerts/));
    });

    expect(screen.getByTestId('sms-alert-settings')).toBeInTheDocument();
    expect(
      screen.getByText(/A daily nudge about food that is about to go off/)
    ).toBeInTheDocument();
  });

  it('saves the preferences to the user document', async () => {
    await renderSettings();

    await act(async () => {
      await userEvent.click(section(/Waste Alerts/));
    });
    await act(async () => {
      await userEvent.click(screen.getByLabelText(/Text me when food is about to go off/));
      await userEvent.type(screen.getByLabelText('Mobile number'), '5551234567');
      await userEvent.click(screen.getByRole('button', { name: /Save Alert Preferences/ }));
    });

    await waitFor(() => expect(fs.setDoc).toHaveBeenCalled());
    const [ref, payload] = fs.setDoc.mock.calls[0];
    expect(fs.pathOf(ref)).toBe(`users/${UID}`);
    expect(payload.preferences.smsAlerts).toEqual({
      enabled: true,
      phoneNumber: '5551234567',
      time: '09:00',
    });
  });

  it('starts on the profile section, not on alerts', async () => {
    await renderSettings();

    expect(screen.getByPlaceholderText('Your name')).toBeInTheDocument();
    expect(screen.queryByTestId('sms-alert-settings')).not.toBeInTheDocument();
  });
});

describe('Settings connected apps panel', () => {
  it('opens Connected apps from the sidebar', async () => {
    await renderSettings();
    expect(screen.queryByTestId('connected-apps')).not.toBeInTheDocument();

    await act(async () => {
      await userEvent.click(section(/Connected apps/));
    });

    expect(screen.getByTestId('connected-apps')).toBeInTheDocument();
    expect(await screen.findByText(/No apps connected/)).toBeInTheDocument();
  });
});

describe('Settings meal planning panel', () => {
  const openMealPlanning = async () => {
    await act(async () => {
      await userEvent.click(section(/Meal planning/));
    });
    return screen.getByTestId('meal-plan-settings');
  };

  it('defaults to 2 servings and no restrictions', async () => {
    await renderSettings();
    await openMealPlanning();

    expect(screen.getByRole('group', { name: 'Default servings' })).toHaveTextContent('2');
    expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0);
    expect(screen.getByRole('button', { name: /Save meal planning/ })).toBeDisabled();
  });

  it('saves the defaults without touching the other preferences', async () => {
    await renderSettings(
      makeUserProfile({ preferences: { smsAlerts: { enabled: true, phoneNumber: '555' } } })
    );
    await openMealPlanning();

    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: /More default servings/ }));
      await userEvent.click(screen.getByRole('button', { name: 'No pork' }));
      await userEvent.click(screen.getByRole('button', { name: 'Italian' }));
      await userEvent.click(screen.getByRole('button', { name: 'Fri' }));
      await userEvent.type(screen.getByLabelText('Ingredients to leave out'), 'olives');
      await userEvent.click(screen.getByLabelText(/Find new recipes with AI by default/));
      await userEvent.click(screen.getByRole('button', { name: /Save meal planning/ }));
    });

    await waitFor(() => expect(fs.setDoc).toHaveBeenCalled());
    const [ref, payload] = fs.setDoc.mock.calls[fs.setDoc.mock.calls.length - 1];
    expect(fs.pathOf(ref)).toBe(`users/${UID}`);
    expect(payload.preferences.smsAlerts).toEqual({ enabled: true, phoneNumber: '555' });
    expect(payload.preferences.mealPlan).toEqual({
      defaultServings: 3,
      restrictions: ['no-pork'],
      kinds: ['italian'],
      avoid: ['olives'],
      useAI: true,
      skipWeekdays: [5],
    });
    expect(await screen.findByText(/Plan my week” will start from these/)).toBeInTheDocument();
  });

  it('opens straight to a section from its address', async () => {
    renderWithProviders(<Settings />, {
      route: '/settings#meal-planning',
      user: authMock.__user({ uid: UID }),
      userProfile: makeUserProfile(),
    });

    expect(await screen.findByTestId('meal-plan-settings')).toBeInTheDocument();
  });
});
