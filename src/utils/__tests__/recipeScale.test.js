import {
  baseServings,
  effectiveFactor,
  factorLabel,
  formatEggs,
  formatVolume,
  formatWeight,
  ingredientKind,
  knownServings,
  parseIngredient,
  parseNumber,
  recipeKind,
  roundCount,
  scaleForShopping,
  scaleIngredient,
  scaleRecipe,
  scalingNotes,
  servingsFactor,
} from '../recipeScale';

const line = (text, factor, context = {}) => scaleIngredient({ text }, factor, context).line;

describe('parseNumber', () => {
  it.each([
    ['2', 2],
    ['1.5', 1.5],
    ['½', 0.5],
    ['1½', 1.5],
    ['1 ½', 1.5],
    ['1 1/2', 1.5],
    ['3/4', 0.75],
    ['3⁄4', 0.75],
  ])('%s → %s', (raw, value) => expect(parseNumber(raw)).toBeCloseTo(value));

  it('refuses what is not a number', () => {
    expect(parseNumber('a few')).toBeNull();
    expect(parseNumber('1/0')).toBeNull();
    expect(parseNumber('')).toBeNull();
  });
});

describe('parseIngredient', () => {
  it('reads the line as written when there is one', () => {
    expect(parseIngredient({ text: '1 ½ cups all-purpose flour', quantity: 1.5 })).toMatchObject({
      quantity: 1.5,
      unit: 'cup',
      rest: 'all-purpose flour',
      scalable: true,
    });
  });

  it('keeps a range', () => {
    expect(parseIngredient({ text: '2-3 cloves garlic' })).toMatchObject({
      quantity: 2,
      quantityMax: 3,
      unit: 'clove',
      rest: 'garlic',
    });
  });

  it('keeps a can size apart from the count', () => {
    expect(parseIngredient({ text: '1 (14.5 oz) can diced tomatoes' })).toMatchObject({
      quantity: 1,
      size: '(14.5 oz)',
      unit: 'can',
      rest: 'diced tomatoes',
    });
  });

  it('says a line with no amount cannot be scaled, even with the importer’s quantity 1', () => {
    expect(parseIngredient({ text: 'Salt to taste', quantity: 1 })).toMatchObject({
      scalable: false,
    });
  });

  it('reads hand-entered fields', () => {
    expect(parseIngredient({ name: 'butter', quantity: 0.5, unit: 'cups' })).toMatchObject({
      quantity: 0.5,
      unit: 'cup',
      name: 'butter',
      scalable: true,
    });
  });

  it('does not take a word for a unit', () => {
    expect(parseIngredient({ text: '2 large eggs' })).toMatchObject({
      unit: '',
      rest: 'large eggs',
    });
    expect(parseIngredient({ text: '1 c flour' })).toMatchObject({ unit: 'cup', rest: 'flour' });
  });
});

describe('formatVolume: the US volume ladder', () => {
  it.each([
    [24, '½ cup'],
    [18, '6 tbsp'], // 0.38 cup, never "0.38 cup"
    [4.5, '1½ tbsp'], // 1½ tsp × 3
    [48, '1 cup'], // ⅔ cup × 1.5
    [0.375, '¼ tsp + ⅛ tsp'], // ¾ tsp × ½: "¼ tsp" alone is a third short
    [16, '⅓ cup'], // 5 tbsp + 1 tsp
    [32, '⅔ cup'], // ⅓ cup × 2
    [36, '¾ cup'],
    [28.8, '½ cup + 1½ tbsp'], // 0.6 cup
    [4, '1 tbsp + 1 tsp'], // never ⅓ tbsp
    [1.5, '1½ tsp'],
    [0.05, 'pinch'],
    [7 * 48, '7 cups'],
  ])('%s tsp → %s', (tsp, text) => expect(formatVolume(tsp).text).toBe(text));

  it('uses quarts for a lot of liquid, and only for liquid', () => {
    expect(formatVolume(10 * 48, { liquid: true }).text).toBe('2½ quarts');
    expect(formatVolume(10 * 48).text).toBe('10 cups');
  });

  it('never shows a decimal, from a pinch to a gallon', () => {
    for (let tsp = 0.1; tsp < 800; tsp *= 1.07) {
      expect(formatVolume(tsp).text).not.toMatch(/\d\.\d/);
      expect(formatVolume(tsp, { baking: true }).text).not.toMatch(/\d\.\d/);
    }
  });

  it('lands within 10% (about 5–7% for baking), adding a second measure when it must', () => {
    for (let tsp = 1; tsp < 200; tsp *= 1.11) {
      expect(formatVolume(tsp).error).toBeLessThanOrEqual(0.1);
      expect(formatVolume(tsp, { baking: true }).error).toBeLessThanOrEqual(0.07);
    }
  });

  it('below a teaspoon, is never much more than a sixteenth of a teaspoon out', () => {
    for (let tsp = 0.1; tsp < 1; tsp *= 1.07) {
      const { error } = formatVolume(tsp);
      expect(error * tsp).toBeLessThanOrEqual(0.07);
    }
  });

  it('does not spell one spoon as two', () => {
    expect(formatVolume(0.946, { baking: true }).text).toBe('1 tsp');
  });
});

