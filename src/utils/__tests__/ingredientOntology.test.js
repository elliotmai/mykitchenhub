// What stands in for what: is_a one way only, stand-ins by confidence, and
// the role that decides how strict a swap may be.

import {
  ancestorsOf,
  canonicalKey,
  describeStandIn,
  ingredientRole,
  satisfies,
  standInFor,
  swapBadge,
} from '../ingredientOntology';

const kitchen = (...keys) => {
  const set = new Set(keys.map(canonicalKey));
  return (key) => set.has(key);
};

describe('is_a', () => {
  it('lets a specific thing meet a general ask', () => {
    expect(satisfies('whole milk', 'milk')).toBe(true);
    expect(satisfies('heavy cream', 'cream')).toBe(true);
    expect(satisfies('Red Onions', 'onion')).toBe(true);
    expect(satisfies('Vidalia onion', 'onion')).toBe(true);
    expect(satisfies('kosher salt', 'salt')).toBe(true);
    expect(satisfies('Scallions', 'green onions')).toBe(true);
  });

  it('never the other way round', () => {
    expect(satisfies('cream', 'heavy cream')).toBe(false);
    expect(satisfies('onion', 'red onion')).toBe(false);
    expect(satisfies('half-and-half', 'heavy cream')).toBe(false);
  });

  it('keeps the words that make a different ingredient', () => {
    expect(satisfies('milk', 'buttermilk')).toBe(false);
    expect(satisfies('buttermilk', 'milk')).toBe(false);
    expect(satisfies('coconut milk', 'milk')).toBe(false);
    expect(satisfies('sweet potato', 'potato')).toBe(false);
    expect(satisfies('green onion', 'onion')).toBe(false);
  });

  it('walks the whole chain', () => {
    expect(ancestorsOf('vidalia onion')).toEqual(['sweet onion', 'onion']);
    expect(ancestorsOf('fine sea salt')).toEqual(['sea salt', 'salt']);
    expect(ancestorsOf('buttermilk')).toEqual([]);
  });
});

describe('stand-ins', () => {
  it('offers half-and-half for heavy cream, with what to watch for', () => {
    const swap = standInFor('heavy cream', kitchen('half-and-half'));
    expect(swap).toMatchObject({ uses: ['half-and-half'], confidence: 'B', badge: 'Good swap' });
    expect(swap.note).toMatch(/not whip/);
  });

  it('needs every part of a two-part swap', () => {
    expect(standInFor('heavy cream', kitchen('milk'))).toBeNull();
    expect(standInFor('heavy cream', kitchen('milk', 'butter')).uses).toEqual(['milk', 'butter']);
  });

  it('is directional: milk does not stand in for buttermilk', () => {
    expect(standInFor('buttermilk', kitchen('milk'))).toBeNull();
    expect(standInFor('buttermilk', kitchen('kefir')).confidence).toBe('A');
  });

  it('judges a bake more strictly', () => {
    const oil = kitchen('olive oil');
    expect(standInFor('butter', oil).badge).toBe('Good swap');
    expect(standInFor('butter', oil, { baking: true })).toBeNull();
    expect(standInFor('butter', oil, { strict: true })).toBeNull();
    expect(standInFor('sour cream', kitchen('greek yogurt'), { baking: true }).confidence).toBe(
      'B'
    );
  });

  it('offers nothing for what holds a bake up', () => {
    const role = ingredientRole('baking powder', { baking: true });
    expect(role).toBe('structural');
    expect(
      standInFor('baking powder', kitchen('baking soda', 'cream of tartar'), { role })
    ).toBeNull();
    expect(standInFor('baking powder', kitchen('baking soda', 'cream of tartar')).confidence).toBe(
      'A'
    );
  });

  it('judged strictly, swaps nothing that holds a bake up', () => {
    expect(standInFor('bread flour', kitchen('all-purpose flour'))).toMatchObject({
      uses: ['all-purpose flour'],
    });
    expect(
      standInFor('bread flour', kitchen('all-purpose flour'), { strict: true, minimum: 'B' })
    ).toBeNull();
    expect(
      standInFor('baking powder', kitchen('baking soda', 'cream of tartar'), { strict: true })
    ).toBeNull();
    expect(standInFor('brown sugar', kitchen('sugar'), { strict: true })).toBeNull();
    expect(
      standInFor('heavy cream', kitchen('half-and-half'), { strict: true, minimum: 'B' })
    ).toMatchObject({ uses: ['half-and-half'] });
  });

  it('says a swap changes the dish when the dish is named after it', () => {
    const role = ingredientRole('salmon', { dishName: 'Honey Garlic Salmon' });
    expect(role).toBe('primary');
    expect(standInFor('salmon', kitchen('steelhead trout'), { role }).badge).toBe(
      'Changes the dish'
    );
  });

  it('keeps to the minimum confidence asked for', () => {
    expect(standInFor('brown sugar', kitchen('sugar'), { minimum: 'A' })).toBeNull();
    expect(standInFor('brown sugar', kitchen('sugar')).confidence).toBe('B');
  });

  it('describes the swap with its ratio when it is not one for one', () => {
    expect(describeStandIn(standInFor('lemon juice', kitchen('lime')))).toBe('lime');
    expect(describeStandIn(standInFor('parmesan', kitchen('pecorino romano')))).toBe(
      'pecorino romano (¾ the amount)'
    );
  });
});

it('badges a swap by confidence and role', () => {
  expect(swapBadge('A', 'bulk')).toBe('Swap freely');
  expect(swapBadge('A')).toBe('Good swap');
  expect(swapBadge('B', 'supporting')).toBe('Good swap');
  expect(swapBadge('C')).toBe('Changes the dish');
  expect(swapBadge('A', 'primary')).toBe('Changes the dish');
  expect(swapBadge('D')).toBe('Not recommended');
  expect(swapBadge('A', 'structural')).toBe('Not recommended');
});

describe('on the shopping list', () => {
  // eslint-disable-next-line global-require
  const { buildShoppingList } = require('../../hooks/useMealPlan');
  const { CASES } = require('../../test-utils/shoppingContractCorpus');
  const { entries, inventory } = CASES.find((c) => /good swap is offered/.test(c.name));
  const rows = Object.fromEntries(
    buildShoppingList(entries, inventory).map((row) => [row.normalized, row])
  );

  it('counts a kind of the thing as the thing', () => {
    expect(rows.cream.haveInInventory).toBe(true); // heavy whipping cream
    expect(rows.onion.haveInInventory).toBe(true); // red onions
    expect(rows.salt.haveInInventory).toBe(true); // kosher salt, a staple
    expect(rows.scallion.haveInInventory).toBe(true); // green onions, by another name
  });

  it('does not let the general thing meet a specific ask', () => {
    // Heavy cream is in, as heavy whipping cream: same thing, so covered.
    expect(rows['heavy cream'].haveInInventory).toBe(true);
    // Milk is not buttermilk, but milk and lemon would make it; here there are
    // only limes, so it is bought.
    expect(rows.buttermilk.haveInInventory).toBe(false);
    expect(rows.buttermilk.standIn).toBeUndefined();
  });

  it('suggests a good swap without taking the line off the list', () => {
    expect(rows['lemon juice']).toMatchObject({
      haveInInventory: false,
      standIn: { uses: ['lime'], badge: 'Good swap' },
    });
    // Olive oil for butter is fine at the stove, not in a bake, and the list
    // cannot tell which: nothing is offered.
    expect(rows.butter.standIn).toBeUndefined();
  });
});
