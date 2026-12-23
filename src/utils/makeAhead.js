// src/utils/makeAhead.js
// A night with more cooking than time: what can be done on an earlier day.
//
// The load is hands-on minutes (src/utils/cookingTimeline.js handsOnMinutes),
// because waiting is free: a three-hour braise with half an hour of work is a
// half-hour job (the guide's 1.4). A weeknight has about an hour of it, a
// weekend day two.
//
// What moves is what the guide's 5.1 and 6.1 say holds, and only that:
//   - the whole dish, for braises, stews, chili, curries and soups (3 days,
//     and better for it), or assembled the day before for a casserole
//   - doughs and pastry (3 days in the fridge)
//   - sauces, vinaigrettes and dressings made on their own (3 days)
//   - marinades (the night before), never for fish
//   - desserts that set or hold: cheesecake, custards, mousse, pie (2 days)
//   - caramelized onions (5 days), par-boiled potatoes and blanched green
//     vegetables (the day before), grains other than rice (3 days)
//
// Never chopping, measuring or anything about salt and spices (6.3), and
// never what spoils when done ahead: dressing a salad, frying, pasta, fish (6.4).
//
// Pure: day keys in, suggestions out.

import { instructionSteps } from './instructionSteps';
import { handsOnMinutes, stepTask } from './cookingTimeline';
import { addDays, weekdayOf } from './leftovers';

/** Hands-on minutes a day has: an hour on a weeknight, two at the weekend. */
export const WEEKNIGHT_MINUTES = 60;
export const WEEKEND_MINUTES = 120;

export const dayCapacity = (key) => {
  const [y, m, d] = String(key).split('-').map(Number);
  const weekday = new Date(y, (m || 1) - 1, d || 1).getDay();
  return weekday === 0 || weekday === 6 ? WEEKEND_MINUTES : WEEKNIGHT_MINUTES;
};

const nameOf = (recipe) => `${recipe?.name || ''} ${(recipe?.tags || []).join(' ')}`.toLowerCase();

const NOT_AHEAD =
  /\b(fish|salmon|cod|tilapia|halibut|shrimp|prawns?|scallops?|fried|tempura|salad)\b/;
const WHOLE_DISH =
  /\b(stew|braise|braised|chili|chilli|curry|soup|chowder|ragu|ragù|bolognese|pot roast|pulled pork)\b/;
