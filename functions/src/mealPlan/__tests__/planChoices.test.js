/**
 * "Plan my week" choices: kinds of food, restrictions, servings per day,
 * skipped days, Always Have staples, and new recipes from the AI.
 *
 * No network: the Anthropic client is a fake and the database is in memory.
 */

const { generatePlanForUser, ALL_SKIPPED_WARNING } = require('../generateMealPlan');
const { readOptions, meetsRestrictions, matchesKinds, isDinner } = require('../options');
const { makeStockLookup, coverage, buildFallbackPlan } = require('../fallbackPlan');
const { parsePlan, deriveShoppingList } = require('../parsePlan');
const { weekDayKeys } = require('../planContext');

const UID = 'cook-1';
const WEEK = '2026-11-30';
const DAYS = weekDayKeys(WEEK, 7);

const snapshot = (records) => ({
  docs: records.map(({ id, ...data }) => ({ id, data: () => data })),
});

const makeDb = (data = {}) => {
  const collectionRef = (path) => ({
    get: async () => {
      if (path === 'recipes') return snapshot(data.recipes || []);
      if (path.endsWith('/inventory')) return snapshot(data.inventory || []);
      if (path.endsWith('/mealPlanEntries')) return snapshot(data.entries || []);
      return snapshot([]);
    },
  });
  const docRef = (path) => ({
    get: async () => ({ exists: Boolean(data.profile), data: () => data.profile || {} }),
    collection: (name) => collectionRef(`${path}/${name}`),
  });
  return {
    collection: (name) => ({ ...collectionRef(name), doc: (id) => docRef(`${name}/${id}`) }),
  };
};

const ing = (name, quantity = 1, unit = '') => ({
  name,
  normalized: name.toLowerCase(),
  quantity,
  unit,
});

const recipe = (id, name, tags, ingredients, extra = {}) => ({
  id,
  name,
  servings: 4,
  tags,
  ingredients,
  ...extra,
});

const LIBRARY = [
  recipe(
    'pork-chops',
    'Pork Chops',
    ['main', 'pork', 'american', 'gluten-free'],
    [ing('pork chops', 4), ing('salt')]
  ),
  recipe(
    'chicken-pasta',
    'Chicken Alfredo',
    ['main', 'poultry', 'italian', 'pasta'],
    [ing('chicken breast', 2), ing('penne', 16, 'oz'), ing('cream', 1, 'cups')]
  ),
  recipe(
    'veg-curry',
    'Chickpea Curry',
    ['main', 'no meat', 'indian', 'gluten-free', 'dairy-free'],
    [ing('chickpeas', 2, 'cans'), ing('curry powder', 2, 'tbsp')]
  ),
  recipe(
    'beef-tacos',
    'Beef Tacos',
    ['main', 'beef', 'mexican'],
    [ing('ground beef', 1, 'lbs'), ing('tortillas', 8)]
  ),
  recipe(
    'banana-bread',
    'Banana Bread',
    ['bread', 'no meat'],
    [ing('bananas', 3), ing('flour', 2, 'cups')]
  ),
  recipe('lemon-bars', 'Lemon Bars', ['dessert', 'bar cookie'], [ing('lemons', 3)]),
];

const INVENTORY = [
  { id: 'i1', name: 'Pork chops', normalized: 'pork chops', quantity: 4, unit: '' },
  { id: 'i2', name: 'Salt', normalized: 'salt', quantity: 1, unit: '', alwaysHave: true },
  {
    id: 'i3',
    name: 'Curry powder',
    normalized: 'curry powder',
    quantity: 1,
    unit: '',
    alwaysHave: true,
  },
  { id: 'i4', name: 'Chickpeas', normalized: 'chickpeas', quantity: 4, unit: 'cans' },
];

const kitchen = { profile: {}, inventory: INVENTORY, recipes: LIBRARY };

const plan = (choices = {}, extra = {}) =>
  generatePlanForUser({
    uid: UID,
    weekStart: WEEK,
    db: makeDb(extra.data || kitchen),
    choices,
    random: () => 0,
    ...extra,
  });

