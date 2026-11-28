// The library planner thinks about *when* in the week, as a chef plans it:
// what goes off is cooked before it does, fish and ground meat early, and a
// second meal finishes the bunch of cilantro the first one opened.

const { buildFallbackPlan, dayFit, daysBetween, makeStockLookup } = require('../fallbackPlan');

const ing = (name, quantity = 1, unit = '') => ({ name, normalized: name, quantity, unit });
const recipe = (id, name, ingredients, tags = []) => ({
  id,
  name,
  servings: 2,
  ingredients,
  tags: ['dinner', ...tags],
  instructions: ['Cook it.'],
});
const DAYS = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
const base = (overrides = {}) => ({
  today: '2026-11-30',
  openDays: DAYS,
  recipes: [],
  inventory: [],
  expiring: [],
  preferences: { defaultServings: 2 },
  options: {},
  ...overrides,
});
const noNoise = { random: () => 0 };

it('counts whole days between local day keys', () => {
  expect(daysBetween('2026-11-30', '2026-12-03')).toBe(3);
  expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2); // across a clock change
});

describe('dayFit', () => {
  const lookup = makeStockLookup([
    { name: 'spinach', normalized: 'spinach', quantity: 1, daysUntilExpiry: 1 },
  ]);
  const frittata = recipe('f', 'Spinach Frittata', [ing('spinach'), ing('egg', 4)]);

  it('only rescues what will still be there on the day', () => {
    expect(dayFit(frittata, lookup, 0).delta).toBeGreaterThan(0);
    expect(dayFit(frittata, lookup, 3).delta).toBeLessThan(0);
  });

  it('marks down fish bought on the shop and cooked late in the week', () => {
    const fish = recipe('s', 'Salmon', [ing('salmon fillet', 2)]);
    expect(dayFit(fish, lookup, 1).delta).toBe(0.5);
    expect(dayFit(fish, lookup, 2).delta).toBe(0);
    expect(dayFit(fish, lookup, 4).delta).toBe(-1.5);
  });

  it('rewards finishing a bunch another meal already buys', () => {
    const tacos = recipe('t', 'Fish Tacos', [ing('cilantro', 0.25, 'cup')]);
    expect(dayFit(tacos, lookup, 2, new Set(['cilantro']))).toEqual({
      delta: 1.5,
      shares: ['cilantro'],
    });
  });
});

describe('a week from the library', () => {
  it('cooks the fish early and the sturdy dinner late', () => {
    const plan = buildFallbackPlan(
      base({
        openDays: [DAYS[0], DAYS[4]],
        recipes: [
          recipe('stew', 'Carrot Stew', [ing('carrot', 3), ing('potato', 2)], ['no meat']),
          recipe('fish', 'Pan-Fried Cod', [ing('cod fillet', 2), ing('lemon')], ['fish']),
        ],
      }),
      noNoise
    );
    expect(plan.entries.map((e) => e.recipeId)).toEqual(['fish', 'stew']);
  });

  it('cooks what goes off before it does', () => {
    const plan = buildFallbackPlan(
      base({
        openDays: [DAYS[0], DAYS[1], DAYS[2]],
        inventory: [
          { name: 'mushrooms', normalized: 'mushrooms', quantity: 1, daysUntilExpiry: 1 },
          { name: 'rice', normalized: 'rice', quantity: 2, daysUntilExpiry: null },
        ],
        expiring: [{ name: 'mushrooms', normalized: 'mushrooms', daysUntilExpiry: 1 }],
        recipes: [
          recipe('rice', 'Fried Rice', [ing('rice', 1, 'cup'), ing('egg', 2)]),
          recipe('mush', 'Mushroom Toast', [ing('mushrooms', 1), ing('bread', 2)]),
          recipe('pasta', 'Pasta Pomodoro', [ing('pasta'), ing('tomato', 4)]),
        ],
      }),
      noNoise
    );
    expect(plan.entries.findIndex((e) => e.recipeId === 'mush')).toBeLessThanOrEqual(1);
  });

  it('pairs meals that share a bunch of herbs, and says so', () => {
    const plan = buildFallbackPlan(
      base({
        openDays: [DAYS[0], DAYS[1]],
        recipes: [
          recipe('tacos', 'Chicken Tacos', [ing('tortillas', 8), ing('cilantro', 0.25, 'cup')]),
          recipe('bowl', 'Rice Bowl', [ing('rice', 1, 'cup'), ing('cilantro', 2, 'tbsp')]),
          recipe('soup', 'Tomato Soup', [ing('tomato', 6), ing('onion')]),
        ],
      }),
      noNoise
    );
    const ids = plan.entries.map((e) => e.recipeId);
    expect(ids).toContain('tacos');
    expect(ids).toContain('bowl');
    expect(plan.entries[1].notes).toMatch(/Shares the cilantro with another meal this week/);
  });
});