describe('formatWeight', () => {
  it('rounds grams like a kitchen scale', () => {
    expect(formatWeight(7.3)).toBe('7.5 g');
    expect(formatWeight(43)).toBe('45 g');
    expect(formatWeight(43, { baking: true })).toBe('43 g');
    expect(formatWeight(312)).toBe('310 g');
    expect(formatWeight(1234)).toBe('1225 g');
    expect(formatWeight(2500)).toBe('2.5 kg');
  });

  it('keeps imperial in pounds and ounces', () => {
    const oz = 28.349523125;
    expect(formatWeight(2.1 * oz, { imperial: true })).toBe('2 oz');
    expect(formatWeight(12 * oz, { imperial: true })).toBe('12 oz');
    expect(formatWeight(20 * oz, { imperial: true })).toBe('1¼ lb');
    expect(formatWeight(21 * oz, { imperial: true })).toBe('1 lb 5 oz');
    expect(formatWeight(32 * oz, { imperial: true })).toBe('2 lb');
  });
});

describe('eggs', () => {
  it('in baking, rounds the near ones and makes the rest an extra yolk or a spoonful', () => {
    expect(formatEggs(2.1, { baking: true }).amount).toBe('2 eggs');
    expect(formatEggs(2.85, { baking: true }).amount).toBe('3 eggs');
    expect(formatEggs(1.5, { baking: true }).amount).toBe('1 egg + 1 yolk');
    expect(formatEggs(2.33, { baking: true })).toMatchObject({
      amount: '2 eggs + 1 tbsp beaten egg',
      note: '117 g in all',
    });
  });

  it('elsewhere, rounds to a whole egg and never to none', () => {
    expect(formatEggs(1.5).amount).toBe('2 eggs');
    expect(formatEggs(0.4).amount).toBe('1 egg');
  });

  it('keeps the size and the prep words on the line', () => {
    expect(line('3 large eggs, beaten', 1.5, { baking: true })).toBe(
      '4 large eggs + 1 yolk beaten'
    );
    expect(line('2 large eggs', 0.5)).toBe('1 large egg');
  });

  it('never scales egg wash', () => {
    const scaled = scaleIngredient({ text: '1 egg, beaten, for egg wash' }, 3, {});
    expect(scaled.line).toBe('1 egg, beaten, for egg wash');
    expect(scaled.fixed).toBe(true);
  });
});

describe('count items', () => {
  it('rounds onions to the half and agrees the noun', () => {
    expect(line('1 medium onion, diced', 1.5)).toBe('1½ medium onions, diced');
    expect(line('2 onions', 0.5)).toBe('1 onion');
    expect(line('1 onion', 0.33)).toBe('½ onion'); // never a third of an onion
  });

  it('rounds garlic and meat pieces up', () => {
    expect(line('3 cloves garlic, minced', 1.5)).toBe('5 cloves garlic, minced');
    expect(line('3 chicken thighs', 1.5)).toBe('5 chicken thighs');
  });

  it('barely moves bay leaves and cinnamon sticks', () => {
    expect(line('1 bay leaf', 1.5)).toBe('1 bay leaf');
    expect(line('1 bay leaf', 2)).toBe('2 bay leaves');
    expect(line('1 bay leaf', 3)).toBe('2 bay leaves');
    expect(line('2 bay leaves', 0.5)).toBe('1 bay leaf');
  });

  it('uses a whole can past three quarters, and a half can in between', () => {
    expect(roundCount('can', 0.8)).toBe(1);
    expect(roundCount('can', 0.6)).toBe(0.5);
    expect(roundCount('can', 1.2)).toBe(1);
    expect(line('1 (14.5 oz) can diced tomatoes', 2)).toBe('2 (14.5 oz) cans diced tomatoes');
  });

  it('scales a range at both ends', () => {
    expect(line('2-3 cloves garlic', 2)).toBe('4–6 cloves garlic');
  });

  it('never shows a decimal count', () => {
    [0.5, 0.75, 1.25, 1.5, 2.5, 3].forEach((f) => {
      ['1 onion', '3 carrots', '2 potatoes', '5 cloves garlic', '1 lemon'].forEach((t) =>
        expect(line(t, f)).not.toMatch(/\d\.\d/)
      );
    });
  });
});