describe('readOptions', () => {
  it('keeps known ids only and clamps servings', () => {
    const options = readOptions({
      kinds: ['Italian', 'nope'],
      restrictions: ['no-pork', 'made-up'],
      avoid: 'Olives, , mushrooms',
      days: { [DAYS[0]]: { servings: 99 }, [DAYS[1]]: { skip: true }, bad: { servings: 3 } },
      defaultServings: 3,
    });
    expect(options.kinds).toEqual(['italian']);
    expect(options.restrictions).toEqual(['no-pork']);
    expect(options.avoid).toEqual(['olives', 'mushrooms']);
    expect(options.days[DAYS[0]].servings).toBe(20);
    expect(options.days[DAYS[1]]).toEqual({ servings: 3, skip: true, restrictions: [] });
    expect(options.days.bad).toBeUndefined();
  });
});

describe('restrictions use the recipe diet tags', () => {
  it('forbids or requires a tag', () => {
    expect(meetsRestrictions(LIBRARY[0], ['no-pork'])).toBe(false);
    expect(meetsRestrictions(LIBRARY[2], ['vegetarian', 'gluten-free'])).toBe(true);
    expect(meetsRestrictions(LIBRARY[1], ['gluten-free'])).toBe(false);
  });

  it('never plans a recipe that breaks one', async () => {
    const { plan: week } = await plan({ restrictions: ['no-pork', 'no-beef'] });
    const ids = week.entries.map((e) => e.recipeId);
    expect(ids).not.toContain('pork-chops');
    expect(ids).not.toContain('beef-tacos');
  });

  it('leaves out an ingredient the cook wants to avoid', async () => {
    const { plan: week } = await plan({ avoid: ['tortillas'] });
    expect(week.entries.map((e) => e.recipeId)).not.toContain('beef-tacos');
  });
});

describe('kinds of food', () => {
  it('matches any of a kind’s tags', () => {
    expect(matchesKinds(LIBRARY[1], ['italian'])).toBe(true);
    expect(matchesKinds(LIBRARY[1], ['mexican'])).toBe(false);
    expect(matchesKinds(LIBRARY[1], [])).toBe(true);
  });

  it('plans only the kinds asked for', async () => {
    const { plan: week } = await plan({ kinds: ['mexican', 'indian'] });
    expect(new Set(week.entries.map((e) => e.recipeId))).toEqual(
      new Set(['beef-tacos', 'veg-curry'])
    );
  });

  it('loosens the kinds, and says so, when none of the library matches', async () => {
    const { plan: week } = await plan({ kinds: ['seafood'] });
    expect(week.entries.length).toBe(7);
    expect(week.notes).toMatch(/None of your recipes matched Seafood/);
  });
});

describe('dinner only', () => {
  it('keeps breads and desserts out of a dinner plan', async () => {
    expect(isDinner(LIBRARY[4])).toBe(false);
    const { plan: week } = await plan();
    const ids = week.entries.map((e) => e.recipeId);
    expect(ids).not.toContain('banana-bread');
    expect(ids).not.toContain('lemon-bars');
  });
});

