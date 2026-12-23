import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import ShareControls from '../ShareControls';
import { inviteByEmail, setSharing, shareLink, sharingPeople } from '../../backend/sharing';

const PEOPLE = [
  { user_id: 'u2', name: 'Sam', email: 'sam@example.com', can_edit: true },
  { email: 'jo@example.com', can_edit: false, pending: true },
];
const show = async () => {
  sharingPeople.mockResolvedValue(PEOPLE);
  render(<ShareControls kind="partner" what="plan events with you" />);
  await screen.findByText('Shared with');
  return userEvent.setup();
};

describe('ShareControls', () => {
  it('makes a link, copies it, and can stop the old one', async () => {
    const user = await show();
    await user.click(screen.getByRole('button', { name: 'Get the invite link' }));
    expect((await screen.findByLabelText('Invite link')).value).toMatch(/\/join\/tok/);
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Link copied.');
    await user.click(screen.getByRole('button', { name: /Make a new link/ }));
    expect(await screen.findByText(/The old one no longer works/)).toBeInTheDocument();
    expect(shareLink).toHaveBeenLastCalledWith('partner', '', true);
  });

  it('invites by email', async () => {
    const user = await show();
    expect(screen.getByRole('button', { name: 'Invite' })).toBeDisabled();
    await user.type(screen.getByLabelText('Invite by email'), 'kim@example.com');
    await user.click(screen.getByRole('button', { name: 'Invite' }));
    expect(await screen.findByText(/^Invited kim@example.com/)).toBeInTheDocument();
    expect(inviteByEmail).toHaveBeenCalledWith('partner', '', 'kim@example.com');
  });

  it('changes what someone can do, and removes them', async () => {
    const user = await show();
    expect(screen.getByText('Invited, not joined yet')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('What Sam can do'), 'view');
    expect(setSharing).toHaveBeenLastCalledWith('partner', '', PEOPLE[0], { canEdit: false });
    await user.click(screen.getByRole('button', { name: 'Remove jo@example.com' }));
    await waitFor(() =>
      expect(setSharing).toHaveBeenLastCalledWith('partner', '', PEOPLE[1], { remove: true })
    );
  });

  it('says why something did not work', async () => {
    const user = await show();
    shareLink.mockRejectedValueOnce(new Error('Only the household can do that.'));
    await user.click(screen.getByRole('button', { name: 'Get the invite link' }));
    expect(await screen.findByText('Only the household can do that.')).toBeInTheDocument();
  });
});
