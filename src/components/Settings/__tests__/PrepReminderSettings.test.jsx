import React from 'react';

import PrepReminderSettings from '../PrepReminderSettings';
import {
  fireEvent,
  firestoreMock as fs,
  renderWithProviders,
  screen,
  userEvent,
  waitFor,
} from '../../../test-utils';

describe('PrepReminderSettings', () => {
  it('saves the time dinner is eaten, and only when it changed', async () => {
    renderWithProviders(<PrepReminderSettings />);
    const save = await screen.findByRole('button', { name: 'Save prep reminders' });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Dinner time'), { target: { value: '19:15' } });
    await userEvent.click(save);
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.');
    expect(fs.setDoc.mock.calls.at(-1)[1].preferences.prepReminders).toEqual({
      enabled: true,
      dinnerTime: '19:15',
    });
  });

  it('turns them off, and says when that did not save', async () => {
    renderWithProviders(<PrepReminderSettings />);
    await userEvent.click(await screen.findByLabelText('Remind me about dinner prep'));
    expect(screen.getByLabelText('Dinner time')).toBeDisabled();
    fs.setDoc.mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'Save prep reminders' }));
    await waitFor(() => expect(screen.getByRole('status')).not.toHaveTextContent('Saved.'));
  });
});
