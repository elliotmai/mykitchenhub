// The Use it up page end to end from the frontend's side: real hooks, real
// components, mocked Firestore. This is the page a cook opens when the daily
// alert tells them something needs eating.

import React from 'react';

import WasteAlerts from '../WasteAlerts';
import {
  renderWithProviders,
  screen,
  waitFor,
  act,
  within,
  userEvent,
  firestoreMock as fs,
  authMock,
} from '../../test-utils';
import {
  asDocs,
  makeItem,
  makeLocation,
  makeNotification,
  makeRecipe,
  daysFromNow,
} from '../../test-utils/factories';

const UID = 'test-uid';

const LOCATIONS = [
  makeLocation({ id: 'loc-fridge', label: 'Main Fridge', type: 'fridge', isDefault: true }),
  makeLocation({ id: 'loc-freezer', label: 'Freezer', type: 'freezer', isDefault: true }),
];

const ITEMS = [
  makeItem({
    id: 'item-yogurt',
    name: 'Old Yogurt',
    locationType: 'fridge',
    expiresAt: daysFromNow(-2),
  }),
  makeItem({
    id: 'item-spinach',
    name: 'Spinach',
    quantity: 2,
    locationType: 'fridge',
    expiresAt: daysFromNow(1),
  }),
  makeItem({ id: 'item-rice', name: 'Rice', locationType: 'pantry', expiresAt: daysFromNow(300) }),
];

const RECIPES = [
  makeRecipe({
    id: 'recipe-1',
    name: 'Creamed Spinach',
    ingredients: [{ name: 'spinach', normalized: 'spinach', quantity: 1, unit: 'bag' }],
  }),
];

/** Render the page signed in with the given kitchen already delivered. */
const renderPage = async ({
  items = ITEMS,
  locations = LOCATIONS,
  recipes = RECIPES,
  notifications = [],
} = {}) => {
  fs.getDocs.mockResolvedValue(fs.__querySnapshot(asDocs(recipes)));

  const view = renderWithProviders(<WasteAlerts />, {
    route: '/waste-alerts',
    user: authMock.__user({ uid: UID }),
  });

  await waitFor(() => expect(fs.onSnapshot).toHaveBeenCalled());
  await act(async () => {
    fs.__emit(`users/${UID}/inventory`, asDocs(items));
    fs.__emit(`users/${UID}/storageLocations`, asDocs(locations));
    fs.__emit(`users/${UID}/notifications`, asDocs(notifications));
  });

  return view;
};

