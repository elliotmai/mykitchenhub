// Covers the meal plan hook: the pure planning helpers (day keys, shopping
// list, batch grouping, inventory decrements) and the Firestore-backed
// scheduling surface — including the writes other sections will make.

import { renderHook, act, waitFor } from '@testing-library/react';
import React from 'react';

import useMealPlan, {
  toDayKey,
  fromDayKey,
  startOfWeek,
  shiftDayKey,
  buildWeekDays,
  sortEntries,
  buildShoppingList,
  groupBatchTasks,
  planInventoryDecrements,
  isUpcoming,
  isWritableEntry,
  MEAL_TYPES,
} from '../useMealPlan';
import { AuthProvider } from '../useAuth';
import * as fs from '../../test-utils/mocks/firestore';
import * as fns from '../../test-utils/mocks/functions';
import * as authMock from '../../test-utils/mocks/auth';
import {
  asDocs,
  makeItem,
  makeMealPlanEntry,
  makeMealPlan,
  makeUserProfile,
  dayKey,
} from '../../test-utils/factories';
import { expectHumanError } from '../../test-utils/humanErrors';

const UID = 'test-uid';
const ENTRIES_PATH = `users/${UID}/mealPlanEntries`;
const INVENTORY_PATH = `users/${UID}/inventory`;

const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;

/** Render the hook signed in, with the first snapshots already delivered. */
const renderMealPlan = async ({ entries = [], inventory = [] } = {}) => {
  authMock.__setUser(authMock.__user({ uid: UID }));
  fs.getDoc.mockResolvedValue(fs.__doc(UID, makeUserProfile()));

  const view = renderHook(() => useMealPlan(), { wrapper });
  await waitFor(() => expect(fs.onSnapshot).toHaveBeenCalled());
  await act(async () => {
    fs.__emit(ENTRIES_PATH, asDocs(entries));
    fs.__emit(INVENTORY_PATH, asDocs(inventory));
  });
  return view;
};

// ---------------------------------------------------------------------------
// Day keys
// ---------------------------------------------------------------------------

describe('day keys', () => {
  it('formats a date in local time, not UTC', () => {
    // 1 Jan at 23:00 local is 2 Jan in UTC east of Greenwich — the day card
    // would land on the wrong column if this used toISOString().
    expect(toDayKey(new Date(2026, 0, 1, 23, 0, 0))).toBe('2026-01-01');
  });

  it('pads single-digit months and days', () => {
    expect(toDayKey(new Date(2026, 7, 5))).toBe('2026-08-05');
  });

  it('round-trips through fromDayKey', () => {
    expect(toDayKey(fromDayKey('2026-08-15'))).toBe('2026-08-15');
  });

  it('shifts across a month boundary', () => {
    expect(shiftDayKey('2026-08-30', 3)).toBe('2026-09-02');
    expect(shiftDayKey('2026-09-02', -3)).toBe('2026-08-30');
  });

  it.each([
    ['a Monday', new Date(2026, 7, 10), '2026-08-10'],
    ['a Wednesday', new Date(2026, 7, 12), '2026-08-10'],
    ['a Sunday', new Date(2026, 7, 16), '2026-08-10'],
  ])('starts the week on Monday for %s', (_label, date, expected) => {
    expect(toDayKey(startOfWeek(date))).toBe(expected);
  });
});

describe('buildWeekDays', () => {
  it('returns seven consecutive days starting at the week start', () => {
    const days = buildWeekDays('2026-08-10', '2026-08-12');

    expect(days).toHaveLength(7);
    expect(days.map((d) => d.key)).toEqual([
      '2026-08-10',
      '2026-08-11',
      '2026-08-12',
      '2026-08-13',
      '2026-08-14',
      '2026-08-15',
      '2026-08-16',
    ]);
    expect(days[0].label).toBe('Mon');
    expect(days[6].label).toBe('Sun');
  });

  it('marks today and the days already gone', () => {
    const days = buildWeekDays('2026-08-10', '2026-08-12');

    expect(days.find((d) => d.key === '2026-08-12').isToday).toBe(true);
    expect(days.find((d) => d.key === '2026-08-10').isPast).toBe(true);
    expect(days.find((d) => d.key === '2026-08-14').isPast).toBe(false);
  });
});

describe('sortEntries', () => {
  it('puts a day in the order it is eaten', () => {
    const sorted = sortEntries([
      makeMealPlanEntry({ mealType: 'dinner', recipeName: 'Salmon' }),
      makeMealPlanEntry({ mealType: 'breakfast', recipeName: 'Oats' }),
      makeMealPlanEntry({ mealType: 'lunch', recipeName: 'Soup' }),
    ]);

    expect(sorted.map((e) => e.recipeName)).toEqual(['Oats', 'Soup', 'Salmon']);
  });
});

// ---------------------------------------------------------------------------
// Shopping list
// ---------------------------------------------------------------------------

describe('buildShoppingList — a list a shopper can read', () => {
  // The list a real week of imported recipes produced before standardizing:
  // prep notes in every name, "Balsamic Glaze" twice, "cup" and "cups" as
  // different things, 0.33 cup.
  const entries = [
    makeMealPlanEntry({
      usesIngredients: [
        {
          name: 'Boneless Skinless Chicken Breast, Cut Into Bite-Sized Pieces',
          quantity: 8,
          unit: 'oz',
        },
        { name: 'Chicken Broth', quantity: 1.5, unit: 'cups' },
        { name: 'Balsamic Glaze', quantity: 1, unit: 'tbsp' },
        { name: 'Dried Thyme', quantity: 2, unit: 'tsp' },
        { name: 'Carrots, Peeled And Chopped', quantity: 2 },
      ],
    }),
    makeMealPlanEntry({
      usesIngredients: [
        { name: 'Vegetable Or Chicken Broth', quantity: 7, unit: 'cups' },
        { name: 'Balsamic Glaze, For Serving', quantity: 2, unit: 'tbsp' },
        { name: 'Dried Thyme', quantity: 1, unit: 'tbsp' },
        { name: 'Grated Parmesan Cheese', quantity: 0.33, unit: 'cup' },
        { name: 'Carrot', quantity: 1 },
      ],
    }),
  ];
  const byName = (list) => Object.fromEntries(list.map((row) => [row.name, row]));

  it('strips prep notes and merges the same ingredient', () => {
    const list = byName(buildShoppingList(entries, []));
    expect(Object.keys(list).sort()).toEqual([
      'Balsamic glaze',
      'Carrots',
      'Chicken breast',
      'Chicken broth',
      'Dried thyme',
      'Parmesan cheese',
    ]);
    expect(list['Balsamic glaze']).toMatchObject({ quantity: 3, unit: 'tbsp' });
    expect(list.Carrots).toMatchObject({ quantity: 3, unit: '' });
  });

  it('adds teaspoons to tablespoons, shown in the larger unit', () => {
    const thyme = byName(buildShoppingList(entries, []))['Dried thyme'];
    expect(thyme.unit).toBe('tbsp');
    expect(thyme.quantity).toBeCloseTo(1.67);
  });

  it('folds "vegetable or chicken broth" into the chicken broth the week already needs', () => {
    const broth = byName(buildShoppingList(entries, []))['Chicken broth'];
    expect(broth).toMatchObject({ quantity: 8.5, unit: 'cup' });
  });

  it('counts stock in a convertible unit against the need', () => {
    const list = byName(
      buildShoppingList(entries, [{ name: 'chicken breasts', quantity: 0.5, unit: 'lb' }])
    );
    expect(list['Chicken breast'].haveInInventory).toBe(true);
  });

  it('marks ticked lines bought, keyed by ingredient and kind of measure', () => {
    const list = byName(buildShoppingList(entries, [], ['chicken broth|volume']));
    expect(list['Chicken broth'].bought).toBe(true);
    expect(list.Carrots.bought).toBe(false);
  });
});

