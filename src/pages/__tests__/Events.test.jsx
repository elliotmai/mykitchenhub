// Events: plan a menu for a holiday, and shop for it by item.

import React from 'react';
import { renderWithProviders, screen, act, waitFor, within, fireEvent } from '../../test-utils';
import * as fs from '../../test-utils/mocks/firestore';
import { makeRecipe, asDocs } from '../../test-utils/factories';
import Events from '../Events';

const UID = 'test-uid';
const RECIPES = [
  makeRecipe({
    id: 'r1',
    name: 'Green Rice',
    ingredients: [{ name: 'Rice' }, { name: 'Cilantro' }],
  }),
  makeRecipe({ id: 'r2', name: 'Ribs', ingredients: [{ name: 'Pork ribs' }], timesCooked: 3 }),
  makeRecipe({
    id: 'r3',
    name: "Grandma's Ribs",
    ingredients: [{ name: 'Pork ribs' }, { name: 'Onion' }],
  }),
];
const THANKSGIVING = {
  id: 'e1',
  name: 'Thanksgiving',
  guests: 'The Smiths',
  notes: 'Bring chairs',
  days: [
    {
      id: 'd1',
      name: 'Thanksgiving',
      date: '2099-11-26',
      status: 'Not Started',
      menu: [{ dishId: 'rib', label: 'Ribs' }],
    },
  ],
};
const OLD = {
  id: 'e0',
  name: 'Fourth',
  days: [{ id: 'x', name: 'Fourth', date: '2020-07-04', status: 'Done', menu: [] }],
};

/** The event as last written, and where. */
const saved = () => {
  const [ref, data] = fs.setDoc.mock.calls.at(-1);
  return { path: fs.pathOf(ref), ...data };
};
const menu = () => screen.getByRole('region', { name: 'The menu' });

const renderEvents = async ({
  events = [THANKSGIVING, OLD],
  list = [],
  stores = [],
  memory = [],
  dishes = [],
  recipes = RECIPES,
  open = null,
} = {}) => {
  const view = renderWithProviders(<Events />, {
    route: open ? `/events?event=${open}` : '/events',
  });
  await waitFor(() => expect(fs.onSnapshot).toHaveBeenCalled());
  await act(async () => {
    fs.__emit('events', asDocs(events));
    fs.__emit('recipes', asDocs(recipes));
    fs.__emit('dishes', asDocs(dishes));
    fs.__emit(`users/${UID}/shoppingItems`, asDocs(list));
    fs.__emit('stores', asDocs(stores));
    fs.__emit('itemStores', asDocs(memory));
  });
  return view;
};

