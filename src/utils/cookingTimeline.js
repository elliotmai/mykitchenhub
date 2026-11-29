// src/utils/cookingTimeline.js
// When to start each step so everything is ready at once.
//
// The chef's method (the guide's 5.6), small enough for a home kitchen:
//
//   1. Every recipe step becomes a task: how long (read from the step, or a
//      default for the verb, flagged as a guess), how much of the cook it
//      needs (hands-on, check now and then, walk away), and what it ties up
//      (the oven at a temperature, a burner). Plating is added to each dish.
//   2. Each dish gets a hold tolerance: a stew waits an hour happily, pasta
//      twenty minutes, a dressed salad or seared fish not at all. The dishes
//      that cannot wait are placed nearest the serve time.
//   3. Tasks are placed as late as they can go (backward from serve time), so
//      nothing sits around, subject to: one cook's hands at a time, one oven
//      temperature at a time (within 25°F), two dishes in the oven, four
//      burners.
//   4. The oven is heated before each run of oven work, and turned up or down
//      between temperatures.
//   5. The plan reads by phase (the day before, earlier in the day, the last
//      two hours, the last 30 minutes), with the longest wait called out
//      first, because it is the one people miss.
//
// Durations a recipe does not state are estimates and say so ("about").
// Pure: dates in, dates out. No clock is read here.

import { instructionSteps } from '../hooks/useRecipes';
import { stepMinutes } from '../timers/timerLogic';

const MINUTE = 60 * 1000;

/** Walk away: it gets on with it. */
const UNATTENDED =
  /\b(marinate|marinating|chill|chilling|refrigerate|refrigerating|freeze|rise|rising|proof|proofing|rest|resting|cool|cooling|soak|soaking|thaw|thawing|set aside|let (?:it |them )?(?:sit|stand))\b/i;
/** Look in now and then. */
const CHECK =
  /\b(bake|baking|roast|roasting|simmer|simmering|braise|braising|boil|boiling|steam|steaming|slow[- ]cook|pressure[- ]cook|broil|broiling|poach|poaching|reduce)\b/i;
/** In the oven. */
const OVEN = /\b(bake|baking|roast|roasting|broil|broiling|oven)\b/i;
/** On the hob. */
const BURNER =
  /\b(simmer|simmering|boil|boiling|saut[eé]|sear|searing|fry|frying|brown|skillet|frying pan|saucepan|pot|wok|stir-?fry|steam|poach|reduce|melt|toast)\b/i;
const TEMP = /(\d{3})\s*°?\s*(?:degrees\s*)?([FC])\b/i;

/** "425°F" or "220C" in a step: in °F for comparing, and as the recipe wrote it. */
const readTemp = (text) => {
  const m = TEMP.exec(String(text ?? ''));
  if (!m) return null;
  const value = Number(m[1]);
  const celsius = m[2].toUpperCase() === 'C';
  return {
    f: celsius ? Math.round((value * 9) / 5 / 5 + 32 / 5) * 5 : value,
    text: `${value}°${celsius ? 'C' : 'F'}`,
  };
};
const OVERNIGHT = /\bovernight\b/i;
const PREHEAT_ONLY = /^\W*(?:pre-?heat|heat) (?:the )?oven\b[^.]*\.?\s*$/i;

/** Minutes for a step that does not say, by what it does. All estimates. */
const DEFAULT_MINUTES = [
  [/\b(chop|dice|mince|slice|julienne|grate|shred|peel|trim|cut|prep)\b/i, 10],
  [/\b(marinate|marinating)\b/i, 30],
  [/\b(rise|proof)\b/i, 60],
  [/\b(chill|refrigerate)\b/i, 30],
  [/\b(bake|roast)\b/i, 30],
  [/\b(braise)\b/i, 90],
  [/\b(simmer)\b/i, 20],
  [/\b(boil|bring .{0,30}to a boil)\b/i, 10],
  [/\b(sear|brown)\b/i, 8],
  [/\b(saut[eé]|fry|cook)\b/i, 8],
  [/\b(rest|cool)\b/i, 10],
  [/\b(whisk|mix|combine|stir|toss|season|blend)\b/i, 5],
  [/\b(serve|garnish|plate|top with|sprinkle)\b/i, 3],
];

