// src/utils/amounts.js
// How an amount of food reads on screen: "¾ of a bag", "2 cans", "85 left".
//
// Fractions are always written as one character (½, never 1/2 or 0.5), metric
// weights read as pounds and ounces, and a thing with no unit is counted in
// plain words rather than followed by a bare number.

import { glyphs } from './recipeScale';

/** Things you can have part of: "½ of a bag". */
const CONTAINERS = [
  'bag',
  'bottle',
  'box',
  'bunch',
  'can',
  'carton',
  'container',
  'head',
  'jar',
  'loaf',
  'pack',
  'package',
  'packet',
  'stick',
  'tub',
  'tube',
];
const PLURALS = [
  ...CONTAINERS,
  'bar',
  'block',
  'breast',
  'chop',
  'clove',
  'cube',
  'cup',
  'dash',
  'ear',
  'envelope',
  'fillet',
  'gallon',
  'handful',
  'leaf',
  'link',
  'patty',
  'piece',
  'pinch',
  'pint',
  'portion',
  'quart',
  'rib',
  'roll',
  'sausage',
  'serving',
  'sheet',
  'slice',
  'sprig',
  'stalk',
  'steak',
  'strip',
  'thigh',
  'wedge',
];
const ABBREVIATIONS = {
  pound: 'lb',
  lbs: 'lb',
  ounce: 'oz',
  teaspoon: 'tsp',
  tablespoon: 'tbsp',
  gram: 'g',
  kilogram: 'kg',
  milliliter: 'ml',
  liter: 'l',
};
/** "3 count" says nothing "3" does not. */
const NO_UNIT = new Set(['', 'count', 'each', 'ea', 'item', 'unit', 'whole', 'pc', 'pcs']);

const IRREGULAR = { leaf: 'leaves', loaf: 'loaves', patty: 'patties' };

const singular = (word) => {
  const odd = Object.keys(IRREGULAR).find((one) => IRREGULAR[one] === word);
  if (odd) return odd;
  if (/(ches|xes|shes)$/.test(word)) return word.slice(0, -2);
  if (/[^s]s$/.test(word)) return word.slice(0, -1);
  return word;
};

const plural = (word) => {
  if (IRREGULAR[word]) return IRREGULAR[word];
  return /(ch|x|sh)$/.test(word) ? `${word}es` : `${word}s`;
};

/** To the nearest quarter or third, so what is shown is a fraction people use. */
export const niceNumber = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 20) return String(Math.round(n));
  const whole = Math.floor(n + 1e-9);
  const rest = n - whole;
  const steps = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1];
  const near = steps.reduce((a, b) => (Math.abs(b - rest) < Math.abs(a - rest) ? b : a));
  // A pinch of something is still something.
  if (!whole && !near) return glyphs(1 / 8);
  return glyphs(whole + near);
};

const unitOf = (unit) => {
  const word = String(unit ?? '')
    .trim()
    .toLowerCase()
    .replace(/\.$/, '');
  if (NO_UNIT.has(word) || NO_UNIT.has(singular(word))) return '';
  const one = singular(word);
  return ABBREVIATIONS[one] || ABBREVIATIONS[word] || (PLURALS.includes(one) ? one : word);
};

/** Metric to what an American kitchen measures with. */
const toUS = (n, unit) => {
  if (unit === 'kg') return toUS(n * 1000, 'g');
  if (unit === 'l') return toUS(n * 1000, 'ml');
  if (unit === 'g')
    return n >= 340 ? [n / 453.6, 'lb'] : [Math.max(1, Math.round(n / 28.35)), 'oz'];
  if (unit === 'ml') {
    if (n >= 3000) return [n / 3785, 'gallon'];
    return n >= 59 ? [n / 236.6, 'cup'] : [Math.max(0.5, Math.round((n / 14.79) * 2) / 2), 'tbsp'];
  }
  return [n, unit];
};

