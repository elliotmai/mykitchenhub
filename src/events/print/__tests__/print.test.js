import MOTIF_PATHS from '../motifs.json';
import { MOTIFS, PRESETS, cleanTheme, contrast } from '../printTheme';
import {
  applyNames,
  byCourse,
  cardName,
  chunk,
  containsOf,
  courseOf,
  menuCards,
  mergeCards,
  needsCheck,
  newCard,
  openPrintables,
} from '../printCards';

const recipe = (...ingredients) => ({ ingredients });
const line = (id, label, more = {}) => ({ line: { recipeId: id }, label, recipe: { ...more } });

describe('containsOf', () => {
  it.each([
    [['2 cups flour', { name: 'Butter' }, 'Eggs'], 'dairy, egg, gluten'],
    [['Peanut butter', 'Sugar'], 'peanuts'],
    [['Almond milk', 'Almond flour'], 'nuts'],
    [['Coconut milk', 'Rice noodles', 'Eggplant'], ''],
    [['Dairy-free cheese', 'Gluten-free flour'], ''],
    [['Cream cheese', 'Bacon', 'Shrimp'], 'dairy, shellfish, pork'],
    [['Ladyfingers', 'Mascarpone', 'Rum'], 'dairy, egg, gluten, alcohol'],
    [['Carrots', 'Salt'], ''],
    [['2 tbsp kirsch (or cherry juice as a substitute)'], 'alcohol'],
    [['Dry sherry', 'Red Wine'], 'alcohol'],
    [['Red wine vinegar', 'Vanilla extract', 'Ginger ale', 'Alcohol-free wine'], ''],
  ])('%j', (list, expected) => {
    expect(containsOf(recipe(...list))).toBe(expected);
  });

  it('never claims a dish is clear: no ingredients and unknown ones both need a check', () => {
    const [none, unknown, known] = menuCards([
      { line: { dishId: 'd' }, label: 'Mystery', recipe: null },
      line('r1', 'Slaw', recipe('Cabbage')),
      line('r2', 'Toast', recipe('Bread')),
    ]);
    expect([none, unknown, known].map(needsCheck)).toEqual([true, true, false]);
    expect(none.contains).toBe('');
    expect(needsCheck({ ...unknown, contains: 'none' })).toBe(false);
  });
});

describe('cards and the menu', () => {
  const menu = [line('r1', 'Chili'), line('r2', 'Pie')];

  it('keeps edits, adds new dishes, drops removed ones and keeps hand-made cards', () => {
    const own = { ...newCard(() => 'a'), title: 'Bar' };
    const saved = [{ ...menuCards(menu)[0], title: 'Best Chili' }, menuCards(menu)[1], own];
    const next = mergeCards(saved, [line('r1', 'Chili'), line('r3', 'Punch')]);
    expect(next.map((c) => c.title)).toEqual(['Best Chili', 'Punch', 'Bar']);
  });

  it('puts themed names on the right cards and keeps a course already set', () => {
    const cards = menuCards(menu);
    cards[0].course = 'Entree';
    const out = applyNames(
      cards,
      [cards[1], cards[0]],
      [
        { fun: 'Ghost Pie', course: 'Sweets' },
        { fun: 'Boo Chili', course: 'Sides' },
      ]
    );
    expect(out.map((c) => [cardName(c, true), cardName(c, false), c.course])).toEqual([
      ['Boo Chili', 'Chili', 'Entree'],
      ['Ghost Pie', 'Pie', 'Sweets'],
    ]);
  });

  it('reads a course from tags before the name', () => {
    expect(courseOf({ tags: ['dessert'] }, 'Potato salad')).toBe('Sweets');
    expect(courseOf(null, 'Potato salad')).toBe('Sides');
    expect(courseOf(null, 'Ribs')).toBe('');
  });

  it('pages by three and lists every card once by course', () => {
    expect(chunk([1, 2, 3, 4]).map((p) => p.length)).toEqual([3, 1]);
    const cards = ['Drinks', '', 'Appetizers'].map((course, i) => ({ key: i, course }));
    expect(byCourse(cards).map((g) => g.course)).toEqual(['Appetizers', '', 'Drinks']);
  });

  it('opens on defaults when nothing, or nonsense, was saved', () => {
    expect(openPrintables(undefined, menu)).toMatchObject({ fun: true, showCourse: true });
    expect(openPrintables({ cards: 'x', theme: 3 }, menu).cards).toHaveLength(2);
  });
});

describe('themes', () => {
  it('has a drawing for every decoration', () => {
    expect(MOTIFS.filter((m) => !MOTIF_PATHS[m])).toEqual([]);
  });

  it.each(PRESETS.map((p) => [p.name, p]))('%s survives checking unchanged', (_, preset) => {
    const { prompt, ...look } = preset;
    expect(cleanTheme(look)).toEqual(look);
  });

  it('drops anything that is not a known name or a hex color', () => {
    const t = cleanTheme({
      bg: 'url(x)',
      displayFont: 'x;}',
      motifs: ['bat', 'nope'],
      strip: '<b>',
    });
    expect(t).toMatchObject({
      bg: '#ffffff',
      displayFont: 'bodoni',
      motifs: ['bat'],
      strip: 'none',
    });
    expect(cleanTheme(null).name).toBe('Garden');
  });

  it('fixes text too close to its background', () => {
    const t = cleanTheme({ bg: '#141211', ink: '#222222', title: '#111111', accent: '#ee7d3b' });
    expect(contrast(t.ink, t.bg)).toBeGreaterThan(4.5);
    expect(contrast(t.title, t.bg)).toBeGreaterThan(3);
    expect(t.accent).toBe('#ee7d3b');
  });
});
