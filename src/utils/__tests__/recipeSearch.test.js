import {
  buildSearchIndex,
  editDistance,
  foldText,
  passesFilters,
  popularTags,
  presentTags,
  scoreEntry,
  indexRecipe,
  searchRecipes,
  MEAT_TAGS,
} from '../recipeSearch';

const recipe = (name, extra = {}) => ({ id: name, name, tags: [], ingredients: [], ...extra });

const names = (index, q, filters) => searchRecipes(index, q, filters).map((h) => h.recipe.name);

describe('foldText', () => {
  it('ignores case, accents and punctuation', () => {
    expect(foldText('Crème Brûlée!')).toBe('creme brulee');
    expect(foldText("Grandma's Mac & Cheese")).toBe('grandmas mac and cheese');
  });
});

describe('editDistance', () => {
  it('counts insertions, deletions, substitutions and swaps', () => {
    expect(editDistance('chicken', 'chiken')).toBe(1);
    expect(editDistance('lasagna', 'lasagnia')).toBe(1);
    expect(editDistance('curry', 'crury')).toBe(1);
    expect(editDistance('beef', 'beef')).toBe(0);
  });

  it('gives up early when the words are far apart', () => {
    expect(editDistance('banana', 'zucchini', 2)).toBe(3);
  });
});

describe('searchRecipes', () => {
  const index = buildSearchIndex([
    recipe('Chicken Enchiladas', {
      tags: ['main', 'poultry'],
      ingredients: [{ name: 'tortillas' }, { name: 'chicken breast' }],
    }),
    recipe('Crème Brûlée', { tags: ['dessert'], ingredients: [{ name: 'eggs' }] }),
    recipe('Loaded Potatoes', { tags: ['side'], ingredients: [{ name: 'cheddar' }] }),
    recipe('Weeknight Lasagna', { tags: ['main'], ingredients: [{ name: 'ricotta' }] }),
    recipe('Honey Wheat Bread', { tags: ['bread'], timesCooked: 4 }),
    recipe('Banana Bread', { tags: ['bread'], favorite: true }),
  ]);

  it('matches the start of each word', () => {
    expect(names(index, 'chick enchil')).toEqual(['Chicken Enchiladas']);
  });

  it('forgives accents, plurals and typos', () => {
    expect(names(index, 'creme brulee')).toEqual(['Crème Brûlée']);
    expect(names(index, 'potato')).toEqual(['Loaded Potatoes']);
    expect(names(index, 'lasagnia')).toEqual(['Weeknight Lasagna']);
    expect(names(index, 'chiken')).toEqual(['Chicken Enchiladas']);
  });

  it('searches ingredients and tags too', () => {
    expect(names(index, 'ricotta')).toEqual(['Weeknight Lasagna']);
    expect(names(index, 'dessert')).toEqual(['Crème Brûlée']);
  });

  it('needs every word to match something', () => {
    expect(names(index, 'chicken ricotta')).toEqual([]);
  });

  it('ranks a name match above a tag or ingredient match', () => {
    const idx = buildSearchIndex([
      recipe('Garlic Knots', { ingredients: [{ name: 'bread flour' }] }),
      recipe('Bread Pudding'),
    ]);
    expect(names(idx, 'bread')[0]).toBe('Bread Pudding');
  });

  it('lists favourites, then the most cooked, then A to Z with nothing typed', () => {
    expect(names(index, '').slice(0, 2)).toEqual(['Banana Bread', 'Honey Wheat Bread']);
  });

  it('applies filters alongside the search', () => {
    expect(names(index, 'bread', { favorites: true })).toEqual(['Banana Bread']);
    expect(names(index, '', { tags: ['main'], meats: ['poultry'] })).toEqual([
      'Chicken Enchiladas',
    ]);
  });

  it('scores an empty search as a match for everything', () => {
    expect(scoreEntry(indexRecipe(recipe('Anything')), '  ')).toBe(1);
  });
});

describe('passesFilters', () => {
  const stew = recipe('Stew', { tags: ['Beef', 'gluten-free', 'dairy-free'] });

  it('ORs meats and ANDs allergens', () => {
    expect(passesFilters(stew, { meats: ['beef', 'pork'] })).toBe(true);
    expect(passesFilters(stew, { meats: ['pork'] })).toBe(false);
    expect(passesFilters(stew, { freeFrom: ['gluten-free', 'dairy-free'] })).toBe(true);
    expect(passesFilters(stew, { freeFrom: ['gluten-free', 'nut-free'] })).toBe(false);
  });

  it('passes everything with no filters', () => {
    expect(passesFilters(stew)).toBe(true);
    expect(passesFilters({}, {})).toBe(true);
  });
});

describe('chip options', () => {
  const library = [
    recipe('A', { tags: ['bread', 'no meat', 'egg-free'] }),
    recipe('B', { tags: ['bread', 'beef'] }),
    recipe('C', { tags: ['soup'] }),
  ];

  it('offers the most used tags first, without the diet tags', () => {
    expect(popularTags(library)).toEqual(['bread', 'soup']);
  });

  it('offers only the meat tags the library uses, in the usual order', () => {
    expect(presentTags(library, MEAT_TAGS)).toEqual(['beef', 'no meat']);
  });
});
