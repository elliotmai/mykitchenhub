// Leftovers: how long cooked food keeps (the guide's 7.4 to 7.6), and what
// the week says about it (1.5).

import {
  addDays,
  dayLabel,
  isLeftoverItem,
  leftoverItemFor,
  leftoverLife,
  leftoverNotes,
  leftoverPlan,
} from '../leftovers';

const week = (start, n = 7) => Array.from({ length: n }, (_, i) => ({ key: addDays(start, i) }));
// Mon Nov 30 to Sun Dec 6, 2026.
const DAYS = week('2026-11-30');

describe('how long a cooked dish keeps', () => {
  it.each([
    ['Beef Chili', 4, '2 to 3 months'],
    ['Chicken Curry', 4, '2 to 3 months'],
    ['Roast Chicken', 4, '2 to 6 months'],
    ['Lasagna', 4, '2 to 3 months'],
    ['Sheet Pan Salmon', 2, null],
    ['Egg Fried Rice', 3, '1 to 2 months'],
    ['Fried Chicken', 1, null],
    ['Mushroom Risotto', 3, '1 to 2 months'],
    ['Melon and Mint', 3, null],
    ['Chicken Salad', 3, null],
    ['Turkey Gravy', 2, null],
    ['Clam Chowder', 2, null],
    ['Weeknight Something', 4, '2 to 3 months'],
  ])('%s: %i days in the fridge, freezer %s', (name, days, freezer) => {
    const life = leftoverLife(name);
    expect(life.days).toBe(days);
    expect(life.freezer).toBe(freezer);
  });

  it('says fried food and dressed salads do not keep', () => {
    expect(leftoverLife('Chicken Katsu').keeps).toBe(false);
    expect(leftoverLife('Caesar Salad').keeps).toBe(false);
    expect(leftoverLife('Tuna Salad').keeps).toBe(true);
    expect(leftoverLife('Stir Fried Noodles').keeps).toBe(true);
  });

  it('asks for a big pot to be cooled fast', () => {
    expect(leftoverLife('Beef Stew').cooling).toMatch(/shallow containers.*within 2 hours/);
    expect(leftoverLife('Tacos', { servings: 8 }).cooling).toMatch(/within 2 hours/);
    expect(leftoverLife('Tacos', { servings: 2 }).cooling).toBeNull();
  });
});

describe('the leftovers of one meal', () => {
  it('eats by day 4 and freezes the day after cooking', () => {
    const plan = leftoverPlan('Beef Chili', '2026-11-29');
    expect(plan.eatBy).toBe('2026-12-03');
    expect(plan.summary).toBe('Eat by Thu, Dec 3.');
    expect(plan.freezeBy).toBe('2026-11-30');
    expect(plan.freezeHint).toBe(
      'Not eating it by then? Freeze it by Mon, Nov 30 and it keeps 2 to 3 months.'
    );
  });

  it('gives fish two days and no freezer', () => {
    const plan = leftoverPlan('Baked Cod', '2026-11-29');
    expect(dayLabel(plan.eatBy)).toBe('Tue, Dec 1');
    expect(plan.freezeHint).toBeNull();
  });

  it('writes an inventory item in the fridge that expires on the eat-by day', () => {
    const item = leftoverItemFor(
      { id: 'e1', recipeId: 'r1', recipeName: 'Beef Chili', servings: 6 },
      {
        servings: 3,
        cookedOn: '2026-11-29',
        today: '2026-11-30',
        location: { id: 'f', type: 'fridge' },
      }
    );
    expect(item).toMatchObject({
      name: 'Leftover Beef Chili',
      normalized: 'leftover beef chili',
      quantity: 3,
      unit: 'servings',
      locationId: 'f',
      locationType: 'fridge',
      shelfLifeDays: 3,
      source: 'manual',
      purchaseHistory: [],
      totalTimesPurchased: 0,
      leftoverOf: {
        entryId: 'e1',
        recipeId: 'r1',
        recipeName: 'Beef Chili',
        cookedOn: '2026-11-29',
      },
    });
    // A default shelf life, so moving it to the freezer gives it the freezer's.
    expect(item.shelfLifeSource).toBe('default');
    expect(item.expiresAt.getDate()).toBe(3);
    expect(item.notes).toMatch(/Freeze it by Mon, Nov 30/);
    expect(isLeftoverItem(item)).toBe(true);
    expect(isLeftoverItem({ name: 'Chili powder' })).toBe(false);
  });
});

