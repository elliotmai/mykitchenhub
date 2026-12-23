// The shopping list: what the week still needs and what was typed in, store by
// store or aisle by aisle, ticked into a cart and put away at home.

import React from 'react';

import ShoppingListPage from '../ShoppingList';
import {
  renderWithProviders,
  screen,
  waitFor,
  act,
  within,
  firestoreMock as fs,
  authMock,
} from '../../test-utils';
import {
  asDocs,
  makeItem,
  makeLocation,
  makeMealPlanEntry,
  makeRecipe,
} from '../../test-utils/factories';
import { shiftDayKey, startOfWeek, toDayKey } from '../../hooks/useMealPlan';

// A day on this week's list: tomorrow, unless today ends the week, when
// tomorrow belongs to next week's list (these failed every Sunday).
const THIS_WEEK_DAY = (() => {
  const today = toDayKey(new Date());
  const tomorrow = shiftDayKey(today, 1);
  return tomorrow > shiftDayKey(toDayKey(startOfWeek(new Date())), 6) ? today : tomorrow;
})();

const UID = 'test-uid';
const LOCATIONS = [makeLocation({ id: 'loc-fridge', label: 'Main Fridge', type: 'fridge' })];

const shoppingDoc = (name, overrides = {}) => ({
  id: `sl-${name}`,
  name,
  normalized: name.toLowerCase(),
  quantity: 1,
  unit: '',
  notes: '',
  status: 'pending',
  source: 'manual',
  createdAt: new Date().toISOString(),
  boughtAt: null,
  ...overrides,
});

const STORES = [
  { id: 'costco', name: 'Costco', order: 0 },
  { id: 'walmart', name: 'Walmart', order: 1 },
];

const omelette = (overrides = {}) =>
  makeMealPlanEntry({
    id: 'e1',
    date: THIS_WEEK_DAY,
    recipeId: 'r1',
    recipeName: 'Omelette',
    usesIngredients: [{ name: 'eggs', normalized: 'eggs', quantity: 6, unit: '' }],
    ...overrides,
  });

const renderPage = async ({
  manual = [],
  entries = [],
  items = [],
  stores = [],
  memory = [],
  route = '/shopping-list',
} = {}) => {
  const view = renderWithProviders(<ShoppingListPage />, {
    route,
    user: authMock.__user({ uid: UID }),
  });

  await waitFor(() => expect(fs.onSnapshot).toHaveBeenCalled());
  await act(async () => {
    fs.__emit(`users/${UID}/inventory`, asDocs(items));
    fs.__emit(`users/${UID}/storageLocations`, asDocs(LOCATIONS));
    fs.__emit(`users/${UID}/mealPlanEntries`, asDocs(entries));
    fs.__emit(`users/${UID}/shoppingItems`, asDocs(manual));
    fs.__emit('stores', asDocs(stores));
    fs.__emit('itemStores', asDocs(memory));
    fs.__emit('recipes', asDocs([makeRecipe({ id: 'r1', name: 'Omelette' })]));
  });
  return view;
};

