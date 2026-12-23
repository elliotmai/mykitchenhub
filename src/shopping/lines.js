// src/shopping/lines.js
// The shopping list as one kind of line, whichever of the two places it came
// from: typed in by someone, or worked out from the week's meals.

import { isUpcoming } from '../hooks/useMealPlan';
import { amountText } from '../utils/amounts';
import { describeStandIn } from '../utils/ingredientOntology';
import { ingredientKey, lineKey } from '../utils/ingredientMeasure';
import { boughtAmount } from '../utils/putAway';

/** How much to buy, or '' when "one of it" goes without saying. */
export const lineAmount = (quantity, unit) => {
  const number = Number(quantity) || 0;
  if (!number) return String(unit ?? '').trim();
  if (number === 1 && !String(unit ?? '').trim()) return '';
  return amountText(number, unit);
};

/** What the kitchen already has of something still to buy. */
export const stockNote = (row) => {
  const notes = [];
  const onHand = Number(row?.onHand) || 0;
  const needed = Number(row?.quantity) || 0;
  if (onHand > 0 && onHand < needed) {
    notes.push(
      `You have ${amountText(onHand, row.unit)} of the ${amountText(needed, row.unit)} it takes`
    );
  }
  (row?.otherUnits || []).forEach(({ quantity, unit }) => {
    if (quantity) notes.push(`You have ${amountText(quantity, unit)}, if that is enough`);
  });
  return notes.join('. ');
};

/** Which meals still to cook need each ingredient: key → [{ recipeId, name }]. */
export const mealsByIngredient = (entries = []) => {
  const byKey = new Map();
  entries.filter(isUpcoming).forEach((entry) => {
    (entry.usesIngredients || []).forEach((ingredient) => {
      const key = lineKey(ingredient);
      if (!key) return;
      const meals = byKey.get(key) || [];
      if (!meals.some((m) => m.name === entry.recipeName))
        meals.push({ recipeId: entry.recipeId ?? null, name: entry.recipeName || 'A meal' });
      byKey.set(key, meals);
    });
  });
  return byKey;
};

/** One line someone typed in. */
export const typedLine = (row, duplicates = new Set()) => ({
  id: row.id,
  typed: true,
  row,
  name: row.name,
  amount: lineAmount(row.quantity, row.unit),
  got: row.status === 'bought',
  notes: [
    row.notes,
    row.recipeName && `For ${row.recipeName}`,
    row.status !== 'bought' &&
      duplicates.has(ingredientKey(row.normalized || row.name)) &&
      'This week’s meals need it too',
  ].filter(Boolean),
  meals: [],
});

/** One line the week's meals need. */
export const mealLine = (row, meals = new Map()) => ({
  id: row.key ?? `${row.normalized} ${row.unit}`,
  typed: false,
  row,
  name: row.name,
  amount: lineAmount(boughtAmount(row), row.unit),
  got: row.bought === true,
  notes: [
    stockNote(row),
    row.standIn &&
      `Or use your ${describeStandIn(row.standIn)}: ${row.standIn.badge.toLowerCase()}.${
        row.standIn.note ? ` ${row.standIn.note}` : ''
      }`,
  ].filter(Boolean),
  meals: meals.get(row.normalized) || [],
});