describe('buildShoppingList — what the kitchen already has', () => {
  const use = (name, quantity, unit = '') => ({
    name,
    normalized: name.toLowerCase(),
    quantity,
    unit,
  });
  const staple = (name, alsoCovers = []) => ({
    name,
    normalized: name.toLowerCase(),
    quantity: 1,
    unit: '',
    alwaysHave: true,
    alsoCovers,
  });
  const needs = (ingredients, inventory) =>
    buildShoppingList([makeMealPlanEntry({ usesIngredients: ingredients })], inventory)
      .filter((row) => !row.haveInInventory)
      .map((row) => row.name);

  it('counts russet potatoes for "peeled and chopped russet potatoes" and plain potatoes', () => {
    expect(
      needs(
        [
          use('peeled and chopped russet potatoes', 1.5, 'cups'),
          use('potatoes, peeled', 1.5, 'lb'),
        ],
        [staple('Russet Potatoes')]
      )
    ).toEqual([]);
  });

  it('counts whole milk for "milk", and a kind of cheese or flour for the plain one', () => {
    expect(
      needs(
        [
          use('milk, at 80°F to 90°F', 1, 'cup'),
          use('shredded sharp Cheddar cheese', 0.75, 'cup'),
          use('white bread flour', 3, 'cup'),
          use('Mozzarella Cheese', 0.5, 'cup'),
        ],
        [
          staple('Whole Milk'),
          staple('Shredded Cheddar'),
          staple('Bread Flour'),
          staple('Shredded Mozzarella'),
        ]
      )
    ).toEqual([]);
  });

  it('does not let a different thing with a shared word stand in', () => {
    expect(
      needs(
        [
          use('sweet potatoes', 1, 'lb'),
          use('green onions', 2),
          use('red bell pepper', 1),
          use('coconut milk', 1, 'cup'),
          use('yellow mustard', 1, 'tbsp'),
        ],
        [
          staple('Russet Potatoes'),
          staple('Yellow Onions'),
          staple('Black Peppercorns', ['pepper']),
          staple('Whole Milk'),
          staple('Ground Mustard', ['dry mustard']),
        ]
      )
    ).toEqual([
      'Coconut milk',
      'Green onions',
      'Red bell pepper',
      'Sweet potatoes',
      'Yellow mustard',
    ]);
  });

  it('counts an "or" line as covered when either choice is in the kitchen', () => {
    expect(
      needs(
        [
          use('sour cream or Greek yogurt', 0.1, 'cup'),
          use('bread machine or active dry yeast', 1.5, 'tsp'),
        ],
        [
          { name: 'Greek Yogurt', normalized: 'greek yogurt', quantity: 1, unit: 'cup' },
          staple('Instant Yeast', ['bread machine yeast']),
        ]
      )
    ).toEqual([]);
  });

  it('counts a bunch of parsley for a spoonful, and chicken breast for cutlets', () => {
    expect(
      needs(
        [use('chopped fresh flat-leaf parsley', 0.25, 'cup'), use('Chicken Cutlets', 10, 'oz')],
        [
          { name: 'Parsley', normalized: 'parsley', quantity: 1, unit: 'bushels' },
          { name: 'Chicken Breast', normalized: 'chicken breast', quantity: 5, unit: 'lbs' },
        ]
      )
    ).toEqual([]);
  });
});

describe('buildShoppingList', () => {
  const salmonDinner = (overrides = {}) =>
    makeMealPlanEntry({
      usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 2, unit: 'fillet' }],
      ...overrides,
    });

  it('buys one of each thing, never water, and counts an "or" staple as stocked', () => {
    const use = (name, quantity, unit = '') => ({
      name,
      normalized: name.toLowerCase(),
      quantity,
      unit,
    });
    const list = buildShoppingList(
      [
        makeMealPlanEntry({
          usesIngredients: [
            use('garlic cloves, minced', 2),
            use('unsalted butter', 2, 'tbsp'),
            use('water', 2, 'cup'),
            use('canola or vegetable oil', 0.5, 'cup'),
          ],
        }),
        makeMealPlanEntry({
          usesIngredients: [
            use('Garlic', 1),
            use('Salted Butter', 1, 'tbsp'),
            use('boiling water', 4, 'cup'),
          ],
        }),
      ],
      [
        makeItem({
          name: 'Vegetable Oil',
          normalized: 'vegetable oil',
          quantity: 1,
          alwaysHave: true,
        }),
      ]
    );

    const byKey = Object.fromEntries(list.map((row) => [row.normalized, row]));
    expect(Object.keys(byKey).sort()).toEqual(['butter', 'canola or vegetable oil', 'garlic']);
    expect(byKey.garlic.quantity).toBe(3);
    expect(byKey.butter).toMatchObject({ quantity: 3, unit: 'tbsp' });
    expect(byKey['canola or vegetable oil'].haveInInventory).toBe(true);
  });

  it('sums the same ingredient across several meals', () => {
    const list = buildShoppingList([salmonDinner(), salmonDinner()], []);

    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ normalized: 'salmon', quantity: 4, unit: 'fillet' });
  });

  it('marks an ingredient the kitchen already has', () => {
    const list = buildShoppingList(
      [salmonDinner()],
      [makeItem({ name: 'Salmon', quantity: 4, unit: 'fillet' })]
    );

    expect(list[0].haveInInventory).toBe(true);
    expect(list[0].onHand).toBe(4);
  });

  it('still lists an ingredient the kitchen only partly covers', () => {
    const list = buildShoppingList(
      [salmonDinner()],
      [makeItem({ name: 'Salmon', quantity: 1, unit: 'fillet' })]
    );

    expect(list[0].haveInInventory).toBe(false);
  });

  it('ignores meals that have already been cooked', () => {
    expect(buildShoppingList([salmonDinner({ status: 'cooked' })], [])).toEqual([]);
  });

  it('matches inventory case-insensitively', () => {
    const list = buildShoppingList(
      [salmonDinner()],
      [makeItem({ name: 'SALMON', normalized: 'SALMON', quantity: 9, unit: 'FILLET' })]
    );

    expect(list[0].haveInInventory).toBe(true);
  });

  it('returns an empty list when nothing is planned', () => {
    expect(buildShoppingList([], [makeItem()])).toEqual([]);
  });

  it('sorts alphabetically so the list reads like a shop', () => {
    const list = buildShoppingList(
      [
        makeMealPlanEntry({
          usesIngredients: [
            { name: 'Rice', normalized: 'rice', quantity: 1, unit: 'cup' },
            { name: 'Aubergine', normalized: 'aubergine', quantity: 1, unit: 'ea' },
          ],
        }),
      ],
      []
    );

    expect(list.map((i) => i.name)).toEqual(['Aubergine', 'Rice']);
  });

  it('offers no stand-in for what holds a bake up, as the recipe page does', () => {
    const list = buildShoppingList(
      [
        makeMealPlanEntry({
          usesIngredients: [
            { name: 'bread flour', normalized: 'bread flour', quantity: 3, unit: 'cup' },
            { name: 'brown sugar', normalized: 'brown sugar', quantity: 0.5, unit: 'cup' },
            { name: 'heavy cream', normalized: 'heavy cream', quantity: 1, unit: 'cup' },
          ],
        }),
      ],
      [
        { name: 'All-Purpose Flour', normalized: 'all-purpose flour', quantity: 5, unit: 'lb' },
        { name: 'Sugar', normalized: 'sugar', quantity: 2, unit: 'lb' },
        { name: 'Half-and-Half', normalized: 'half-and-half', quantity: 1, unit: 'pint' },
      ]
    );
    const row = (name) => list.find((i) => i.normalized === name);

    expect(row('bread flour').standIn).toBeFalsy();
    expect(row('brown sugar').standIn).toBeFalsy();
    expect(row('heavy cream').standIn).toMatchObject({ uses: ['half-and-half'] });
  });
});

// ---------------------------------------------------------------------------
// Batch cooking
// ---------------------------------------------------------------------------

