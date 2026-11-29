// The add/edit form. The interesting behaviour is the shelf-life field: it
// follows the ingredient and the location on its own, but the moment a cook
// types a number it becomes theirs and stops moving.

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import AddItemModal, { fromDateField, parseNumberField, toDateField } from '../AddItemModal';
import { makeItem, makeLocation } from '../../../test-utils/factories';

const LOCATIONS = [
  makeLocation({ id: 'loc-fridge', label: 'Main Fridge', type: 'fridge' }),
  makeLocation({ id: 'loc-freezer', label: 'Freezer', type: 'freezer' }),
];

const renderModal = (props = {}) =>
  render(
    <AddItemModal
      show
      onHide={jest.fn()}
      onSave={jest.fn().mockResolvedValue({ success: true })}
      locations={LOCATIONS}
      {...props}
    />
  );

const shelfLifeField = () => screen.getByLabelText('Shelf Life (days)');
const nameField = () => screen.getByPlaceholderText(/Chicken Breast/);
const locationSelect = () => screen.getByLabelText(/Storage Location/);

describe('AddItemModal shelf life', () => {
  it('fills in the ingredient-and-location default once a location is picked', async () => {
    renderModal();

    await userEvent.type(nameField(), 'Chicken Breast');
    await userEvent.selectOptions(locationSelect(), 'loc-fridge');

    // Chicken keeps two days in the fridge, not the blanket seven.
    expect(shelfLifeField()).toHaveValue('2');
  });

  it('follows a rename to a different ingredient', async () => {
    renderModal();

    await userEvent.selectOptions(locationSelect(), 'loc-fridge');
    await userEvent.type(nameField(), 'Cheese');

    expect(shelfLifeField()).toHaveValue('21');
  });

  it('re-dates the item when the location changes', async () => {
    renderModal();

    await userEvent.type(nameField(), 'Milk');
    await userEvent.selectOptions(locationSelect(), 'loc-fridge');
    expect(shelfLifeField()).toHaveValue('7');

    await userEvent.selectOptions(locationSelect(), 'loc-freezer');
    expect(shelfLifeField()).toHaveValue('90');
  });

  it('stops moving the number once the cook has typed one', async () => {
    renderModal();

    await userEvent.type(nameField(), 'Milk');
    await userEvent.selectOptions(locationSelect(), 'loc-fridge');
    await userEvent.clear(shelfLifeField());
    await userEvent.type(shelfLifeField(), '3');

    await userEvent.selectOptions(locationSelect(), 'loc-freezer');

    expect(shelfLifeField()).toHaveValue('3');
  });

  it('shows the estimated expiry date it is working from', async () => {
    renderModal();

    await userEvent.type(nameField(), 'Milk');
    await userEvent.selectOptions(locationSelect(), 'loc-fridge');

    expect(screen.getByText(/Estimated expiry/)).toBeInTheDocument();
  });
});

