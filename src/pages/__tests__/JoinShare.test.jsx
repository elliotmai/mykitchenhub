import React from 'react';
import { Route, Routes } from 'react-router-dom';

import JoinShare from '../JoinShare';
import { renderWithProviders, screen, waitFor, userEvent } from '../../test-utils';
import { joinShare } from '../../backend/sharing';
import { setActiveKitchen } from '../../backend/supabase';
import { PENDING_SHARE_KEY } from '../../components/Auth/HouseholdGate';

const open = (options) =>
  renderWithProviders(
    <Routes>
      <Route path="/join/:token" element={<JoinShare />} />
      <Route path="/events" element={<p>The events</p>} />
      <Route path="/login" element={<p>Sign in first</p>} />
    </Routes>,
    { route: '/join/abc123', ...options }
  );

describe('opening an invite link', () => {
  it('joins and lands on the events', async () => {
    open();
    expect(await screen.findByText('The events')).toBeInTheDocument();
    expect(joinShare).toHaveBeenCalledWith('abc123');
    expect(setActiveKitchen).toHaveBeenCalledWith(expect.objectContaining({ can_edit: true }));
  });

  it('remembers the link and asks for a sign-in first', async () => {
    open({ user: null });
    expect(await screen.findByText('Sign in first')).toBeInTheDocument();
    expect(window.localStorage.getItem(PENDING_SHARE_KEY)).toBe('abc123');
    window.localStorage.clear();
  });

  it('says why a dead link did not work, with a way on', async () => {
    joinShare.mockRejectedValueOnce(new Error('This link has been stopped.'));
    open();
    expect(await screen.findByText('This link has been stopped.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Go to KitchenHub' }));
    await waitFor(() => expect(screen.getByText('The events')).toBeInTheDocument());
  });
});
