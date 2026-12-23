import React from 'react';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import AskKitchen, { openAsk } from '../AskKitchen';

jest.mock('../../../backend/askHive', () => ({
  ask: jest.fn(async () => ({
    reply: 'Dinner drafted.',
    drafts: [{ id: '11111111-2222-3333-4444-555555555555', summary: 'Plan Thursday dinner' }],
  })),
  confirmDraft: jest.fn(async () => ({ ok: true, text: 'Planned.' })),
  askFacts: jest.fn(async () => []),
  forgetFact: jest.fn(async () => ({})),
}));

describe('AskKitchen', () => {
  it('opens, drafts, and saves only after Confirm', async () => {
    const { confirmDraft } = require('../../../backend/askHive');
    render(<AskKitchen />);
    fireEvent.click(screen.getByRole('button', { name: /ask/i }));
    fireEvent.change(screen.getByPlaceholderText(/ask or tell hive/i), {
      target: { value: 'plan thursday dinner' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('Plan Thursday dinner');
    expect(confirmDraft).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() =>
      expect(confirmDraft).toHaveBeenCalledWith('11111111-2222-3333-4444-555555555555')
    );
    await screen.findByText('Saved');
  });

  it('opens from elsewhere, for the pages that hide the button', () => {
    render(<AskKitchen />);
    expect(screen.queryByPlaceholderText(/ask or tell hive/i)).toBeNull();
    act(() => openAsk());
    expect(screen.getByPlaceholderText(/ask or tell hive/i)).toBeInTheDocument();
  });
});
