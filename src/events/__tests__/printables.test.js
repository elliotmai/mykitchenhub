import {
  DEFAULT_THEME,
  applyTexts,
  cardsFor,
  cleanTheme,
  containsOf,
  guestCards,
  pages,
} from '../printables';

let n = 0;
const id = () => `c${++n}`;
beforeEach(() => {
  n = 0;
});

describe('containsOf', () => {
  it('reads allergens off the ingredients, strings or objects', () => {
    expect(
      containsOf({ ingredients: [{ name: 'Butter' }, '2 cups flour', 'Eggs', 'Pork ribs'] })
    ).toBe('dairy, gluten, eggs, pork');
  });
  it('is empty when nothing matches or there is no recipe', () => {
    expect(containsOf({ ingredients: ['Carrots', 'Salt'] })).toBe('');
    expect(containsOf(null)).toBe('');
  });
});

describe('cards', () => {
  const menu = [
    { label: 'Pie', recipe: { description: 'Classic.', ingredients: ['Eggs'] } },
    { label: 'Mystery dish', recipe: null },
  ];
  it('makes a card per menu line and per guest, once each', () => {
    expect(guestCards('Sue, Bob and Sue;\nAmy', id).map((c) => c.title)).toEqual([
      'Sue',
      'Bob',
      'Amy',
    ]);
    const cards = cardsFor('both', { guests: 'Sue', menu }, id);
    expect(cards.map((c) => c.title)).toEqual(['Pie', 'Mystery dish', 'Sue']);
    expect(cards[0]).toMatchObject({ description: 'Classic.', contains: 'eggs' });
    expect(cards[0].unchecked).toBeUndefined();
    expect(cards[1]).toMatchObject({ contains: '', unchecked: true });
    expect(cardsFor('guests', { guests: 'Sue', menu }, id)).toHaveLength(1);
    expect(cardsFor('dishes', { guests: 'Sue', menu }, id)).toHaveLength(2);
  });
  it('puts six on a page', () => {
    expect(pages(Array.from({ length: 13 }, (_, i) => i)).map((p) => p.length)).toEqual([6, 6, 1]);
  });
  it('applies themed text by position and keeps the rest', () => {
    const cards = cardsFor('dishes', { menu }, id);
    const out = applyTexts(cards, [{ title: "Witch's Pie", description: 'Pumpkin pie.' }]);
    expect(out[0]).toMatchObject({ title: "Witch's Pie", description: 'Pumpkin pie.', id: 'c1' });
    expect(out[1].title).toBe('Mystery dish');
  });
});

describe('cleanTheme', () => {
  it('keeps hex colors and known fonts, and falls back otherwise', () => {
    expect(
      cleanTheme({ name: 'Harvest', bg: '#fff7e6', ink: 'red', accent: '#8a3b12', font: 'script' })
    ).toEqual({
      name: 'Harvest',
      bg: '#fff7e6',
      ink: DEFAULT_THEME.ink,
      accent: '#8a3b12',
      font: 'script',
    });
    expect(cleanTheme({ font: 'url(evil)', bg: 'url(x)' })).toEqual(DEFAULT_THEME);
    expect(cleanTheme(null)).toEqual(DEFAULT_THEME);
  });
});
