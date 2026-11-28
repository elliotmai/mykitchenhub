// functions/src/board/prepAhead.js
// "Do this ahead": steps that save real effort later in the week.
//
// A tip is only worth reading if it moves work to a better time or does it
// once instead of twice: thaw the beef the night before, brown all the ground
// beef in one pan for two dinners, marinate overnight, blind-bake a crust the
// day before, start a dough so it can rise, cook one pot of rice for two
// meals, soak dried beans. Chopping, measuring and anything about salt or
// spices is not a tip, and is never suggested.
//
// The CommonJS twin of src/utils/prepAhead.js, for the meal planner.
// src/hooks/__tests__/shoppingList.contract.test.js checks the two give the
// same tips: a change here belongs there too, in the same commit.

const { cleanIngredientName, ingredientKey } = require('./ingredientMeasure');

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const dayName = (key) => {
  const [y, m, d] = String(key).split('-').map(Number);
  return WEEKDAYS[new Date(y, (m || 1) - 1, d || 1).getDay()];
};

const dayBefore = (key) => {
  const [y, m, d] = String(key).split('-').map(Number);
  return WEEKDAYS[(new Date(y, (m || 1) - 1, d || 1).getDay() + 6) % 7];
};

const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The local day `n` days before a YYYY-MM-DD local day, as a Date. */
const daysBefore = (key, n) => {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, (m || 1) - 1, (d || 1) - n);
};