describe('servings and skipped days', () => {
  it('skips the days the cook skipped and uses each day’s servings', async () => {
    const { plan: week } = await plan({
      defaultServings: 2,
      days: { [DAYS[0]]: { servings: 6 }, [DAYS[2]]: { skip: true }, [DAYS[5]]: { skip: true } },
    });
    const dates = week.entries.map((e) => e.date);
    expect(dates).not.toContain(DAYS[2]);
    expect(dates).not.toContain(DAYS[5]);
    expect(dates).toHaveLength(5);
    expect(week.entries.find((e) => e.date === DAYS[0]).servings).toBe(6);
    expect(week.entries.find((e) => e.date === DAYS[1]).servings).toBe(2);
  });

  it('scales a recipe’s ingredients to the day’s servings', async () => {
    const { plan: week } = await plan({ kinds: ['american'], defaultServings: 2 });
    const chops = week.entries.find((e) => e.recipeId === 'pork-chops');
    // The recipe serves 4 with 4 chops; two people need 2.
    expect(chops.usesIngredients.find((i) => i.normalized === 'pork chops').quantity).toBe(2);
  });

  it('falls back to the Settings default when no servings are given', async () => {
    const { plan: week } = await plan(
      {},
      { data: { ...kitchen, profile: { preferences: { mealPlan: { defaultServings: 5 } } } } }
    );
    expect(week.entries.every((e) => e.servings === 5)).toBe(true);
  });

  it('says so when every day is skipped', async () => {
    const days = Object.fromEntries(DAYS.map((d) => [d, { skip: true }]));
    const result = await plan({ days });
    expect(result.plan.entries).toEqual([]);
    expect(result.warning).toBe(ALL_SKIPPED_WARNING);
  });
});

describe('the kitchen, staples included', () => {
  it('counts Always Have staples as in stock', () => {
    const lookup = makeStockLookup([{ normalized: 'curry powder', quantity: 0, alwaysHave: true }]);
    expect(lookup(ing('curry powder')).have).toBe(true);
  });

  it('lets a staple stand in for the names it also covers', () => {
    const lookup = makeStockLookup([
      { normalized: 'bouillon', quantity: 1, alwaysHave: true, alsoCovers: ['chicken broth'] },
    ]);
    expect(lookup(ing('chicken broth')).have).toBe(true);
  });

  it('ranks what the kitchen can already make first', async () => {
    const lookup = makeStockLookup(INVENTORY.map((i) => ({ ...i, daysUntilExpiry: null })));
    expect(coverage(LIBRARY[2], lookup)).toBe(1);
    const { plan: week } = await plan();
    expect(['veg-curry', 'pork-chops']).toContain(week.entries[0].recipeId);
  });

  it('keeps staples off the shopping list', () => {
    const list = deriveShoppingList(
      [{ usesIngredients: [ing('curry powder', 2, 'tbsp'), ing('rice', 1, 'cups')] }],
      [{ normalized: 'curry powder', quantity: 1, alwaysHave: true }]
    );
    expect(list.find((l) => l.normalized === 'curry powder').haveInInventory).toBe(true);
    expect(list.find((l) => l.normalized === 'rice').haveInInventory).toBe(false);
  });

  it('does not repeat a recipe until the library runs out', () => {
    const context = {
      openDays: DAYS.slice(0, 4),
      recipes: LIBRARY,
      inventory: [],
      expiring: [],
      preferences: { defaultServings: 2 },
      options: {},
    };
    const ids = buildFallbackPlan(context, { random: () => 0 }).entries.map((e) => e.recipeId);
    expect(new Set(ids).size).toBe(4);
  });
});

describe('no AI unless asked', () => {
  it('plans from the library without touching the AI client', async () => {
    const client = { beta: { messages: { stream: jest.fn() } } };
    const result = await plan({}, { client });
    expect(client.beta.messages.stream).not.toHaveBeenCalled();
    expect(result.warning).toBeNull();
    expect(result.plan.degraded).toBe(false);
    expect(result.plan.entries).toHaveLength(7);
  });
});

