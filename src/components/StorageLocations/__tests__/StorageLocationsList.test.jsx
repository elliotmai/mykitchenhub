import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import StorageLocationsList from '../StorageLocationsList';

const PLACES = [
  { id: 'f', label: 'Main Fridge', type: 'fridge', icon: '🧊', color: '#123456', isDefault: true },
  { id: 'z', label: 'Garage freezer', type: 'freezer', icon: '❄️', color: '#7a5bb5' },
  { id: 'c', label: 'Spice drawer', type: 'drawer', icon: '?', color: '#c0591f' },
];

const show = (props = {}) => {
  const done = { success: true };
  const spies = {
    onAdd: jest.fn(async () => done),
    onEdit: jest.fn(async () => done),
    onDelete: jest.fn(async () => done),
  };
  render(<StorageLocationsList locations={PLACES} {...spies} {...props} />);
  return { ...spies, ...props };
};
const click = (name, element = document.body) =>
  userEvent.click(within(element).getByRole('button', { name }));
const dialog = () => screen.getByRole('dialog');
const sheet = () => within(dialog());

describe('StorageLocationsList', () => {
  it('groups the places, and keeps the ones that came with the kitchen', () => {
    show();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Fridges',
      'Freezers',
      'Cabinets and pantry',
    ]);
    expect(screen.queryByRole('button', { name: 'Remove Main Fridge' })).not.toBeInTheDocument();
  });

  it('waits, and says when there are none', () => {
    const { rerender } = render(<StorageLocationsList loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading your places');
    rerender(<StorageLocationsList locations={[]} />);
    expect(screen.getByText(/No places yet/)).toBeInTheDocument();
  });

  it('adds a place with its kind, picture and color', async () => {
    const { onAdd } = show();
    await click('Add a place');
    await click('Add it', dialog());
    expect(sheet().getByRole('alert')).toHaveTextContent('Give it a name first');
    await userEvent.type(sheet().getByLabelText('Name'), 'Bar fridge ');
    await click('Freezer', dialog());
    await click('Teal', dialog());
    await click('Add it', dialog());
    await waitFor(() =>
      expect(onAdd).toHaveBeenCalledWith({
        label: 'Bar fridge',
        type: 'freezer',
        icon: '❄️',
        color: '#1b8a83',
      })
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('changes one without changing its kind, and keeps an old color on offer', async () => {
    const { onEdit } = show();
    await click('Change Main Fridge');
    expect(sheet().getByRole('button', { name: 'The color it has now' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(sheet().queryByText('What kind of place')).not.toBeInTheDocument();
    await userEvent.type(sheet().getByLabelText('Name'), ' 2');
    await click('Save', dialog());
    await waitFor(() =>
      expect(onEdit).toHaveBeenCalledWith('f', {
        label: 'Main Fridge 2',
        icon: '🧊',
        color: '#123456',
      })
    );
  });

  it('says why a change or a removal did not work', async () => {
    show({
      onEdit: jest.fn(async () => ({ success: false, error: 'There is one with that name.' })),
      onDelete: jest.fn(async () => ({ success: false, error: 'It still has food in it.' })),
    });
    await click('Change Garage freezer');
    await click('Save', dialog());
    expect(await sheet().findByText('There is one with that name.')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await click('Remove Garage freezer');
    await click('Remove', dialog());
    expect(await screen.findByText('It still has food in it.')).toBeInTheDocument();
  });
});