describe('Shopping List page', () => {
  it('has its own heading, so the tab lands somewhere named', async () => {
    await renderPage();
    expect(screen.getByRole('heading', { name: 'Shopping', level: 1 })).toBeInTheDocument();
  });

  it('shows what the cook typed in', async () => {
    await renderPage({ manual: [shoppingDoc('Batteries')] });
    expect(await screen.findByText('Batteries')).toBeInTheDocument();
  });

  // The point of the change: a list ordered like the shop, not like the recipes.
  it('groups items under the aisle they are found in while there are no stores', async () => {
    await renderPage({
      manual: [shoppingDoc('Milk'), shoppingDoc('Spinach'), shoppingDoc('Ice cream')],
    });

    await screen.findByText('Milk');
    const headings = screen
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent.replace(/\d+ to get$/, ''))
      .filter((t) => ['Produce', 'Dairy & Eggs', 'Frozen'].includes(t));

    // Walk order, not the order they were typed.
    expect(headings).toEqual(['Produce', 'Dairy & Eggs', 'Frozen']);
  });

  it('puts each item under its own aisle', async () => {
    await renderPage({ manual: [shoppingDoc('Milk'), shoppingDoc('Spinach')] });
    await screen.findByText('Milk');

    const dairy = screen.getByRole('heading', { name: /^Dairy & Eggs/ }).closest('section');
    expect(within(dairy).getByText('Milk')).toBeInTheDocument();

    const produce = screen.getByRole('heading', { name: /^Produce/ }).closest('section');
    expect(within(produce).getByText('Spinach')).toBeInTheDocument();
  });

  it('files something it does not recognize under Other rather than dropping it', async () => {
    await renderPage({ manual: [shoppingDoc('Birthday candles')] });
    const other = (await screen.findByRole('heading', { name: /^Other/ })).closest('section');
    expect(within(other).getByText('Birthday candles')).toBeInTheDocument();
  });

  it('explains itself when the list is completely empty', async () => {
    await renderPage();
    expect(await screen.findByText('Nothing to buy yet')).toBeInTheDocument();
  });

  it('says the kitchen has it all when the week needs only what is in stock', async () => {
    await renderPage({
      items: [makeItem({ id: 'i-eggs', name: 'eggs', quantity: 12 })],
      entries: [
        makeMealPlanEntry({
          id: 'e1',
          date: THIS_WEEK_DAY,
          recipeName: 'Omelette',
          usesIngredients: [{ name: 'eggs', normalized: 'eggs', quantity: 2, unit: '' }],
        }),
      ],
    });
    expect(await screen.findByText('You have everything')).toBeInTheDocument();
  });

  // Both halves are one errand list, so a derived line files by aisle too.
  it('files the week’s own needs by aisle alongside the typed ones', async () => {
    await renderPage({
      entries: [
        makeMealPlanEntry({
          id: 'e1',
          date: THIS_WEEK_DAY,
          recipeName: 'Omelette',
          usesIngredients: [{ name: 'eggs', normalized: 'eggs', quantity: 6, unit: '' }],
        }),
      ],
      manual: [shoppingDoc('Spinach')],
    });

    const dairy = (await screen.findByRole('heading', { name: /^Dairy & Eggs/ })).closest(
      'section'
    );
    // The row prints the name and its amount separately, so match list items
    // rather than any text node that happens to contain "eggs".
    const rows = within(dairy).getAllByRole('listitem');
    expect(rows.some((row) => /eggs/i.test(row.textContent))).toBe(true);
  });
});

const lineOf = (name) => screen.getByText(name, { selector: 'b' }).closest('li');
/** The part of the list headed `name`. */
const part = (name) => screen.getByRole('region', { name: new RegExp(`^${name}`) });