describe('salt, spice and heat', () => {
  it('scale back in a big pot, and say so', () => {
    const salt = scaleIngredient({ text: '1 tsp kosher salt' }, 3, {});
    expect(salt.line).toBe('2½ tsp kosher salt');
    expect(salt.adjusted).toBe(true);
    expect(effectiveFactor('heat', 3)).toBeCloseTo(2.25);
    expect(effectiveFactor('spice', 3)).toBeCloseTo(2.4);
    expect(effectiveFactor('garlic', 3)).toBe(3);
    expect(effectiveFactor('garlic', 4)).toBeLessThan(4);
  });

  it('stay linear up to 2× and when scaling down', () => {
    expect(effectiveFactor('salt', 2)).toBe(2);
    expect(effectiveFactor('heat', 0.5)).toBe(0.5);
    expect(line('1 tsp kosher salt', 0.5)).toBe('½ tsp kosher salt');
  });

  it('ease in rather than jump at 2×', () => {
    expect(effectiveFactor('salt', 2.1)).toBeGreaterThan(effectiveFactor('salt', 2) - 0.01);
  });

  it('stay linear in baking, where salt is part of the ratio', () => {
    expect(effectiveFactor('salt', 3, { baking: true })).toBe(3);
    expect(effectiveFactor('heat', 3, { baking: true })).toBeCloseTo(2.25);
  });

  it('tell a dried herb from a fresh bunch', () => {
    expect(ingredientKind(parseIngredient({ text: '1 tsp dried thyme' }))).toBe('spice');
    expect(ingredientKind(parseIngredient({ text: '2 cups fresh basil leaves' }))).toBe('measure');
  });
});

describe('things that stay as written', () => {
  it('keeps frying oil and greasing', () => {
    expect(line('Vegetable oil, for frying', 4)).toBe('Vegetable oil, for frying');
    expect(line('2 cups vegetable oil, for frying', 2)).toBe('2 cups vegetable oil, for frying');
  });

  it('keeps a line with no amount', () => {
    expect(line('Salt to taste', 2)).toBe('Salt to taste');
  });

  it('shows the recipe exactly as saved at 1×', () => {
    expect(line('1 ½ cups flour', 1)).toBe('1 ½ cups flour');
    expect(scaleIngredient({ name: 'sugar', quantity: 0.33, unit: 'cup' }, 1).line).toBe(
      '⅓ cup sugar'
    );
  });
});

describe('weights and baking grams', () => {
  it('scales weights in their own system', () => {
    expect(line('1 lb ground beef', 1.5)).toBe('1½ lb ground beef');
    expect(line('250g pasta', 1.5)).toBe('375 g pasta');
  });

  it('shows grams for flour and sugar at an awkward factor', () => {
    const sugar = scaleIngredient({ text: '1 cup sugar' }, 1.33, { baking: true });
    expect(sugar.line).toBe('1⅓ cups sugar');
    expect(sugar.grams).toBe('265 g');
    expect(scaleIngredient({ text: '1 cup sugar' }, 2, { baking: true }).grams).toBeUndefined();
  });
});

describe('recipeKind', () => {
  it('knows baking, bread, custard and preserves', () => {
    expect(recipeKind({ name: 'Chocolate Cake' }).baking).toBe(true);
    expect(
      recipeKind({ name: 'Sandwich loaf', ingredients: [{ name: 'flour' }, { name: 'yeast' }] })
    ).toMatchObject({ baking: true, yeast: true });
    expect(recipeKind({ name: 'Vanilla panna cotta' }).custard).toBe(true);
    expect(recipeKind({ name: 'Strawberry jam' })).toMatchObject({ preserve: true, baking: false });
  });

  it('does not call a stew or a pot pie a bake', () => {
    expect(recipeKind({ name: 'Beef stew', ingredients: [{ name: 'flour' }] }).baking).toBe(false);
    expect(recipeKind({ name: 'Chicken pot pie' }).baking).toBe(false);
  });
});

