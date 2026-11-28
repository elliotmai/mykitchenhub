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
    expect(tip.detail).toMatch(
      /^Move it from the freezer to the fridge on the morning of Wed, Nov 25,/
    );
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

  it('dates a thaw a week out, rather than naming the day of the meal', () => {
    const entries = [
      {
        ...meal({ name: 'turkey', normalized: 'turkey', quantity: 30, unit: 'lb' }),
        date: '2026-11-26', // a Thursday
      },
    ];
    const options = { inventory: freezer('turkey') };
    const [tip] = prepAheadTips(entries, options);
    expect(tip.detail).toMatch(
      /fridge on the morning of Thu, Nov 19, so it is ready to cook on Thursday/
    );
    expect(tip.detail).toMatch(/needs 7 days/);
    expect(tip.leadDays).toBe(7);
    expect(serverPrep.prepAheadTips(entries, options)).toEqual(prepAheadTips(entries, options));
  });

  it('dates a thaw across a month end', () => {
    const entries = [
      {
        ...meal({ name: 'turkey', normalized: 'turkey', quantity: 14, unit: 'lb' }),
        date: '2026-12-02',
      },
    ];
    const [tip] = prepAheadTips(entries, { inventory: freezer('turkey') });
    expect(tip.detail).toMatch(/on the morning of Sat, Nov 28,/);
  });

  it('puts a long thaw ahead of earlier meals when it has to start sooner', () => {
    const soak = (id, date) => ({
      id,
      date,
      recipeName: `Beans ${id}`,
      status: 'planned',
      usesIngredients: [{ name: 'dried black beans', normalized: 'dried black beans' }],
    });
    const entries = [
      soak('a', '2026-11-23'),
      soak('b', '2026-11-24'),
      soak('c', '2026-11-25'),
      soak('d', '2026-11-26'),
      {
        ...meal({ name: 'turkey', normalized: 'turkey', quantity: 20, unit: 'lb' }),
        id: 't',
        date: '2026-11-27',
      },
    ];
    const options = { inventory: freezer('turkey') };
    const tips = prepAheadTips(entries, options);
    expect(tips).toHaveLength(4);
    expect(tips[0].group).toBe('thaw:turkey:2026-11-27');
    expect(tips[0].leadDays).toBe(5);
    expect(tips.slice(1).map((t) => t.entryDates[0])).toEqual([
      '2026-11-23',
      '2026-11-24',
      '2026-11-25',
    ]);
    expect(serverPrep.prepAheadTips(entries, options)).toEqual(tips);
  });
});