describe('Shopping by store', () => {
  const manual = [
    shoppingDoc('Milk', { store: 'costco' }),
    shoppingDoc('Batteries'),
    shoppingDoc('Bread'),
  ];
  const memory = [{ id: 'bread', store: 'walmart' }];

  it('puts each thing at its store, and the rest under No store yet', async () => {
    await renderPage({ manual, stores: STORES, memory });
    expect(within(part('Costco')).getByText('Milk')).toBeInTheDocument();
    expect(within(part('Walmart')).getByText('Bread')).toBeInTheDocument();
    expect(within(part('No store yet')).getByText('Batteries')).toBeInTheDocument();
  });

  it('shows one store at a time, even one with nothing to get', async () => {
    const { user } = await renderPage({ manual: manual.slice(0, 2), stores: STORES });
    const chips = screen.getByRole('group', { name: 'Show one store' });

    await user.click(within(chips).getByRole('button', { name: /Costco/ }));
    expect(screen.queryByText('Batteries')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Costco.*1 to get/ })).toBeInTheDocument();

    await user.click(within(chips).getByRole('button', { name: /Walmart/ }));
    expect(screen.getByText('Nothing to get here right now.')).toBeInTheDocument();

    await user.click(within(chips).getByRole('button', { name: /No store yet/ }));
    expect(screen.getByText('Batteries')).toBeInTheDocument();

    await user.click(within(chips).getByRole('button', { name: 'Every store' }));
    expect(screen.getByText('Milk')).toBeInTheDocument();
  });

  it('sorts by aisle instead, and remembers it', async () => {
    const { user } = await renderPage({ manual, stores: STORES });
    await user.click(screen.getByRole('button', { name: 'Sort by aisle' }));
    expect(screen.getByRole('heading', { name: /Dairy & Eggs/ })).toBeInTheDocument();
    expect(window.localStorage.getItem('mkh.shopping.sort')).toBe('aisle');

    await user.click(screen.getByRole('button', { name: 'Sort by store' }));
    expect(part('Costco')).toBeInTheDocument();
  });

  it('moves a thing to another store, remembers it, and takes it back', async () => {
    const { user } = await renderPage({ manual, stores: STORES });
    await user.click(
      screen.getByRole('button', { name: 'Batteries: change it or its store, now no store' })
    );
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Walmart' }));

    expect(await screen.findByText('Batteries go to Walmart from now on.')).toBeInTheDocument();
    const written = () => fs.setDoc.mock.calls.map(([ref, data]) => [fs.pathOf(ref), data]);
    expect(written()).toContainEqual([
      expect.stringMatching(/^itemStores\//),
      expect.objectContaining({ store: 'walmart' }),
    ]);
    const before = written().length + fs.deleteDoc.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(written().length + fs.deleteDoc.mock.calls.length).toBeGreaterThan(before)
    );
  });

  it('adds a store and takes one away', async () => {
    const { user } = await renderPage({ manual, stores: STORES });
    await user.click(screen.getByRole('button', { name: 'Edit stores' }));
    const sheet = screen.getByRole('dialog');
    await user.type(within(sheet).getByLabelText('Add a store'), 'Trader Joe’s');
    await user.click(within(sheet).getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(fs.setDoc.mock.calls.map(([, data]) => data)).toContainEqual(
        expect.objectContaining({ name: 'Trader Joe’s' })
      )
    );
    await user.click(within(sheet).getByRole('button', { name: 'Remove Walmart' }));
    await waitFor(() =>
      expect(fs.deleteDoc.mock.calls.map(([ref]) => fs.pathOf(ref))).toContain('stores/walmart')
    );
  });

  it('adds what is typed to the store that is showing', async () => {
    const { user } = await renderPage({ manual, stores: STORES });
    const chips = screen.getByRole('group', { name: 'Show one store' });
    await user.click(within(chips).getByRole('button', { name: /Costco/ }));
    await user.type(screen.getByLabelText('Add something to the shopping list'), '2 lb carrots');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(fs.addDoc).toHaveBeenCalled());
    expect(fs.addDoc.mock.calls.at(-1)[1]).toMatchObject({
      name: 'Carrots',
      quantity: 2,
      unit: 'lb',
      store: 'costco',
    });
    expect(screen.getByLabelText('Add something to the shopping list')).toHaveValue('');
  });

  it('lays a long unsorted list out by aisle', async () => {
    await renderPage({
      stores: STORES,
      manual: [
        ...Array.from({ length: 12 }, (_, i) => shoppingDoc(`Candle ${i}`)),
        shoppingDoc('Milk'),
      ],
    });
    expect(
      within(part('No store yet')).getByRole('heading', { level: 3, name: 'Dairy & Eggs' })
    ).toBeInTheDocument();
  });
});

