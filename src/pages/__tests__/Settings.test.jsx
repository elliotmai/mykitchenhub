// Settings: one list, a page with its own address for each thing in it, and
// each page saving the shape the rest of the app reads.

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

const renderSettings = async (page = '', userProfile = makeUserProfile()) => {
  const view = renderWithProviders(<Settings />, {
    route: `/settings${page}`,
    user: authMock.__user({ uid: UID }),
    userProfile,
  });

  // Let a page that loads something settle.
  await act(async () => {});

  return view;
};

const row = (name) => screen.getByRole('link', { name });

describe('Settings list', () => {
  it('names every page, and opens one at its own address', async () => {
    const { user } = await renderSettings();

    [
      /Meal planning/,
      /Prep reminders/,
      /Storage places/,
      /Use-it-up alerts/,
      /HelloFresh/,
      /Spending/,
      /Fridge display/,
      /Connected apps/,
      /On your phone/,
      /Profile/,
      /Password/,
      /What’s new/,
      /Report a problem/,
    ].forEach((name) => expect(row(name)).toBeInTheDocument());

    await user.click(row(/Profile/));
    expect(screen.getByRole('heading', { level: 1, name: 'Profile' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
  });

  it('comes back to the list', async () => {
    const { user } = await renderSettings('#password');

    await user.click(row('All settings'));
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  });

  it('shows the list for an address it does not know', async () => {
    await renderSettings('#billing');
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  });

  it('signs out', async () => {
    const { user } = await renderSettings();

    await user.click(screen.getByRole('button', { name: /Sign out/ }));
    expect(authMock.signOut).toHaveBeenCalled();
  });

  it('lists the places food is kept', async () => {
    await renderSettings('#locations');
    await act(async () => {
      fs.__emit(
        `users/${UID}/storageLocations`,
        asDocs([makeLocation({ id: 'loc-fridge', label: 'Garage Fridge' })])
      );
    });
    expect(await screen.findByText('Garage Fridge')).toBeInTheDocument();
  });
});

describe('Settings alerts page', () => {
  it('saves the preferences to the user document', async () => {
    await renderSettings('#alerts');

    await act(async () => {
      await userEvent.click(screen.getByLabelText(/Text me when food is about to go off/));
      await userEvent.type(screen.getByLabelText('Mobile number'), '5551234567');
      await userEvent.click(screen.getByRole('button', { name: /Save alerts/ }));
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
});

describe('Settings connected apps panel', () => {
  it('says when nothing is connected', async () => {
    await renderSettings('#apps');

    expect(screen.getByTestId('connected-apps')).toBeInTheDocument();
    expect(await screen.findByText(/No apps connected/)).toBeInTheDocument();
  });
});

describe('Settings meal planning panel', () => {
  it('defaults to 2 servings and no restrictions', async () => {
    await renderSettings('#meal-planning');

    expect(screen.getByRole('group', { name: 'Default servings' })).toHaveTextContent('2');
    expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0);
    expect(screen.getByRole('button', { name: /Save meal planning/ })).toBeDisabled();
  });

  it('saves the defaults without touching the other preferences', async () => {
    await renderSettings(
      '#meal-planning',
      makeUserProfile({ preferences: { smsAlerts: { enabled: true, phoneNumber: '555' } } })
    );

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
});
