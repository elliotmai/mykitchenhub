// Ingredients a cook can make from what they have: buttermilk from milk and a
// lemon, brown sugar from sugar and molasses.

import { HOMEMADE, describeMakeFrom, homemadeRuleFor, makeFrom, stockKeys } from '../homemade';
import { buildShoppingList } from '../../hooks/useMealPlan';

const has = (...keys) => {
  const set = new Set(keys);
  return (key) => set.has(key);
};

describe('makeFrom', () => {
  it('makes buttermilk from milk and lemon juice or vinegar', () => {
    expect(makeFrom('Buttermilk', has('milk', 'lemon juice'))).toEqual({
      makes: 'buttermilk',
      uses: ['milk', 'lemon juice'],
      how: expect.stringMatching(/lemon juice or vinegar/),
    });
    expect(makeFrom('buttermilk', has('whole milk', 'white vinegar')).uses).toEqual([
      'whole milk',
      'white vinegar',
    ]);
  });

  it('needs every part', () => {
    expect(makeFrom('buttermilk', has('milk'))).toBeNull();
    expect(makeFrom('self-rising flour', has('flour', 'baking powder'))).toBeNull();
    expect(
      makeFrom('self-rising flour', has('flour', 'baking powder', 'kosher salt')).uses
    ).toEqual(['flour', 'baking powder', 'kosher salt']);
  });

  it('knows a recipe’s spellings and prep notes', () => {
    const pantry = has('sugar', 'molasses');
    expect(makeFrom('Light brown sugar, packed', pantry).makes).toBe('brown sugar');
    expect(makeFrom('dark brown sugar', pantry).makes).toBe('brown sugar');
    expect(makeFrom("confectioners' sugar", has('sugar', 'cornstarch')).makes).toBe(
      'powdered sugar'
    );
    expect(
      makeFrom('Self-raising flour', has('all-purpose flour', 'baking powder', 'salt'))
    ).not.toBeNull();
  });

  it('does not let a different milk stand in', () => {
    expect(makeFrom('buttermilk', has('coconut milk', 'lemon'))).toBeNull();
  });

  it('takes a preferred option when one is in stock', () => {
    const made = makeFrom(
      'buttermilk',
      has('milk', 'skim milk', 'lemon', 'vinegar'),
      (key) => key === 'skim milk' || key === 'vinegar'
    );
    expect(made.uses).toEqual(['skim milk', 'vinegar']);
  });

  it('knows nothing about ingredients it has no rule for', () => {
    expect(makeFrom('saffron', has('saffron'))).toBeNull();
    expect(makeFrom('buttermilk')).toBeNull();
    expect(homemadeRuleFor('')).toBeNull();
  });

  it('describes what it uses', () => {
    expect(describeMakeFrom({ uses: ['milk', 'lemon'] })).toBe('milk + lemon');
    expect(describeMakeFrom(null)).toBe('');
  });

  it('has a rule for each name once, each with a way to make it', () => {
    HOMEMADE.forEach((rule) => {
      expect(rule.from.length).toBeGreaterThan(0);
      expect(rule.how).toMatch(/\.$/);
      expect(homemadeRuleFor(rule.makes)).toBe(rule);
    });
  });
});

describe('stockKeys', () => {
  it('holds what has some left, every staple, and what staples also cover', () => {
    const keys = stockKeys([
      { name: 'Whole Milk', quantity: 1 },
      { name: 'Lemons', quantity: 3 },
      { name: 'Molasses', quantity: 0 },
      { name: 'Salt', quantity: 0, alwaysHave: true, alsoCovers: ['Kosher salt'] },
      { name: '', quantity: 2 },
      null,
    ]);
    expect([...keys].sort()).toEqual(['kosher salt', 'lemon', 'salt', 'whole milk']);
    expect(stockKeys(undefined).size).toBe(0);
  });
});

describe('the shopping list', () => {
  const week = (ingredients) => [
    {
      date: '2026-11-30',
      mealType: 'dinner',
      status: 'planned',
      usesIngredients: ingredients.map(([name, quantity, unit]) => ({ name, quantity, unit })),
    },
  ];

  it('puts what the kitchen can make with what is already there', () => {
    const rows = buildShoppingList(week([['Buttermilk', 1, 'cup']]), [
      { name: 'Milk', quantity: 1, unit: 'gallon' },
      { name: 'Lemon', quantity: 2, unit: '' },
    ]);
    expect(rows[0]).toMatchObject({ haveInInventory: true, makeFrom: ['milk', 'lemon'] });
  });

  it('still lists it when a part is missing, or when some of the real thing is in', () => {
    expect(
      buildShoppingList(week([['Buttermilk', 1, 'cup']]), [{ name: 'Milk', quantity: 1 }])[0]
    ).toMatchObject({ haveInInventory: false });

    const partly = buildShoppingList(week([['Buttermilk', 2, 'cup']]), [
      { name: 'Buttermilk', quantity: 1, unit: 'cup' },
      { name: 'Milk', quantity: 1 },
      { name: 'Lemon', quantity: 1 },
    ])[0];
    expect(partly.haveInInventory).toBe(false);
    expect(partly.makeFrom).toBeUndefined();
  });
});