/**
 * "2 cans", "¾ of a bag", "1½ lb", "85". Empty for nothing.
 *
 * @param {number} quantity
 * @param {string} [unit]
 */
export const amountText = (quantity, unit) => {
  const raw = Number(quantity);
  if (!Number.isFinite(raw) || raw <= 0) return '';
  const [n, u] = toUS(raw, unitOf(unit));
  const number = niceNumber(n);
  if (!u) return number;
  if (n < 0.95 && CONTAINERS.includes(u)) return `${number} of a ${u}`;
  if (PLURALS.includes(u)) return `${number} ${n > 1.05 ? plural(u) : u}`;
  return `${number} ${u}`;
};

/** What is in the kitchen: "85 left" for a bare count, "None left" for none. */
export const amountLeft = (quantity, unit) => {
  const text = amountText(quantity, unit);
  if (!text) return 'None left';
  return unitOf(unit) ? text : `${text} left`;
};

const GLYPHS = { '1/2': '½', '1/4': '¼', '3/4': '¾', '1/3': '⅓', '2/3': '⅔', '1/8': '⅛' };
const DECIMALS = [
  [0.125, '⅛'],
  [0.25, '¼'],
  [0.33, '⅓'],
  [0.5, '½'],
  [0.66, '⅔'],
  [0.75, '¾'],
];

/** "1 1/2 cups" and "1.5 cups" → "1½ cups". Anything else is left alone. */
export const fractionText = (text) =>
  String(text ?? '')
    .replace(
      /(^|[^\d/])(?:(\d+)[ -])?([123])\s?[/⁄]\s?([2348])(?![\d/])/g,
      (all, pre, whole, a, b) => {
        const glyph = GLYPHS[`${a}/${b}`];
        return glyph ? `${pre}${whole ?? ''}${glyph}` : all;
      }
    )
    .replace(/(^|[^\d.])(\d*)\.(\d{1,4})(?![\d.])/g, (all, pre, whole, rest) => {
      const value = Number(`0.${rest}`);
      const near = DECIMALS.find(([n]) => Math.abs(n - value) < 0.011);
      return near ? `${pre}${Number(whole) ? whole : ''}${near[1]}` : all;
    });

const METRIC =
  /^(\d+(?:\.\d+)?)\s*(kg|kilograms?|kilos?|g|grams?|ml|milliliters?|millilitres?|l|liters?|litres?)\.?$/i;

/** The amount on a recipe line, as an American kitchen reads it: "450 g" → "1 lb". */
export const recipeAmount = (amount) => {
  const text = String(amount ?? '').trim();
  const metric = METRIC.exec(text);
  if (metric) {
    const word = metric[2].toLowerCase();
    const unit = word.startsWith('k')
      ? 'kg'
      : word.startsWith('g')
        ? 'g'
        : word.startsWith('m')
          ? 'ml'
          : 'l';
    return amountText(Number(metric[1]), unit);
  }
  const tidy = fractionText(
    text
      .replace(/\s+units?$/i, '')
      .replace(/\bteaspoons?\b/gi, 'tsp')
      .replace(/\btablespoons?\b/gi, 'tbsp')
      .replace(/\bounces?\b/gi, 'oz')
      .replace(/\bpounds?\b/gi, 'lb')
  );
  // "2 clove" → "2 cloves"
  const [, count, word] = /^(\d+[½¼¾⅓⅔⅛]?)\s([a-z]+)$/i.exec(tidy) || [];
  return word && count !== '1' && PLURALS.includes(word.toLowerCase()) && !/^0/.test(count)
    ? `${count} ${plural(word)}`
    : tidy;
};

/**
 * A recipe step as it is read: fractions as one character, and no bullets left
 * over from a card that packed several sentences into one step.
 */
export const stepText = (text) =>
  fractionText(
    String(text ?? '')
      .replace(/^\s*[•·]\s*/, '')
      .replace(/\s*[•·]\s+/g, ' ')
  );

export default amountText;
