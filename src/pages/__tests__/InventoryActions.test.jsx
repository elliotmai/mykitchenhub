// What a cook can do with one food at home: use, refill, replace, toss, type
// the amount, freeze, move, run out. Each says what it did, writes it, and can
// be taken back.

import React from 'react';

import Inventory from '../Inventory';
import {
  renderWithProviders,
  screen,
  waitFor,
  within,
  act,
  userEvent,
  firestoreMock as fs,
} from '../../test-utils';
import { asDocs, makeItem, makeLocation } from '../../test-utils/factories';
import {
  allowMotion,
  fakeCanvas,
  fakeClock,
  pointerEvent,
  restoreMotion,
} from '../../test-utils/motionStage';

const UID = 'test-uid';
const PLACES = [
  makeLocation({ id: 'loc-fridge', label: 'Main Fridge', type: 'fridge' }),
  makeLocation({ id: 'loc-freezer', label: 'Freezer', type: 'freezer' }),
  makeLocation({ id: 'loc-garage', label: 'Garage freezer', type: 'freezer' }),
];
const milk = (overrides = {}) =>
  makeItem({
    id: 'milk',
    name: 'Milk',
    quantity: 1,
    unit: 'gallon',
    locationId: 'loc-fridge',
    locationType: 'fridge',
    ...overrides,
  });

const openFood = async (item = milk()) => {
  renderWithProviders(<Inventory />, { route: '/inventory' });
  await waitFor(() =>
    expect(fs.__listenerCount(`users/${UID}/storageLocations`)).toBeGreaterThan(0)
  );
  await act(async () => {
    fs.__emit(`users/${UID}/storageLocations`, asDocs(PLACES));
    fs.__emit(`users/${UID}/inventory`, asDocs([item]));
  });
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { expanded: false, name: new RegExp(item.name) }));
  return user;
};

const acts = () => screen.getByRole('group', { name: /What happened to/ });
const press = (user, name, where = acts()) =>
  user.click(within(where).getByRole('button', { name }));
const lastWrite = () => fs.updateDoc.mock.calls.at(-1)?.[1];

describe('one food at home', () => {
  it('uses a helping, says what is left, and takes it back', async () => {
    const user = await openFood();
    await press(user, /^Use/);
    expect(await screen.findByText(/^Used ¼ of a gallon|^Used ¼ gallon/)).toBeInTheDocument();
    expect(lastWrite().quantity).toBe(0.75);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(fs.setDoc).toHaveBeenCalled());
    expect(fs.setDoc.mock.calls.at(-1)[1]).toMatchObject({ name: 'Milk', quantity: 1 });
  });

  it('refills it and replaces it', async () => {
    const user = await openFood(
      milk({ quantity: 0.25, purchaseHistory: [{ quantity: 1, unit: 'gallon' }] })
    );
    await press(user, 'Refill');
    expect(await screen.findByText('Milk is topped up to 1 gallon.')).toBeInTheDocument();
    await press(user, 'Replace');
    expect(await screen.findByText('New milk, 1 gallon. The old one is gone.')).toBeInTheDocument();
  });

  it('tosses it', async () => {
    const user = await openFood();
    await press(user, 'Toss');
    expect(await screen.findByText('Tossed the milk, 1 gallon.')).toBeInTheDocument();
    expect(fs.pathOf(fs.deleteDoc.mock.calls.at(-1)[0])).toMatch(/inventory\/milk$/);
  });

  it('takes a typed amount, fractions and all, and explains a bad one', async () => {
    const user = await openFood();
    await user.click(screen.getByRole('button', { name: 'Type the amount' }));
    const box = screen.getByLabelText('How much is left?');
    await user.clear(box);
    await user.type(box, 'lots');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter how much is left, like 1 or ½.');
    await user.clear(box);
    await user.type(box, '1/2');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(lastWrite()?.quantity).toBe(0.5));
  });

  it('says why when it does not save', async () => {
    const user = await openFood();
    fs.updateDoc.mockRejectedValueOnce(new Error('offline'));
    await press(user, /^Use/);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(/^Used/)).not.toBeInTheDocument();
  });

  it('puts the last of it on the list and off the shelf', async () => {
    const user = await openFood(milk({ quantity: 0 }));
    expect(within(acts()).getByRole('button', { name: /^Use/ })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Put it on the list' }));
    expect(await screen.findByText('Milk is on the shopping list.')).toBeInTheDocument();
    expect(fs.addDoc.mock.calls.at(-1)[1]).toMatchObject({ name: 'Milk' });
    expect(fs.deleteDoc).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(fs.setDoc).toHaveBeenCalled());
  });

  it('takes it off without buying more', async () => {
    const user = await openFood(milk({ quantity: 0 }));
    await user.click(screen.getByRole('button', { name: 'Take it off' }));
    expect(await screen.findByText('Milk is off the list of food at home.')).toBeInTheDocument();
  });

  it('moves it to another place', async () => {
    const user = await openFood();
    await user.click(screen.getByRole('button', { name: 'Move' }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByRole('button', { name: /It is here now/ })).toBeDisabled();
    await press(user, /^Garage freezer/, sheet);
    await waitFor(() =>
      expect(lastWrite()).toMatchObject({ locationId: 'loc-garage', locationType: 'freezer' })
    );
  });

  it('freezes half, in the freezer that was picked', async () => {
    const user = await openFood(milk({ name: 'Ground beef', quantity: 2, unit: 'lb' }));
    await user.click(screen.getByRole('button', { name: 'Freeze' }));
    const sheet = await screen.findByRole('dialog');
    expect(sheet).toHaveTextContent('You have 2 lb.');
    await press(user, /^Garage freezer/, sheet);
    await press(user, 'Freeze half', sheet);
    expect(
      await screen.findByText(/^Half of the ground beef is in the garage freezer/i)
    ).toBeInTheDocument();
  });

  it('shows when it keeps until, its note and each purchase', async () => {
    const later = new Date(Date.now() + 40 * 864e5);
    await openFood(milk({ expiresAt: later, notes: 'For pancakes' }));
    expect(screen.getByText(/^Keeps until/)).toBeInTheDocument();
    expect(screen.getByText('For pancakes')).toBeInTheDocument();
  });
});

describe('one food at home, acted out', () => {
  let paper;
  let clock;
  beforeEach(() => {
    paper = fakeCanvas();
  });
  afterEach(() => {
    clock?.restore();
    clock = null;
    paper.restore();
    restoreMotion();
  });

  it('sets the amount where the level is dragged', async () => {
    await openFood();
    const tub = screen.getByRole('img', { name: /^Milk, 1 gallon/ });
    await act(async () => {
      tub.dispatchEvent(pointerEvent('pointerdown', 170, 80));
      tub.dispatchEvent(pointerEvent('pointermove', 170, 131));
    });
    expect(screen.getByRole('img', { name: /^Milk, ½/ })).toBeInTheDocument();
    await act(async () => {
      tub.dispatchEvent(pointerEvent('pointerup', 170, 131));
    });
    await waitFor(() => expect(lastWrite()?.quantity).toBe(0.5));
  });

  it('is saved while the tub is still pouring', async () => {
    allowMotion();
    await openFood();
    clock = fakeClock();
    await act(async () => {
      within(acts()).getByRole('button', { name: /^Use/ }).click();
    });
    expect(lastWrite().quantity).toBe(0.75);
    await act(() => clock.run(200));
    expect(within(acts()).getByRole('button', { name: 'Refill' })).toBeEnabled();
  });
});