describe('leftovers in the fridge', () => {
  const leftover = {
    id: 'left',
    name: 'Leftover Beef Chili',
    normalized: 'leftover beef chili',
    quantity: 2,
    unit: 'servings',
    leftoverOf: { entryId: 'e1', recipeName: 'Beef Chili', cookedOn: '2026-11-29' },
  };

  it('cover a recipe that asks for them, and nothing else', () => {
    const list = buildShoppingList(
      [
        makeMealPlanEntry({
          usesIngredients: [
            { name: 'chili', normalized: 'chili', quantity: 2, unit: '' },
            {
              name: 'leftover beef chili',
              normalized: 'leftover beef chili',
              quantity: 2,
              unit: 'servings',
            },
          ],
        }),
      ],
      [leftover]
    );
    const row = (key) => list.find((i) => i.normalized === key);
    expect(row('chili').haveInInventory).toBe(false);
    expect(row('leftover beef chili').haveInInventory).toBe(true);
  });

  it('are used up by the meal made from them', () => {
    const patches = planInventoryDecrements(
      makeMealPlanEntry({
        recipeName: 'Chili Mac',
        usesIngredients: [
          { name: 'leftover beef chili', normalized: 'leftover beef chili', quantity: 2 },
        ],
      }),
      [leftover]
    );
    expect(patches).toEqual([{ id: 'left', quantity: 0, name: 'Leftover Beef Chili' }]);
  });
});

