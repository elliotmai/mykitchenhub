// "Is this how much you still have?" — keep the number, or type the real one.

import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import AmountCheck from '../AmountCheck';
import { makeItem } from '../../../test-utils/factories';

const milk = () => makeItem({ id: 'milk', name: 'Milk', quantity: 1.5, unit: 'gallons' });
const eggs = () => makeItem({ id: 'eggs', name: 'Eggs', quantity: 12, unit: '' });

const renderCheck = (props = {}) =>
  render(
    <AmountCheck
      title="Is this how much you still have?"
      intro="A quick check."
      items={[milk(), eggs()]}
      onConfirm={jest.fn().mockResolvedValue({ success: true })}
      {...props}
    />
  );

describe('AmountCheck', () => {
  it('shows each item with the amount held', () => {
    renderCheck();
    const check = screen.getByRole('region', { name: 'Is this how much you still have?' });
    expect(within(check).getByLabelText('How much Milk is left, in gallons')).toHaveValue('1.5');
    expect(within(check).getByLabelText('How much Eggs is left')).toHaveValue('12');
    expect(check).toHaveTextContent('A quick check.');
  });

  it('keeps the number on "Right", and the row goes away', async () => {
    const onConfirm = jest.fn().mockResolvedValue({ success: true });
    renderCheck({ onConfirm });

    await userEvent.click(screen.getByRole('button', { name: '1.5 gallons of Milk is right' }));

    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ id: 'milk' }), 1.5);
    expect(screen.queryByLabelText(/How much Milk/)).not.toBeInTheDocument();
  });

  it('saves a typed amount', async () => {
    const onConfirm = jest.fn().mockResolvedValue({ success: true });
    renderCheck({ onConfirm });

    const field = screen.getByLabelText('How much Eggs is left');
    await userEvent.clear(field);
    await userEvent.type(field, '4');
    await userEvent.click(screen.getByRole('button', { name: 'Save 4 of Eggs' }));

    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ id: 'eggs' }), 4);
  });

  it('asks again for an amount it cannot read, and shows a failed save', async () => {
    const onConfirm = jest.fn().mockResolvedValue({ success: false, error: 'Offline.' });
    renderCheck({ onConfirm, items: [milk()] });

    const field = screen.getByLabelText(/How much Milk/);
    await userEvent.clear(field);
    await userEvent.type(field, 'lots');
    await userEvent.click(screen.getByRole('button', { name: /Save/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter how much is left');
    expect(onConfirm).not.toHaveBeenCalled();

    await userEvent.clear(field);
    await userEvent.type(field, '1');
    await userEvent.click(screen.getByRole('button', { name: /Save/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('Offline.');
    expect(screen.getByLabelText(/How much Milk/)).toBeInTheDocument();
  });

  it('falls back to a plain message when a save fails without one', async () => {
    renderCheck({ onConfirm: jest.fn().mockResolvedValue({ success: false }), items: [milk()] });
    await userEvent.click(screen.getByRole('button', { name: /is right/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save that.');
  });

  it('confirms them all at once', async () => {
    const onConfirm = jest
      .fn()
      .mockResolvedValueOnce({ success: true })
      .mockResolvedValueOnce({ success: false });
    renderCheck({ onConfirm });

    await userEvent.click(screen.getByRole('button', { name: "They're all right" }));

    expect(onConfirm).toHaveBeenCalledTimes(2);
    // The one that failed to save is still there to try again.
    expect(screen.queryByLabelText(/How much Milk/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/How much Eggs/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: "They're all right" })).not.toBeInTheDocument();
  });

  it('can be put off', async () => {
    const onDismiss = jest.fn();
    renderCheck({ onDismiss });
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('shows nothing with nothing to ask about', () => {
    const { container } = renderCheck({ items: [] });
    expect(container).toBeEmptyDOMElement();
    const { container: noHandler } = render(<AmountCheck title="x" items={[milk()]} />);
    expect(noHandler).toBeEmptyDOMElement();
  });
});
