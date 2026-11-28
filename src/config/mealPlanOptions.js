// src/config/mealPlanOptions.js
// The choices "Plan my week" offers, and their defaults.
//
// The ids are what the planner understands (functions/src/mealPlan/options.js
// holds the matching rules); keep the two lists in step. Restrictions use the
// meat and allergen labels every recipe carries.

export const RESTRICTION_OPTIONS = [
  { id: 'vegetarian', label: 'Vegetarian', group: 'diet' },
  { id: 'no-beef', label: 'No beef', group: 'meat' },
  { id: 'no-pork', label: 'No pork', group: 'meat' },
  { id: 'no-poultry', label: 'No chicken or turkey', group: 'meat' },
  { id: 'no-fish', label: 'No fish', group: 'meat' },
  { id: 'no-shellfish', label: 'No shellfish', group: 'meat' },
  { id: 'no-lamb', label: 'No lamb', group: 'meat' },
  { id: 'dairy-free', label: 'Dairy-free', group: 'allergen' },
  { id: 'egg-free', label: 'Egg-free', group: 'allergen' },
  { id: 'gluten-free', label: 'Gluten-free', group: 'allergen' },
  { id: 'nut-free', label: 'Nut-free', group: 'allergen' },
  { id: 'soy-free', label: 'Soy-free', group: 'allergen' },
  { id: 'sesame-free', label: 'Sesame-free', group: 'allergen' },
];

export const FOOD_KIND_OPTIONS = [
  { id: 'american', label: 'American' },
  { id: 'italian', label: 'Italian' },
  { id: 'mexican', label: 'Mexican' },
  { id: 'asian', label: 'Asian' },
  { id: 'indian', label: 'Indian' },
  { id: 'mediterranean', label: 'Mediterranean' },
  { id: 'comfort', label: 'Comfort food' },
  { id: 'pasta', label: 'Pasta' },
  { id: 'soup', label: 'Soups' },
  { id: 'salad', label: 'Salads' },
  { id: 'chicken', label: 'Chicken' },
  { id: 'beef', label: 'Beef' },
  { id: 'pork', label: 'Pork' },
  { id: 'seafood', label: 'Seafood' },
  { id: 'vegetarian', label: 'Meatless' },
  { id: 'quick', label: 'Quick' },
];

export const MIN_SERVINGS = 1;
export const MAX_SERVINGS = 20;

/** What a cook who never opened Settings gets. */
export const MEAL_PLAN_DEFAULTS = Object.freeze({
  defaultServings: 2,
  restrictions: [],
  kinds: [],
  avoid: [],
  useAI: false,
  // JS weekdays (0 = Sunday) left unplanned unless the cook ticks them.
  skipWeekdays: [],
});

const known = (list, options) => {
  const ids = new Set(options.map((o) => o.id));
  return [...new Set((Array.isArray(list) ? list : []).filter((id) => ids.has(id)))];
};

export const clampServings = (value, fallback = MEAL_PLAN_DEFAULTS.defaultServings) => {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < MIN_SERVINGS) return fallback;
  return Math.min(n, MAX_SERVINGS);
};

/** "olives, Mushrooms ," → ["olives", "mushrooms"] */
export const parseAvoid = (value) => {
  const list = Array.isArray(value) ? value : String(value ?? '').split(',');
  return [
    ...new Set(
      list
        .map((v) =>
          String(v ?? '')
            .trim()
            .toLowerCase()
        )
        .filter(Boolean)
    ),
  ].slice(0, 30);
};

/** The cook's saved meal plan defaults, filled in and tidied. */
export const readMealPlanPrefs = (profile) => {
  const saved = profile?.preferences?.mealPlan || {};
  return {
    defaultServings: clampServings(saved.defaultServings),
    restrictions: known(saved.restrictions, RESTRICTION_OPTIONS),
    kinds: known(saved.kinds, FOOD_KIND_OPTIONS),
    avoid: parseAvoid(saved.avoid),
    useAI: Boolean(saved.useAI),
    skipWeekdays: [
      ...new Set(
        (Array.isArray(saved.skipWeekdays) ? saved.skipWeekdays : [])
          .map(Number)
          .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      ),
    ].sort(),
  };
};

export const WEEKDAY_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