describe('groupBatchTasks', () => {
  it('groups meals the planner tagged as one cooking session', () => {
    const tips = groupBatchTasks([
      makeMealPlanEntry({
        id: 'a',
        batchGroup: 'roast-veg',
        recipeName: 'Roast Tray',
        date: dayKey(0),
      }),
      makeMealPlanEntry({
        id: 'b',
        batchGroup: 'roast-veg',
        recipeName: 'Veg Bowl',
        date: dayKey(2),
      }),
    ]);

    expect(tips).toHaveLength(1);
    expect(tips[0].group).toBe('roast-veg');
    expect(tips[0].entryIds).toEqual(['a', 'b']);
  });

  it('ignores a batch group with only one meal in it', () => {
    const tips = groupBatchTasks([makeMealPlanEntry({ batchGroup: 'roast-veg' })]);
    expect(tips).toEqual([]);
  });

  it('never suggests chopping a shared vegetable', () => {
    const shared = [{ name: 'Onion', normalized: 'onion', quantity: 1, unit: 'ea' }];
    const tips = groupBatchTasks([
      makeMealPlanEntry({ id: 'a', date: dayKey(0), recipeName: 'Curry', usesIngredients: shared }),
      makeMealPlanEntry({ id: 'b', date: dayKey(3), recipeName: 'Soup', usesIngredients: shared }),
    ]);

    expect(tips).toEqual([]);
  });

  it('browns the ground beef for two different dinners in one go', () => {
    const beef = (quantity) => [
      { name: 'Ground beef', normalized: 'ground beef', quantity, unit: 'lb' },
    ];
    const tips = groupBatchTasks([
      makeMealPlanEntry({
        id: 'a',
        date: dayKey(0),
        recipeName: 'Tacos',
        usesIngredients: beef(1),
      }),
      makeMealPlanEntry({
        id: 'b',
        date: dayKey(3),
        recipeName: 'Chili',
        usesIngredients: beef(1.5),
      }),
    ]);

    expect(tips).toHaveLength(1);
    expect(tips[0].title).toBe('Brown all the ground beef at once');
    expect(tips[0].detail).toMatch(/2\.5 lb of ground beef/);
    expect(tips[0].entryDates).toEqual([dayKey(0), dayKey(3)]);
  });

  it('says to thaw meat that is in the freezer the night before', () => {
    const tips = groupBatchTasks(
      [
        makeMealPlanEntry({
          id: 'a',
          date: dayKey(2),
          recipeName: 'Pork Chops',
          usesIngredients: [
            { name: 'Pork chops', normalized: 'pork chops', quantity: 2, unit: '' },
          ],
        }),
      ],
      [{ name: 'Pork Chops', normalized: 'pork chops', locationType: 'freezer', quantity: 4 }]
    );

    expect(tips).toHaveLength(1);
    expect(tips[0].title).toBe('Thaw the pork chops for Pork Chops');
    expect(tips[0].detail).toMatch(/freezer to the fridge/);
  });

  it('does not suggest batching two meals on the same day', () => {
    const shared = [{ name: 'Onion', normalized: 'onion', quantity: 1, unit: 'ea' }];
    const tips = groupBatchTasks([
      makeMealPlanEntry({ id: 'a', date: dayKey(0), mealType: 'lunch', usesIngredients: shared }),
      makeMealPlanEntry({ id: 'b', date: dayKey(0), mealType: 'dinner', usesIngredients: shared }),
    ]);

    expect(tips).toEqual([]);
  });

  it('leaves cooked meals out of the suggestions', () => {
    const shared = [{ name: 'Onion', normalized: 'onion', quantity: 1, unit: 'ea' }];
    const tips = groupBatchTasks([
      makeMealPlanEntry({ id: 'a', date: dayKey(0), usesIngredients: shared, status: 'cooked' }),
      makeMealPlanEntry({ id: 'b', date: dayKey(3), usesIngredients: shared }),
    ]);

    expect(tips).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Inventory decrements
// ---------------------------------------------------------------------------

describe('staples on the shopping list and in the kitchen', () => {
  const week = [
    makeMealPlanEntry({
      usesIngredients: [
        { name: 'Salt', quantity: 1, unit: 'tsp' },
        { name: 'Chicken Broth', quantity: 2, unit: 'cups' },
        { name: 'Rice', quantity: 1, unit: 'cup' },
      ],
    }),
  ];
  const kitchen = [
    { id: 's', name: 'Salt', quantity: 1, unit: '', alwaysHave: true },
    {
      id: 'b',
      name: 'Chicken bouillon',
      quantity: 1,
      unit: 'jars',
      alwaysHave: true,
      alsoCovers: ['chicken broth'],
    },
  ];

  it('treats a staple, and anything it also counts as, as already in the kitchen', () => {
    const rows = Object.fromEntries(buildShoppingList(week, kitchen).map((r) => [r.name, r]));
    expect(rows.Salt).toMatchObject({ haveInInventory: true, alwaysHave: true });
    expect(rows['Chicken broth']).toMatchObject({ haveInInventory: true, alwaysHave: true });
    expect(rows['Chicken broth'].otherUnits).toEqual([]);
    expect(rows.Rice).toMatchObject({ haveInInventory: false, alwaysHave: false });
  });

  it('never uses a staple up when a meal is cooked', () => {
    const patches = planInventoryDecrements({ usesIngredients: [{ name: 'salt', quantity: 1 }] }, [
      { id: 's', name: 'salt', normalized: 'salt', quantity: 1, alwaysHave: true },
    ]);
    expect(patches).toEqual([]);
  });
});

describe('planInventoryDecrements', () => {
  it('subtracts what the meal used from the matching item', () => {
    const patches = planInventoryDecrements(
      makeMealPlanEntry({
        usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 2, unit: 'fillet' }],
      }),
      [makeItem({ id: 'item-salmon', name: 'Salmon', normalized: 'salmon', quantity: 5 })]
    );

    expect(patches).toEqual([{ id: 'item-salmon', name: 'Salmon', quantity: 3 }]);
  });

  it('floors at zero rather than going negative, which the rules would reject', () => {
    const patches = planInventoryDecrements(
      makeMealPlanEntry({
        usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 9, unit: 'fillet' }],
      }),
      [makeItem({ id: 'item-salmon', normalized: 'salmon', quantity: 2 })]
    );

    expect(patches[0].quantity).toBe(0);
  });

  it('skips ingredients the kitchen does not stock', () => {
    const patches = planInventoryDecrements(
      makeMealPlanEntry({
        usesIngredients: [{ name: 'Saffron', normalized: 'saffron', quantity: 1, unit: 'g' }],
      }),
      [makeItem({ normalized: 'salmon', quantity: 2 })]
    );

    expect(patches).toEqual([]);
  });

  it('returns nothing for a meal with no tracked ingredients', () => {
    expect(
      planInventoryDecrements(makeMealPlanEntry({ usesIngredients: [] }), [makeItem()])
    ).toEqual([]);
    expect(planInventoryDecrements(null, [makeItem()])).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Subscription
// ---------------------------------------------------------------------------

describe('useMealPlan subscription', () => {
  it('updates the shopping list as soon as the kitchen is edited', async () => {
    const rice = { name: 'Rice', normalized: 'rice', quantity: 5, unit: 'cup' };
    const { result } = await renderMealPlan({
      entries: [makeMealPlanEntry({ usesIngredients: [rice] })],
      inventory: [
        makeItem({ id: 'rice', name: 'Rice', normalized: 'rice', quantity: 2, unit: 'cup' }),
      ],
    });
    expect(result.current.shoppingList[0]).toMatchObject({ onHand: 2, haveInInventory: false });

    // An edit on the Inventory page, or on another device, arrives as a new
    // inventory snapshot. Nothing else has to happen for the list to follow.
    await act(async () => {
      fs.__emit(
        INVENTORY_PATH,
        asDocs([
          makeItem({ id: 'rice', name: 'Rice', normalized: 'rice', quantity: 6, unit: 'cup' }),
        ])
      );
    });
    expect(result.current.shoppingList[0]).toMatchObject({ haveInInventory: true });
  });

  it('subscribes to the signed-in user’s meal plan entries', async () => {
    await renderMealPlan();

    const paths = fs.onSnapshot.mock.calls.map(([ref]) => fs.pathOf(ref));
    expect(paths).toContain(ENTRIES_PATH);
  });

  it('asks Firestore only for the week on screen, not for every meal ever planned', async () => {
    await renderMealPlan();

    // Roadmap 9.2. This listener used to read the whole history and filter to
    // the week in the browser — ~1,000 documents held live after a year of use
    // to render seven day cards, growing every week and never shrinking.
    const constraints = fs.query.mock.calls.flatMap(([ref, ...rest]) =>
      fs.pathOf(ref) === ENTRIES_PATH ? rest : []
    );

    const ranges = constraints.filter((c) => c.type === 'where' && c.field === 'date');
    expect(ranges.map((c) => c.op).sort()).toEqual(['<=', '>=']);

    const [from] = ranges.filter((c) => c.op === '>=').map((c) => c.value);
    const [to] = ranges.filter((c) => c.op === '<=').map((c) => c.value);
    // Exactly the seven days the board shows.
    expect(shiftDayKey(from, 6)).toBe(to);

    // Ordered by the same field the range is on, so the automatic single-field
    // index serves it and no composite index is needed.
    expect(constraints).toContainEqual({ type: 'orderBy', field: 'date', direction: 'asc' });
  });

  it('re-queries when the cook moves to another week', async () => {
    const { result } = await renderMealPlan();
    await waitFor(() => expect(result.current.loading).toBe(false));

    const before = fs.query.mock.calls.length;

    await act(async () => {
      result.current.goToWeek(1);
    });

    // A bounded query has to be re-issued to see a different week; the old
    // read-everything listener never needed to, which was the whole cost.
    await waitFor(() => expect(fs.query.mock.calls.length).toBeGreaterThan(before));
  });

  it('buckets the week’s meals by day', async () => {
    const { result } = await renderMealPlan({
      entries: [
        makeMealPlanEntry({ id: 'today', date: dayKey(0), recipeName: 'Salmon' }),
        makeMealPlanEntry({ id: 'other-week', date: shiftDayKey(dayKey(0), 60) }),
      ],
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.entriesByDay[dayKey(0)].map((e) => e.recipeName)).toEqual(['Salmon']);
    // Meals outside the visible week are loaded but not on the board.
    expect(result.current.weekEntries.map((e) => e.id)).toEqual(['today']);
  });

  it('reports an error when the listener fails', async () => {
    const { result } = await renderMealPlan();

    await act(async () => {
      fs.__emitError(ENTRIES_PATH, new Error('permission denied'));
    });

    await waitFor(() => expect(result.current.error).toBeTruthy());
    expectHumanError(result.current.error, /meal plan/i);
  });

  it('drops its listeners on unmount', async () => {
    const { unmount } = await renderMealPlan();
    expect(fs.__listenerCount(ENTRIES_PATH)).toBeGreaterThan(0);

    unmount();
    expect(fs.__listenerCount(ENTRIES_PATH)).toBe(0);
  });

  it('stays empty and stops loading when signed out', async () => {
    authMock.__setUser(null);
    const { result } = renderHook(() => useMealPlan(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.entries).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Scheduling
// ---------------------------------------------------------------------------

describe('scheduleMeal', () => {
  it('writes a schema-valid entry to the meal plan collection', async () => {
    const { result } = await renderMealPlan();

    await act(async () => {
      await result.current.scheduleMeal({
        date: '2026-08-15',
        mealType: 'dinner',
        recipeId: 'recipe-1',
        recipeName: '  Sheet Pan Salmon  ',
        servings: 2,
      });
    });

    expect(fs.addDoc).toHaveBeenCalled();
    const [ref, payload] = fs.addDoc.mock.calls[0];
    expect(fs.pathOf(ref)).toBe(ENTRIES_PATH);
    expect(payload).toMatchObject({
      date: '2026-08-15',
      mealType: 'dinner',
      recipeName: 'Sheet Pan Salmon',
      servings: 2,
      status: 'planned',
      source: 'manual',
    });
    expect(payload.createdAt).toEqual({ __sentinel: 'serverTimestamp' });
  });

  it('records the source when another feature schedules the meal', async () => {
    const { result } = await renderMealPlan();

    await act(async () => {
      await result.current.scheduleMeal({
        date: '2026-08-15',
        recipeName: 'Delivered Box Meal',
        source: 'hellofresh',
      });
    });

    expect(fs.addDoc.mock.calls[0][1].source).toBe('hellofresh');
  });

  it.each([
    ['a missing day', { recipeName: 'Toast' }, /Pick a day/],
    ['a missing recipe', { date: '2026-08-15', recipeName: '  ' }, /Pick a recipe/],
    [
      'an unknown meal type',
      { date: '2026-08-15', recipeName: 'Toast', mealType: 'brunch' },
      /Invalid meal type/,
    ],
    ['zero servings', { date: '2026-08-15', recipeName: 'Toast', servings: 0 }, /greater than 0/],
  ])('refuses %s before hitting Firestore', async (_label, input, message) => {
    const { result } = await renderMealPlan();

    let outcome;
    await act(async () => {
      outcome = await result.current.scheduleMeal(input);
    });

    expect(outcome.success).toBe(false);
    expect(outcome.error).toMatch(message);
    expect(fs.addDoc).not.toHaveBeenCalled();
  });

  it('surfaces a Firestore failure instead of throwing', async () => {
    const { result } = await renderMealPlan();
    fs.addDoc.mockRejectedValueOnce(new Error('permission denied'));

    let outcome;
    await act(async () => {
      outcome = await result.current.scheduleMeal({ date: '2026-08-15', recipeName: 'Toast' });
    });

    expect(outcome.success).toBe(false);
    expectHumanError(outcome.error, /add that meal to your plan/i);
  });
});

describe('rescheduleMeal', () => {
  it('moves a meal to another day', async () => {
    const { result } = await renderMealPlan({
      entries: [makeMealPlanEntry({ id: 'entry-1', date: dayKey(0) })],
    });

    await act(async () => {
      await result.current.rescheduleMeal('entry-1', '2026-08-17');
    });

    const [ref, patch] = fs.updateDoc.mock.calls[0];
    expect(fs.pathOf(ref)).toBe(`${ENTRIES_PATH}/entry-1`);
    expect(patch).toEqual({ date: '2026-08-17' });
  });

  it('never touches createdAt, which the rules pin', async () => {
    const { result } = await renderMealPlan();

    await act(async () => {
      await result.current.rescheduleMeal('entry-1', '2026-08-17', 'lunch');
    });

    expect(fs.updateDoc.mock.calls[0][1]).not.toHaveProperty('createdAt');
    expect(fs.updateDoc.mock.calls[0][1].mealType).toBe('lunch');
  });

  it('refuses a move with no target day', async () => {
    const { result } = await renderMealPlan();

    let outcome;
    await act(async () => {
      outcome = await result.current.rescheduleMeal('entry-1', '');
    });

    expect(outcome.success).toBe(false);
    expect(fs.updateDoc).not.toHaveBeenCalled();
  });
});

describe('removeMeal', () => {
  it('deletes the entry', async () => {
    const { result } = await renderMealPlan();

    await act(async () => {
      await result.current.removeMeal('entry-1');
    });

    expect(fs.pathOf(fs.deleteDoc.mock.calls[0][0])).toBe(`${ENTRIES_PATH}/entry-1`);
  });
});

// ---------------------------------------------------------------------------
// Mark as cooked
// ---------------------------------------------------------------------------

describe('markCooked', () => {
  const entry = makeMealPlanEntry({
    id: 'entry-1',
    date: dayKey(0),
    usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 2, unit: 'fillet' }],
  });

  it('marks the meal cooked and stamps when', async () => {
    const { result } = await renderMealPlan({ entries: [entry] });

    await act(async () => {
      await result.current.markCooked(entry);
    });

    const call = fs.updateDoc.mock.calls.find(
      ([ref]) => fs.pathOf(ref) === `${ENTRIES_PATH}/entry-1`
    );
    expect(call[1]).toMatchObject({ status: 'cooked' });
    expect(call[1].cookedAt).toEqual({ __sentinel: 'serverTimestamp' });
  });

  it('takes the ingredients out of the kitchen', async () => {
    const { result } = await renderMealPlan({
      entries: [entry],
      inventory: [
        makeItem({ id: 'item-salmon', name: 'Salmon', normalized: 'salmon', quantity: 5 }),
      ],
    });

    await act(async () => {
      await result.current.markCooked(entry);
    });

    const inventoryCall = fs.updateDoc.mock.calls.find(
      ([ref]) => fs.pathOf(ref) === `${INVENTORY_PATH}/item-salmon`
    );
    expect(inventoryCall[1].quantity).toBe(3);
  });

  it('patches only the quantity, leaving addedAt alone as the rules require', async () => {
    const { result } = await renderMealPlan({
      entries: [entry],
      inventory: [makeItem({ id: 'item-salmon', normalized: 'salmon', quantity: 5 })],
    });

    await act(async () => {
      await result.current.markCooked(entry);
    });

    const inventoryCall = fs.updateDoc.mock.calls.find(
      ([ref]) => fs.pathOf(ref) === `${INVENTORY_PATH}/item-salmon`
    );
    expect(inventoryCall[1]).not.toHaveProperty('addedAt');
  });

  it('still logs the meal when nothing in the kitchen matches', async () => {
    const { result } = await renderMealPlan({ entries: [entry], inventory: [] });

    let outcome;
    await act(async () => {
      outcome = await result.current.markCooked(entry);
    });

    expect(outcome.success).toBe(true);
    expect(outcome.decremented).toEqual([]);
  });

  it('reports a failure rather than pretending the meal was logged', async () => {
    const { result } = await renderMealPlan({ entries: [entry] });
    fs.updateDoc.mockRejectedValueOnce(new Error('offline'));

    let outcome;
    await act(async () => {
      outcome = await result.current.markCooked(entry);
    });

    expect(outcome.success).toBe(false);
    expectHumanError(outcome.error);
  });
});

// ---------------------------------------------------------------------------
// AI generation
// ---------------------------------------------------------------------------

describe('generatePlan', () => {
  const aiPlan = {
    plan: {
      weekStart: toDayKey(startOfWeek()),
      model: 'claude-opus-5',
      degraded: false,
      entries: [
        {
          date: dayKey(0),
          mealType: 'dinner',
          recipeId: 'recipe-1',
          recipeName: 'Spinach Frittata',
          servings: 2,
          usesIngredients: [{ name: 'Spinach', normalized: 'spinach', quantity: 1, unit: 'bag' }],
          batchGroup: null,
        },
      ],
      shoppingList: [
        {
          name: 'Spinach',
          normalized: 'spinach',
          quantity: 1,
          unit: 'bag',
          haveInInventory: false,
        },
      ],
      batchCooking: [],
    },
  };

  it('writes the generated meals through the normal rules-checked path', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({ data: aiPlan });
    const { result } = await renderMealPlan();

    await act(async () => {
      await result.current.generatePlan();
    });

    expect(fns.__callable('generateMealPlan')).toHaveBeenCalledWith({
      weekStart: result.current.weekStart,
      days: 7,
      choices: {},
    });

    const entryWrite = fs.addDoc.mock.calls.find(([ref]) => fs.pathOf(ref) === ENTRIES_PATH);
    expect(entryWrite[1]).toMatchObject({
      recipeName: 'Spinach Frittata',
      source: 'ai',
      status: 'planned',
      planId: result.current.weekStart,
    });
  });

  describe('with "Find new recipes with AI"', () => {
    const newRecipeEntry = {
      date: dayKey(1),
      mealType: 'dinner',
      recipeId: null,
      recipeName: 'Fish Tacos',
      servings: 3,
      usesIngredients: [{ name: 'cod', normalized: 'cod', quantity: 1, unit: 'lbs' }],
      batchGroup: null,
      notes: '',
      newRecipe: {
        name: 'Fish Tacos',
        description: 'Crispy fish tacos.',
        ingredients: [{ name: 'cod', normalized: 'cod', quantity: 1, unit: 'lbs' }],
        instructions: ['Season the fish.', 'Fry it.'],
        prepTime: 10,
        cookTime: 10,
        tags: ['mexican', 'main'],
      },
    };

    const jobDone = (result) => {
      const profile = fs.__doc(UID, makeUserProfile());
      fs.getDoc.mockImplementation(async (ref) =>
        fs.pathOf(ref).includes('/mealPlanJobs/')
          ? fs.__doc('job', { status: 'done', result })
          : profile
      );
    };

    it('starts the background job, saves the new recipe, and links the meal to it', async () => {
      const { result } = await renderMealPlan();
      jobDone({ plan: { ...aiPlan.plan, entries: [...aiPlan.plan.entries, newRecipeEntry] } });

      let outcome;
      await act(async () => {
        outcome = await result.current.generatePlan({ useAI: true }, { pollMs: 1 });
      });

      const start = fns.__callable('generateMealPlanAI').mock.calls[0][0];
      expect(start).toMatchObject({ weekStart: result.current.weekStart, days: 7 });
      expect(start.choices.useAI).toBe(true);
      expect(start.jobId).toMatch(/^[A-Za-z0-9]{20}$/);
      expect(fns.__callable('generateMealPlan')).not.toHaveBeenCalled();

      const recipeWrite = fs.addDoc.mock.calls.find(([ref]) => fs.pathOf(ref) === 'recipes');
      expect(recipeWrite[1]).toMatchObject({
        name: 'Fish Tacos',
        source: 'ai-generated',
        description: 'Crispy fish tacos.',
        servings: 3,
        createdBy: UID,
      });
      expect(recipeWrite[1].tags).toEqual(expect.arrayContaining(['ai suggested', 'mexican']));

      const tacos = fs.addDoc.mock.calls.find(
        ([ref, data]) => fs.pathOf(ref) === ENTRIES_PATH && data.recipeName === 'Fish Tacos'
      );
      expect(tacos[1].recipeId).toMatch(/^generated-/);
      expect(outcome).toMatchObject({ success: true, newRecipes: 1, planned: 2 });
    });

    it('reports a failed job instead of waiting forever', async () => {
      const { result } = await renderMealPlan();
      fs.getDoc.mockImplementation(async (ref) =>
        fs.pathOf(ref).includes('/mealPlanJobs/')
          ? fs.__doc('job', { status: 'failed', error: 'Could not plan the week. Try again.' })
          : fs.__doc(UID, makeUserProfile())
      );
      jest.spyOn(console, 'error').mockImplementation(() => {});

      let outcome;
      await act(async () => {
        outcome = await result.current.generatePlan({ useAI: true }, { pollMs: 1 });
      });

      expect(outcome).toEqual({ success: false, error: 'Could not plan the week. Try again.' });
      expect(fs.addDoc.mock.calls.filter(([ref]) => fs.pathOf(ref) === ENTRIES_PATH)).toHaveLength(
        0
      );
    });
  });

  it('replaces only the generated meals on the days it plans again', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({ data: aiPlan });
    const weekStart = toDayKey(startOfWeek());
    const { result } = await renderMealPlan({
      entries: [
        makeMealPlanEntry({ id: 'old-same-day', date: dayKey(0), source: 'ai', planId: weekStart }),
        makeMealPlanEntry({
          id: 'old-other-day',
          date: dayKey(2),
          source: 'ai',
          planId: weekStart,
        }),
      ],
    });

    await act(async () => {
      await result.current.generatePlan({ days: { [dayKey(2)]: { skip: true } } });
    });

    const deleted = fs.deleteDoc.mock.calls.map(([ref]) => fs.pathOf(ref));
    expect(deleted).toContain(`${ENTRIES_PATH}/old-same-day`);
    expect(deleted).not.toContain(`${ENTRIES_PATH}/old-other-day`);
  });

  it('rides out a dropped connection rather than making the cook pay twice', async () => {
    // Roadmap 9.3. Generating a week costs a Claude call and the cook watches a
    // spinner through it. Giving up on a one-second blip means paying for it
    // again, by hand. Safe to retry because the callable only returns a plan —
    // everything that writes happens after it settles.
    const callable = fns.__callable('generateMealPlan');
    callable
      .mockRejectedValueOnce(Object.assign(new Error('unavailable'), { code: 'unavailable' }))
      .mockResolvedValue({ data: aiPlan });

    const { result } = await renderMealPlan();

    let outcome;
    await act(async () => {
      outcome = await result.current.generatePlan();
    });

    expect(callable).toHaveBeenCalledTimes(2);
    expect(outcome.success).toBe(true);
    expect(fs.addDoc.mock.calls.filter(([ref]) => fs.pathOf(ref) === ENTRIES_PATH)).toHaveLength(1);
  });

  it('gives up on a refusal instead of hammering the function', async () => {
    const callable = fns.__callable('generateMealPlan');
    callable.mockRejectedValue(
      Object.assign(new Error('permission-denied'), { code: 'permission-denied' })
    );
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const { result } = await renderMealPlan();

    let outcome;
    await act(async () => {
      outcome = await result.current.generatePlan();
    });

    expect(callable).toHaveBeenCalledTimes(1);
    expect(outcome.success).toBe(false);
  });

  it('saves the week’s shopping list and batch tips', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({ data: aiPlan });
    const { result } = await renderMealPlan();

    await act(async () => {
      await result.current.generatePlan();
    });

    const [ref, payload] = fs.setDoc.mock.calls[0];
    expect(fs.pathOf(ref)).toBe(`users/${UID}/mealPlans/${result.current.weekStart}`);
    expect(payload).toMatchObject({
      weekStart: result.current.weekStart,
      source: 'ai',
      status: 'active',
      degraded: false,
    });
    expect(payload.shoppingList).toHaveLength(1);
  });

  it('replaces a previous generation but leaves hand-scheduled meals alone', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({ data: aiPlan });
    const weekStart = toDayKey(startOfWeek());
    const { result } = await renderMealPlan({
      entries: [
        makeMealPlanEntry({ id: 'old-ai', source: 'ai', planId: weekStart, date: dayKey(0) }),
        makeMealPlanEntry({ id: 'mine', source: 'manual', date: dayKey(0) }),
        makeMealPlanEntry({
          id: 'already-cooked',
          source: 'ai',
          planId: weekStart,
          status: 'cooked',
          date: dayKey(0),
        }),
      ],
    });

    await act(async () => {
      await result.current.generatePlan();
    });

    const deleted = fs.deleteDoc.mock.calls.map(([ref]) => fs.pathOf(ref));
    expect(deleted).toEqual([`${ENTRIES_PATH}/old-ai`]);
  });

  it('reports the degraded fallback so the cook knows the AI was skipped', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({
      data: {
        warning: 'AI planner unavailable; used what was expiring.',
        plan: { ...aiPlan.plan, degraded: true, model: null },
      },
    });
    const { result } = await renderMealPlan();

    let outcome;
    await act(async () => {
      outcome = await result.current.generatePlan();
    });

    expect(outcome).toMatchObject({ success: true, degraded: true });
    expect(outcome.warning).toMatch(/unavailable/);
  });

  it('surfaces an empty plan as an error instead of silently doing nothing', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({ data: { plan: { entries: [] } } });
    const { result } = await renderMealPlan();

    let outcome;
    await act(async () => {
      outcome = await result.current.generatePlan();
    });

    expect(outcome.success).toBe(false);
    expect(fs.addDoc).not.toHaveBeenCalled();
    await waitFor(() => expect(result.current.error).toBeTruthy());
  });

  it('surfaces a function failure and clears the spinner', async () => {
    fns.__failCallable('generateMealPlan', new Error('functions/internal'));
    const { result } = await renderMealPlan();

    let outcome;
    await act(async () => {
      outcome = await result.current.generatePlan();
    });

    expect(outcome.success).toBe(false);
    await waitFor(() => expect(result.current.generating).toBe(false));
  });
});

// ---------------------------------------------------------------------------
// Week navigation and the week document
// ---------------------------------------------------------------------------

describe('week navigation', () => {
  it('moves a week at a time and back to today', async () => {
    const { result } = await renderMealPlan();
    const thisWeek = result.current.weekStart;

    act(() => result.current.goToWeek(1));
    expect(result.current.weekStart).toBe(shiftDayKey(thisWeek, 7));

    act(() => result.current.goToWeek(-2));
    expect(result.current.weekStart).toBe(shiftDayKey(thisWeek, -7));

    act(() => result.current.goToThisWeek());
    expect(result.current.weekStart).toBe(thisWeek);
  });

  it('reads the week document and merges its batch tips with the derived ones', async () => {
    const weekStart = toDayKey(startOfWeek());
    const { result } = await renderMealPlan();

    await act(async () => {
      fs.__emitDoc(
        `users/${UID}/mealPlans/${weekStart}`,
        weekStart,
        makeMealPlan({
          batchCooking: [
            { group: 'roast-veg', title: 'Roast it all at once', detail: 'One tray.' },
          ],
        })
      );
    });

    await waitFor(() => expect(result.current.plan).toBeTruthy());
    expect(result.current.batchTips[0]).toMatchObject({ group: 'roast-veg', fromAi: true });
  });
});

describe('MEAL_TYPES', () => {
  it('matches the meal types the security rules accept', () => {
    expect(MEAL_TYPES).toEqual(['breakfast', 'lunch', 'dinner', 'snack']);
  });
});

// ---------------------------------------------------------------------------
// Regressions — each of these failed before the fix it names.
// ---------------------------------------------------------------------------

describe('a shopping list that counts units', () => {
  const entryUsing = (ingredients) => makeMealPlanEntry({ usesIngredients: ingredients });

  it('does not add cups of flour to grams of flour', () => {
    const list = buildShoppingList([
      entryUsing([{ name: 'Flour', normalized: 'flour', quantity: 2, unit: 'cup' }]),
      entryUsing([{ name: 'Flour', normalized: 'flour', quantity: 200, unit: 'g' }]),
    ]);

    expect(list).toHaveLength(2);
    expect(list.map((i) => `${i.quantity} ${i.unit}`)).toEqual(['2 cup', '200 g']);
  });

  it('counts stock in a measure that will not convert as had (a box of pasta for 0.2 lb)', () => {
    const list = buildShoppingList(
      [
        entryUsing([
          { name: 'Bow tie pasta', normalized: 'bow tie pasta', quantity: 0.2, unit: 'lb' },
        ]),
      ],
      [makeItem({ name: 'Bowtie pasta', normalized: 'bowtie pasta', quantity: 1, unit: 'boxes' })]
    );

    expect(list[0].haveInInventory).toBe(true);
    expect(list[0].onHand).toBe(0);
  });

  it('still says the salmon is in there, measured some other way', () => {
    const list = buildShoppingList(
      [entryUsing([{ name: 'Salmon', normalized: 'salmon', quantity: 1, unit: 'fillet' }])],
      [makeItem({ name: 'Salmon', normalized: 'salmon', quantity: 4, unit: 'gal' })]
    );

    expect(list[0].otherUnits).toEqual([{ quantity: 4, unit: 'gal' }]);
  });

  it('counts stock recorded without a unit — a gap in the record, not a substitute', () => {
    const list = buildShoppingList(
      [entryUsing([{ name: 'Rice', normalized: 'rice', quantity: 2, unit: 'cup' }])],
      [makeItem({ name: 'Rice', normalized: 'rice', quantity: 5, unit: '' })]
    );

    expect(list[0].haveInInventory).toBe(true);
  });

  it('reports how much of a partly-stocked ingredient is on hand', () => {
    const list = buildShoppingList(
      [entryUsing([{ name: 'Rice', normalized: 'rice', quantity: 5, unit: 'cup' }])],
      [makeItem({ name: 'Rice', normalized: 'rice', quantity: 2, unit: 'cup' })]
    );

    expect(list[0]).toMatchObject({ onHand: 2, quantity: 5, haveInInventory: false });
  });
});

describe('a meal the cook skipped', () => {
  const skipped = () =>
    makeMealPlanEntry({
      id: 'skipped-1',
      status: 'skipped',
      date: dayKey(1),
      usesIngredients: [{ name: 'Kale', normalized: 'kale', quantity: 1, unit: 'bunch' }],
    });

  it('buys no groceries', () => {
    expect(buildShoppingList([skipped()], [])).toEqual([]);
  });

  it('joins no cooking session', () => {
    const shared = [{ name: 'Kale', normalized: 'kale', quantity: 1, unit: 'bunch' }];
    const tips = groupBatchTasks([
      skipped(),
      makeMealPlanEntry({ id: 'b', date: dayKey(3), recipeName: 'Soup', usesIngredients: shared }),
    ]);

    expect(tips).toEqual([]);
  });
});

describe('batch tips', () => {
  it('do not suggest cooking one meal together with itself', () => {
    const shared = [{ name: 'Onion', normalized: 'onion', quantity: 1, unit: 'ea' }];
    const tips = groupBatchTasks([
      makeMealPlanEntry({ id: 'a', date: dayKey(0), recipeName: 'Curry', usesIngredients: shared }),
      makeMealPlanEntry({ id: 'b', date: dayKey(1), recipeName: 'Curry', usesIngredients: shared }),
    ]);

    expect(tips).toEqual([]);
  });

  it('give every stored tip a key of its own, even without a group', async () => {
    const weekStart = toDayKey(startOfWeek());
    const { result } = await renderMealPlan();

    await act(async () => {
      fs.__emitDoc(
        `users/${UID}/mealPlans/${weekStart}`,
        weekStart,
        makeMealPlan({
          batchCooking: [
            { group: '', title: 'Roast it all at once', detail: 'One tray.' },
            { group: '', title: 'Thaw the chicken', detail: 'Overnight in the fridge.' },
            // Older plans stored tips like these; they are not worth showing.
            { group: 'salt', title: 'Prep salt once', detail: 'Salt is used in both.' },
            { group: '', title: 'Chop everything first', detail: 'One board.' },
          ],
        })
      );
    });

    await waitFor(() => expect(result.current.batchTips).toHaveLength(2));
    const keys = result.current.batchTips.map((tip) => tip.key);
    expect(new Set(keys).size).toBe(2);
    expect(result.current.batchTips.map((tip) => tip.title)).toEqual([
      'Roast it all at once',
      'Thaw the chicken',
    ]);
  });
});

describe('inventory decrements', () => {
  it('total an ingredient a recipe lists twice instead of letting one write win', () => {
    const patches = planInventoryDecrements(
      makeMealPlanEntry({
        usesIngredients: [
          { name: 'Butter', normalized: 'butter', quantity: 1, unit: 'tbsp' },
          { name: 'Butter', normalized: 'butter', quantity: 2, unit: 'tbsp' },
        ],
      }),
      [makeItem({ id: 'item-butter', name: 'Butter', normalized: 'butter', quantity: 10 })]
    );

    expect(patches).toEqual([{ id: 'item-butter', name: 'Butter', quantity: 7 }]);
  });

  it('leave an item already at zero alone rather than spending a write', () => {
    const patches = planInventoryDecrements(
      makeMealPlanEntry({
        usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 2, unit: 'fillet' }],
      }),
      [makeItem({ id: 'item-salmon', normalized: 'salmon', quantity: 0 })]
    );

    expect(patches).toEqual([]);
  });
});

