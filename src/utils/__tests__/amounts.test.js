import {
  stepText,
  amountLeft,
  amountText,
  fractionText,
  niceNumber,
  recipeAmount,
} from '../amounts';

describe('amounts', () => {
  it('writes fractions the way a cook does', () => {
    expect(niceNumber(1.5)).toBe('1½');
    expect(niceNumber(0.75)).toBe('¾');
    expect(niceNumber(0.01)).toBe('⅛');
    expect(niceNumber(0)).toBe('0');
    expect(niceNumber(84.6)).toBe('85');
  });

  it('says part of a container in words', () => {
    expect(amountText(0.75, 'bag')).toBe('¾ of a bag');
    expect(amountText(2, 'can')).toBe('2 cans');
    expect(amountText(1, 'cans')).toBe('1 can');
    expect(amountText(0, 'cup')).toBe('');
    expect(amountText(2, 'fillet')).toBe('2 fillets');
    expect(amountText(3, 'leaf')).toBe('3 leaves');
    expect(amountText(1, 'loaves')).toBe('1 loaf');
  });

  it('turns metric into US measures', () => {
    expect(amountText(454, 'g')).toBe('1 lb');
    expect(amountText(60, 'g')).toBe('2 oz');
    expect(amountText(1, 'l')).toMatch(/cups$/);
    expect(amountText(15, 'ml')).toBe('1 tbsp');
  });

  it('counts what is left', () => {
    expect(amountLeft(85, '')).toBe('85 left');
    expect(amountLeft(1.5, 'lb')).toBe('1½ lb');
    expect(amountLeft(0, 'lb')).toBe('None left');
  });

  it('tidies fractions inside written text and leaves the rest', () => {
    expect(fractionText('1 1/2 cups')).toBe('1½ cups');
    expect(fractionText('0.75 cup')).toBe('¾ cup');
    expect(fractionText('1.5 lb')).toBe('1½ lb');
    expect(fractionText('9x13')).toBe('9x13');
    expect(fractionText('14.5 oz')).toBe('14½ oz');
    expect(fractionText('2.1 oz')).toBe('2.1 oz');
    expect(fractionText('11/2020')).toBe('11/2020');
  });

  it('reads the amount on a recipe line', () => {
    expect(recipeAmount('450 g')).toBe('1 lb');
    expect(recipeAmount('2 unit')).toBe('2');
    expect(recipeAmount('1/2 cup')).toBe('½ cup');
    expect(recipeAmount('2 clove')).toBe('2 cloves');
    expect(recipeAmount('1 clove')).toBe('1 clove');
    expect(stepText('• Chop. • Stir 1/2 cup in.')).toBe('Chop. Stir ½ cup in.');
    expect(recipeAmount('1 1/2 teaspoons')).toBe('1½ tsp');
    expect(recipeAmount('')).toBe('');
  });
});
