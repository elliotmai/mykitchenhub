import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';

import InstallPrompt from '../InstallPrompt';

const offer = (outcome = 'accepted') =>
  Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: jest.fn(),
    userChoice: Promise.resolve({ outcome }),
  });

describe('InstallPrompt', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    window.localStorage.clear();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
  const offered = (event) =>
    act(() => {
      window.dispatchEvent(event);
      jest.advanceTimersByTime(31000);
    });

  it('waits a while before asking, then installs', async () => {
    render(<InstallPrompt />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const event = offer();
    offered(event);
    expect(event.defaultPrevented).toBe(true);
    await act(async () => screen.getByRole('button', { name: 'Install App' }).click());
    expect(event.prompt).toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('does not ask again for a week after "Not Now"', () => {
    const { unmount } = render(<InstallPrompt />);
    offered(offer());
    act(() => screen.getByRole('button', { name: 'Not Now' }).click());
    unmount();
    render(<InstallPrompt />);
    offered(offer());
    expect(screen.queryByText('Works offline')).not.toBeInTheDocument();
  });
});