describe('Shopping, line by line', () => {
  it('ticks a typed line into the cart and says how many are left', async () => {
    const { user } = await renderPage({ manual: [shoppingDoc('Milk'), shoppingDoc('Bread')] });
    expect(screen.getByText('2 left to get for this week')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Got Milk' }));
    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(fs.updateDoc.mock.calls[0][1]).toMatchObject({ status: 'bought' });
  });

  it('changes a line, or says what is wrong with it', async () => {
    const { user } = await renderPage({ manual: [shoppingDoc('Milk')] });
    await user.click(screen.getByRole('button', { name: 'Change Milk' }));
    const sheet = screen.getByRole('dialog');

    const amount = within(sheet).getByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, 'lots');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(within(sheet).getByRole('alert')).toHaveTextContent('Enter the amount as a number');

    await user.clear(amount);
    await user.type(amount, '½');
    await user.type(within(sheet).getByLabelText('Counted in'), 'gallon');
    await user.type(within(sheet).getByLabelText('Note'), 'Whole');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(fs.updateDoc).toHaveBeenCalled());
    expect(fs.updateDoc.mock.calls.at(-1)[1]).toMatchObject({
      quantity: 0.5,
      unit: 'gallon',
      notes: 'Whole',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('will not leave a line without a name, and takes one off', async () => {
    const { user } = await renderPage({ manual: [shoppingDoc('Milk')] });
    await user.click(screen.getByRole('button', { name: 'Change Milk' }));
    const sheet = screen.getByRole('dialog');
    await user.clear(within(sheet).getByLabelText('Name'));
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(within(sheet).getByRole('alert')).toHaveTextContent('Give it a name.');

    await user.click(within(sheet).getByRole('button', { name: 'Take it off' }));
    await waitFor(() => expect(fs.deleteDoc).toHaveBeenCalled());
  });

  it('says which meals need something, with the way to each', async () => {
    const { user } = await renderPage({ entries: [omelette()], stores: STORES });
    await user.click(screen.getByRole('button', { name: /change it or its store/ }));
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).getByText('This week’s meals need it')).toBeInTheDocument();
    expect(within(sheet).getByRole('link', { name: 'Omelette' })).toHaveAttribute(
      'href',
      '/recipes?recipe=r1'
    );
  });

  it('keeps what is at home apart, and buys it anyway when asked', async () => {
    const { user } = await renderPage({
      items: [makeItem({ id: 'i-eggs', name: 'eggs', quantity: 12, unit: '' })],
      entries: [omelette()],
    });
    await user.click(await screen.findByRole('button', { name: /Already in your kitchen/ }));
    expect(screen.getByText(/Needs 6, you have 12/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Buy anyway' }));
    await waitFor(() => expect(fs.addDoc).toHaveBeenCalled());
    expect(fs.addDoc.mock.calls.at(-1)[1]).toMatchObject({ name: expect.stringMatching(/eggs/i) });
    expect(await screen.findByText(/eggs are on the list too/i)).toBeInTheDocument();
  });

  it('opens on next week from its address, and comes back', async () => {
    const next = shiftDayKey(toDayKey(startOfWeek(new Date())), 7);
    const { user } = await renderPage({ route: `/shopping-list?week=${next}` });
    const weeks = screen.getByRole('group', { name: 'Which week' });
    expect(within(weeks).getByRole('button', { name: 'Next week' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await user.click(within(weeks).getByRole('button', { name: 'This week' }));
    expect(within(weeks).getByRole('button', { name: 'This week' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });
});

describe('Putting the shopping away', () => {
  const bought = [shoppingDoc('Milk', { status: 'bought', quantity: 1, unit: 'gallon' })];

  it('asks how much and where, with everything filled in, then puts it in the kitchen', async () => {
    const { user } = await renderPage({ manual: bought });
    expect(screen.getByText('That is everything.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Put it away' }));
    const sheet = screen.getByRole('dialog');
    const amount = within(sheet).getByLabelText('How much Milk');
    expect(amount).toHaveValue('1');

    await user.clear(amount);
    await user.click(within(sheet).getByRole('button', { name: 'Put away one thing' }));
    expect(within(sheet).getByRole('alert')).toHaveTextContent('Enter how much milk you bought');

    await user.type(amount, '2');
    await user.selectOptions(within(sheet).getByLabelText('Where Milk goes'), 'loc-fridge');
    await user.click(within(sheet).getByRole('button', { name: 'Put away one thing' }));
    await waitFor(() => expect(fs.addDoc).toHaveBeenCalled());
    expect(fs.addDoc.mock.calls.at(-1)[1]).toMatchObject({
      name: 'Milk',
      quantity: 2,
      locationId: 'loc-fridge',
    });
  });

  it('leaves one for later, or clears what was typed without putting it away', async () => {
    const { user } = await renderPage({
      manual: [...bought, shoppingDoc('Bread', { status: 'bought' })],
    });
    await user.click(screen.getByRole('button', { name: 'Put it away' }));
    await user.click(screen.getByRole('button', { name: 'Leave Bread for later' }));
    expect(screen.getByRole('button', { name: 'Put away one thing' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Clear what you typed in/ }));
    await waitFor(() => expect(fs.deleteDoc).toHaveBeenCalledTimes(2));
  });
});

describe('Shopping for someone who only shares events', () => {
  const gate = require('../../components/Auth/HouseholdGate');
  afterEach(() => jest.restoreAllMocks());

  it('is the typed list alone, with no hint of stores, food at home or the week', async () => {
    const share = { household_id: 'h2', household: 'Smiths', kind: 'partner', can_edit: true };
    jest.spyOn(gate, 'useKitchen').mockReturnValue({ own: null, shares: [share], active: share });
    await renderPage({ manual: [shoppingDoc('Ice', { status: 'bought' }), shoppingDoc('Cups')] });

    expect(screen.getByText('Cups')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear what we got' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/store|week|kitchen|spending/i);
  });
});