/** That day as YYYY-MM-DD. */
const daysBeforeKey = (key, n) => {
  const date = daysBefore(key, n);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/**
 * That day as a cook reads it on the calendar, "Sat, Nov 21": a weekday
 * alone is wrong a week out (7 days before Thursday is a Thursday).
 */
const daysBeforeLabel = (key, n) => {
  const date = daysBefore(key, n);
  return `${WEEKDAYS[date.getDay()].slice(0, 3)}, ${MONTHS[date.getMonth()]} ${date.getDate()}`;
};

const POUNDS_PER = {
  lb: 1,
  lbs: 1,
  pound: 1,
  pounds: 1,
  oz: 1 / 16,
  ounce: 1 / 16,
  ounces: 1 / 16,
  kg: 2.2,
  g: 0.0022,
  gram: 0.0022,
  grams: 0.0022,
};

/** An ingredient's weight in pounds, or null when it is not given by weight. */
const poundsOf = (ingredient) => {
  const per =
    POUNDS_PER[
      String(ingredient?.unit || '')
        .toLowerCase()
        .trim()
    ];
  const quantity = Number(ingredient?.quantity) || 0;
  return per && quantity > 0 ? quantity * per : null;
};

/**
 * Thawing in the fridge (USDA): a day per 4 to 5 pounds for a big piece, a
 * night for anything smaller. Then it keeps 1 to 2 days (poultry, ground
 * meat, fish, sausage) or 3 to 5 (roasts, chops, steaks) before cooking.
 */
const SHORT_LIFE =
  /\b(chicken|turkey|duck|ground|sausage|bratwurst|brat|shrimp|prawns?|scallops?|fish|salmon|cod|tilapia|halibut|tuna|mahi)\b/;
const thawPlan = (key, ingredient) => {
  const pounds = poundsOf(ingredient);
  const days = pounds && pounds > 5 ? Math.ceil(pounds / 4.5) : 1;
  return { days, pounds, keeps: SHORT_LIFE.test(key) ? '1 to 2 days' : '3 to 5 days' };
};

/** Raw meat and fish: the things that sit in a freezer and need a night to thaw. */
const PROTEIN =
  /\b(beef|steak|chuck|brisket|sirloin|ribeye|roast|chicken|turkey|pork|ham|sausage|bratwurst|brat|bacon|lamb|veal|ribs?|chops?|cutlets?|tenderloin|shrimp|prawns?|scallops?|fish|salmon|cod|tilapia|halibut|tuna|mahi)\b/;
/** Already cooked or shelf-stable, so nothing to thaw. */
const NOT_RAW = /\b(broth|stock|bouillon|bits|deli|jerky|soup|gravy|seasoning|base|cured)\b/;
const GROUND_MEAT =
  /^ground (beef|turkey|pork|chicken|lamb)$|^ground (beef|turkey|pork|chicken|lamb) /;
const RICE = /\b(rice)\b/;
const NOT_COOKED_RICE =
  /\b(instant|minute|rice vinegar|rice wine|rice noodle|rice paper|rice flour)\b/;
const CRUST = /\b(pie crust|pie shell|pastry shell|tart shell|pie dough|pastry)\b/;
const DRIED_BEANS =
  /\bdried (black |pinto |kidney |navy |great northern |white |cannellini )?beans?\b|\bdry beans?\b/;

const keyOf = (ingredient) => ingredientKey(ingredient?.normalized || ingredient?.name);

const instructionsOf = (recipe) =>
  (Array.isArray(recipe?.instructions) ? recipe.instructions : [recipe?.instructions])
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

const amount = (items) => {
  const units = new Set(items.map((i) => String(i.unit || '').toLowerCase()));
  if (units.size !== 1) return '';
  const total = items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
  const unit = [...units][0];
  if (!total || !unit) return '';
  return `${Math.round(total * 100) / 100} ${unit} of `;
};

const listNames = (names) =>
  names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * Prep-ahead tips for the meals still to cook, soonest first.
 *
 * @param {Array}  entries   meal plan entries ({ id, date, recipeName, recipeId, usesIngredients, status })
 * @param {object} [options]
 * @param {Array}  [options.inventory]  inventory items; ones with locationType "freezer" need thawing
 * @param {object} [options.recipesById] recipes by id, to read their steps (marinate, rise, blind-bake)
 * @param {number} [options.limit]  most tips to return (default 4)
 * @returns {Array<{group, title, detail, entryIds, entryDates, leadDays?}>} leadDays: a
 *   thaw that starts that many days before the meal, sorted by its start
 */
const prepAheadTips = (entries = [], { inventory = [], recipesById = {}, limit = 4 } = {}) => {
  const meals = entries
    .filter((e) => e && e.status !== 'cooked' && e.status !== 'skipped' && e.date)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const frozen = new Set(
    inventory
      .filter((item) => item && item.locationType === 'freezer' && item.alwaysHave !== true)
      .map((item) => ingredientKey(item.normalized || item.name))
      .filter(Boolean)
  );
  const isFrozen = (key, name) =>
    /\bfrozen\b/.test(String(name || '').toLowerCase()) ||
    frozen.has(key) ||
    [...frozen].some((f) => f.length > 3 && (key.endsWith(` ${f}`) || f.endsWith(` ${key}`)));

  const tips = [];
  const add = (tip) => {
    if (!tips.some((t) => t.group === tip.group)) tips.push(tip);
  };
  const ids = (list) => list.map((m) => m.id).filter(Boolean);

  // Several meals that share one batch job: brown the ground meat once, cook
  // one pot of rice.
  const shared = (test, exclude) => {
    const byKey = new Map();
    meals.forEach((meal) => {
      (meal.usesIngredients || []).forEach((ingredient) => {
        const key = keyOf(ingredient);
        if (!key || !test.test(key) || (exclude && exclude.test(key))) return;
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push({ meal, ingredient });
      });
    });
    return [...byKey.entries()].filter(
      ([, uses]) =>
        new Set(uses.map((u) => u.meal.date)).size >= 2 &&
        new Set(uses.map((u) => u.meal.recipeName)).size >= 2
    );
  };

  shared(GROUND_MEAT).forEach(([key, uses]) => {
    const names = [...new Set(uses.map((u) => u.meal.recipeName))];
    const first = uses[0].meal.date;
    add({
      group: `brown:${key}`,
      title: `Brown all the ${key} at once`,
      detail: `Cook ${amount(uses.map((u) => u.ingredient))}${key} in one pan on ${dayName(first)} for ${listNames(names)}, and keep the rest in the fridge for later in the week.`,
      entryIds: ids(uses.map((u) => u.meal)),
      entryDates: [...new Set(uses.map((u) => u.meal.date))],
    });
  });

  meals.forEach((meal) => {
    // A new AI recipe carries its steps on the meal itself.
    const recipe = (meal.recipeId && recipesById[meal.recipeId]) || meal.newRecipe || null;
    const steps = instructionsOf(recipe);
    const ingredients = meal.usesIngredients || [];
    const keys = ingredients.map(keyOf).filter(Boolean);
    const when = dayName(meal.date);
    const night = dayBefore(meal.date);
    const base = { entryIds: ids([meal]), entryDates: [meal.date] };

    ingredients.forEach((ingredient) => {
      const key = keyOf(ingredient);
      if (!key || !PROTEIN.test(key) || NOT_RAW.test(key)) return;
      if (!isFrozen(key, ingredient.name)) return;
      const thaw = thawPlan(key, ingredient);
      const start =
        thaw.days === 1
          ? `${night} night`
          : `the morning of ${daysBeforeLabel(meal.date, thaw.days)}`;
      const size =
        thaw.days > 1
          ? ` At ${Math.round(thaw.pounds)} lb it needs ${thaw.days} days in the fridge.`
          : '';
      add({
        ...base,
        group: `thaw:${key}:${meal.date}`,
        title: `Thaw the ${cleanIngredientName(ingredient.name) || key} for ${meal.recipeName}`,
        detail: `Move it from the freezer to the fridge on ${start}, so it is ready to cook on ${when}.${size} Once thawed it keeps ${thaw.keeps}. Short on time: a sealed bag in cold water, changed every 30 minutes, takes about 30 minutes a pound, then cook it straight away.`,
        ...(thaw.days > 1 ? { leadDays: thaw.days } : {}),
      });
    });

    if (/\bmarinat/.test(steps) || keys.some((k) => /\bmarinade\b/.test(k))) {
      add({
        ...base,
        group: `marinate:${meal.date}`,
        title: `Marinate ahead for ${meal.recipeName}`,
        detail: `Put it in the marinade on ${night} night. Overnight in the fridge gives more flavour than the half hour the recipe can spare on ${when}.`,
      });
    }

    if (
      /\b(blind[- ]bake|blind[- ]baking|pre-?bake|par-?bake)\b/.test(steps) ||
      keys.some((k) => CRUST.test(k))
    ) {
      add({
        ...base,
        group: `crust:${meal.date}`,
        title: `Bake the crust ahead for ${meal.recipeName}`,
        detail: `Blind-bake it on ${night} and keep it covered at room temperature, so ${when} is just the filling.`,
      });
    }

    if (
      /\b(let (it )?rise|until doubled|proof|punch (it )?down)\b/.test(steps) ||
      (keys.some((k) => /\byeast\b/.test(k)) && /\bdough\b/.test(steps))
    ) {
      add({
        ...base,
        group: `dough:${meal.date}`,
        title: `Start the dough ahead for ${meal.recipeName}`,
        detail: `Mix it on ${night} and let it rise slowly in the fridge overnight. Bring it to room temperature for an hour before ${when}'s dinner.`,
      });
    }

    if (keys.some((k) => DRIED_BEANS.test(k)) || /\bsoak(ed)? (the )?beans\b/.test(steps)) {
      add({
        ...base,
        group: `soak:${meal.date}`,
        title: `Soak the beans for ${meal.recipeName}`,
        detail: `Cover them with water on ${night} night. Soaked beans cook in about half the time.`,
      });
    }
  });

  shared(RICE, NOT_COOKED_RICE).forEach(([key, uses]) => {
    const names = [...new Set(uses.map((u) => u.meal.recipeName))];
    add({
      group: `batch:${key}`,
      title: `Cook one big pot of ${key}`,
      detail: `Make enough on ${dayName(uses[0].meal.date)} for ${listNames(names)}. Cooked rice keeps four days in the fridge and fries better the next day.`,
      entryIds: ids(uses.map((u) => u.meal)),
      entryDates: [...new Set(uses.map((u) => u.meal.date))],
    });
  });

  // Soonest to act on first: a bird that takes a week in the fridge comes
  // ahead of tonight's marinade for an earlier dinner, so the limit never
  // hides the one tip that is already due.
  const actBy = (tip) => daysBeforeKey(tip.entryDates[0], tip.leadDays || 0);
  return tips
    .map((tip, i) => ({ tip, i, key: actBy(tip) }))
    .sort((a, b) => a.key.localeCompare(b.key) || a.i - b.i)
    .map(({ tip }) => tip)
    .slice(0, limit);
};

/**
 * Is a tip someone else wrote (the AI, or an older planner) one worth
 * showing? Chopping, measuring and seasoning are not prep worth planning.
 */
const isUsefulPrepTip = (tip) => {
  const text = `${tip?.title || ''} ${tip?.detail || ''}`.toLowerCase();
  if (!tip?.title) return false;
  if (/^prep .+ once$/.test(String(tip.title).toLowerCase().trim())) return false;
  return !/\b(chop|chopping|chopped|dice|dicing|mince|mincing|slice|slicing|measure|measuring|peel|peeling|salt|pepper|spices?|seasonings?)\b/.test(
    text
  );
};

module.exports = { prepAheadTips, isUsefulPrepTip };
