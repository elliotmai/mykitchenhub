import { foodKind } from '../foodKind';

describe('foodKind', () => {
  it.each([
    ['Whole milk', 'gallon', 'liquid'],
    ['Buttermilk', 'pint', 'liquid'],
    ['Butter', 'stick', 'block'],
    ['Peanut butter', 'jar', 'liquid'],
    ['Eggs', '', 'egg'],
    ['Egg noodles', 'bag', 'box'],
    ['Eggplant', '', 'ball'],
    ['Peas', 'can', 'can'],
    ['Cherry tomatoes', 'pint', 'round'],
    ['Mystery', '', 'ball'],
  ])('%s by the %s is handled as %s', (name, unit, kind) => {
    expect(foodKind({ name, unit, quantity: 1 }).kind).toBe(kind);
  });

  it('gives a pepper the color in its name', () => {
    const color = (name) => foodKind({ name, quantity: 1 }).color;
    expect(
      new Set(['Red', 'Green', 'Yellow', 'Orange'].map((c) => color(`${c} bell pepper`))).size
    ).toBe(4);
  });

  it('takes the last purchase as full', () => {
    const item = { name: 'Rice', unit: 'bag', quantity: 0.25 };
    expect(foodKind({ ...item, purchaseHistory: [{ quantity: 2, unit: 'bag' }] }).full).toBe(2);
    // Bought by a different measure, it says nothing about this one.
    expect(foodKind({ ...item, purchaseHistory: [{ quantity: 5, unit: 'lb' }] }).full).toBe(1);
  });

  it.each([
    [6, '', 1],
    [6, 'lb', 1],
    [2, 'lb', 0.5],
    [16, 'oz', 4],
    [8, 'oz', 2],
    [2, 'oz', 1],
    [400, 'g', 100],
    [4, 'cup', 1],
    [2, 'cups', 0.5],
    [1, 'cup', 0.25],
    [3, 'tbsp', 1],
    [3, 'bag', 1],
    [2, 'bag', 0.5],
    [1, 'bag', 0.25],
  ])('uses %s %s in steps of %s', (quantity, unit, step) => {
    expect(foodKind({ name: 'Mystery', unit, quantity }).step).toBe(step);
  });
});