describe('Use it up page', () => {
  it('is named, with the way back to the food', async () => {
    await renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: 'Use it up' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Food at home' })).toHaveAttribute(
      'href',
      '/inventory'
    );
  });

  it('lists the at-risk food and leaves the rest of the kitchen out of it', async () => {
    await renderPage();

    const rows = await screen.findAllByTestId('expiring-item');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Old Yogurt'),
      expect.stringContaining('Spinach'),
    ]);
    expect(screen.queryByText('Rice')).not.toBeInTheDocument();
  });

  it('says how long each has, in words', async () => {
    await renderPage();

    const [yogurt, spinach] = await screen.findAllByTestId('expiring-item');
    expect(yogurt).toHaveTextContent('Past its date');
    expect(spinach).toHaveTextContent('Use it by tomorrow');
    expect(spinach).toHaveTextContent('Main Fridge');
  });

  it('uses some, says what is left, and takes it back', async () => {
    await renderPage();

    const [, spinach] = await screen.findAllByTestId('expiring-item');
    await userEvent.click(within(spinach).getByRole('button', { name: /^Use/ }));
    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    const [ref, patch] = fs.updateDoc.mock.calls[0];
    expect(fs.pathOf(ref)).toBe(`users/${UID}/inventory/item-spinach`);
    expect(patch.quantity).toBeLessThan(2);
    expect(await screen.findByText(/of the spinach left/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(fs.setDoc).toHaveBeenCalled());
    expect(fs.setDoc.mock.calls.at(-1)[1]).toMatchObject({ name: 'Spinach', quantity: 2 });
  });

  it('says nothing needs rescuing when the kitchen is in good shape', async () => {
    await renderPage({ items: [ITEMS[2]] });

    expect(await screen.findByTestId('nothing-at-risk')).toHaveTextContent(
      'Nothing is going to waste'
    );
  });

  it('says the good news once, not four times over', async () => {
    await renderPage({ items: [ITEMS[2]] });

    await screen.findByTestId('nothing-at-risk');
    expect(screen.queryByTestId('expiring-item')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Cook these to use them' })
    ).not.toBeInTheDocument();
  });

  it('points an empty kitchen at the inventory rather than congratulating it', async () => {
    await renderPage({ items: [] });

    const panel = await screen.findByTestId('nothing-at-risk');
    expect(panel).toHaveTextContent('Nothing to keep an eye on yet');
    expect(screen.getByRole('link', { name: 'Add food' })).toHaveAttribute(
      'href',
      '/inventory?action=add'
    );
  });

  it('says so when the recipe library will not load', async () => {
    // The hook already tracked this error and the page never read it, so a
    // failed load rendered "No recipes use what is expiring right now" — a
    // confident wrong answer instead of a problem.
    jest.spyOn(console, 'error').mockImplementation(() => {});
    fs.getDocs.mockRejectedValue(new Error('offline'));

    renderWithProviders(<WasteAlerts />, {
      route: '/waste-alerts',
      user: authMock.__user({ uid: UID }),
    });

    await waitFor(() => expect(fs.onSnapshot).toHaveBeenCalled());
    await act(async () => {
      fs.__emit(`users/${UID}/inventory`, asDocs(ITEMS));
      fs.__emit(`users/${UID}/storageLocations`, asDocs(LOCATIONS));
    });

    expect(await screen.findByText(/couldn.t find recipe ideas/i)).toBeInTheDocument();
  });

  it('says so when past alerts will not load', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    fs.getDocs.mockResolvedValue(fs.__querySnapshot(asDocs(RECIPES)));

    renderWithProviders(<WasteAlerts />, {
      route: '/waste-alerts',
      user: authMock.__user({ uid: UID }),
    });

    await waitFor(() => expect(fs.onSnapshot).toHaveBeenCalled());
    await act(async () => {
      fs.__emit(`users/${UID}/inventory`, asDocs(ITEMS));
      fs.__emit(`users/${UID}/storageLocations`, asDocs(LOCATIONS));
      fs.__emitError(`users/${UID}/notifications`, new Error('permission denied'));
    });

    expect(await screen.findByText(/couldn.t load your alerts/i)).toBeInTheDocument();
    // The at-risk list is independent of that failure and must survive it.
    expect(screen.getAllByTestId('expiring-item')).toHaveLength(2);
  });

  it('offers to freeze what the freezer would save', async () => {
    await renderPage();

    const [, spinach] = await screen.findAllByTestId('expiring-item');
    expect(spinach).toHaveTextContent(/Freezing it buys about \d+ months/);
  });

  it('freezing an item writes the move and a much later expiry', async () => {
    await renderPage();

    const [, spinach] = await screen.findAllByTestId('expiring-item');
    await userEvent.click(within(spinach).getByRole('button', { name: 'Freeze' }));
    await userEvent.click(screen.getByRole('button', { name: 'Freeze all of it' }));
    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());

    const [ref, patch] = fs.updateDoc.mock.calls[0];
    expect(fs.pathOf(ref)).toBe(`users/${UID}/inventory/item-spinach`);
    expect(patch.locationType).toBe('freezer');
    // Spinach keeps a year frozen versus a day in the fridge.
    const days = Math.round((patch.expiresAt - new Date()) / 86400000);
    expect(days).toBe(365);
  });

  it('suggests a recipe that uses the expiring food', async () => {
    await renderPage();

    const card = await screen.findByTestId('recipe-suggestion');
    expect(card).toHaveTextContent('Creamed Spinach');
    expect(card).toHaveTextContent('Uses the spinach');
    expect(within(card).getByRole('link')).toHaveAttribute('href', '/recipes?recipe=recipe-1');
  });

  it('shows nine recipes, and the rest when asked', async () => {
    const many = Array.from({ length: 11 }, (_, i) =>
      makeRecipe({ id: `r${i}`, name: `Spinach ${i}`, ingredients: RECIPES[0].ingredients })
    );
    await renderPage({ recipes: many });

    await waitFor(() => expect(screen.getAllByTestId('recipe-suggestion')).toHaveLength(9));
    await userEvent.click(screen.getByRole('button', { name: 'Show all 11' }));
    expect(screen.getAllByTestId('recipe-suggestion')).toHaveLength(11);
  });

  it('says so when no recipe uses any of it', async () => {
    await renderPage({ recipes: [] });
    expect(await screen.findByText(/None of your recipes use what is close/)).toBeInTheDocument();
  });

  it('putting a suggestion on a day writes a meal plan document', async () => {
    await renderPage();

    await userEvent.click(await screen.findByRole('button', { name: 'Put on a day' }));
    // Days already gone cannot be picked.
    const free = within(screen.getByRole('dialog'))
      .getAllByRole('button', { name: /dinner, free/ })
      .find((cell) => !cell.disabled);
    await userEvent.click(free);
    await waitFor(() => expect(fs.addDoc).toHaveBeenCalled());

    const [ref, payload] = fs.addDoc.mock.calls[0];
    // Phase 7 owns this collection; Phase 6 writes into it in their shape.
    expect(fs.pathOf(ref)).toBe(`users/${UID}/mealPlanEntries`);
    expect(payload).toMatchObject({
      recipeId: 'recipe-1',
      recipeName: 'Creamed Spinach',
      source: 'waste-prevention',
      status: 'planned',
    });
    expect(payload.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("shows the morning's in-app alert", async () => {
    await renderPage({
      notifications: [makeNotification({ id: 'n-1', title: '2 items to use up soon' })],
    });

    expect(await screen.findByTestId('waste-alert-notification')).toHaveTextContent(
      '2 items to use up soon'
    );
  });

  it('marks an alert read, and clears one or all of them', async () => {
    await renderPage({
      notifications: [
        makeNotification({ id: 'n-1', title: 'Spinach today' }),
        makeNotification({ id: 'n-2', title: 'Yogurt today' }),
      ],
    });

    await userEvent.click(
      await screen.findByRole('button', { name: 'Mark "Spinach today" as read' })
    );
    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(fs.updateDoc.mock.calls[0][1]).toMatchObject({ read: true });

    await userEvent.click(screen.getByRole('button', { name: 'Clear "Yogurt today"' }));
    expect(screen.getByRole('button', { name: 'Clear all alerts' })).toBeInTheDocument();
  });

  it('says when the daily alert comes', async () => {
    await renderPage();
    expect(screen.getByText(/one alert here each morning/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change' })).toHaveAttribute(
      'href',
      '/settings#alerts'
    );
  });

  it('lists no alerts when there are none', async () => {
    await renderPage({ notifications: [] });

    expect(screen.queryByTestId('waste-alert-notification')).not.toBeInTheDocument();
  });

  it('surfaces an inventory read failure instead of a blank page', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await renderPage();

    await act(async () => {
      fs.__emitError(`users/${UID}/inventory`, new Error('permission-denied'));
    });

    expect(await screen.findByText(/couldn.t load your kitchen/i)).toBeInTheDocument();
  });
});