const ASSEMBLE =
  /\b(lasagna|lasagne|enchiladas|casserole|mac and cheese|macaroni and cheese|baked ziti|shepherd'?s pie|cottage pie|pot pie|chicken pie|steak pie|meat pie|strata)\b/;
// Sweet ones only: a savory pie or tart is assembled, or made on the night.
const DESSERT =
  /\b(cheesecake|panna cotta|custard|mousse|pots? de cr[eè]me|tiramisu|trifle|(rice|bread|chocolate|banana) pudding|(apple|cherry|peach|berry|blueberry|pumpkin|pecan|key lime|lemon|chocolate|cream|fruit|custard|plum|pear|rhubarb) (pie|tart))\b/;

/** Step-level components, checked in order, one tip per component. */
const STEP_COMPONENTS = [
  {
    key: 'dough',
    test: /\b(dough|pastry|pie crust)\b/i,
    also: /\b(make|mix|combine|knead|stir|prepare|form|pulse|cut in|work)\b/i,
    title: 'Make the dough',
    keeps: 3,
    detail: 'It keeps 3 days in the fridge and tastes better for the rest.',
  },
  {
    key: 'sauce',
    test: /\b(sauce|vinaigrette|dressing|glaze|pesto|salsa|marinara)\b/i,
    also: /\b(make|whisk|stir together|combine|mix|blend|simmer|cook|prepare|puree|purée)\b/i,
    // Using it is the day's work: tossing, drizzling, dressing.
    not: /\b(toss|drizzle|dress|pour over|spoon over|coat|serve|garnish|top with)\b/i,
    title: 'Make the sauce',
    keeps: 3,
    detail: 'Keep it covered in the fridge for up to 3 days and warm it while the rest cooks.',
  },
  {
    key: 'marinade',
    test: /\b(marinate|marinade|marinating)\b/i,
    title: 'Marinate it',
    keeps: 1,
    detail: 'Overnight in the fridge does more than half an hour on the night.',
  },
  {
    key: 'onions',
    test: /\bcarameli[sz](e|ed|ing)\b/i,
    title: 'Caramelize the onions',
    keeps: 5,
    detail: 'They take most of an hour and keep 5 days in the fridge.',
  },
  {
    key: 'potatoes',
    test: /\bpar-?boil/i,
    title: 'Par-boil the potatoes',
    keeps: 1,
    detail: 'Rough them up, chill them, and roast them on the day.',
  },
  {
    key: 'blanch',
    test: /\bblanch/i,
    title: 'Blanch the vegetables',
    keeps: 1,
    detail: 'Dry them well. They reheat in 3 to 5 minutes.',
  },
  {
    key: 'grains',
    test: /\b(quinoa|farro|barley|bulgur|freekeh)\b/i,
    also: /\b(cook|simmer|boil)\b/i,
    title: 'Cook the grains',
    keeps: 3,
    detail: 'Spread them on a tray to cool, then keep them up to 3 days.',
  },
];

/** Steps a component is made of, never chopping alone. */
const CHOP_ONLY = /^\W*(chop|dice|mince|slice|julienne|grate|shred|peel|trim|cut|measure)\b/i;

/**
 * A step that only cuts or measures: it starts with a knife verb, and what
 * follows does none of the component's own work ("Cut in the butter to form
 * a dough" makes the dough; "Chop the onions for the sauce" is chopping).
 */
const onlyChopping = (step, component) => {
  if (!CHOP_ONLY.test(step)) return false;
  const rest = step.replace(CHOP_ONLY, ' ');
  return !(component.also || component.test).test(rest);
};

/** Hands-on minutes of a few steps. */
const stepsMinutes = (steps) =>
  Math.round(steps.reduce((sum, s) => sum + stepTask(s).minutes * stepTask(s).attention, 0));

/**
 * What in one recipe can be done on an earlier day, best saving first.
 *
 * @returns {Array<{ key, title, detail, saves: number, keeps: number }>}
 *   keeps: the most days ahead it can be done.
 */
export const makeAheadParts = (recipe) => {
  const name = nameOf(recipe);
  if (!recipe || NOT_AHEAD.test(name)) return [];
  const steps = instructionSteps(recipe.instructions);
  const total = handsOnMinutes(recipe);

  if (WHOLE_DISH.test(name)) {
    return [
      {
        key: 'whole',
        title: `Make the ${String(recipe.name).replace(/^the /i, '')}`,
        detail: 'It keeps 3 days in the fridge and tastes better the next day. Reheat it gently.',
        saves: Math.max(0, total - 10),
        keeps: 3,
      },
    ];
  }
  if (ASSEMBLE.test(name)) {
    const prep = steps.filter((s) => !/\b(bake|baking|broil)\b/i.test(s));
    return [
      {
        key: 'assemble',
        title: `Assemble the ${recipe.name}`,
        detail: 'Cover it and keep it in the fridge. Bake it on the day, 15 to 20 minutes longer.',
        saves: stepsMinutes(prep),
        keeps: 1,
      },
    ];
  }
  if (DESSERT.test(name)) {
    return [
      {
        key: 'dessert',
        title: `Make the ${String(recipe.name).replace(/^the /i, '')}`,
        detail: 'It has to set or cool anyway, and keeps 2 days in the fridge.',
        saves: total,
        keeps: 2,
      },
    ];
  }

  const parts = [];
  STEP_COMPONENTS.forEach((component) => {
    const matching = steps.filter(
      (s) =>
        component.test.test(s) &&
        (!component.also || component.also.test(s)) &&
        (!component.not || !component.not.test(s)) &&
        !onlyChopping(s, component)
    );
    if (!matching.length) return;
    const saves = stepsMinutes(matching);
    // A wait that has to start ahead counts whatever it saves on the night,
    // and so does a long simmer: it frees a burner and an eye (6.1).
    const long = matching.reduce((sum, step) => sum + stepTask(step).minutes, 0) >= 15;
    const lead = component.key === 'marinade' || component.key === 'dough';
    if (saves < 5 && !lead && !long) return;
    parts.push({
      key: component.key,
      title: component.title,
      detail: component.detail,
      saves,
      keeps: component.keeps,
    });
  });
  return parts.sort((a, b) => b.saves - a.saves);
};

const isOpen = (entry) => entry && entry.status !== 'cooked' && entry.status !== 'skipped';

/**
 * The week's overloaded days, with what to do earlier.
 *
 * @param {object} week
 * @param {Array}  week.days         - [{ key, isPast }]
 * @param {object} week.entriesByDay - day key → entries
 * @param {Map}    week.recipesById
 * @param {string} [week.today]      - nothing is moved to a day before this
 * @returns {Object<string, { handsOn, capacity, tips: Array<{ id, entryId,
 *   recipeName, title, detail, saves, moveTo: string|null, when: string }> }>}
 *   Only days over capacity with something that can move.
 */
export const overloadedDays = ({ days = [], entriesByDay = {}, recipesById, today = null }) => {
  const recipeFor = (entry) =>
    (entry.recipeId && recipesById?.get?.(entry.recipeId)) || entry.newRecipe || null;
  const load = {};
  days.forEach(({ key }) => {
    load[key] = (entriesByDay[key] || [])
      .filter(isOpen)
      .reduce((sum, entry) => sum + handsOnMinutes(recipeFor(entry) || {}), 0);
  });

  const out = {};
  days.forEach(({ key, isPast }) => {
    const capacity = dayCapacity(key);
    if (isPast || (today && key < today) || load[key] <= capacity) return;

    const tips = [];
    (entriesByDay[key] || []).filter(isOpen).forEach((entry) => {
      const recipe = recipeFor(entry);
      makeAheadParts(recipe).forEach((part) => {
        tips.push({
          id: `${entry.id}:${part.key}`,
          entryId: entry.id,
          recipeName: entry.recipeName,
          title: part.title,
          detail: part.detail,
          saves: part.saves,
          keeps: part.keeps,
          key: part.key,
        });
      });
    });
    if (!tips.length) return;
    tips.sort((a, b) => b.saves - a.saves);

    // The nearest earlier day this week with room for it, from today on.
    tips.forEach((tip) => {
      let moveTo = null;
      for (let back = 1; back <= tip.keeps; back += 1) {
        const earlier = addDays(key, -back);
        if (!(earlier in load) || (today && earlier < today)) continue;
        if (load[earlier] + tip.saves <= dayCapacity(earlier)) {
          moveTo = earlier;
          break;
        }
      }
      if (moveTo) load[moveTo] += tip.saves;
      tip.moveTo = moveTo;
      // Within one week a weekday is unambiguous.
      tip.when = moveTo
        ? `on ${weekdayOf(moveTo)}`
        : tip.keeps === 1
          ? tip.key === 'marinade'
            ? 'the night before'
            : 'the day before'
          : `up to ${tip.keeps} days ahead`;
      delete tip.keeps;
      delete tip.key;
    });

    out[key] = { handsOn: load[key], capacity, tips };
  });
  return out;
};
