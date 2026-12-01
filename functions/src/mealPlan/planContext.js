// functions/src/mealPlan/planContext.js
// Everything the planner needs to know about one kitchen — roadmap 7.2.
//
// Pure date helpers plus a Firestore read that gathers expiring ingredients,
// preferences, dietary restrictions, the HelloFresh schedule, and the recipes
// available to cook.

const EXPIRING_WITHIN_DAYS = 7;

/** `YYYY-MM-DD` for a Date, in local time — the format meal plans use. */
const toDayKey = (date) => {
  const pad = (v) => String(v).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** Parse a `YYYY-MM-DD` key back into a local Date at midnight. */
const fromDayKey = (key) => {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

const isDayKey = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** The Monday of the week containing `date`. */
const startOfWeek = (date = new Date()) => {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
};

/** `days` consecutive day keys starting at `weekStart`. */
const weekDayKeys = (weekStart, days = 7) => {
  const start = fromDayKey(weekStart);
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return toDayKey(d);
  });
};

const normalize = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase();

const MIN_CONTAINMENT_LENGTH = 4;

/** Crude singular, matching src/hooks/useRecipeSuggestions.js. */
const singularize = (word) => {
  if (word.length < 3) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (/(ch|sh|ss|x|z)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
};

/**
 * Does a recipe ingredient refer to this kitchen item? The same three rules
 * as ingredientMatchesItem in src/hooks/useRecipeSuggestions.js: equal, equal
 * but for plural, or one contains the other (four letters or more, so "egg"
 * never matches "eggplant").
 */
function namesMatch(ingredientName, itemName) {
  const a = normalize(ingredientName);
  const b = normalize(itemName);
  if (!a || !b) return false;
  if (a === b || singularize(a) === singularize(b)) return true;
  if (a.length < MIN_CONTAINMENT_LENGTH || b.length < MIN_CONTAINMENT_LENGTH) return false;
  return a.includes(b) || b.includes(a);
}

/** Firestore Timestamp, ISO string, or Date — all become a Date, or null. */
const toDate = (value) => {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** Days until an item goes off — negative when it already has. */
const daysUntil = (value, now = new Date()) => {
  const date = toDate(value);
  if (!date) return null;
  return Math.ceil((date - now) / (1000 * 60 * 60 * 24));
};

const docsOf = (snapshot) => (snapshot?.docs || []).map((d) => ({ id: d.id, ...d.data() }));

/** Flatten the two shapes user preferences have been written in. */
const readPreferences = (profile = {}) => {
  const prefs = profile.preferences || {};
  const dietary = prefs.dietary || {};
  const mealPlan = prefs.mealPlan || {};
  const servings = Number(mealPlan.defaultServings) || Number(prefs.defaultServings);
  return {
    dietaryRestrictions: prefs.dietaryRestrictions || dietary.restrictions || [],
    allergies: dietary.allergies || [],
    dislikedIngredients: prefs.dislikedIngredients || dietary.dislikes || [],
    defaultServings: servings > 0 ? servings : 2,
  };
};

const WEEKDAY_NAMES = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  weds: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

/**
 * One delivery day, as a JS weekday (0 = Sunday), or null.
 *
 * SCHEMA_DOCUMENTATION.md documents `helloFresh.deliveryDay` as a name
 * ("monday"); a numeric `deliveryDays` list has also been used. Numbers follow
 * ISO weekdays (1 = Monday … 7 = Sunday), with 0 accepted for Sunday too.
 * Anything unrecognized is dropped rather than silently landing on Monday.
 */
const toWeekday = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const asNumber = Number(value);
  if (!Number.isNaN(asNumber) && typeof value !== 'boolean') {
    if (asNumber === 0 || asNumber === 7) return 0;
    if (asNumber >= 1 && asNumber <= 6) return asNumber;
    return null;
  }
  const name = normalize(value);
  return name in WEEKDAY_NAMES ? WEEKDAY_NAMES[name] : null;
};

/** HelloFresh delivery days, as day keys inside the planned week. */
const readHelloFresh = (profile = {}, dayKeys = []) => {
  const hf = profile.helloFresh || {};
  const active = Boolean(hf.enabled ?? hf.active ?? hf.linked);

  const configured = Array.isArray(hf.deliveryDays)
    ? hf.deliveryDays
    : [hf.deliveryDays ?? hf.deliveryDay];
  const weekdays = new Set(configured.map(toWeekday).filter((day) => day !== null));

  // Match on the day a key actually falls on, so this holds even when the week
  // does not start on a Monday.
  const deliveryDayKeys = dayKeys.filter((key) => weekdays.has(fromDayKey(key).getDay()));

  return {
    active,
    mealsPerWeek: Number(hf.mealsPerWeek) || 0,
    deliveryDayKeys,
  };
};

/**
 * Gather one user's planning context.
 *
 * Every recipe in the library is read: the planner filters them by the
 * cook's restrictions and kinds of food before anything is scored or sent to
 * the AI, so a cap here would only hide recipes that fit.
 *
 * @param {object} db      - firestore instance
 * @param {string} uid
 * @param {string} weekStart - `YYYY-MM-DD`
 * @param {number} days
 * @param {Date}   [now]
 * @param {object} [options] - from readOptions() (./options.js)
 */
async function collectPlanContext(db, uid, weekStart, days = 7, now = new Date(), options = {}) {
  const dayKeys = weekDayKeys(weekStart, days);
  const userRef = db.collection('users').doc(uid);

  const [profileSnap, inventorySnap, recipesSnap, entriesSnap] = await Promise.all([
    userRef.get(),
    userRef.collection('inventory').get(),
    db.collection('recipes').get(),
    userRef.collection('mealPlanEntries').get(),
  ]);

  const profile = profileSnap && profileSnap.exists ? profileSnap.data() : {};
  // Cooked leftovers (src/utils/leftovers.js) are meals, not ingredients a
  // recipe could be picked to use up. A half split off into the freezer
  // keeps the name but not `leftoverOf`, so the name counts too.
  const isLeftover = (item) =>
    Boolean(item.leftoverOf) ||
    [item.name, item.normalized].some((n) => /^leftover\b/.test(normalize(n)));
  const inventory = docsOf(inventorySnap)
    .filter((item) => !isLeftover(item))
    .map((item) => ({
      name: item.name,
      normalized: normalize(item.normalized || item.name),
      quantity: Number(item.quantity) || 0,
      unit: item.unit || '',
      // A staple ("Always Have") covers any amount and never expires.
      alwaysHave: item.alwaysHave === true,
      alsoCovers: Array.isArray(item.alsoCovers) ? item.alsoCovers.map(normalize) : [],
      // Meat in the freezer needs a night in the fridge first (prep-ahead tips).
      locationType: item.locationType || null,
      daysUntilExpiry: item.alwaysHave === true ? null : daysUntil(item.expiresAt, now),
    }));

  const expiring = inventory
    .filter((item) => item.daysUntilExpiry !== null && item.daysUntilExpiry <= EXPIRING_WITHIN_DAYS)
    .sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);

  const recipes = docsOf(recipesSnap).map((recipe) => ({
    id: recipe.id,
    name: recipe.name || recipe.title || 'Untitled recipe',
    servings: Number(recipe.servings) || 2,
    difficulty: recipe.difficulty || 'medium',
    tags: recipe.tags || [],
    timesCooked: Number(recipe.timesCooked) || 0,
    prepTime: recipe.prepTime ?? null,
    cookTime: recipe.cookTime ?? null,
    ingredients: (recipe.ingredients || []).map((ingredient) => ({
      name: ingredient.name ?? '',
      normalized: normalize(ingredient.normalized || ingredient.name),
      quantity: Number(ingredient.quantity) || 0,
      unit: ingredient.unit || '',
    })),
  }));

  const weekEntries = docsOf(entriesSnap).filter((entry) => dayKeys.includes(entry.date));
  const helloFresh = readHelloFresh(profile, dayKeys);

  // Days that already have a dinner the planner must leave alone: a HelloFresh
  // delivery, a meal scheduled by hand, a waste-prevention pick, or a meal from
  // a previous generation that has already been cooked.
  //
  // The one exception is this week's own uncooked AI meals — regenerating
  // replaces exactly those (see generatePlan in src/hooks/useMealPlan.js), so
  // treating them as taken would make a second "Generate plan" find no room.
  const replacedByRegeneration = (entry) =>
    entry.source === 'ai' && entry.planId === weekStart && entry.status !== 'cooked';

  const takenDays = [
    ...new Set(
      weekEntries
        .filter(
          (entry) =>
            entry.mealType === 'dinner' &&
            entry.status !== 'skipped' &&
            !replacedByRegeneration(entry)
        )
        .map((entry) => entry.date)
    ),
  ];

  const preferences = readPreferences(profile);
  const dayOptions = options.days || {};
  const skippedDays = dayKeys.filter((key) => dayOptions[key]?.skip);
  const openDays = dayKeys.filter((key) => !takenDays.includes(key) && !skippedDays.includes(key));
  const fallbackServings = options.defaultServings || preferences.defaultServings;
  const servingsByDay = Object.fromEntries(
    dayKeys.map((key) => [key, dayOptions[key]?.servings || fallbackServings])
  );

  // Extra restrictions for one day (a guest who does not eat beef), on top of
  // the week's. Only days that have some are listed.
  const restrictionsByDay = Object.fromEntries(
    dayKeys
      .map((key) => [key, dayOptions[key]?.restrictions || []])
      .filter(([, list]) => list.length)
  );

  return {
    weekStart,
    // Today, so the planner can tell how far into the week each day is.
    today: toDayKey(now),
    dayKeys,
    openDays,
    takenDays,
    skippedDays,
    servingsByDay,
    restrictionsByDay,
    options: {
      kinds: options.kinds || [],
      restrictions: options.restrictions || [],
      avoid: options.avoid || [],
    },
    preferences: { ...preferences, defaultServings: fallbackServings },
    helloFresh,
    inventory,
    expiring,
    recipes,
    // The week's meals, and whether each stays (a regeneration replaces this
    // week's uncooked AI meals). The planner reads what kept ones buy.
    existingEntries: weekEntries.map((entry) => ({
      date: entry.date,
      mealType: entry.mealType,
      recipeName: entry.recipeName,
      source: entry.source,
      status: entry.status || 'planned',
      kept: !replacedByRegeneration(entry),
      usesIngredients: Array.isArray(entry.usesIngredients) ? entry.usesIngredients : [],
    })),
  };
}

module.exports = {
  collectPlanContext,
  toDayKey,
  fromDayKey,
  isDayKey,
  startOfWeek,
  weekDayKeys,
  normalize,
  namesMatch,
  singularize,
  daysUntil,
  readPreferences,
  readHelloFresh,
  toWeekday,
  EXPIRING_WITHIN_DAYS,
};