/** How long a dish can wait once done, in minutes (the guide's hold table). */
const HOLDS = [
  [
    /\b(stew|braise|braised|soup|chili|chilli|curry|casserole|lasagna|mashed|gravy|polenta|rice|pilaf|beans|pie|cranberry|ragu|bolognese)\b/i,
    60,
  ],
  [
    /\b(roast(?:ed)? (?:vegetables|potatoes|carrots)|rolls|pasta|noodles|saut[eé]ed|gratin|bread)\b/i,
    20,
  ],
  [
    /\b(salad|risotto|souffl[eé]|steak|seared|fried|fries|tempura|fish|salmon|cod|shrimp|scallops|omelet|omelette|stir-?fry|carbonara)\b/i,
    5,
  ],
];

const HANDS_ON = 1;
const CHECKING = 0.2;
const ATTENTION_SLACK = 0.2;
const OVEN_SLOTS = 2;
const OVEN_TOLERANCE_F = 25;
const PREHEAT_MINUTES = 15;
const PLATE_MINUTES = 5;
const SEARCH_LIMIT_MINUTES = 48 * 60;

/** How long a dish holds once done. */
export const holdMinutes = (recipe) => {
  const name = `${recipe?.name ?? ''} ${(recipe?.tags || []).join(' ')}`;
  // Checked shortest first: "salmon with rice" cannot wait for the rice's sake.
  const ordered = [...HOLDS].sort((a, b) => a[1] - b[1]);
  const hit = ordered.find(([re]) => re.test(name));
  return hit ? hit[1] : 15;
};

/** One step as a task. */
export const stepTask = (text, { recipeTemp = null } = {}) => {
  const s = String(text ?? '').trim();
  const stated = stepMinutes(s);
  const overnight = OVERNIGHT.test(s) && !stated;
  let minutes = stated;
  let estimate = false;
  if (overnight) {
    // Evening to morning: started the night before, done by breakfast.
    minutes = 12 * 60;
    estimate = true;
  } else if (!minutes) {
    const hit = DEFAULT_MINUTES.find(([re]) => re.test(s));
    minutes = hit ? hit[1] : 5;
    estimate = true;
  }
  const attention = UNATTENDED.test(s) ? 0 : CHECK.test(s) ? CHECKING : HANDS_ON;
  const temp = readTemp(s) || recipeTemp;
  // "Roast 25 minutes" with the temperature given earlier in the recipe.
  const inOven = OVEN.test(s) && !/\b(out of|from) the oven\b/i.test(s);
  const oven = inOven ? temp?.f || 0 : null;
  const burner = oven === null && BURNER.test(s) && attention !== 0;
  return {
    text: s,
    minutes,
    estimate,
    attention,
    oven,
    ovenText: inOven && temp ? temp.text : null,
    burner,
    // A wait the cook must start hours ahead.
    lead: attention === 0 && minutes >= 120,
    ...(overnight ? { overnight: true } : {}),
  };
};

/** A recipe's tasks, plating included. Steps that only heat the oven are left out. */
export const recipeTasks = (recipe) => {
  const steps = instructionSteps(recipe?.instructions);
  const recipeTemp = steps.map(readTemp).find(Boolean) || null;
  const tasks = steps
    .filter((s) => !PREHEAT_ONLY.test(s))
    .map((s, n) => ({ ...stepTask(s, { recipeTemp }), step: n }));
  tasks.push({
    text: `Plate the ${String(recipe?.name || 'dish').toLowerCase()}`,
    minutes: PLATE_MINUTES,
    estimate: true,
    attention: HANDS_ON,
    oven: null,
    burner: false,
    lead: false,
    plate: true,
  });
  return tasks;
};

/**
 * The minutes of a recipe that need the cook: hands-on steps in full, a fifth
 * of the ones you look in on, none of the waits. From the steps when it has
 * them, else its prep time. This is the day's load (the guide's 1.4): a
 * three-hour braise with half an hour of work is a half-hour recipe.
 */