describe('cooking the same meal twice', () => {
  const entry = makeMealPlanEntry({
    id: 'entry-cooked',
    date: dayKey(0),
    usesIngredients: [{ name: 'Salmon', normalized: 'salmon', quantity: 2, unit: 'fillet' }],
  });

  it('does not take the ingredients out a second time', async () => {
    const { result } = await renderMealPlan({
      entries: [{ ...entry, status: 'cooked' }],
      inventory: [
        makeItem({ id: 'item-salmon', name: 'Salmon', normalized: 'salmon', quantity: 5 }),
      ],
    });

    let outcome;
    await act(async () => {
      outcome = await result.current.markCooked({ ...entry, status: 'cooked' });
    });

    expect(outcome).toMatchObject({ success: true, alreadyCooked: true, decremented: [] });
    expect(fs.updateDoc).not.toHaveBeenCalled();
  });

  it('trusts the board over a card rendered before the last snapshot', async () => {
    const { result } = await renderMealPlan({
      entries: [{ ...entry, status: 'cooked' }],
      inventory: [makeItem({ id: 'item-salmon', normalized: 'salmon', quantity: 5 })],
    });

    let outcome;
    await act(async () => {
      // The caller still holds the "planned" copy the card was drawn with.
      outcome = await result.current.markCooked(entry);
    });

    expect(outcome.alreadyCooked).toBe(true);
    expect(fs.updateDoc).not.toHaveBeenCalled();
  });
});

