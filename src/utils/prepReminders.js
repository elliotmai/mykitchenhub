// src/utils/prepReminders.js
// Phone reminders for dinner prep: when each step ahead of a planned dinner
// should start, so a ping can go out at that moment.
//
// Three kinds, all worked out from what the meal plan already shows:
//   - "Do this ahead" tips (src/utils/prepAhead.js): thaw, marinate, soak the
//     beans, start a dough, blind-bake a crust the evening before (a big
//     roast's thaw the morning it has to start), and brown the beef or cook
//     the rice for two dinners on the first of them.
//   - Make ahead (src/utils/makeAhead.js): on a night with more hands-on
//     cooking than time, the part that moves to an earlier day, that day.
//   - Start dinner (src/utils/cookingTimeline.js): the moment the cooking
//     timeline says to begin, to eat at the cook's dinner time.
//
// Pure: no clock is read and nothing is sent. Every day and time is local,
// so the server runs this with TZ set to the kitchen's zone
// (netlify/lib/prepReminders.mjs). Each reminder has a stable id, which the
// sender keeps so that a reminder goes out once.

import { prepAheadTips } from './prepAhead';
import { overloadedDays } from './makeAhead';
import { buildTimeline } from './cookingTimeline';
import { addDays, weekdayOf } from './leftovers';

/** Until the cook picks one in Settings: on, eating at 6:30. */
export const PREP_REMINDER_DEFAULTS = Object.freeze({ enabled: true, dinnerTime: '18:30' });

/** The evening before: after dinner, before bed. */
export const EVENING = '19:30';
/** A thaw that takes days starts with the morning coffee. */
export const MORNING = '08:00';
/** A make-ahead job gets the afternoon, before that night's own dinner. */
export const AFTERNOON = '15:00';
/** How far ahead of tonight's dinner the reminders look. */
export const LOOKAHEAD_DAYS = 10;

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** The cook's prep reminder settings, filled in with the defaults. */
export const readPrepReminderPrefs = (profile) => {
  const saved = profile?.preferences?.prepReminders || {};
  return {
    enabled: saved.enabled !== false,
    dinnerTime: TIME.test(String(saved.dinnerTime ?? ''))
      ? String(saved.dinnerTime).padStart(5, '0')
      : PREP_REMINDER_DEFAULTS.dinnerTime,
  };
};

const pad = (n) => String(n).padStart(2, '0');

/** A Date → its local YYYY-MM-DD. */
export const localDayKey = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** "18:30" on a local YYYY-MM-DD → a Date. */
export const atTime = (dayKey, time) => {
  const [y, m, d] = String(dayKey).split('-').map(Number);
  const [, hh, mm] = TIME.exec(String(time)) || [null, '18', '30'];
  return new Date(y, (m || 1) - 1, d || 1, Number(hh), Number(mm), 0, 0);
};

