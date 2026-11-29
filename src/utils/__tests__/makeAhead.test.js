// A night with more hands-on cooking than it has time for, and what can be
// done on an earlier day (the guide's 1.4, 5.1, 6.1, 6.3 and 6.4).

import { dayCapacity, makeAheadParts, overloadedDays } from '../makeAhead';
import { handsOnMinutes } from '../cookingTimeline';

const recipe = (id, name, instructions, extra = {}) => ({ id, name, instructions, ...extra });

const pizza = recipe('pizza', 'Pizza Night', [
  'Mix the flour, yeast and water into a dough and knead for 10 minutes.',
  'Let it rise for 1 hour.',
  'Simmer the tomato sauce for 20 minutes, stirring.',
  'Chop the peppers and onions.',
  'Stretch the dough, top it and bake at 475°F for 12 minutes.',
  'Slice and serve.',
]);
const chili = recipe('chili', 'Beef Chili', [
  'Brown the beef for 10 minutes.',
  'Cook the onions and garlic for 8 minutes.',
  'Stir in the spices and tomatoes and simmer for 2 hours.',
]);
const wellington = recipe('well', 'Beef Wellington', [
  'Sear the beef on every side for 10 minutes.',
  'Cook the mushrooms down for 20 minutes.',
  'Caramelize the onions for 40 minutes.',
  'Roll the beef in the pastry and chill for 30 minutes.',
  'Bake at 425°F for 40 minutes.',
  'Make the gravy for 15 minutes while it rests.',
]);
const salmon = recipe('salmon', 'Seared Salmon', [
  'Marinate the salmon for 20 minutes.',
  'Sear for 8 minutes.',
]);

describe('hands-on minutes', () => {
  it('counts the cook, not the wait', () => {
    // 10 + 8 + a fifth of 120, plus plating.
    expect(handsOnMinutes(chili)).toBe(10 + 8 + 24 + 5);
  });

  it('falls back to prep time without steps', () => {
    expect(handsOnMinutes({ prepTime: 25 })).toBe(25);
  });
});

it('gives a weeknight an hour and a weekend day two', () => {
  expect(dayCapacity('2026-12-02')).toBe(60); // Wednesday
  expect(dayCapacity('2026-12-05')).toBe(120); // Saturday
});

describe('what can be done ahead', () => {
  it('moves the dough and the sauce, never the chopping', () => {
    const parts = makeAheadParts(pizza);
    expect(parts.map((p) => p.key).sort()).toEqual(['dough', 'sauce']);
    expect(parts.find((p) => p.key === 'dough').saves).toBe(10);
    expect(JSON.stringify(parts)).not.toMatch(/[Cc]hop/);
  });

  it('makes a braise or chili whole, days ahead', () => {
    const [part] = makeAheadParts(chili);
    expect(part).toMatchObject({ key: 'whole', title: 'Make the Beef Chili', keeps: 3 });
    expect(part.detail).toMatch(/better the next day/);
  });

  it('assembles a casserole the day before', () => {
    const [part] = makeAheadParts(
      recipe('las', 'Lasagna', [
        'Make the meat sauce for 30 minutes.',
        'Layer it with the noodles.',
        'Bake at 375°F for 45 minutes.',
      ])
    );
    expect(part).toMatchObject({ key: 'assemble', keeps: 1 });
    expect(part.saves).toBe(35);
  });

  it('caramelises the onions ahead, and leaves a sauce that is only poured', () => {
    const parts = makeAheadParts(wellington);
    expect(parts.map((p) => p.key)).toContain('onions');
    expect(makeAheadParts(recipe('x', 'Pasta', ['Toss the pasta with the sauce.']))).toEqual([]);
  });

  it('assembles a savory pie, and makes only a sweet one whole', () => {
    const [pot] = makeAheadParts(
      recipe('pp', 'Chicken Pot Pie', [
        'Cook the filling for 20 minutes.',
        'Bake at 400°F for 30 minutes.',
      ])
    );
    expect(pot).toMatchObject({ key: 'assemble', keeps: 1 });
    const [apple] = makeAheadParts(recipe('ap', 'Apple Pie', ['Bake at 375°F for 50 minutes.']));
    expect(apple).toMatchObject({ key: 'dessert', keeps: 2 });
    expect(
      makeAheadParts(recipe('yp', 'Yorkshire Pudding', ['Bake at 450°F for 20 minutes.']))
    ).toEqual([]);
  });

  it('counts a knife verb that does the work, and skips one that only cuts', () => {
    const pastry = makeAheadParts(
      recipe('q', 'Galette', [
        'Cut in the butter to form a pastry dough, about 10 minutes.',
        'Bake at 400°F for 35 minutes.',
      ])
    );
    expect(pastry.map((p) => p.key)).toContain('dough');
    expect(
      makeAheadParts(
        recipe('t', 'Tacos', ['Chop the onions for the salsa.', 'Warm the tortillas.'])
      )
    ).toEqual([]);
  });

  it('never moves fish, fried food or a salad', () => {
    expect(makeAheadParts(salmon)).toEqual([]);
    expect(
      makeAheadParts(recipe('s', 'Caesar Salad', ['Whisk the dressing for 5 minutes.']))
    ).toEqual([]);
  });
});