describe('what the week says about leftovers', () => {
  const chili = (overrides = {}) => ({
    id: 'inv-1',
    name: 'Leftover Beef Chili',
    quantity: 2,
    unit: 'servings',
    expiresAt: new Date(2026, 11, 3, 12),
    leftoverOf: { entryId: 'e1', recipeName: 'Beef Chili', cookedOn: '2026-11-30' },
    ...overrides,
  });

  it('notes fridge leftovers on each day up to the eat-by day', () => {
    const notes = leftoverNotes({ days: DAYS, inventory: [chili()], today: '2026-11-30' });
    expect(notes['2026-11-30']).toEqual([]);
    expect(notes['2026-12-01'][0].text).toBe(
      'Leftover Beef Chili (2 servings), eat by Thu, Dec 3.'
    );
    expect(notes['2026-12-02']).toHaveLength(1);
    expect(notes['2026-12-03'][0]).toMatchObject({
      urgent: true,
      itemId: 'inv-1',
      text: 'Leftover Beef Chili (2 servings): today is the last day to eat it.',
    });
    expect(notes['2026-12-04']).toEqual([]);
  });

  it('starts from today, and says to throw it out once past', () => {
    const fromWed = leftoverNotes({ days: DAYS, inventory: [chili()], today: '2026-12-02' });
    expect(fromWed['2026-12-01']).toEqual([]);
    expect(fromWed['2026-12-02']).toHaveLength(1);

    const late = leftoverNotes({ days: DAYS, inventory: [chili()], today: '2026-12-05' });
    expect(late['2026-12-05'][0]).toMatchObject({
      expired: true,
      text: 'Leftover Beef Chili is past its eat-by day. Throw it out.',
    });
  });

  it('ignores ordinary food and leftovers already finished', () => {
    const notes = leftoverNotes({
      days: DAYS,
      inventory: [{ id: 'x', name: 'Chili powder', quantity: 1 }, chili({ quantity: 0 })],
      today: '2026-11-30',
    });
    expect(Object.values(notes).flat()).toEqual([]);
  });

  it('pairs the same dish planned twice: cook once, eat twice', () => {
    const notes = leftoverNotes({
      days: DAYS,
      today: '2026-11-30',
      entries: [
        {
          id: 'a',
          date: '2026-11-30',
          recipeId: 'r',
          recipeName: 'Beef Chili',
          servings: 2,
          status: 'planned',
        },
        {
          id: 'b',
          date: '2026-12-02',
          recipeId: 'r',
          recipeName: 'Beef Chili',
          servings: 2,
          status: 'planned',
        },
      ],
    });
    expect(notes['2026-11-30'][0].text).toBe(
      'Cook once for Wednesday too: make 4 servings. The rest keeps until Fri, Dec 4.'
    );
    expect(notes['2026-12-02'][0].text).toBe(
      "Leftovers from Monday's Beef Chili are good until Fri, Dec 4."
    );
  });

  it('says to freeze the second share when it is past the fridge life', () => {
    const notes = leftoverNotes({
      days: DAYS,
      entries: [
        { id: 'a', date: '2026-11-30', recipeName: 'Beef Chili', servings: 2, status: 'planned' },
        { id: 'b', date: '2026-12-06', recipeName: 'beef chili', servings: 2, status: 'planned' },
      ],
    });
    expect(notes['2026-11-30'][0].text).toBe(
      'Sunday is past the 4 days Beef Chili keeps in the fridge. Freeze that share by Tue, Dec 1.'
    );
    expect(notes['2026-12-06']).toEqual([]);
  });

  it('does not plan leftovers of fried food', () => {
    const notes = leftoverNotes({
      days: DAYS,
      entries: [
        {
          id: 'a',
          date: '2026-11-30',
          recipeName: 'Fried Chicken',
          servings: 2,
          status: 'planned',
        },
        {
          id: 'b',
          date: '2026-12-01',
          recipeName: 'Fried Chicken',
          servings: 2,
          status: 'planned',
        },
      ],
    });
    expect(Object.values(notes).flat()).toEqual([]);
  });

  it('notes a meal planned for more than the household eats', () => {
    const notes = leftoverNotes({
      days: DAYS,
      defaultServings: 2,
      entries: [
        { id: 'a', date: '2026-11-30', recipeName: 'Pot Roast', servings: 6, status: 'planned' },
      ],
    });
    expect(notes['2026-11-30'][0].text).toBe(
      'Pot Roast makes 4 servings more than you usually eat. They keep until Fri, Dec 4. Not eating it by then? Freeze it by Tue, Dec 1 and it keeps 2 to 3 months.'
    );
  });

  it('leaves the plan note to the fridge once the leftovers are put away', () => {
    const notes = leftoverNotes({
      days: DAYS,
      today: '2026-11-30',
      inventory: [chili()],
      entries: [
        { id: 'e1', date: '2026-11-30', recipeName: 'Beef Chili', servings: 4, status: 'cooked' },
        { id: 'e2', date: '2026-12-02', recipeName: 'Beef Chili', servings: 2, status: 'planned' },
      ],
    });
    expect(notes['2026-12-02'].map((n) => n.kind)).toEqual(['fridge']);
  });

  it('promises nothing once the first meal is cooked and nothing was put away', () => {
    const notes = leftoverNotes({
      days: DAYS,
      today: '2026-11-30',
      entries: [
        { id: 'e1', date: '2026-11-30', recipeName: 'Beef Chili', servings: 4, status: 'cooked' },
        { id: 'e2', date: '2026-12-02', recipeName: 'Beef Chili', servings: 2, status: 'planned' },
      ],
    });
    expect(Object.values(notes).flat()).toEqual([]);
  });

  it('pairs only the same recipe', () => {
    const notes = leftoverNotes({
      days: DAYS,
      today: '2026-11-30',
      entries: [
        { id: 'a', date: '2026-11-30', recipeId: 'r1', recipeName: 'Chili', status: 'planned' },
        { id: 'b', date: '2026-12-01', recipeId: 'r2', recipeName: 'Chili', status: 'planned' },
        { id: 'c', date: '2026-12-02', status: 'planned' },
        { id: 'd', date: '2026-12-03', status: 'planned' },
      ],
    });
    expect(Object.values(notes).flat()).toEqual([]);
  });

  it('leaves leftovers in the freezer out of the fridge notes', () => {
    const notes = leftoverNotes({
      days: DAYS,
      inventory: [chili({ locationType: 'freezer' })],
      today: '2026-11-30',
    });
    expect(Object.values(notes).flat()).toEqual([]);
  });

  it('gives no cooking advice for days already past', () => {
    const notes = leftoverNotes({
      days: DAYS,
      today: '2026-12-03',
      defaultServings: 2,
      entries: [
        { id: 'a', date: '2026-11-30', recipeName: 'Pot Roast', servings: 6, status: 'planned' },
        { id: 'b', date: '2026-12-01', recipeName: 'Beef Chili', servings: 2, status: 'planned' },
        { id: 'c', date: '2026-12-04', recipeName: 'Beef Chili', servings: 2, status: 'planned' },
      ],
    });
    expect(notes['2026-11-30']).toEqual([]);
    expect(notes['2026-12-01']).toEqual([]);
    expect(notes['2026-12-04'].map((n) => n.entryId)).toEqual(['c']);
  });
});
