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
  'clove',
  'cup',
  'gallon',
  'piece',
  'pint',
  'portion',
  'quart',
  'serving',
  'slice',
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

const singular = (word) => {
  if (word === 'loaves') return 'loaf';
  if (/(ches|xes|shes)$/.test(word)) return word.slice(0, -2);
  if (/[^s]s$/.test(word)) return word.slice(0, -1);
  return word;
};

const plural = (word) => {
  if (word === 'loaf') return 'loaves';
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

export default amountText;
