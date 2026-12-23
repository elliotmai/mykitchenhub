// src/utils/leftovers.js
// How long cooked food keeps, and what the week should say about it.
//
// The chef's guide, 1.5 (cook once, eat twice), 7.4 (fridge life), 7.5
// (freezer life) and 7.6 (cooling big batches), as rules a meal plan can use:
//
//   - A dish keeps 3 to 4 days in the fridge once cooked, less for fish
//     (best in 2), rice (cool it fast, 3 days), cut melon and mayonnaise
//     salads (3), gravy (2). Fried food and dressed salads do not keep.
//   - Anything you will not eat by then goes in the freezer the day after it
//     is cooked, and keeps there for months (quality, not safety).
//   - A big pot goes into shallow containers and into the fridge within two
//     hours, rather than cooling on the stove.
//
// Leftovers in the kitchen are ordinary inventory items, in the fridge, with
// an expiry on the eat-by day, so the inventory list and Waste Alerts show
// them with no extra machinery. What marks one is `leftoverOf`
// ({ entryId, recipeId, recipeName, cookedOn }). They are there to be eaten
// by a day, not matched to recipes: named "Leftover Beef Chili", they cover
// no ingredient on the shopping list, and the planner's looser name match
// leaves them out (functions/src/mealPlan/planContext.js), or "leftover
// rice" would count as rice in the kitchen.
//
// Pure. Day keys are local YYYY-MM-DD days.

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n) => String(n).padStart(2, '0');
const isKey = (key) => /^\d{4}-\d{2}-\d{2}$/.test(String(key || ''));
const dateOf = (key) => {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
const keyOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** A local day `n` days after `key`. */
export const addDays = (key, n) => {
  const date = dateOf(key);
  date.setDate(date.getDate() + n);
  return keyOf(date);
};

/** Whole days from `from` to `to`. */
export const daysFrom = (from, to) => Math.round((dateOf(to) - dateOf(from)) / 86400000);

/** "Thu, Dec 3". */
export const dayLabel = (key) => {
  const date = dateOf(key);
  return `${WEEKDAYS[date.getDay()].slice(0, 3)}, ${MONTHS[date.getMonth()]} ${date.getDate()}`;
};

/** "Thursday". */
export const weekdayOf = (key) => WEEKDAYS[dateOf(key).getDay()];

/** A local day key from a Date, a timestamp, or a key. */
export const dayKeyOf = (value) => {
  if (!value) return null;
  if (isKey(value)) return value;
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? null : keyOf(date);
};

/**
 * Fridge life of a cooked dish, by what it is called: first match wins, so
 * the shorter rules come first ("tuna salad" before fish, "fried rice"
 * before rice).
 */
const RULES = [
  {
    test: /\b(chicken|egg|tuna|potato|macaroni|pasta|shrimp|ham) salad\b|\bcoleslaw\b/,
    days: 3,
    freezer: null,
    note: 'Mayonnaise salads do not freeze.',
  },
  { test: /\b(melon|watermelon|cantaloupe|honeydew|fruit salad)\b/, days: 3, freezer: null },
  {
    test: /\b((?<!stir[- ])fried(?! rice)|fries|tempura|crispy|katsu|schnitzel|fritters?|salad|slaw)\b/,
    days: 1,
    freezer: null,
    keeps: false,
    note: 'Best the day it is made: it goes soggy in the fridge.',
  },
  { test: /\bgravy\b/, days: 2, freezer: null },
  {
    test: /\b(fish|salmon|cod|tilapia|halibut|haddock|trout|snapper|sea bass|tuna|shrimp|prawns?|scallops?|crab|lobster|mussels?|clams?|oysters?|seafood)\b/,
    days: 2,
    freezer: null,
    note: 'Cooked fish is best within 2 days.',
  },
  {
    test: /\b(rice|risotto|pilaf|paella|biryani|congee)\b/,
    days: 3,
    freezer: '1 to 2 months',
    note: 'Cool rice within about an hour of cooking.',
  },
  {
    test: /\b(alfredo|carbonara|cream sauce|creamy)\b/,
    days: 3,
    freezer: null,
    note: 'Cream sauces can split when reheated: warm it gently.',
  },
  {
    test: /\b(cheesecake|custard|cream pie|pumpkin pie|pecan pie|panna cotta|mousse|pudding)\b/,
    days: 4,
    freezer: null,
  },
  {
    test: /\b(apple|cherry|peach|berry|blueberry|fruit) (pie|crumble|crisp|cobbler)\b/,
    days: 5,
    freezer: '4 months',
  },
  {
    test: /\b(stew|braise|braised|chili|chilli|curry|soup|chowder|ragu|ragù|bolognese|pot roast|pulled pork|stock|broth|beans)\b/,
    days: 4,
    freezer: '2 to 3 months',
    bigBatch: true,
  },
  {
    test: /\b(lasagna|lasagne|enchiladas|casserole|mac and cheese|macaroni and cheese|baked ziti|shepherd'?s pie|cottage pie|pot pie)\b/,
    days: 4,
    freezer: '2 to 3 months',
  },
  {
    test: /\b(chicken|turkey|beef|pork|lamb|steak|meatballs?|meatloaf|sausages?|roast|ham|duck|brisket|ribs)\b/,
    days: 4,
    freezer: '2 to 6 months',
  },
];

const DEFAULT_RULE = { days: 4, freezer: '2 to 3 months' };

/**
 * How a cooked dish keeps.
 *
 * @param {string} name  - the dish, usually the recipe name
 * @param {object} [options] - { tags, servings }
 * @returns {{ days: number, freezer: string|null, keeps: boolean,
 *   note: string|null, cooling: string|null }}
 */
export const leftoverLife = (name, { tags = [], servings = 0 } = {}) => {
  const text = `${name || ''} ${(tags || []).join(' ')}`.toLowerCase();
  const rule = RULES.find((r) => r.test.test(text)) || DEFAULT_RULE;
  const big = rule.bigBatch || Number(servings) >= 6;
  return {
    days: rule.days,
    freezer: rule.freezer ?? null,
    keeps: rule.keeps !== false,
    note: rule.note || null,
    cooling:
      big && rule.keeps !== false
        ? 'Split it into shallow containers and get it into the fridge within 2 hours.'
        : null,
  };
};

/**
 * The leftovers of a dish cooked on `cookedOn`: eat by, freeze by, and what
 * to say about them.
 *
 * @returns {{ days, freezer, keeps, note, cooling, eatBy: string,
 *   freezeBy: string|null, summary: string, freezeHint: string|null }}
 */
export const leftoverPlan = (name, cookedOn, options = {}) => {
  const life = leftoverLife(name, options);
  const eatBy = addDays(cookedOn, life.days);
  // Freeze what will not be eaten in time the day after cooking (1.5), not on
  // the last day: it freezes better fresh.
  const freezeBy = life.freezer && life.days > 1 ? addDays(cookedOn, 1) : null;
  return {
    ...life,
    eatBy,
    freezeBy,
    summary: life.keeps ? `Eat by ${dayLabel(eatBy)}.` : 'Eat it today.',
    freezeHint: freezeBy
      ? `Not eating it by then? Freeze it by ${dayLabel(freezeBy)} and it keeps ${life.freezer}.`
      : null,
  };
};

/** An inventory item that is a dish's leftovers. */
export const isLeftoverItem = (item) => Boolean(item && item.leftoverOf);

/**
 * The inventory document for a meal's leftovers, in the fridge, expiring on
 * the eat-by day. Fields as useInventory writes them, but bought zero times:
 * leftovers are not shopping.
 *
 * @param {object} entry - the meal plan entry that was cooked
 * @param {object} options - { servings, cookedOn, today, location: { id, type } }
 */
export const leftoverItemFor = (entry, { servings, cookedOn, today, location }) => {
  const plan = leftoverPlan(entry.recipeName, cookedOn, { servings: entry.servings });
  const name = `Leftover ${String(entry.recipeName || 'dinner').trim()}`;
  const expires = dateOf(plan.eatBy);
  expires.setHours(12, 0, 0, 0);
  return {
    name,
    normalized: name.toLowerCase(),
    quantity: Math.max(1, Math.round(Number(servings) || 1)),
    unit: 'servings',
    locationId: location.id,
    locationType: location.type || 'fridge',
    expiresAt: expires,
    shelfLifeDays: Math.max(0, daysFrom(today, plan.eatBy)),
    // Ours, not the cook's: moved to the freezer, the freezer's own shelf life
    // applies instead of the days the fridge had left.
    shelfLifeSource: 'default',
    notes: [plan.freezeHint, plan.note].filter(Boolean).join(' '),
    alwaysHave: false,
    alsoCovers: [],
    source: 'manual',
    purchaseHistory: [],
    totalTimesPurchased: 0,
    leftoverOf: {
      entryId: entry.id || null,
      recipeId: entry.recipeId || null,
      recipeName: String(entry.recipeName || '').trim(),
      cookedOn,
    },
  };
};

const dishName = (entry) =>
  String(entry?.recipeName || '')
    .trim()
    .toLowerCase();

/** The same recipe: by id when both have one, else by a name both carry. */
const sameDish = (a, b) => {
  if (a.recipeId && b.recipeId) return a.recipeId === b.recipeId;
  return Boolean(dishName(a)) && dishName(a) === dishName(b);
};

const servingsText = (n) => `${n} serving${n === 1 ? '' : 's'}`;

/**
 * What each day of the week should say about leftovers.
 *
 *   - Leftovers in the fridge, on each day from the one after cooking to the
 *     eat-by day (from today on): "Leftover Beef Chili (2 servings), eat by
 *     Thu, Dec 3." Past it, on today: throw it out.
 *   - The same dish planned twice: on the first day, cook once for both, or
 *     freeze the second share when the second day is past its fridge life;
 *     on the second, how long the leftovers keep.
 *   - A meal planned for more than the household eats: how long the extra keeps.
 *
 * @param {object} week - { days: [{ key }], entries, inventory, today, defaultServings }
 * @returns {Object<string, Array<{ id, kind, text, name?, itemId?, entryId?, urgent?,
 *   expired? }>>}
 */
export const leftoverNotes = ({
  days = [],
  entries = [],
  inventory = [],
  today,
  defaultServings = 2,
}) => {
  const notes = Object.fromEntries(days.map((d) => [d.key, []]));
  const add = (key, note) => {
    if (notes[key]) notes[key].push(note);
  };
  // Advice about cooking belongs to days still to come.
  const plan = (key, note) => {
    if (!today || key >= today) add(key, note);
  };

  const fridge = inventory.filter(
    (item) =>
      isLeftoverItem(item) &&
      item.locationType !== 'freezer' &&
      Number(item.quantity) > 0 &&
      !item.deletedAt
  );
  fridge.forEach((item) => {
    const eatBy = dayKeyOf(item.expiresAt);
    const cookedOn = dayKeyOf(item.leftoverOf.cookedOn) || dayKeyOf(item.addedAt);
    if (!eatBy || !cookedOn) return;
    const name = item.name;
    const amount = Number(item.quantity) || 0;
    const portion = item.unit === 'servings' ? ` (${servingsText(amount)})` : '';
    if (today && eatBy < today) {
      add(today, {
        id: `fridge:${item.id}`,
        kind: 'fridge',
        itemId: item.id,
        name,
        urgent: true,
        expired: true,
        text: `${name} is past its eat-by day. Throw it out.`,
      });
      return;
    }
    days.forEach(({ key }) => {
      if (key <= cookedOn || key > eatBy || (today && key < today)) return;
      add(key, {
        id: `fridge:${item.id}`,
        kind: 'fridge',
        itemId: item.id,
        name,
        urgent: key === eatBy,
        text:
          key === eatBy
            ? `${name}${portion}: today is the last day to eat it.`
            : `${name}${portion}, eat by ${dayLabel(eatBy)}.`,
      });
    });
  });

  const meals = entries
    .filter((e) => e && e.date && e.status !== 'skipped')
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const paired = new Set();

  meals.forEach((first, i) => {
    if (paired.has(first.id)) return;
    const second = meals
      .slice(i + 1)
      .find((m) => m.date > first.date && m.status !== 'cooked' && sameDish(first, m));
    const life = leftoverLife(first.recipeName, { servings: first.servings });
    if (!second || !life.keeps) return;
    paired.add(second.id);
    // Once cooked, only what was put away is real, and the fridge note says
    // it; leftovers that were never saved, or are finished, promise nothing.
    if (first.status === 'cooked') return;
    const gap = daysFrom(first.date, second.date);
    const eatBy = addDays(first.date, life.days);
    if (gap <= life.days) {
      plan(first.date, {
        id: `twice:${first.id}`,
        kind: 'planned',
        entryId: first.id,
        text: `Cook once for ${weekdayOf(second.date)} too: make ${servingsText(
          (Number(first.servings) || 0) + (Number(second.servings) || 0)
        )}. The rest keeps until ${dayLabel(eatBy)}.`,
      });
      plan(second.date, {
        id: `twice:${second.id}`,
        kind: 'planned',
        entryId: second.id,
        text: `Leftovers from ${weekdayOf(first.date)}'s ${first.recipeName} are good until ${dayLabel(eatBy)}.`,
      });
    } else if (life.freezer) {
      plan(first.date, {
        id: `twice:${first.id}`,
        kind: 'planned',
        entryId: first.id,
        text: `${weekdayOf(second.date)} is past the ${life.days} days ${first.recipeName} keeps in the fridge. Freeze that share by ${dayLabel(addDays(first.date, 1))}.`,
      });
    }
  });

  meals.forEach((meal) => {
    if (meal.status !== 'planned' && meal.status) return;
    if (paired.has(meal.id) || notes[meal.date]?.some((n) => n.entryId === meal.id)) return;
    const extra = (Number(meal.servings) || 0) - (Number(defaultServings) || 0);
    if (extra < 2) return;
    const kept = leftoverPlan(meal.recipeName, meal.date, { servings: meal.servings });
    if (!kept.keeps) return;
    plan(meal.date, {
      id: `extra:${meal.id}`,
      kind: 'planned',
      entryId: meal.id,
      text: `${meal.recipeName} makes ${servingsText(extra)} more than you usually eat. They keep until ${dayLabel(kept.eatBy)}.${
        kept.freezeHint ? ` ${kept.freezeHint}` : ''
      }`,
    });
  });

  return notes;
};

/**
 * Which planned meals eat what an earlier one made: the same dish later in the
 * week, within its fridge life. The week board draws these as trails.
 *
 * @param {Array} entries - the week's meals
 * @returns {Array<{ from: string, to: string, servings: number, done: boolean }>}
 */
export const leftoverTrails = (entries = []) => {
  const meals = entries
    .filter((e) => e && e.date && e.status !== 'skipped')
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const taken = new Set();
  const trails = [];
  meals.forEach((first, i) => {
    if (taken.has(first.id)) return;
    const life = leftoverLife(first.recipeName, { servings: first.servings });
    if (!life.keeps) return;
    const lastDay = addDays(first.date, life.days);
    meals.slice(i + 1).forEach((later) => {
      if (taken.has(later.id) || later.date <= first.date || later.date > lastDay) return;
      if (!sameDish(first, later)) return;
      taken.add(later.id);
      trails.push({
        from: first.id,
        to: later.id,
        servings: Math.max(1, Math.round(Number(later.servings) || 1)),
        done: later.status === 'cooked',
      });
    });
  });
  return trails;
};