describe('scalingNotes', () => {
  const cake = { name: 'Yellow cake', ingredients: [{ name: 'flour' }, { name: 'baking powder' }] };

  it('says nothing at 1×', () => {
    expect(scalingNotes(cake, 1)).toEqual([]);
  });

  it('warns about baking outside ½× to 2×, and always mentions the pan', () => {
    expect(scalingNotes(cake, 1.5).map((n) => n.level)).toEqual(['info']);
    expect(scalingNotes(cake, 2.5)[0].level).toBe('warn');
    expect(scalingNotes(cake, 4)[0].level).toBe('stop');
    expect(scalingNotes(cake, 0.25)[0].level).toBe('stop');
  });

  it('stops jam from being scaled at all', () => {
    expect(scalingNotes({ name: 'Peach jam' }, 2)[0]).toMatchObject({ level: 'stop' });
  });

  it('warns past 4× for a stew and mentions pan size from 2×', () => {
    const stew = { name: 'Chili' };
    expect(scalingNotes(stew, 2).map((n) => n.level)).toEqual(['info']);
    expect(scalingNotes(stew, 5).map((n) => n.level)).toEqual(['warn', 'info']);
    expect(scalingNotes(stew, 10)[0].level).toBe('stop');
    expect(scalingNotes(stew, 0.5)[0].text).toMatch(/smaller pan/);
  });

  it('adds the taste-at-the-end hint when seasoning was scaled back', () => {
    const notes = scalingNotes({ name: 'Chili' }, 3, [{ adjusted: true }]);
    expect(notes.at(-1).text).toMatch(/Taste near the end/);
  });
});

describe('scaleRecipe', () => {
  const recipe = {
    name: 'Weeknight chili',
    servings: 4,
    ingredients: [
      { text: '1 lb ground beef' },
      { text: '1 (15 oz) can kidney beans' },
      { text: '2 tsp chili powder' },
      { text: 'Salt to taste' },
    ],
  };

  it('works out the factor from servings', () => {
    const scaled = scaleRecipe(recipe, { servings: 8 });
    expect(scaled.factor).toBe(2);
    expect(scaled.lines.map((l) => l.line)).toEqual([
      '2 lb ground beef',
      '2 (15 oz) cans kidney beans',
      '4 tsp chili powder'.replace('4 tsp', '1 tbsp + 1 tsp'),
      'Salt to taste',
    ]);
  });

  it('takes a multiplier, which wins over servings', () => {
    const scaled = scaleRecipe(recipe, { servings: 8, factor: 0.5 });
    expect(scaled.servings).toBe(2);
    expect(scaled.lines[0].line).toBe('8 oz ground beef');
  });

  it('never changes the recipe it was given', () => {
    const before = JSON.stringify(recipe);
    scaleRecipe(recipe, { factor: 3 });
    expect(JSON.stringify(recipe)).toBe(before);
  });

  it('falls back to the servings text, then to one', () => {
    expect(baseServings({ servingsText: 'Serves 6' })).toBe(6);
    expect(baseServings({})).toBe(1);
  });

  it('knows when a recipe does not say what it serves', () => {
    expect(knownServings({ servings: 4 })).toBe(4);
    expect(knownServings({ servingsText: 'Makes 12 muffins' })).toBe(12);
    expect(knownServings({})).toBeNull();
    expect(knownServings({ servings: 0, servingsText: 'a crowd' })).toBeNull();
  });

  it('scales a meal against the recipe, and leaves an unknown size as written', () => {
    expect(servingsFactor({ servings: 4 }, 6)).toBe(1.5);
    expect(servingsFactor({ servingsText: 'Serves 2' }, 4)).toBe(2);
    expect(servingsFactor({}, 4)).toBe(1);
    expect(servingsFactor({ servings: 4 }, 0)).toBe(1);
    expect(servingsFactor({ servings: 4 }, undefined)).toBe(1);
  });
});

describe('scaleForShopping', () => {
  it('scales quantities linearly and keeps everything else', () => {
    expect(
      scaleForShopping(
        [
          { name: 'salt', normalized: 'salt', quantity: 1, unit: 'tsp' },
          { name: 'rice', normalized: 'rice', quantity: 0, unit: '' },
        ],
        1.5
      )
    ).toEqual([
      { name: 'salt', normalized: 'salt', quantity: 1.5, unit: 'tsp' },
      { name: 'rice', normalized: 'rice', quantity: 0, unit: '' },
    ]);
  });
});

it('labels factors', () => {
  expect(factorLabel(0.5)).toBe('½×');
  expect(factorLabel(1.5)).toBe('1½×');
  expect(factorLabel(2)).toBe('2×');
});

describe('spoon pairs a cook would measure', () => {
  it('prefers a whole tablespoon when two pairs are equally close', () => {
    expect(formatVolume(5).text).toBe('1 tbsp + 2 tsp');
    expect(formatVolume(4).text).toBe('1 tbsp + 1 tsp');
  });

  it('rounds scaled-back salt down to a plain measure, never below the original', () => {
    const salt = { name: 'kosher salt', quantity: 2, unit: 'tsp', text: '2 tsp kosher salt' };
    expect(scaleIngredient(salt, 3).line).toBe('1 tbsp + 2 tsp kosher salt');
    const pinchy = { name: 'cayenne', quantity: 0.25, unit: 'tsp', text: '¼ tsp cayenne' };
    expect(scaleIngredient(pinchy, 2).line).toBe('½ tsp cayenne');
  });
});