export const handsOnMinutes = (recipe) => {
  const steps = instructionSteps(recipe?.instructions);
  if (!steps.length) return Math.max(0, Number(recipe?.prepTime) || 0);
  return Math.round(
    recipeTasks(recipe).reduce((sum, task) => sum + task.minutes * task.attention, 0)
  );
};

const overlaps = (a, b) => a.start < b.end && b.start < a.end;

/** Can `task` run over [start, end) beside what is already placed? */
const fits = (task, start, end, placed, { cooks, burners }) => {
  const slot = { start, end };
  let attention = task.attention;
  let ovenDishes = 0;
  let hobs = task.burner ? 1 : 0;
  for (const other of placed) {
    if (!overlaps(slot, other)) continue;
    attention += other.attention;
    if (task.oven !== null && other.oven !== null && other.recipeKey !== task.recipeKey) {
      if (task.oven && other.oven && Math.abs(task.oven - other.oven) > OVEN_TOLERANCE_F) {
        return false;
      }
      ovenDishes += 1;
    }
    if (other.burner) hobs += 1;
  }
  if (task.attention > 0 && attention > cooks + ATTENTION_SLACK) return false;
  if (task.oven !== null && ovenDishes >= OVEN_SLOTS) return false;
  return hobs <= burners;
};

/** "Heat the oven to 425°F" before each run of oven work at one temperature. */
const ovenHeats = (placed) => {
  const runs = [];
  placed
    .filter((t) => t.oven !== null)
    .sort((a, b) => a.start - b.start)
    .forEach((t) => {
      const last = runs[runs.length - 1];
      if (
        last &&
        Math.abs(last.temp - t.oven) <= OVEN_TOLERANCE_F &&
        t.start <= last.end + PREHEAT_MINUTES
      ) {
        last.end = Math.max(last.end, t.end);
      } else {
        runs.push({ temp: t.oven, text: t.ovenText, start: t.start, end: t.end });
      }
    });
  return runs.map((run, n) => {
    const before = runs[n - 1];
    const hot = before && before.end > run.start - PREHEAT_MINUTES;
    return {
      text: !run.temp
        ? 'Heat the oven'
        : hot
          ? `Turn the oven ${run.temp > before.temp ? 'up' : 'down'} to ${run.text}`
          : `Heat the oven to ${run.text}`,
      minutes: PREHEAT_MINUTES,
      estimate: true,
      attention: 0,
      oven: run.temp,
      ovenText: run.text,
      burner: false,
      lead: false,
      heat: true,
      recipeKey: null,
      recipeName: '',
      start: run.start - PREHEAT_MINUTES,
      end: run.start,
    };
  });
};

const PHASES = [
  { key: 'dayBefore', label: 'The day before' },
  { key: 'earlier', label: 'Earlier in the day' },
  { key: 'last2h', label: 'The last 2 hours' },
  { key: 'last30', label: 'The last 30 minutes' },
];

const phaseOf = (start, serveAt) => {
  const day = new Date(serveAt);
  day.setHours(0, 0, 0, 0);
  if (start < day) return 'dayBefore';
  const before = (serveAt - start) / MINUTE;
  if (before > 120) return 'earlier';
  if (before > 30) return 'last2h';
  return 'last30';
};

/**
 * The timeline for a meal.
 *
 * @param {Array}  recipes   - recipe documents, each cooked once
 * @param {Date}   serveAt   - when everyone sits down
 * @param {object} [options] - { cooks = 1, burners = 4 }
 * @returns {{
 *   serveAt: Date, startAt: Date|null, tasks: Array, phases: Array,
 *   firstWait: object|null, warnings: string[], estimated: boolean
 * }}
 *   Each task: { text, recipeName, start: Date, end: Date, minutes, estimate,
 *   attention: 'hands-on'|'check'|'walk-away', where: string|null, phase }.
 */