describe('the overloaded days of a week', () => {
  // Mon Nov 30 to Sun Dec 6, 2026.
  const days = [
    '2026-11-30',
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-04',
    '2026-12-05',
    '2026-12-06',
  ].map((key) => ({ key }));
  const byId = new Map([pizza, chili, wellington].map((r) => [r.id, r]));
  const meal = (id, date, recipeId, status = 'planned') => ({
    id,
    date,
    recipeId,
    recipeName: byId.get(recipeId).name,
    status,
  });

  it('flags a weeknight over an hour and moves what it can to a lighter day', () => {
    const entriesByDay = {
      '2026-12-01': [meal('w', '2026-12-01', 'well')],
    };
    const result = overloadedDays({ days, entriesByDay, recipesById: byId, today: '2026-11-30' });
    const tue = result['2026-12-01'];
    expect(tue.capacity).toBe(60);
    expect(tue.handsOn).toBeGreaterThan(60);
    const onions = tue.tips.find((t) => t.id === 'w:onions');
    expect(onions.moveTo).toBe('2026-11-30');
    expect(onions.when).toBe('on Monday');
    expect(Object.keys(result)).toEqual(['2026-12-01']);
  });

  it('leaves a light day, a cooked meal and a past day alone', () => {
    const entriesByDay = {
      '2026-11-30': [meal('w', '2026-11-30', 'well')],
      '2026-12-01': [meal('c', '2026-12-01', 'chili')],
      '2026-12-02': [meal('w2', '2026-12-02', 'well', 'cooked')],
    };
    expect(overloadedDays({ days, entriesByDay, recipesById: byId, today: '2026-12-01' })).toEqual(
      {}
    );
  });

  it('says "the day before" when no earlier day this week has room', () => {
    const entriesByDay = {
      '2026-11-30': [meal('p', '2026-11-30', 'pizza'), meal('w', '2026-11-30', 'well')],
    };
    const mon = overloadedDays({ days, entriesByDay, recipesById: byId, today: '2026-11-30' })[
      '2026-11-30'
    ];
    expect(mon.tips.every((t) => t.moveTo === null)).toBe(true);
    expect(mon.tips.find((t) => t.id === 'p:dough').when).toBe('up to 3 days ahead');
  });

  it('does not fill an earlier day past its own hour', () => {
    const entriesByDay = {
      '2026-12-01': [meal('w', '2026-12-01', 'well')],
      '2026-12-02': [meal('w2', '2026-12-02', 'well')],
    };
    const result = overloadedDays({ days, entriesByDay, recipesById: byId, today: '2026-11-30' });
    const moved = [...result['2026-12-01'].tips, ...result['2026-12-02'].tips].filter(
      (t) => t.moveTo === '2026-11-30'
    );
    expect(moved.reduce((sum, t) => sum + t.saves, 0)).toBeLessThanOrEqual(60);
  });
});