describe('the list of events', () => {
  it('leads with what is next, says what it still needs, and keeps past ones below', async () => {
    await renderEvents({
      events: [
        THANKSGIVING,
        OLD,
        { id: 'e2', name: 'Book club', days: [{ id: 'b', name: 'Book club', menu: [] }] },
      ],
    });
    const next = screen.getByRole('link', { name: /Thanksgiving/ });
    expect(next).toHaveAttribute('href', '/events?event=e1');
    expect(next).toHaveTextContent('Thursday, November 26, 2099, One guest');
    expect(next).toHaveTextContent('One dish still needs someone');
    expect(screen.getByRole('heading', { name: 'No date yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Book club/ })).toHaveTextContent(
      'Nothing on the menu yet'
    );
    expect(screen.getByRole('heading', { name: 'Past events' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Fourth/ })).toHaveTextContent(
      'Saturday, July 4, 2020'
    );
  });

  it('starts an event, with a date or without', async () => {
    const { user } = await renderEvents({ events: [] });
    expect(screen.getByText('No events yet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'New event' }));

    await user.click(screen.getByRole('button', { name: 'Start the menu' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Give it a name');
    expect(fs.addDoc).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('What is it?'), 'Game night');
    await user.type(screen.getByLabelText('Who’s coming?'), '6');
    await user.click(screen.getByRole('button', { name: 'Start the menu' }));
    await waitFor(() => expect(fs.addDoc).toHaveBeenCalled());
    const [ref, data] = fs.addDoc.mock.calls.at(-1);
    expect(fs.pathOf(ref)).toBe('events');
    expect(data).toMatchObject({
      name: 'Game night',
      guests: '6',
      days: [expect.objectContaining({ date: null, menu: [] })],
    });
  });

  it('keeps the form open and says why when a new event does not save', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { user } = await renderEvents({ events: [] });
    fs.addDoc.mockRejectedValueOnce(new Error('offline'));
    await user.click(screen.getByRole('button', { name: 'New event' }));
    await user.type(screen.getByLabelText('What is it?'), 'Game night');
    await user.click(screen.getByRole('button', { name: 'Start the menu' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText('What is it?')).toHaveValue('Game night');
  });

  it('uses an old menu again, without its date or who brought what', async () => {
    const { user } = await renderEvents({
      events: [
        {
          ...OLD,
          days: [{ ...OLD.days[0], menu: [{ recipeId: 'r2', label: 'Ribs', bringing: 'Sue' }] }],
        },
      ],
    });
    await user.click(screen.getByRole('button', { name: 'Use this menu again' }));
    await waitFor(() => expect(fs.addDoc).toHaveBeenCalled());
    expect(fs.addDoc.mock.calls.at(-1)[1].days).toEqual([
      expect.objectContaining({ date: null, menu: [{ recipeId: 'r2', label: 'Ribs' }] }),
    ]);
    expect(await screen.findByText(/The Fourth menu is copied/)).toBeInTheDocument();
  });

  it('says so when the event in the address is gone, with a way back', async () => {
    await renderEvents({ open: 'nope' });
    expect(screen.getByRole('heading', { name: 'That event is gone' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All events' })).toHaveAttribute('href', '/events');
  });
});

describe('one event', () => {
  it('shows the menu, who is coming and the notes', async () => {
    await renderEvents({ open: 'e1' });
    expect(screen.getByRole('heading', { level: 1, name: 'Thanksgiving' })).toBeInTheDocument();
    expect(screen.getByText('The Smiths')).toBeInTheDocument();
    expect(screen.getByLabelText('Notes for Thanksgiving')).toHaveValue('Bring chairs');
    expect(within(menu()).getByText('One of your 2 recipes for Ribs')).toBeInTheDocument();
    expect(within(menu()).getByText('Nobody yet')).toBeInTheDocument();
  });

  it('says when a dish contains alcohol', async () => {
    await renderEvents({
      open: 'e1',
      recipes: [makeRecipe({ id: 'r9', name: 'Coq au vin', ingredients: [{ name: 'Red wine' }] })],
      events: [
        {
          ...THANKSGIVING,
          days: [{ ...THANKSGIVING.days[0], menu: [{ recipeId: 'r9', label: 'Coq au vin' }] }],
        },
      ],
    });
    expect(within(menu()).getByText('Contains alcohol')).toBeInTheDocument();
  });

  it('says how far along it is', async () => {
    const { user } = await renderEvents({ open: 'e1' });
    await user.click(screen.getByRole('button', { name: 'Shopping' }));
    expect(saved()).toMatchObject({ path: 'events/e1', days: [{ status: 'Shopping' }] });
    expect(screen.getByRole('button', { name: 'Shopping' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('adds dishes by any part of the name, or just in words, without closing', async () => {
    const { user } = await renderEvents({ open: 'e1' });
    await user.click(screen.getByRole('button', { name: 'Add a dish' }));
    const sheet = screen.getByRole('dialog');
    const search = within(sheet).getByLabelText('Search recipes and dishes');

    await user.type(search, 'een ri');
    await user.click(within(sheet).getByRole('button', { name: /^Green Rice/ }));
    expect(saved().days[0].menu).toEqual([
      { dishId: 'rib', label: 'Ribs', recipeIds: expect.arrayContaining(['r2', 'r3']) },
      { recipeId: 'r1', label: 'Green Rice' },
    ]);
    expect(within(sheet).getByRole('img', { name: 'On the menu' })).toBeInTheDocument();

    await user.click(within(sheet).getByRole('button', { name: 'Clear the search' }));
    await user.type(search, 'Rolls');
    await user.click(within(sheet).getByRole('button', { name: /Just write “Rolls”/ }));
    expect(saved().days[0].menu).toHaveLength(3);
    expect(saved().days[0].menu[2]).toEqual({ label: 'Rolls' });
    expect(within(sheet).queryByRole('button', { name: /Just write/ })).not.toBeInTheDocument();

    await user.click(within(sheet).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(menu()).getByText('Rolls')).toBeInTheDocument();
  });

  it('takes a dish on in one tap, and gives it to a guest or back', async () => {
    const { user } = await renderEvents({ open: 'e1' });
    await user.click(within(menu()).getByRole('button', { name: 'We’ll make it' }));
    expect(saved().days[0].menu[0]).toMatchObject({ dishId: 'rib', bringing: 'Us' });
    // A dish line keeps its recipes, so a guest may read them.
    expect([...saved().days[0].menu[0].recipeIds].sort()).toEqual(['r2', 'r3']);
    expect(await screen.findByText('Ribs: We’re making it.')).toBeInTheDocument();

    await user.click(within(menu()).getByRole('button', { name: /Change who has it/ }));
    await user.click(screen.getByRole('button', { name: 'The Smiths' }));
    expect(saved().days[0].menu[0].bringing).toBe('The Smiths');

    await user.click(within(menu()).getByRole('button', { name: 'More for Ribs' }));
    await user.type(screen.getByLabelText('Someone else'), 'Aunt Sue');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(saved().days[0].menu[0].bringing).toBe('Aunt Sue');

    await user.click(within(menu()).getByRole('button', { name: 'More for Ribs' }));
    await user.click(screen.getByRole('button', { name: 'Nobody yet' }));
    expect(saved().days[0].menu[0]).not.toHaveProperty('bringing');

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(saved().days[0].menu[0].bringing).toBe('Aunt Sue');
  });

  it('moves a dish to another part of the meal, and takes it off with an undo', async () => {
    const { user } = await renderEvents({ open: 'e1' });
    await user.click(within(menu()).getByRole('button', { name: 'More for Ribs' }));
    await user.click(screen.getByRole('button', { name: 'Dessert' }));
    expect(saved().days[0].menu[0].course).toBe('Sweets');
    expect(within(menu()).getByRole('heading', { name: 'Dessert' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Take it off the menu' }));
    expect(saved().days[0].menu).toEqual([]);
    expect(within(menu()).getByText(/What are we eating/)).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(saved().days[0].menu).toHaveLength(1);
  });

  it('puts it back when a change does not save', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { user } = await renderEvents({ open: 'e1' });
    fs.setDoc.mockRejectedValueOnce(new Error('offline'));
    await user.click(within(menu()).getByRole('button', { name: 'We’ll make it' }));
    expect(
      await within(menu()).findByRole('button', { name: 'We’ll make it' })
    ).toBeInTheDocument();
  });

  it('keeps the notes as they are left', async () => {
    const { user } = await renderEvents({ open: 'e1' });
    const notes = screen.getByLabelText('Notes for Thanksgiving');
    await user.clear(notes);
    await user.type(notes, 'No nuts');
    await user.tab();
    expect(saved().notes).toBe('No nuts');
  });

  it('adds guests by name, with what they said, and a head count', async () => {
    const { user } = await renderEvents({ open: 'e1' });
    await user.click(screen.getByRole('button', { name: 'Guests' }));
    const sheet = screen.getByRole('dialog');

    await user.type(within(sheet).getByLabelText('Add a guest'), 'Jo{Enter}');
    expect(saved().guests).toBe('The Smiths, Jo');
    // Asked twice is still one guest.
    await user.type(within(sheet).getByLabelText('Add a guest'), 'jo{Enter}');
    expect(saved().guests).toBe('The Smiths, Jo');

    await user.selectOptions(within(sheet).getByLabelText('What Jo said'), 'Coming');
    expect(saved().answers).toEqual({ jo: 'Coming' });

    await user.click(within(sheet).getByRole('button', { name: 'One more' }));
    expect(saved().headcount).toBe(3);
    await user.click(within(sheet).getByRole('button', { name: 'One fewer' }));
    expect(saved().headcount).toBe(2);

    await user.click(within(sheet).getByRole('button', { name: 'Take The Smiths off the list' }));
    expect(saved().guests).toBe('Jo');
  });

  it('renames it, adds a day, dates it and takes it away again', async () => {
    const { user } = await renderEvents({ open: 'e1' });
    await user.click(screen.getByRole('button', { name: 'Change this event' }));
    const sheet = screen.getByRole('dialog');

    const name = within(sheet).getByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Turkey Day');
    await user.tab();
    // The only day carries the event's name until it is given its own.
    expect(saved()).toMatchObject({ name: 'Turkey Day', days: [{ name: 'Turkey Day' }] });

    await user.click(within(sheet).getByRole('button', { name: 'Add a day' }));
    expect(saved().days[1]).toMatchObject({ name: 'Friday', date: '2099-11-27' });

    const date = within(sheet).getByLabelText('Date of Friday');
    fireEvent.change(date, { target: { value: '0020-11-28' } });
    expect(saved().days[1].date).toBe('2099-11-27');
    fireEvent.change(date, { target: { value: '2099-11-28' } });
    expect(saved().days[1].date).toBe('2099-11-28');

    const dayName = within(sheet).getByLabelText('Name of Friday');
    await user.clear(dayName);
    await user.type(dayName, 'Leftovers');
    await user.tab();
    expect(saved().days[1].name).toBe('Leftovers');

    await user.click(within(sheet).getByRole('button', { name: 'Remove Leftovers' }));
    expect(saved().days).toHaveLength(1);
    expect(await screen.findByText('Leftovers removed.')).toBeInTheDocument();
  });

  it('clears a date when it is emptied', async () => {
    const { user } = await renderEvents({ open: 'e1' });
    await user.click(screen.getByRole('button', { name: 'Change this event' }));
    const date = screen.getByLabelText('Date of Thanksgiving');
    fireEvent.change(date, { target: { value: '' } });
    fireEvent.blur(date);
    expect(saved().days[0].date).toBeNull();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Done' }));
    expect(screen.getAllByText('No date yet').length).toBeGreaterThan(0);
  });

  it('deletes after asking, and goes back to the list', async () => {
    const { user } = await renderEvents({ open: 'e1' });
    await user.click(screen.getByRole('button', { name: 'Change this event' }));
    await user.click(screen.getByRole('button', { name: 'Delete this event' }));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(fs.deleteDoc).toHaveBeenCalled());
    expect(fs.pathOf(fs.deleteDoc.mock.calls.at(-1)[0])).toBe('events/e1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Events' })).toBeInTheDocument();
  });

  it('shares it from your own kitchen', async () => {
    const { user } = await renderEvents({ open: 'e1' });
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await user.click(screen.getByRole('button', { name: /Get the invite link/ }));
    expect(await screen.findByRole('button', { name: /Copy/ })).toBeInTheDocument();
  });
});

describe('shopping for an event', () => {
  it('goes by item, no amounts, in each item’s usual store, skipping what is listed', async () => {
    const { user } = await renderEvents({
      open: 'e1',
      list: [{ id: 's1', name: 'Onion', normalized: 'onion', status: 'pending' }],
      stores: [{ id: 'costco', name: 'Costco' }],
      memory: [{ id: 'pork-rib', store: 'costco' }],
    });
    expect(screen.getByText(/One thing on this menu is not on the shopping list/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Shop for this menu' }));
    expect(await screen.findByText('One thing added to the shopping list.')).toBeInTheDocument();
    expect(fs.addDoc.mock.calls.map(([, data]) => data)).toEqual([
      expect.objectContaining({
        name: 'Pork ribs',
        quantity: null,
        store: 'costco',
        recipeName: 'Ribs',
        eventId: 'e1',
      }),
    ]);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(fs.deleteDoc).toHaveBeenCalled());
  });

  it('says how many did not save', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { user } = await renderEvents({
      open: 'e1',
      events: [
        {
          ...THANKSGIVING,
          days: [{ ...THANKSGIVING.days[0], menu: [{ recipeId: 'r1', label: 'Green Rice' }] }],
        },
      ],
    });
    fs.addDoc.mockRejectedValueOnce(new Error('offline'));
    await user.click(screen.getByRole('button', { name: 'Shop for this menu' }));
    expect(await screen.findByText(/Added 1 of 2/)).toBeInTheDocument();
  });

  it('says so when the menu is already on the list', async () => {
    await renderEvents({
      open: 'e1',
      list: [{ id: 's1', name: 'Pork ribs', normalized: 'pork ribs', status: 'pending' }],
    });
    expect(
      screen.getByText('Everything on this menu is on the shopping list.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Shop for this menu' })).not.toBeInTheDocument();
  });

  it('switches days, and shops for them all', async () => {
    const { user } = await renderEvents({
      open: 'e1',
      events: [
        {
          ...THANKSGIVING,
          days: [
            ...THANKSGIVING.days,
            {
              id: 'd2',
              name: 'Friday',
              date: '2099-11-27',
              status: 'Not Started',
              menu: [{ recipeId: 'r1', label: 'Green Rice' }],
            },
          ],
        },
      ],
    });
    await user.click(screen.getByRole('button', { name: 'Friday' }));
    expect(screen.getByRole('region', { name: 'Friday' })).toHaveTextContent('Green Rice');
    await user.click(screen.getByRole('button', { name: 'Shop for every day' }));
    await waitFor(() => expect(fs.addDoc).toHaveBeenCalledTimes(3));
  });
});

describe('in a kitchen shared with you', () => {
  const gate = require('../../components/Auth/HouseholdGate');
  afterEach(() => jest.restoreAllMocks());
  const as = (share) =>
    jest.spyOn(gate, 'useKitchen').mockReturnValue({ own: null, shares: [share], active: share });

  it('a guest on one event takes a dish on, but cannot add, delete or share events', async () => {
    as({ household_id: 'h2', household: 'Smiths', kind: 'event', event_id: 'e1', can_edit: true });
    const { user } = await renderEvents({ open: 'e1' });
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument();
    await user.click(within(menu()).getByRole('button', { name: 'I’ll bring it' }));
    expect(saved().days[0].menu[0].bringing).toBeTruthy();
    expect(within(menu()).getByRole('button', { name: /I’m bringing it/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Change this event' }));
    expect(screen.queryByRole('button', { name: 'Delete this event' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use this menu again' })).not.toBeInTheDocument();
  });

  it('says whose events they are, with no New event for a guest', async () => {
    as({ household_id: 'h2', household: 'Smiths', kind: 'event', event_id: 'e1', can_edit: true });
    await renderEvents({ events: [] });
    expect(screen.getByText('Planning with Smiths')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New event' })).not.toBeInTheDocument();
    expect(screen.getByText(/When you are asked along to one/)).toBeInTheDocument();
  });

  it('view only shows the plan without changing it', async () => {
    as({ household_id: 'h2', household: 'Smiths', kind: 'partner', event_id: '', can_edit: false });
    await renderEvents({
      open: 'e1',
      events: [
        { ...THANKSGIVING, notes: '', days: [{ ...THANKSGIVING.days[0], status: 'Cooking' }] },
      ],
    });
    expect(screen.getByText(/You can look at this one, but not change it/)).toBeInTheDocument();
    expect(screen.getByText('Cooking', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('None yet.')).toBeInTheDocument();
    ['Change this event', 'Add a dish', 'I’ll bring it', 'More for Ribs', 'Guests'].forEach(
      (name) => expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    );
  });
});