describe('AddItemModal saving', () => {
  const fillValidItem = async (name = 'Milk') => {
    await userEvent.type(nameField(), name);
    await userEvent.type(screen.getByPlaceholderText('e.g. 2'), '2');
    await userEvent.selectOptions(locationSelect(), 'loc-fridge');
  };

  it('leaves the shelf life out of the payload when it was never chosen', async () => {
    // The hook then works it out — which is what lets a later move to the
    // freezer extend the expiry.
    const onSave = jest.fn().mockResolvedValue({ success: true });
    renderModal({ onSave });

    await fillValidItem();
    await userEvent.click(screen.getByRole('button', { name: 'Add Item' }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].shelfLifeDays).toBeUndefined();
    expect(onSave.mock.calls[0][0]).toMatchObject({
      name: 'Milk',
      quantity: 2,
      locationId: 'loc-fridge',
      locationType: 'fridge',
    });
  });

  it('sends the shelf life the cook typed', async () => {
    const onSave = jest.fn().mockResolvedValue({ success: true });
    renderModal({ onSave });

    await fillValidItem();
    await userEvent.clear(shelfLifeField());
    await userEvent.type(shelfLifeField(), '21');
    await userEvent.click(screen.getByRole('button', { name: 'Add Item' }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].shelfLifeDays).toBe(21);
  });

  it('refuses to save a nameless item', async () => {
    const onSave = jest.fn();
    renderModal({ onSave });

    await userEvent.click(screen.getByRole('button', { name: 'Add Item' }));

    expect(await screen.findByText(/Item name is required/)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('refuses to save without a quantity', async () => {
    const onSave = jest.fn();
    renderModal({ onSave });

    await userEvent.type(nameField(), 'Milk');
    await userEvent.click(screen.getByRole('button', { name: 'Add Item' }));

    expect(await screen.findByText(/Quantity must be a number/)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('refuses to save without somewhere to put it', async () => {
    const onSave = jest.fn();
    renderModal({ onSave });

    await userEvent.type(nameField(), 'Milk');
    await userEvent.type(screen.getByPlaceholderText('e.g. 2'), '2');
    await userEvent.click(screen.getByRole('button', { name: 'Add Item' }));

    expect(await screen.findByText(/select a storage location/i)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('warns when there is nowhere to put anything', () => {
    renderModal({ locations: [] });

    expect(screen.getByText(/No storage locations found/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Item' })).toBeDisabled();
  });
});

describe('AddItemModal editing', () => {
  it('keeps a shelf life the cook chose earlier when the item is edited', async () => {
    const onSave = jest.fn().mockResolvedValue({ success: true });
    renderModal({
      editItem: makeItem({
        id: 'item-1',
        name: 'Milk',
        locationId: 'loc-fridge',
        locationType: 'fridge',
        shelfLifeDays: 3,
        shelfLifeSource: 'custom',
      }),
      onSave,
    });

    expect(shelfLifeField()).toHaveValue('3');

    await userEvent.selectOptions(locationSelect(), 'loc-freezer');
    expect(shelfLifeField()).toHaveValue('3');

    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].shelfLifeDays).toBe(3);
  });

  it('re-dates a defaulted item when it is moved to the freezer', async () => {
    const onSave = jest.fn().mockResolvedValue({ success: true });
    renderModal({
      editItem: makeItem({
        id: 'item-1',
        name: 'Milk',
        locationId: 'loc-fridge',
        locationType: 'fridge',
        shelfLifeDays: 7,
        shelfLifeSource: 'default',
      }),
      onSave,
    });

    await userEvent.selectOptions(locationSelect(), 'loc-freezer');
    expect(shelfLifeField()).toHaveValue('90');

    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    // Untouched, so the hook recalculates rather than being told.
    expect(onSave.mock.calls[0][0].shelfLifeDays).toBeUndefined();
    expect(onSave.mock.calls[0][0].locationType).toBe('freezer');
  });
});

describe('AddItemModal staples', () => {
  it('saves a staple with no quantity, no shelf life, and what it also counts as', async () => {
    const onSave = jest.fn().mockResolvedValue({ success: true });
    renderModal({ onSave });

    await userEvent.type(nameField(), 'Chicken bouillon');
    await userEvent.click(screen.getByLabelText('I always have this'));
    expect(screen.queryByLabelText('Shelf Life (days)')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Also counts as'), 'chicken broth, Chicken Stock');
    await userEvent.selectOptions(locationSelect(), 'loc-fridge');
    await userEvent.click(screen.getByRole('button', { name: 'Add Item' }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      name: 'Chicken bouillon',
      quantity: 1,
      alwaysHave: true,
      alsoCovers: ['chicken broth', 'chicken stock'],
    });
  });

  it('opens an existing staple with the switch on and its names filled in', () => {
    renderModal({
      editItem: makeItem({ name: 'Salt', alwaysHave: true, alsoCovers: ['sea salt'] }),
    });
    expect(screen.getByLabelText('I always have this')).toBeChecked();
    expect(screen.getByLabelText('Also counts as')).toHaveValue('sea salt');
  });
});

describe('AddItemModal on a phone', () => {
  it('offers bushels as a unit', () => {
    renderModal();
    expect(screen.getByRole('option', { name: 'bushels' })).toBeInTheDocument();
  });

  it('offers gallons as a unit', () => {
    renderModal();
    expect(screen.getByRole('option', { name: 'gallons' })).toBeInTheDocument();
  });

  it('asks for a number pad, not a full keyboard, and never autofills', () => {
    renderModal();
    const quantity = screen.getByLabelText(/Quantity/);
    expect(quantity).toHaveAttribute('inputmode', 'decimal');
    expect(shelfLifeField()).toHaveAttribute('inputmode', 'numeric');
    expect(screen.getByLabelText('Price ($)')).toHaveAttribute('inputmode', 'decimal');
    for (const field of [nameField(), quantity, screen.getByLabelText('Store')]) {
      expect(field).toHaveAttribute('autocomplete', 'off');
    }
  });

  it('moves to the next field on Return instead of submitting', async () => {
    const onSave = jest.fn().mockResolvedValue({ success: true });
    renderModal({ onSave });

    await userEvent.type(nameField(), 'Apples{enter}');

    expect(screen.getByLabelText(/Quantity/)).toHaveFocus();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('saves a fraction or a comma decimal as a number', async () => {
    const onSave = jest.fn().mockResolvedValue({ success: true });
    renderModal({ onSave });

    await userEvent.type(nameField(), 'Apples');
    await userEvent.type(screen.getByLabelText(/Quantity/), '1 1/2');
    await userEvent.selectOptions(screen.getByLabelText('Unit'), 'bushels');
    await userEvent.selectOptions(locationSelect(), 'loc-fridge');
    await userEvent.type(screen.getByLabelText('Price ($)'), '24,50');
    await userEvent.click(screen.getByRole('button', { name: 'Add Item' }));

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ quantity: 1.5, unit: 'bushels', price: 24.5 })
      )
    );
  });

  it('refuses a shelf life that is not a whole number of days', async () => {
    const onSave = jest.fn().mockResolvedValue({ success: true });
    renderModal({ onSave });

    await userEvent.type(nameField(), 'Milk');
    await userEvent.type(screen.getByLabelText(/Quantity/), '1');
    await userEvent.selectOptions(locationSelect(), 'loc-fridge');
    await userEvent.clear(shelfLifeField());
    await userEvent.type(shelfLifeField(), '3.5');
    await userEvent.click(screen.getByRole('button', { name: 'Add Item' }));

    expect(await screen.findByText(/whole number of days/)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('parseNumberField', () => {
  it.each([
    ['2', 2],
    ['1.5', 1.5],
    ['.5', 0.5],
    ['2.', 2],
    ['1,5', 1.5],
    ['$8.99', 8.99],
    ['½', 0.5],
    ['1 1/2', 1.5],
  ])('reads %p as %p', (raw, expected) => {
    expect(parseNumberField(raw)).toBe(expected);
  });

  it.each(['', 'abc', '2e3', '1..2'])('rejects %p', (raw) => {
    expect(parseNumberField(raw)).toBeNaN();
  });
});

describe('AddItemModal purchases', () => {
  const twoCartons = () =>
    makeItem({
      id: 'milk',
      name: 'Milk',
      quantity: 3,
      unit: 'gallons',
      locationId: 'loc-fridge',
      locationType: 'fridge',
      batches: [
        { quantity: 1, addedAt: new Date(2026, 10, 20, 9), expiresAt: new Date(2026, 10, 30, 9) },
        { quantity: 2, addedAt: new Date(2026, 10, 27, 9), expiresAt: new Date(2026, 11, 6, 9) },
      ],
    });

  it('lists each purchase with its amount and use-by date, and adds them up', () => {
    renderModal({ editItem: twoCartons() });

    expect(screen.getByTestId('purchase-editor')).toBeInTheDocument();
    const amounts = screen.getAllByLabelText(/^Amount, bought/);
    expect(amounts.map((el) => el.value)).toEqual(['1', '2']);
    expect(screen.getAllByLabelText('Use by').map((el) => el.value)).toEqual([
      '2026-11-30',
      '2026-12-06',
    ]);
    expect(screen.getByPlaceholderText('e.g. 2')).toHaveValue('3');
    expect(screen.getByPlaceholderText('e.g. 2')).toHaveAttribute('readonly');
  });

  it('saves edited amounts and dates, without the removed purchase', async () => {
    const onSave = jest.fn().mockResolvedValue({ success: true });
    renderModal({ editItem: twoCartons(), onSave });

    const [first] = screen.getAllByLabelText(/^Amount, bought/);
    await userEvent.clear(first);
    await userEvent.type(first, '0.5');
    const [, secondDate] = screen.getAllByLabelText('Use by');
    await userEvent.clear(secondDate);
    await userEvent.type(secondDate, '2026-12-10');
    await userEvent.click(screen.getAllByRole('button', { name: /Remove the purchase/ })[0]);
    await userEvent.click(screen.getByRole('button', { name: /Save/ }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const payload = onSave.mock.calls[0][0];
    expect(payload.quantity).toBe(2);
    expect(payload.batches).toEqual([
      { quantity: 2, addedAt: new Date(2026, 10, 27, 9), expiresAt: new Date(2026, 11, 10, 12) },
    ]);
  });

  it('will not save a purchase it cannot read, or none at all', async () => {
    const onSave = jest.fn().mockResolvedValue({ success: true });
    renderModal({ editItem: twoCartons(), onSave });

    const [first, second] = screen.getAllByLabelText(/^Amount, bought/);
    await userEvent.clear(first);
    await userEvent.type(first, 'lots');
    await userEvent.click(screen.getByRole('button', { name: /Save/ }));
    expect(await screen.findByText(/Each purchase needs an amount/)).toBeInTheDocument();

    await userEvent.clear(first);
    await userEvent.type(first, '0');
    await userEvent.clear(second);
    await userEvent.type(second, '0');
    await userEvent.click(screen.getByRole('button', { name: /Save/ }));
    expect(await screen.findByText(/That leaves none/)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows no purchase list for an item bought once', () => {
    renderModal({ editItem: makeItem({ name: 'Milk' }) });
    expect(screen.queryByTestId('purchase-editor')).not.toBeInTheDocument();
  });
});

describe('date fields', () => {
  it('round-trips a day in local time', () => {
    expect(toDateField(new Date(2026, 0, 5, 23))).toBe('2026-01-05');
    expect(fromDateField('2026-01-05')).toEqual(new Date(2026, 0, 5, 12));
    expect(toDateField(null)).toBe('');
    expect(fromDateField('')).toBeNull();
  });
});
