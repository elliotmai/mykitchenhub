// "Is this how much you still have?": who gets asked, and when.

import {
  WEEKLY_LIMIT,
  daysSinceCounted,
  isCountable,
  itemsUsedBy,
  lastCounted,
  planAmountCheck,
  timesBought,
  weeklyAmountCheck,
} from '../amountCheck';
import { FARM_SOURCE } from '../farmEggs';

// A Saturday and a Wednesday, at noon local time.
const SATURDAY = new Date(2026, 10, 28, 12);
const WEDNESDAY = new Date(2026, 10, 25, 12);
const daysBefore = (date, n) => new Date(date.getTime() - n * 24 * 60 * 60 * 1000);

let seq = 0;
const item = (overrides = {}) => ({
  id: `item-${++seq}`,
  name: 'Milk',
  normalized: (overrides.name || 'Milk').toLowerCase(),
  quantity: 1,
  unit: 'gallons',
  addedAt: daysBefore(SATURDAY, 30),
  totalTimesPurchased: 3,
  ...overrides,
});

const meal = (ingredients, overrides = {}) => ({
  id: `entry-${++seq}`,
  status: 'planned',
  usesIngredients: ingredients.map((name) => ({ name, quantity: 1, unit: '' })),
  ...overrides,
});

describe('lastCounted', () => {
  it('is the count, else when it was added, else nothing', () => {
    const counted = daysBefore(SATURDAY, 2);
    expect(lastCounted(item({ countedAt: counted }))).toEqual(counted);
    expect(lastCounted(item({ countedAt: null }))).toEqual(daysBefore(SATURDAY, 30));
    expect(lastCounted({})).toBeNull();
    expect(daysSinceCounted({}, SATURDAY)).toBe(Infinity);
    expect(daysSinceCounted(item({ countedAt: daysBefore(SATURDAY, 3) }), SATURDAY)).toBe(3);
  });

  it('reads Firestore-style timestamps', () => {
    const at = daysBefore(SATURDAY, 4);
    expect(lastCounted({ countedAt: { seconds: at.getTime() / 1000 } })).toEqual(at);
  });
});

describe('isCountable and timesBought', () => {
  it('skips staples, empty items and eggs the farm keeps up', () => {
    expect(isCountable(item(), SATURDAY)).toBe(true);
    expect(isCountable(item({ alwaysHave: true }), SATURDAY)).toBe(false);
    expect(isCountable(item({ quantity: 0 }), SATURDAY)).toBe(false);
    expect(isCountable(null)).toBe(false);
    const farmEggs = item({
      name: 'Eggs',
      farm: {
        source: FARM_SOURCE,
        name: 'Galaxy Farm',
        entries: { 'l:a': { d: '2026-11-28', n: 6 } },
      },
    });
    expect(isCountable(farmEggs, SATURDAY)).toBe(false);
  });

  it('counts purchases from the total or the history, whichever is more', () => {
    expect(timesBought({ totalTimesPurchased: 4 })).toBe(4);
    expect(timesBought({ purchaseHistory: [{}, {}] })).toBe(2);
    expect(timesBought({})).toBe(0);
  });
});

describe('itemsUsedBy', () => {
  it('matches by name, or by core name', () => {
    const wholeMilk = item({ name: 'Whole milk' });
    const butter = item({ name: 'Butter' });
    const used = itemsUsedBy(
      [meal(['milk']), { usesIngredients: [{ name: '' }] }],
      [wholeMilk, butter, { id: 'nameless' }]
    );
    expect([...used]).toEqual([wholeMilk.id]);
  });
});

describe('weeklyAmountCheck', () => {
  it('on a weekend, asks about what is bought often after 5 days unchecked', () => {
    const milk = item({ name: 'Milk', countedAt: daysBefore(SATURDAY, 6) });
    const fresh = item({ name: 'Cheese', countedAt: daysBefore(SATURDAY, 2) });
    const once = item({ name: 'Paprika', totalTimesPurchased: 1 });
    const staple = item({ name: 'Salt', alwaysHave: true });
    expect(weeklyAmountCheck([milk, fresh, once, staple], { now: SATURDAY })).toEqual([milk]);
  });

  it('counts something cooked with this week as heavy use', () => {
    const rice = item({ name: 'Rice', totalTimesPurchased: 1 });
    expect(weeklyAmountCheck([rice], { now: SATURDAY })).toEqual([]);
    expect(
      weeklyAmountCheck([rice], { now: SATURDAY, entries: [meal(['rice'], { status: 'cooked' })] })
    ).toEqual([rice]);
  });

  it('on a weekday, waits 10 days, so a missed weekend still gets caught', () => {
    const recent = item({ name: 'Milk', countedAt: daysBefore(WEDNESDAY, 7) });
    const stale = item({ name: 'Eggs', countedAt: daysBefore(WEDNESDAY, 11) });
    expect(weeklyAmountCheck([recent, stale], { now: WEDNESDAY })).toEqual([stale]);
  });

  it('puts the most bought first, and asks about no more than the limit', () => {
    const many = Array.from({ length: WEEKLY_LIMIT + 3 }, (_, i) =>
      item({ name: `Item ${String(i).padStart(2, '0')}`, totalTimesPurchased: 2 })
    );
    const most = item({ name: 'Zucchini', totalTimesPurchased: 9 });
    const asked = weeklyAmountCheck([...many, most], { now: SATURDAY });
    expect(asked).toHaveLength(WEEKLY_LIMIT);
    expect(asked[0]).toBe(most);
    expect(asked[1].name).toBe('Item 00');
  });

  it('works with no arguments', () => {
    expect(weeklyAmountCheck()).toEqual([]);
  });
});

describe('planAmountCheck', () => {
  it('asks about what the meals still to cook use, after 2 days unchecked', () => {
    const milk = item({ name: 'Milk', countedAt: daysBefore(SATURDAY, 3) });
    const butter = item({ name: 'Butter', countedAt: daysBefore(SATURDAY, 1) });
    const rice = item({ name: 'Rice' });
    const unused = item({ name: 'Ketchup' });
    const entries = [
      meal(['milk', 'butter']),
      meal(['rice'], { status: 'cooked' }),
      meal(['ketchup'], { status: 'skipped' }),
    ];
    expect(planAmountCheck([unused, rice, butter, milk], entries, { now: SATURDAY })).toEqual([
      milk,
    ]);
  });

  it('sorts by name and works with no arguments', () => {
    const b = item({ name: 'Butter' });
    const a = item({ name: 'Apples' });
    expect(planAmountCheck([b, a], [meal(['butter', 'apples'])], { now: SATURDAY })).toEqual([
      a,
      b,
    ]);
    expect(planAmountCheck()).toEqual([]);
  });
});
