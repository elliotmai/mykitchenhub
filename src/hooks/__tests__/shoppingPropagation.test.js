// The shopping list follows the kitchen (Hive Brain kitchen.shopping.propagation_fix).
//
// After a Walmart order was put away, lines the week's meals needed stayed on
// the list although the food was in the kitchen, some of it as "always kept"
// staples. The cause: recipe lines were keyed on their stored `normalized`
// name, which has lost its punctuation, so "Onion, chopped" arrived as "onion
// chopped" and never met "Yellow Onions". This runs that week through both
// copies of the list (the app's and the board API's, which Hive's connector
// reads) and checks the typed-item matching the inventory adds use.

import { buildShoppingList } from '../useMealPlan';
import { coversTyped, typedItemsCoveredBy } from '../../utils/shoppingMatch';

const server = require('../../../functions/src/board/shoppingList');

/** A recipe line the way the library stores it: punctuation gone from `normalized`. */
const line = (name, quantity, unit = '') => ({
  name,
  normalized: name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim(),
  quantity,
  unit,
});

const meal = (date, recipeName, usesIngredients) => ({
  id: `${date}-${recipeName}`,
  date,
  mealType: 'dinner',
  recipeName,
  status: 'planned',
  usesIngredients,
});

const stock = (name, quantity, unit = '', extra = {}) => ({
  id: name,
  name,
  normalized: name.toLowerCase(),
  quantity,
  unit,
  ...extra,
});
const staple = (name) => stock(name, 1, '', { alwaysHave: true });

const WEEK = [
  meal('2026-12-01', 'Creamy Cajun Chicken Pasta', [
    line('Garlic cloves, minced', 3),
    line('Parsley, finely chopped', 0.67, 'tbsp'),
    line('Cajun seasoning, divided', 0.67, 'tbsp'),
    line('Salt, for the pasta water', 0.33, 'tbsp'),
  ]),
  meal('2026-12-02', "Easy Shepherd's Pie", [
    line('Onion, chopped', 1),
    line('Potatoes, peeled and quartered', 1.5, 'lb'),
    line('Vegetables—diced carrots, corn, peas', 1.5, 'cups'),
    line('Salt, pepper, other seasonings of choice', 1),
    line('Salt, plus more', 1, 'tsp'),
  ]),
  meal('2026-12-04', 'Bow Tie Pasta Salad', [
    line('Bow tie pasta', 0.2, 'lb'),
    line('Red bell pepper, chopped', 0.2),
    line('Green onions, sliced thin', 0.8),
    line('Cheddar cheese, cubed', 0.1, 'lb'),
    line('Kosher salt, plus more for pasta water', 0.1, 'tsp'),
    line('Deli ham, cubed', 0.1, 'lb'),
  ]),
];

const KITCHEN = [
  stock('Bowtie pasta', 1, 'boxes'),
  stock('Red bell pepper', 1),
  stock('Green Onions', 1, 'bushels'),
  stock('Parsley', 1, 'bushels'),
  stock('Carrots', 2, 'bags'),
  stock('Extra sharp cheddar cheese', 1, 'blocks'),
  staple('Minced Garlic'),
  staple('Yellow Onions'),
  staple('Russet Potatoes'),
  staple('Cajun Seasoning'),
  staple('Kosher Salt'),
  staple('Canned Corn'),
];

const toBuy = (list) => list.filter((row) => !row.haveInInventory).map((row) => row.normalized);

describe.each([
  ['the app', buildShoppingList],
  ['the board API (Hive connector)', server.buildShoppingList],
])('the shopping list in %s follows the kitchen', (_where, build) => {
  it('nets meal lines against what was put away, leaving only what is missing', () => {
    expect(toBuy(build(WEEK, KITCHEN))).toEqual(['deli ham']);
  });

  it('lists every meal line again when the kitchen is empty, one line per food', () => {
    expect(toBuy(build(WEEK, [])).sort()).toEqual(
      [
        'bowtie pasta',
        'cajun seasoning',
        'cheddar cheese',
        'deli ham',
        'garlic',
        'green onion',
        'kosher salt',
        'onion',
        'parsley',
        'potato',
        'red bell pepper',
        'salt',
        'salt',
        'vegetable',
      ].sort()
    );
  });

  it('counts an always-kept staple as covering any amount, under a name the recipe did not use', () => {
    const list = build(
      [meal('2026-12-02', 'Pie', [line('Onion, chopped', 4)])],
      [staple('Yellow Onions')]
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ normalized: 'onion', alwaysHave: true, haveInInventory: true });
  });

  it('a meal line comes off as soon as the stock is added, with no stored snapshot to refresh', () => {
    const week = [meal('2026-12-04', 'Salad', [line('Red bell pepper, chopped', 1)])];
    expect(toBuy(build(week, []))).toEqual(['red bell pepper']);
    expect(toBuy(build(week, [stock('Red bell pepper', 2)]))).toEqual([]);
  });

  it('keeps a line when the kitchen has less than the week needs in a measure that converts', () => {
    const week = [meal('2026-12-02', 'Pie', [line('Potatoes, peeled', 3, 'lb')])];
    const [row] = build(week, [stock('Potatoes', 16, 'oz')]);
    expect(row).toMatchObject({ haveInInventory: false, onHand: 1 });
  });
});

describe('typed items come off when matching stock is added', () => {
  it.each([
    ['Yellow onions', 'onions'],
    ['Whole milk', 'Milk'],
    ['Minced garlic', 'garlic'],
    ['Kosher salt', 'salt'],
    ['Bowtie pasta', 'bow tie pasta'],
    ['Russet potatoes', 'potatoes'],
  ])('%s ticks off a typed "%s"', (have, typed) => {
    expect(coversTyped(have, typed)).toBe(true);
  });

  it.each([
    ['Cream', 'heavy cream'],
    ['Green onions', 'onions'],
    ['Sweet potatoes', 'potatoes'],
    ['Batteries', 'milk'],
  ])('%s does not tick off "%s"', (have, typed) => {
    expect(coversTyped(have, typed)).toBe(false);
  });

  it('picks only pending items, and only the ones the stock covers', () => {
    const typed = [
      { id: 'a', name: 'Onions', status: 'pending' },
      { id: 'b', name: 'Onions', status: 'bought' },
      { id: 'c', name: 'Batteries', status: 'pending' },
    ];
    expect(typedItemsCoveredBy(['Yellow onions'], typed).map((t) => t.id)).toEqual(['a']);
  });
});
