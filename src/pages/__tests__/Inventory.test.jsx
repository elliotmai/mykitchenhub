// The inventory page end to end from the frontend's side: real hooks, real
// components, mocked Firestore.
//
// The focus here is the app-shortcut entry point. An installed PWA offers "Add
// Item" from a long-press on the home-screen icon, and that shortcut opens
// /inventory?action=add — but nothing on the page had ever read the parameter,
// so the shortcut dropped the cook on the inventory list with no form open and
// no clue that it was meant to do anything (roadmap 9.4).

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

const UID = 'test-uid';

const LOCATIONS = [
  makeLocation({ id: 'loc-fridge', label: 'Main Fridge', type: 'fridge', isDefault: true }),
  makeLocation({ id: 'loc-pantry', label: 'Pantry', type: 'pantry', isDefault: true }),
];

const ITEMS = [makeItem({ id: 'item-milk', name: 'Milk', locationId: 'loc-fridge' })];

/** Render the page signed in, with the kitchen already delivered. */
const renderPage = async ({ route = '/inventory', items = ITEMS } = {}) => {
  const view = renderWithProviders(<Inventory />, { route });

  await waitFor(() =>
    expect(fs.__listenerCount(`users/${UID}/storageLocations`)).toBeGreaterThan(0)
  );

  await act(async () => {
    fs.__emit(`users/${UID}/storageLocations`, asDocs(LOCATIONS));
    fs.__emit(`users/${UID}/inventory`, asDocs(items));
  });

  return { ...view, user: userEvent.setup() };
};

describe('Inventory page', () => {
  it('lists what is in the kitchen', async () => {
    await renderPage();
    expect(screen.getByText('Milk')).toBeInTheDocument();
  });

  it('does not open the add form on a plain visit', async () => {
    await renderPage();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Inventory page — the "Add Item" app shortcut', () => {
  it('opens the add form when launched with ?action=add', async () => {
    await renderPage({ route: '/inventory?action=add' });

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
  });

  it('clears the parameter, so closing the form does not reopen it', async () => {
    const { user } = await renderPage({ route: '/inventory?action=add' });
    await screen.findByRole('dialog');

    // The URL must not still say `action=add` — otherwise a re-render, or the
    // back button, drops the cook straight back into the form they just closed.
    expect(window.location.search).not.toContain('action=add');

    await user.click(screen.getByRole('button', { name: /close/i }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('ignores an action it does not recognize rather than guessing', async () => {
    await renderPage({ route: '/inventory?action=scan' });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Inventory page — an empty kitchen', () => {
  it('says the kitchen is empty instead of showing a bare page', async () => {
    await renderPage({ items: [] });

    expect(await screen.findByText('Nothing here yet')).toBeInTheDocument();
  });
});

describe('Inventory page — buying more of something already here', () => {
  const milk = makeItem({
    id: 'item-milk',
    name: 'Milk',
    quantity: 1,
    unit: 'gallons',
    locationId: 'loc-fridge',
    locationType: 'fridge',
  });

  const addMilk = async (user, location = 'loc-fridge') => {
    const dialog = await screen.findByRole('dialog');
    await user.type(screen.getByPlaceholderText(/Chicken Breast/), 'milk');
    await user.type(screen.getByPlaceholderText('e.g. 2'), '2');
    await user.selectOptions(screen.getByLabelText('Counted in'), 'gallons');
    await user.selectOptions(screen.getByLabelText(/Kept in/), location);
    await user.click(within(dialog).getByRole('button', { name: 'Add it' }));
  };

  it('adds it to the item already there instead of a second card', async () => {
    const { user } = await renderPage({ route: '/inventory?action=add', items: [milk] });
    fs.getDoc.mockResolvedValueOnce(fs.__doc('item-milk', milk));

    await addMilk(user);

    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(fs.addDoc).not.toHaveBeenCalledWith(
      expect.objectContaining({}),
      expect.objectContaining({ name: 'milk' })
    );
    const [ref, patch] = fs.updateDoc.mock.calls[0];
    expect(fs.pathOf(ref)).toBe(`users/${UID}/inventory/item-milk`);
    expect(patch.quantity).toBe(3);
    expect(patch.batches).toHaveLength(2);
    expect(await screen.findByText(/Added to the milk you already had/)).toBeInTheDocument();
  });

  it('keeps milk put somewhere else as its own item', async () => {
    const { user } = await renderPage({ route: '/inventory?action=add', items: [milk] });

    await addMilk(user, 'loc-pantry');

    await waitFor(() => expect(fs.addDoc).toHaveBeenCalled());
    expect(fs.updateDoc).not.toHaveBeenCalled();
  });
});

describe('Inventory page — how much is left', () => {
  const openAmount = async (user) => {
    await user.click(screen.getByRole('button', { name: /^Milk/ }));
    await user.click(screen.getByRole('button', { name: 'Type the amount' }));
  };

  it('saves the new amount, notes it was checked, and says what is left', async () => {
    const milk = makeItem({ id: 'item-milk', name: 'Milk', quantity: 2, unit: 'gallons' });
    const { user } = await renderPage({ items: [milk] });

    await openAmount(user);
    await user.clear(screen.getByLabelText('How much is left?'));
    await user.type(screen.getByLabelText('How much is left?'), '1.5');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    const patch = fs.updateDoc.mock.calls[0][1];
    expect(patch.quantity).toBe(1.5);
    expect(patch.countedAt).toBeInstanceOf(Date);
    expect(await screen.findByText('Milk: 1½ gallons.')).toBeInTheDocument();
  });

  it('says so when it is used up', async () => {
    const milk = makeItem({ id: 'item-milk', name: 'Milk', quantity: 1, unit: 'gallons' });
    const { user } = await renderPage({ items: [milk] });

    await openAmount(user);
    await user.clear(screen.getByLabelText('How much is left?'));
    await user.type(screen.getByLabelText('How much is left?'), '0');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Milk: none left.')).toBeInTheDocument();
    expect(fs.updateDoc.mock.calls[0][1].quantity).toBe(0);
  });

  it('keeps the amount when it is unchanged, and only notes the check', async () => {
    const milk = makeItem({ id: 'item-milk', name: 'Milk', quantity: 2, unit: 'gallons' });
    const { user } = await renderPage({ items: [milk] });

    await openAmount(user);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    const patch = fs.updateDoc.mock.calls[0][1];
    expect(patch).not.toHaveProperty('quantity');
    expect(patch.countedAt).toBeInstanceOf(Date);
  });
});