describe('new recipes from the AI', () => {
  const newRecipe = {
    description: 'Crispy fish tacos.',
    ingredients: [ing('cod', 1, 'lbs'), ing('tortillas', 8)],
    instructions: ['Season the fish.', 'Fry it.', 'Fill the tortillas.'],
    prepTime: 15,
    cookTime: 10,
    tags: ['Mexican', 'main'],
  };
  const blankRecipe = {
    description: '',
    ingredients: [],
    instructions: [],
    prepTime: 0,
    cookTime: 0,
    tags: [],
  };
  const entry = (date, overrides) => ({
    date,
    mealType: 'dinner',
    recipeId: '',
    recipeName: 'Fish Tacos',
    servings: 9,
    usesIngredients: [],
    batchGroup: '',
    notes: '',
    isNewRecipe: true,
    newRecipe,
    ...overrides,
  });

  const fake = (payload) => {
    const stream = jest.fn(() => ({
      finalMessage: async () => ({
        model: 'claude-opus-5-5',
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: JSON.stringify(payload) }],
      }),
    }));
    return { beta: { messages: { stream } } };
  };

  it('keeps a written-out new recipe on its meal, with the cook’s servings', async () => {
    const client = fake({
      entries: [
        entry(DAYS[0]),
        entry(DAYS[1], {
          recipeId: 'veg-curry',
          recipeName: 'Chickpea Curry',
          isNewRecipe: false,
          newRecipe: blankRecipe,
        }),
      ],
      batchCooking: [],
      notes: '',
    });
    const result = await plan({ days: { [DAYS[0]]: { servings: 3 } } }, { client, useAI: true });

    const fish = result.plan.entries.find((e) => e.date === DAYS[0]);
    expect(fish.recipeId).toBeNull();
    expect(fish.servings).toBe(3);
    expect(fish.newRecipe).toMatchObject({ name: 'Fish Tacos', tags: ['mexican', 'main'] });
    expect(fish.usesIngredients.map((i) => i.normalized)).toEqual(['cod', 'tortillas']);
    expect(result.plan.entries.find((e) => e.date === DAYS[1]).newRecipe).toBeUndefined();
  });

  it('fills the days the AI left out from the library', async () => {
    const client = fake({ entries: [entry(DAYS[0])], batchCooking: [], notes: '' });
    const result = await plan({}, { client, useAI: true });
    expect(result.plan.entries.map((e) => e.date)).toEqual(DAYS);
    expect(result.plan.model).toBe('claude-opus-5-5');
  });

  it('drops a library pick that breaks a restriction, then refills the day', async () => {
    const client = fake({
      entries: [
        entry(DAYS[0], {
          recipeId: 'pork-chops',
          recipeName: 'Pork Chops',
          isNewRecipe: false,
          newRecipe: blankRecipe,
        }),
      ],
      batchCooking: [],
      notes: '',
    });
    const result = await plan({ restrictions: ['no-pork'] }, { client, useAI: true });
    expect(result.plan.entries.map((e) => e.recipeId)).not.toContain('pork-chops');
    expect(result.plan.entries).toHaveLength(7);
  });

  it('only shows the AI recipes that fit the restrictions', async () => {
    const client = fake({ entries: [entry(DAYS[0])], batchCooking: [], notes: '' });
    await plan({ restrictions: ['vegetarian'] }, { client, useAI: true });
    const prompt = client.beta.messages.stream.mock.calls[0][0].messages[0].content;
    expect(prompt).toMatch(/veg-curry \| Chickpea Curry/);
    expect(prompt).not.toMatch(/pork-chops/);
    expect(prompt).not.toMatch(/Banana Bread/);
  });

  it('refuses a new recipe with no steps', () => {
    const parsed = parsePlan(
      { entries: [entry(DAYS[0], { newRecipe: { ...newRecipe, instructions: [] } })] },
      { openDays: [DAYS[0]], recipes: [], inventory: [], preferences: { defaultServings: 2 } }
    );
    expect(parsed.entries[0].newRecipe).toBeUndefined();
  });
});

