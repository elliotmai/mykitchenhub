// Ingredients the cook can make count toward the meal planner's picks.

const { scoreRecipe } = require('../fallbackPlan');
const { buildPrompt } = require('../buildPrompt');

const recipe = (name, ...ingredients) => ({
  id: name,
  name,
  servings: 2,
  difficulty: 'easy',
  tags: [],
  ingredients: ingredients.map((n) => ({ name: n, normalized: n, quantity: 1, unit: 'cup' })),
});
const item = (name, extra = {}) => ({
  name,
  normalized: name.toLowerCase(),
  quantity: 1,
  unit: '',
  daysUntilExpiry: 30,
  ...extra,
});

describe('meal planner and homemade ingredients', () => {
  const pancakes = recipe('Buttermilk pancakes', 'buttermilk', 'flour');
  const inventory = [item('whole milk'), item('lemons'), item('flour')];

  it('scores a makeable ingredient like one in stock', () => {
    expect(scoreRecipe(pancakes, [], inventory)).toBe(1);
    expect(scoreRecipe(pancakes, [], [item('flour')])).toBe(0.5);
  });

  it('gives a makeable ingredient the urgency of what it is made from', () => {
    const expiring = [{ ...item('whole milk'), daysUntilExpiry: 1 }];
    expect(scoreRecipe(pancakes, expiring, inventory)).toBe(7.5);
  });

  it('counts staples and the names they also cover', () => {
    const soup = recipe('Soup', 'chicken broth');
    const staples = [
      item('chicken bouillon', { alwaysHave: true, quantity: 0, alsoCovers: ['chicken broth'] }),
    ];
    expect(scoreRecipe(soup, [], staples)).toBe(0.5);
  });

  it('tells the model what it can make, and that it is on hand', () => {
    const { system, user } = buildPrompt({
      weekStart: '2026-11-30',
      openDays: ['2026-11-30'],
      takenDays: [],
      preferences: {
        defaultServings: 2,
        dietaryRestrictions: [],
        allergies: [],
        dislikedIngredients: [],
      },
      helloFresh: { active: false, deliveryDayKeys: [] },
      expiring: [],
      inventory: [
        ...inventory,
        item('salt', { alwaysHave: true, quantity: 0, alsoCovers: ['kosher salt'] }),
      ],
      recipes: [pancakes],
    });
    expect(system).toMatch(/CAN BE MADE FROM THE KITCHEN counts as on hand/);
    expect(user).toMatch(/- buttermilk: whole milk \+ lemon \(Stir/);
    expect(user).toMatch(/- salt: always stocked \(also counts as kosher salt\)/);
  });

  it('says so when nothing needs making', () => {
    const { user } = buildPrompt({
      weekStart: '2026-11-30',
      openDays: [],
      takenDays: [],
      preferences: { defaultServings: 2 },
      helloFresh: { active: false, deliveryDayKeys: [] },
      expiring: [],
      inventory: [],
      recipes: [pancakes],
    });
    expect(user).toMatch(/CAN BE MADE FROM THE KITCHEN \(ingredient: made from\)\nNothing extra\./);
  });
});