export const buildTimeline = (recipes = [], serveAt, { cooks = 1, burners = 4 } = {}) => {
  const serve = new Date(serveAt);
  const options = { cooks, burners };
  const dishes = (Array.isArray(recipes) ? recipes : [])
    .filter(Boolean)
    .map((recipe, n) => ({
      key: recipe.id ?? `recipe-${n}`,
      name: recipe.name || 'Untitled recipe',
      hold: holdMinutes(recipe),
      tasks: recipeTasks(recipe),
    }))
    .filter((dish) => dish.tasks.length > 1);

  const warnings = [];
  const placed = [];
  // 8 am on the day of the meal, in minutes from serve time.
  const morning = new Date(serve);
  morning.setHours(8, 0, 0, 0);
  const morningOffset = Math.min(0, Math.round((morning - serve) / MINUTE));
  // Backward: each dish's next task from the end, and the latest it may finish.
  const cursor = dishes.map((dish) => ({ dish, next: dish.tasks.length - 1, latest: 0 }));

  // The dishes that cannot wait go nearest the table.
  cursor.sort((a, b) => a.dish.hold - b.dish.hold);

  while (cursor.some((c) => c.next >= 0)) {
    const open = cursor.filter((c) => c.next >= 0);
    // Latest finish first; ties to the dish that holds worst. A dish that
    // cannot wait gets its last cooking step ahead of other dishes' plating,
    // so the salad is dressed just before it goes out, not twenty minutes early.
    const urgency = (c) =>
      c.latest + (c.next === c.dish.tasks.length - 2 ? Math.max(0, 20 - c.dish.hold) : 0);
    open.sort((a, b) => urgency(b) - urgency(a) || a.dish.hold - b.dish.hold);
    const c = open[0];
    const task = { ...c.dish.tasks[c.next], recipeKey: c.dish.key, recipeName: c.dish.name };
    // "Overnight" is done by the morning of the meal, not just before it.
    let end = task.overnight ? Math.min(c.latest, morningOffset) : c.latest;
    const latest = end;
    // Earlier a minute at a time until the hands, oven and burners are free.
    while (!fits(task, end - task.minutes, end, placed, options)) {
      end -= 1;
      if (latest - end > SEARCH_LIMIT_MINUTES) {
        end = latest;
        warnings.push(`Could not fit "${task.text}" around everything else.`);
        break;
      }
    }
    // Done cooking, then waiting to be plated and for everyone to sit down:
    // food that waits longer than it holds is worth a word.
    if (task.plate) c.plateEnd = end;
    if (!task.plate && c.next === c.dish.tasks.length - 2) {
      const waits = Math.round(c.latest - end - (c.plateEnd ?? 0));
      if (waits > c.dish.hold) {
        warnings.push(
          `${c.dish.name} will wait about ${waits} minutes before it is served, and it holds about ${c.dish.hold}. Cook it last if you can.`
        );
      }
    }
    placed.push({ ...task, start: end - task.minutes, end });
    c.latest = end - task.minutes;
    c.next -= 1;
  }

  const all = [...placed, ...ovenHeats(placed)].sort((a, b) => a.start - b.start || a.end - b.end);
  const at = (offset) => new Date(serve.getTime() + offset * MINUTE);

  const tasks = all.map((t) => {
    const start = at(t.start);
    return {
      text: t.text,
      recipeName: t.recipeName,
      start,
      end: at(t.end),
      minutes: t.minutes,
      estimate: t.estimate,
      attention: t.attention === 0 ? 'walk-away' : t.attention < 1 ? 'check' : 'hands-on',
      where: t.ovenText
        ? `Oven ${t.ovenText}`
        : t.oven !== null
          ? 'Oven'
          : t.burner
            ? 'Burner'
            : null,
      lead: Boolean(t.lead),
      phase: phaseOf(start, serve),
    };
  });

  // The longest wait, said first: a marinade or a dough is what people miss.
  const firstWait =
    tasks.filter((t) => t.lead).sort((a, b) => b.minutes - a.minutes || a.start - b.start)[0] ||
    null;

  return {
    serveAt: serve,
    startAt: tasks[0]?.start ?? null,
    tasks,
    phases: PHASES.map((phase) => ({
      ...phase,
      tasks: tasks.filter((t) => t.phase === phase.key),
    })).filter((phase) => phase.tasks.length),
    firstWait,
    warnings: [...new Set(warnings)],
    estimated: tasks.some((t) => t.estimate),
  };
};

/** "1 hr 15 min", "about 10 min". */
export const durationLabel = (minutes, estimate = false) => {
  const m = Math.round(minutes);
  const text = m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
  return estimate ? `about ${text}` : text;
};
