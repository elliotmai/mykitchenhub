// src/utils/amountCheck.js
// "Is this how much you still have?"
//
// Amounts drift. A splash of milk in a coffee, a slice of cheese for a
// sandwich, the last egg: nobody writes those down, and asking them to log
// every bit of use is asking for a chore nobody does. So instead of tracking
// each use, the app asks now and then whether the number it holds is still
// right, for the things where a wrong number matters:
//
//   weekly     On Saturday and Sunday, the things bought again and again or
//              cooked with this week. On a weekday, only what has gone ten
//              days unchecked, so a missed weekend still gets caught up.
//   for meals  Whatever this week's planned meals use, so the shopping list
//              works from real amounts before anyone goes to the shop.
//
// Answering, by keeping the number or typing a new one, stamps the item's
// `countedAt`. That keeps it from being asked about again for a while.
//
// Staples ("always have") are never asked about: their amount is not tracked.

import { asDate } from './stockBatches';
import { isFarmSupplied } from './farmEggs';
import { ingredientCore, ingredientKey } from './ingredientMeasure';

const DAY_MS = 24 * 60 * 60 * 1000;

const dayKey = (date) => {
  const pad = (v) => String(v).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** Days after a count before the weekend check asks again. */
export const WEEKEND_RECHECK_DAYS = 5;
/** Days after a count before a weekday asks, for a weekend that was missed. */
export const WEEKDAY_RECHECK_DAYS = 10;
/** Days after a count before the meal plan asks again. */
export const PLAN_RECHECK_DAYS = 2;
/** The most the weekly check asks about at once. */
export const WEEKLY_LIMIT = 10;

/** When the amount was last known to be right: counted, or first entered. */
export const lastCounted = (item) => asDate(item?.countedAt) || asDate(item?.addedAt) || null;

/** Whole days since the last count; Infinity when it was never counted. */
export const daysSinceCounted = (item, now = new Date()) => {
  const at = lastCounted(item);
  if (!at) return Infinity;
  return Math.floor((now.getTime() - at.getTime()) / DAY_MS);
};

/** Something whose amount is tracked and worth asking about. */
export const isCountable = (item, now = new Date()) =>
  Boolean(item) &&
  item.alwaysHave !== true &&
  !isFarmSupplied(item, dayKey(now)) &&
  Number(item.quantity) > 0;

/** How many times it has been bought. */
export const timesBought = (item) =>
  Math.max(
    Number(item?.totalTimesPurchased) || 0,
    Array.isArray(item?.purchaseHistory) ? item.purchaseHistory.length : 0
  );

/**
 * The ids of the inventory items the meals' ingredients name.
 *
 * Matched by name, or by core name so a recipe's "milk" finds the whole milk
 * in the fridge (ingredientCore).
 */
export const itemsUsedBy = (entries = [], items = []) => {
  const keys = new Set();
  const cores = new Set();
  entries.forEach((entry) =>
    (entry?.usesIngredients || []).forEach((ingredient) => {
      const key = ingredientKey(ingredient?.normalized || ingredient?.name);
      if (!key) return;
      keys.add(key);
      cores.add(ingredientCore(key));
    })
  );
  const used = new Set();
  items.forEach((item) => {
    const key = ingredientKey(item?.normalized || item?.name);
    if (!key) return;
    if (keys.has(key) || cores.has(ingredientCore(key))) used.add(item.id);
  });
  return used;
};

const isWeekend = (date) => date.getDay() === 0 || date.getDay() === 6;

const byUseThenName = (a, b) =>
  timesBought(b) - timesBought(a) || String(a.name).localeCompare(String(b.name));

/**
 * The weekly check: the things used most whose amount has not been checked
 * lately. Heavy use means bought more than once, or in one of `entries` (this
 * week's meals, cooked or still to cook).
 */
export const weeklyAmountCheck = (items = [], { entries = [], now = new Date() } = {}) => {
  const waitDays = isWeekend(now) ? WEEKEND_RECHECK_DAYS : WEEKDAY_RECHECK_DAYS;
  const cooked = itemsUsedBy(entries, items);
  return items
    .filter((item) => isCountable(item, now))
    .filter((item) => timesBought(item) >= 2 || cooked.has(item.id))
    .filter((item) => daysSinceCounted(item, now) >= waitDays)
    .sort(byUseThenName)
    .slice(0, WEEKLY_LIMIT);
};

/**
 * The meal plan check: what the meals still to cook will use, where the
 * amount has not been checked in the last couple of days.
 */
export const planAmountCheck = (items = [], entries = [], { now = new Date() } = {}) => {
  const upcoming = entries.filter((e) => e?.status !== 'cooked' && e?.status !== 'skipped');
  const used = itemsUsedBy(upcoming, items);
  return items
    .filter((item) => used.has(item.id) && isCountable(item, now))
    .filter((item) => daysSinceCounted(item, now) >= PLAN_RECHECK_DAYS)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
};
