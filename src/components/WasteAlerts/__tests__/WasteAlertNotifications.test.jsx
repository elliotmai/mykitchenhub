import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import WasteAlertNotifications from '../WasteAlertNotifications';
import { makeNotification } from '../../../test-utils/factories';

describe('WasteAlertNotifications Clear all', () => {
  it('clears every alert from one button', async () => {
    const onClearAll = jest.fn(async () => {});
    render(
      <WasteAlertNotifications
        notifications={[makeNotification({ id: 'a' }), makeNotification({ id: 'b' })]}
        onClearAll={onClearAll}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    await waitFor(() => expect(onClearAll).toHaveBeenCalledTimes(1));
  });

  it('leaves Clear all out when there is only one alert to dismiss', () => {
    render(
      <WasteAlertNotifications
        notifications={[makeNotification({ id: 'a' })]}
        onClearAll={jest.fn()}
      />
    );

    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
  });

  it('says how long alerts last', () => {
    render(<WasteAlertNotifications notifications={[makeNotification()]} />);
    expect(screen.getByText(/clear themselves after a week/i)).toBeInTheDocument();
  });
});