describe('restrictions for one day', () => {
  const tuesday = DAYS[1];
  const fake = (payload) => {
    const stream = jest.fn(() => ({
      finalMessage: async () => ({
        model: 'claude-opus-5-5',
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: JSON.stringify(payload) }],
      }),
    }));
    return { beta: { messages: { stream } } };
  };

  it('reads a day’s own restrictions, dropping unknown ids', () => {
    const options = readOptions({ days: { [tuesday]: { restrictions: ['no-beef', 'nope'] } } });
    expect(options.days[tuesday].restrictions).toEqual(['no-beef']);
  });

  it('keeps that day’s dinner within them and leaves the other days alone', async () => {
    // Only beef tacos match Mexican, so every other day may still have them.
    const result = await plan({
      kinds: ['mexican', 'american'],
      days: { [tuesday]: { restrictions: ['no-beef'] } },
    });
    const byDay = Object.fromEntries(result.plan.entries.map((e) => [e.date, e.recipeId]));
    expect(byDay[tuesday]).not.toBe('beef-tacos');
    expect(Object.values(byDay)).toContain('beef-tacos');
  });

  it('says so when nothing in the library fits that day', async () => {
    const result = await plan({
      kinds: ['mexican'],
      days: { [tuesday]: { restrictions: ['no-beef'] } },
    });
    const day = result.plan.entries.find((e) => e.date === tuesday);
    expect(day.recipeId).toBeNull();
    expect(day.notes).toMatch(/No beef/);
  });

  it('tells the AI about the day and refuses a library pick that breaks it', async () => {
    const client = fake({
      entries: [
        {
          date: tuesday,
          mealType: 'dinner',
          recipeId: 'beef-tacos',
          recipeName: 'Beef Tacos',
          servings: 2,
          usesIngredients: [],
          batchGroup: '',
          notes: '',
          isNewRecipe: false,
          newRecipe: {
            description: '',
            ingredients: [],
            instructions: [],
            prepTime: 0,
            cookTime: 0,
            tags: [],
          },
        },
        {
          date: DAYS[0],
          mealType: 'dinner',
          recipeId: 'veg-curry',
          recipeName: 'Chickpea Curry',
          servings: 2,
          usesIngredients: [],
          batchGroup: '',
          notes: '',
          isNewRecipe: false,
          newRecipe: {
            description: '',
            ingredients: [],
            instructions: [],
            prepTime: 0,
            cookTime: 0,
            tags: [],
          },
        },
      ],
      batchCooking: [],
      notes: '',
    });
    const result = await plan(
      { days: { [tuesday]: { restrictions: ['gluten-free'] } } },
      { client, useAI: true }
    );
    const prompt = client.beta.messages.stream.mock.calls[0][0].messages[0].content;
    expect(prompt).toContain(`${tuesday} (2 servings; this day also: Gluten-free)`);
    // The tag the day relies on is shown on the shortlist.
    expect(prompt).toMatch(/pork-chops \| Pork Chops .*gluten-free/);
    expect(result.warning).toBeNull();
    const day = result.plan.entries.find((e) => e.date === tuesday);
    expect(['pork-chops', 'veg-curry']).toContain(day.recipeId);
  });
});

describe('only whole meals are dinners', () => {
  it('never serves a sauce, even one tagged pasta', () => {
    expect(isDinner({ name: 'Alfredo', tags: ['pasta', 'sauce', 'no meat'] })).toBe(false);
    expect(isDinner({ name: 'Yogurt Alfredo Sauce', tags: ['pasta'] })).toBe(false);
    expect(isDinner({ name: 'Ranch Dressing', tags: [] })).toBe(false);
    expect(isDinner({ name: 'Taco Seasoning', tags: [] })).toBe(false);
  });

  it('keeps meals, including ones with a sauce in their name', () => {
    expect(isDinner({ name: "Easy Shepherd's Pie", tags: ['main', 'casserole', 'pantry'] })).toBe(
      true
    );
    expect(isDinner({ name: 'Chicken & Mushroom Alfredo', tags: ['main', 'poultry'] })).toBe(true);
    expect(isDinner({ name: 'Pork Chops with Mustard Sauce', tags: [] })).toBe(true);
    expect(isDinner({ name: 'Meatballs in Marinara Sauce', tags: ['pasta'] })).toBe(true);
  });

  it('never plans a sauce from the library', async () => {
    const data = {
      ...kitchen,
      recipes: [
        ...LIBRARY,
        recipe('alfredo', 'Alfredo', ['pasta', 'sauce'], [ing('cream', 1, 'cups')]),
      ],
    };
    const result = await plan({}, { data });
    expect(result.plan.entries.map((e) => e.recipeId)).not.toContain('alfredo');
  });
});