/** "4:15 PM". */
export const clockLabel = (date) => {
  const h = date.getHours();
  return `${h % 12 || 12}:${pad(date.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
};

/** A stable, path-safe id for a reminder. */
const idOf = (...parts) =>
  `prep-${parts
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`.slice(0, 140);

/** The first sentence or two of a tip, short enough for a notification. */
const shortDetail = (text, max = 220) => {
  const sentences = String(text || '').match(/[^.!?]+[.!?]+/g) || [String(text || '')];
  let out = '';
  for (const sentence of sentences) {
    const next = `${out}${sentence}`.trim();
    if (out && next.length > max) break;
    out = `${next} `;
  }
  return out.trim();
};

const isOpenDinner = (entry) =>
  entry &&
  entry.date &&
  entry.status !== 'cooked' &&
  entry.status !== 'skipped' &&
  (!entry.mealType || entry.mealType === 'dinner');

/**
 * When a "do this ahead" tip should start, or null for one it does not know.
 * Thaws, marinades, beans, doughs and crusts go the evening before (a big
 * thaw the morning it starts); a batch job goes in on the first of its
 * dinners, two hours before dinner.
 */
const tipStart = (tip, dinnerTime) => {
  const date = tip.entryDates?.[0];
  if (!date) return null;
  const kind = String(tip.group).split(':')[0];
  if (kind === 'thaw' && tip.leadDays > 1) return atTime(addDays(date, -tip.leadDays), MORNING);
  if (['thaw', 'marinate', 'soak', 'dough', 'crust'].includes(kind)) {
    return atTime(addDays(date, -1), EVENING);
  }
  if (kind === 'brown' || kind === 'batch') {
    return new Date(atTime(date, dinnerTime).getTime() - 2 * 60 * 60 * 1000);
  }
  return null;
};

/**
 * Every prep reminder for the dinners from today on, soonest first. Ones
 * whose time has passed are included: the sender decides what is due.
 *
 * @param {object} input
 * @param {Array}  input.entries      the cook's meal plan entries
 * @param {Array}  [input.inventory]  for what is in the freezer
 * @param {object} [input.recipesById] recipe documents by id
 * @param {Date}   input.now
 * @param {string} [input.dinnerTime] "18:30"
 * @returns {Array<{ id, kind, at: Date, date, title, message }>}
 */
export const prepReminders = ({
  entries = [],
  inventory = [],
  recipesById = {},
  now,
  dinnerTime = PREP_REMINDER_DEFAULTS.dinnerTime,
}) => {
  const today = localDayKey(now);
  const last = addDays(today, LOOKAHEAD_DAYS);
  const dinners = entries
    .filter(isOpenDinner)
    .filter((entry) => entry.date >= today && entry.date <= last);
  if (!dinners.length) return [];

  const recipeOf = (entry) =>
    (entry.recipeId && recipesById[entry.recipeId]) || entry.newRecipe || null;
  const out = [];

  // 1. Do this ahead.
  const ahead = prepAheadTips(dinners, { inventory, recipesById, limit: 50 });
  const covered = new Set();
  ahead.forEach((tip) => {
    const at = tipStart(tip, dinnerTime);
    if (!at) return;
    const kind = String(tip.group).split(':')[0];
    tip.entryDates.forEach((date) => covered.add(`${kind}:${date}`));
    out.push({
      // A batch job's group names only the food, so its first dinner keeps
      // next week's from looking already sent.
      id: idOf(tip.group, kind === 'brown' || kind === 'batch' ? tip.entryDates[0] : ''),
      kind: 'ahead',
      at,
      date: tip.entryDates[0],
      title: tip.title,
      message: shortDetail(tip.detail),
    });
  });

  // 2. Make ahead, on the earlier day it moves to.
  const days = [];
  for (let key = today; key <= last; key = addDays(key, 1)) days.push({ key, isPast: false });
  const entriesByDay = {};
  dinners.forEach((entry) => {
    (entriesByDay[entry.date] = entriesByDay[entry.date] || []).push(entry);
  });
  const recipeMap = new Map(Object.entries(recipesById));
  const overloaded = overloadedDays({ days, entriesByDay, recipesById: recipeMap, today });
  Object.entries(overloaded).forEach(([date, day]) => {
    day.tips.forEach((tip) => {
      if (!tip.moveTo) return;
      // The marinade and the dough already have their evening-before ping.
      if (tip.key === 'marinade' && covered.has(`marinate:${date}`)) return;
      if (tip.key === 'dough' && covered.has(`dough:${date}`)) return;
      out.push({
        // The job and its dinner, not the day it moves to, which can change.
        id: idOf('ahead', tip.id, date),
        kind: 'make-ahead',
        at: atTime(tip.moveTo, AFTERNOON),
        date,
        title: `${tip.title} for ${weekdayOf(date)}'s ${tip.recipeName}`,
        message: shortDetail(tip.detail),
      });
    });
  });

  // 3. Start dinner, today and tomorrow (later days are not due yet).
  [today, addDays(today, 1)].forEach((date) => {
    const tonight = (entriesByDay[date] || []).filter((entry) => recipeOf(entry));
    if (!tonight.length) return;
    const serveAt = atTime(date, dinnerTime);
    const plan = buildTimeline(
      tonight.map((entry) => ({ id: entry.id, ...recipeOf(entry) })),
      serveAt
    );
    const first = plan.tasks.find((task) => task.phase !== 'dayBefore');
    if (!first) return;
    const names = [...new Set(tonight.map((entry) => entry.recipeName).filter(Boolean))];
    const what = names.length ? names.join(' and ') : 'dinner';
    out.push({
      // One per night: adding a side after the ping is not a new dinner.
      id: idOf('start', date),
      kind: 'start',
      at: first.start,
      date,
      title: `Time to start ${what}`,
      message: shortDetail(
        `Start now to eat at ${clockLabel(serveAt)}. First: ${String(first.text).replace(/\.?$/, '.')}`
      ),
    });
  });

  return out.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
};

/** Notified up to this early, so a 15-minute schedule is never late. */
export const EARLY_MS = 15 * 60 * 1000;
/** Still worth sending this long after: a run missed, or a dinner planned late. */
export const GRACE_MS = 2 * 60 * 60 * 1000;

/** Whether a reminder should go out at `now`. */
export const isDue = (reminder, now) => {
  const t = reminder.at.getTime();
  return t - EARLY_MS <= now.getTime() && now.getTime() - t < GRACE_MS;
};

export default prepReminders;