describe('regenerating a week', () => {
  const weekStart = toDayKey(startOfWeek());

  const plan = (entries) => ({
    plan: {
      weekStart,
      model: 'claude-opus-5',
      degraded: false,
      entries,
      shoppingList: [],
      batchCooking: [],
    },
  });

  const oneGoodMeal = [
    {
      date: dayKey(0),
      mealType: 'dinner',
      recipeId: null,
      recipeName: 'Spinach Frittata',
      servings: 2,
      usesIngredients: [],
      batchGroup: null,
    },
  ];

  const planDocPath = `users/${UID}/mealPlans/${weekStart}`;

  const generate = async (result) => {
    await act(async () => {
      await result.current.generatePlan();
    });
    return fs.setDoc.mock.calls.find(([ref]) => fs.pathOf(ref) === planDocPath)[1];
  };

  it('stamps createdAt on a week that does not exist yet', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({ data: plan(oneGoodMeal) });
    const { result } = await renderMealPlan();

    expect(await generate(result)).toMatchObject({
      createdAt: { __sentinel: 'serverTimestamp' },
    });
  });

  it('leaves createdAt alone once the week exists, which the rules require', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({ data: plan(oneGoodMeal) });
    const { result } = await renderMealPlan();

    await act(async () => {
      fs.__emitDoc(planDocPath, weekStart, makeMealPlan({ weekStart }));
    });
    await waitFor(() => expect(result.current.plan).toBeTruthy());

    // `mealPlans` update pins createdAt: re-stamping it here fails the rule and
    // the cook can never regenerate a week they already have.
    expect(await generate(result)).not.toHaveProperty('createdAt');
  });

  it('drops a meal the model dated in a shape the rules reject', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({
      data: plan([...oneGoodMeal, { ...oneGoodMeal[0], date: '15/08/2026' }]),
    });
    const { result } = await renderMealPlan();

    await act(async () => {
      await result.current.generatePlan();
    });

    const written = fs.addDoc.mock.calls.filter(([ref]) => fs.pathOf(ref) === ENTRIES_PATH);
    expect(written).toHaveLength(1);
    expect(written[0][1].date).toBe(dayKey(0));
  });

  it('drops a meal the model left unnamed', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({
      data: plan([{ ...oneGoodMeal[0], recipeName: '   ' }]),
    });
    const { result } = await renderMealPlan();

    let outcome;
    await act(async () => {
      outcome = await result.current.generatePlan();
    });

    expect(outcome.success).toBe(false);
    expect(fs.addDoc).not.toHaveBeenCalled();
  });

  it('never writes a meal type or serving count the rules would reject', async () => {
    fns.__callable('generateMealPlan').mockResolvedValue({
      data: plan([{ ...oneGoodMeal[0], mealType: 'brunch', servings: 0 }]),
    });
    const { result } = await renderMealPlan();

    await act(async () => {
      await result.current.generatePlan();
    });

    const written = fs.addDoc.mock.calls.find(([ref]) => fs.pathOf(ref) === ENTRIES_PATH)[1];
    expect(MEAL_TYPES).toContain(written.mealType);
    expect(written.servings).toBeGreaterThan(0);
  });
});

