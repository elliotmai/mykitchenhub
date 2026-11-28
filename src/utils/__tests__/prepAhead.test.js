// Prep-ahead: thawing by size, with how long it keeps once thawed.

import { isUsefulPrepTip, prepAheadTips } from '../prepAhead';

describe('thawing by size, with how long it keeps', () => {
  const serverPrep = require('../../../functions/src/board/prepAhead');
  const meal = (ingredient) => ({
    id: 'm1',
    date: '2026-11-28', // a Saturday
    recipeName: 'Roast Turkey',
    status: 'planned',
    usesIngredients: [ingredient],
  });
  const freezer = (name) => [{ name, normalized: name, quantity: 1, locationType: 'freezer' }];

  it('starts a big bird days ahead: a day in the fridge per 4 to 5 lb', () => {
    const entries = [meal({ name: 'turkey', normalized: 'turkey', quantity: 12, unit: 'lb' })];
    const options = { inventory: freezer('turkey') };
    const [tip] = prepAheadTips(entries, options);
    expect(tip.detail).toMatch(/^Move it from the freezer to the fridge on Wednesday morning/);
    expect(tip.detail).toMatch(/At 12 lb it needs 3 days in the fridge/);
    expect(tip.detail).toMatch(/keeps 1 to 2 days/);
    expect(tip.leadDays).toBe(3);
    expect(isUsefulPrepTip(tip)).toBe(true);
    expect(serverPrep.prepAheadTips(entries, options)).toEqual(prepAheadTips(entries, options));
  });

  it('thaws a small piece overnight, and a roast keeps longer than chicken', () => {
    const roast = prepAheadTips(
      [meal({ name: 'pork roast', normalized: 'pork roast', quantity: 3, unit: 'lb' })],
      { inventory: freezer('pork roast') }
    )[0];
    expect(roast.detail).toMatch(/on Friday night/);
    expect(roast.detail).toMatch(/keeps 3 to 5 days/);
    expect(roast.leadDays).toBeUndefined();
  });
});