describe('changing weeks', () => {
  it('drops the old week’s document before the new one arrives', async () => {
    const thisWeek = toDayKey(startOfWeek());
    const { result } = await renderMealPlan();

    await act(async () => {
      fs.__emitDoc(`users/${UID}/mealPlans/${thisWeek}`, thisWeek, makeMealPlan());
    });
    await waitFor(() => expect(result.current.plan).toBeTruthy());

    act(() => result.current.goToWeek(1));

    // Otherwise last week's shopping list is still on screen under next week's
    // heading until the new snapshot lands.
    expect(result.current.plan).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// The seams: entries other sections write into this collection.
//
// These fixtures are copied from the writers themselves, not from the factory —
// a factory both sides share would agree with itself no matter how wrong it was.
// ---------------------------------------------------------------------------

/** Verbatim from addToMealPlan in src/hooks/useRecipeSuggestions.js (Phase 6). */
const wastePreventionEntry = (overrides = {}) => ({
  id: 'wp-1',
  date: dayKey(0),
  mealType: 'dinner',
  recipeId: 'recipe-abc',
  recipeName: 'Spinach Frittata',
  servings: 2,
  status: 'planned',
  source: 'waste-prevention',
  createdAt: { seconds: 1, nanoseconds: 0 },
  cookedAt: null,
  usesIngredients: [{ name: 'Spinach', normalized: 'spinach', quantity: 1, unit: 'bag' }],
  batchGroup: null,
  notes: '',
  planId: null,
  ...overrides,
});

/**
 * Verbatim from the "writing an entry from another feature" block in
 * firestore/SCHEMA_DOCUMENTATION.md — what Phase 5 is told to write.
 */
const helloFreshEntry = (overrides = {}) => ({
  id: 'hf-1',
  date: dayKey(2),
  mealType: 'dinner',
  recipeId: 'recipe-abc',
  recipeName: 'Sheet Pan Salmon',
  servings: 2,
  status: 'planned',
  source: 'hellofresh',
  createdAt: { seconds: 1, nanoseconds: 0 },
  cookedAt: null,
  usesIngredients: [],
  batchGroup: null,
  notes: '',
  planId: null,
  ...overrides,
});

describe('a meal the waste-prevention button scheduled', () => {
  it('is a meal the board treats as still to cook', () => {
    expect(isUpcoming(wastePreventionEntry())).toBe(true);
    expect(isWritableEntry(wastePreventionEntry())).toBe(true);
  });

  it('reaches the shopping list with its unit intact', () => {
    expect(buildShoppingList([wastePreventionEntry()], [])).toEqual([
      expect.objectContaining({ normalized: 'spinach', quantity: 1, unit: 'bag' }),
    ]);
  });

  it('is covered by the very item it was scheduled to rescue', () => {
    // Phase 6 copies the inventory item's own unit into usesIngredients, so
    // the unit-aware list has to match it rather than send the cook shopping.
    const list = buildShoppingList(
      [wastePreventionEntry()],
      [makeItem({ name: 'Spinach', normalized: 'spinach', quantity: 1, unit: 'bag' })]
    );

    expect(list[0].haveInInventory).toBe(true);
  });

  it('empties that item when the meal is cooked', () => {
    const patches = planInventoryDecrements(wastePreventionEntry(), [
      makeItem({ id: 'item-spinach', name: 'Spinach', normalized: 'spinach', quantity: 1 }),
    ]);

    expect(patches).toEqual([{ id: 'item-spinach', name: 'Spinach', quantity: 0 }]);
  });

  it('renders on its day alongside meals from every other section', async () => {
    // Anchored to the week the board opens on, so this does not depend on
    // which day of the week the suite happens to run.
    const monday = toDayKey(startOfWeek());
    const wednesday = shiftDayKey(monday, 2);

    const { result } = await renderMealPlan({
      entries: [
        wastePreventionEntry({ date: monday }),
        helloFreshEntry({ date: wednesday }),
        makeMealPlanEntry({ id: 'mine', date: monday, mealType: 'lunch', source: 'manual' }),
      ],
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.entriesByDay[monday].map((e) => e.source)).toEqual([
      'manual',
      'waste-prevention',
    ]);
    expect(result.current.entriesByDay[wednesday].map((e) => e.source)).toEqual(['hellofresh']);
  });
});

describe('a meal a HelloFresh delivery scheduled', () => {
  it('is renderable and cookable even with no ingredients attached', () => {
    expect(isWritableEntry(helloFreshEntry())).toBe(true);
    expect(buildShoppingList([helloFreshEntry()], [])).toEqual([]);
    expect(planInventoryDecrements(helloFreshEntry(), [makeItem()])).toEqual([]);
  });

  it('batches with a waste-prevention meal that shares a pot of rice', () => {
    const rice = [{ name: 'Jasmine rice', normalized: 'jasmine rice', quantity: 1, unit: 'cup' }];
    const tips = groupBatchTasks([
      wastePreventionEntry({ usesIngredients: rice }),
      helloFreshEntry({ recipeName: 'Delivered Box Meal', usesIngredients: rice }),
    ]);

    expect(tips).toHaveLength(1);
    expect(tips[0].title).toBe('Cook one big pot of jasmine rice');
  });

  describe('updateMeal', () => {
    it('saves a new serving count', async () => {
      const { result } = await renderMealPlan({ entries: [makeMealPlanEntry({ id: 'e1' })] });
      await act(async () => {
        await result.current.updateMeal('e1', { servings: 4 });
      });
      expect(fs.updateDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ servings: 4 })
      );
    });

    it('saves the rebuilt shopping alongside new servings', async () => {
      const { result } = await renderMealPlan({ entries: [makeMealPlanEntry({ id: 'e1' })] });
      const usesIngredients = [{ name: 'rice', normalized: 'rice', quantity: 3, unit: 'cup' }];
      await act(async () => {
        await result.current.updateMeal('e1', { servings: 6, usesIngredients });
      });
      expect(fs.updateDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ servings: 6, usesIngredients })
      );
    });

    it('refuses zero servings, which the rules require to be positive', async () => {
      const { result } = await renderMealPlan({ entries: [makeMealPlanEntry({ id: 'e1' })] });
      let outcome;
      await act(async () => {
        outcome = await result.current.updateMeal('e1', { servings: 0 });
      });
      expect(outcome.success).toBe(false);
      expect(fs.updateDoc).not.toHaveBeenCalled();
    });

    it('refuses a meal type the rules do not list', async () => {
      const { result } = await renderMealPlan({ entries: [makeMealPlanEntry({ id: 'e1' })] });
      let outcome;
      await act(async () => {
        outcome = await result.current.updateMeal('e1', { mealType: 'brunch' });
      });
      expect(outcome.success).toBe(false);
      expect(fs.updateDoc).not.toHaveBeenCalled();
    });

    it('refuses a blank name', async () => {
      const { result } = await renderMealPlan({ entries: [makeMealPlanEntry({ id: 'e1' })] });
      let outcome;
      await act(async () => {
        outcome = await result.current.updateMeal('e1', { recipeName: '  ' });
      });
      expect(outcome.success).toBe(false);
    });

    // Editing tonight's servings must not restamp when the meal was planned.
    it('never touches createdAt, which the rules pin', async () => {
      const { result } = await renderMealPlan({ entries: [makeMealPlanEntry({ id: 'e1' })] });
      await act(async () => {
        await result.current.updateMeal('e1', { servings: 3, notes: 'double it' });
      });
      expect(fs.updateDoc.mock.calls[0][1]).not.toHaveProperty('createdAt');
    });

    it('writes nothing when nothing changed', async () => {
      const { result } = await renderMealPlan({ entries: [makeMealPlanEntry({ id: 'e1' })] });
      let outcome;
      await act(async () => {
        outcome = await result.current.updateMeal('e1', {});
      });
      expect(outcome).toEqual({ success: true, unchanged: true });
      expect(fs.updateDoc).not.toHaveBeenCalled();
    });
  });
});
