// src/events/eventWords.js
// How an event reads: when it is, who is coming, who is making what, and the
// menu in the order it is served. Pure functions over an event as stored.

import { COURSES } from './print/printTheme';
import { courseOf } from './print/printCards';
import { sortedDays } from './eventLogic';

const at = (iso) => new Date(`${iso}T12:00:00`);
const format = (iso, options) => at(iso).toLocaleDateString('en-US', options);

/** "Friday, December 25", with the year only when it is not this one. */
export const longDate = (iso, today = new Date()) =>
  format(iso, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    ...(at(iso).getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  });

/** The event's first dated day as { month: 'Dec', day: '25' }, or null. */
export const dateTile = (event) => {
  const first = sortedDays(event).find((day) => day.date)?.date;
  return first
    ? { month: format(first, { month: 'short' }), day: format(first, { day: 'numeric' }) }
    : null;
};

/** "Friday, December 25", "Dec 31 and Jan 1", "Dec 24 to Dec 26", "No date yet". */
export const whenText = (event, today = new Date()) => {
  const dates = [
    ...new Set(
      sortedDays(event)
        .map((day) => day.date)
        .filter(Boolean)
    ),
  ];
  if (dates.length === 0) return 'No date yet';
  if (dates.length === 1) return longDate(dates[0], today);
  const short = (iso) => format(iso, { month: 'short', day: 'numeric' });
  const last = dates[dates.length - 1];
  return `${short(dates[0])} ${dates.length === 2 ? 'and' : 'to'} ${short(last)}`;
};

// ---------- who is coming ----------

export const ANSWERS = ['Not answered', 'Coming', 'Not coming'];

const answerKey = (name) => name.trim().toLowerCase();

/** "12", "12 people", "about 20": how many, and nobody by name. */
const JUST_A_NUMBER = /^(?:about |around |~)?(\d{1,4})(?: (?:people|guests|of us|adults))?\.?$/i;

/** Between two guests. "Sam and family" stays together. */
const APART = /[,\n;]|\s+(?:and|&)\s+(?!(?:family|kids|co|crew|wife|husband|friends?)\b)/i;

/**
 * Guests are one line of words on the event ("Mom, Dad, Jo"), with what each
 * has answered beside it. A line that is only a number is only a head count.
 * @returns {{people: {name: string, answer: string}[], count: number|null}}
 */
export const guestList = (event) => {
  const text = String(event?.guests ?? '').trim();
  const count = Number(event?.headcount) > 0 ? Number(event.headcount) : null;
  const number = JUST_A_NUMBER.exec(text);
  if (number) return { people: [], count: count ?? Number(number[1]) };
  const people = [
    ...new Map(
      text
        .split(APART)
        .map((name) => name.trim())
        .filter(Boolean)
        .map((name) => [answerKey(name), name])
    ).values(),
  ].map((name) => ({ name, answer: event?.answers?.[answerKey(name)] || ANSWERS[0] }));
  return { people, count };
};

/** The event with this guest list and head count on it. */
export const withGuests = (event, { people, count }) => {
  const { answers, headcount, ...rest } = event;
  const said = Object.fromEntries(
    people.filter((p) => p.answer !== ANSWERS[0]).map((p) => [answerKey(p.name), p.answer])
  );
  return {
    ...rest,
    guests: people
      .map((p) => p.name)
      .join(', ')
      .slice(0, 500),
    ...(Object.keys(said).length ? { answers: said } : {}),
    ...(count > 0 ? { headcount: count } : {}),
  };
};

/** "7 people", counting the guests by name when nobody gave a number; '' for none. */
export const peopleText = (event) => {
  const { people, count } = guestList(event);
  const total = count ?? people.filter((p) => p.answer !== 'Not coming').length;
  if (!total) return '';
  if (count) return total === 1 ? 'One person' : `${total} people`;
  return total === 1 ? 'One guest' : `${total} guests`;
};

// ---------- who is making it ----------

/** What "we" are called on a menu line: the household whose event it is. */
export const US = 'Us';
const isUs = (who) => /^(us|we|me|ours?elves|hosts?)$/i.test(String(who ?? '').trim());
const same = (a, b) => Boolean(a && b) && answerKey(a) === answerKey(b);

/**
 * Who has a dish, for whoever is reading.
 * @param {string} who    - the line's `bringing`
 * @param {object} viewer - { partner, me, household }
 */
export const bringingText = (who, { partner = false, me = '', household = 'The hosts' } = {}) => {
  if (!String(who ?? '').trim()) return '';
  if (isUs(who)) return partner ? household : 'We’re making it';
  if (partner && same(who, me)) return 'I’m bringing it';
  return who;
};

/** True when the line is the reader's own to give back. */
export const isMine = (who, { partner = false, me = '' } = {}) =>
  partner ? same(who, me) : isUs(who);

/** What to write on a line the reader takes on. */
export const claimName = ({ partner = false, me = '' } = {}) => (partner ? me : US);

/** How many dishes across the event nobody has yet, and how many there are. */
export const openDishes = (event) => {
  const lines = (event?.days || []).flatMap((day) => day.menu || []);
  return { open: lines.filter((line) => !line.bringing).length, total: lines.length };
};

/** Where the event stands, in one line for its tile. */
export const standing = (event) => {
  const { open, total } = openDishes(event);
  const statuses = (event?.days || []).map((day) => day.status);
  if (statuses.length && statuses.every((status) => status === 'Done')) return 'Done';
  const now = ['Cooking', 'Shopping'].find((status) => statuses.includes(status));
  const rest = !total
    ? 'Nothing on the menu yet'
    : open === 0
      ? 'Every dish is covered'
      : open === 1
        ? 'One dish still needs someone'
        : `${open} dishes still need someone`;
  return now ? `${now} now. ${rest}` : rest;
};

// ---------- the menu, as it is served ----------

export const SERVED = [
  { name: 'To start', courses: ['Appetizers', 'Dips'], set: 'Appetizers' },
  { name: 'Main', courses: ['Mains', 'Entree'], set: 'Mains' },
  { name: 'On the side', courses: ['Sides'], set: 'Sides' },
  { name: 'Dessert', courses: ['Sweets'], set: 'Sweets' },
  { name: 'Drinks', courses: ['Drinks'], set: 'Drinks' },
];

/** The course a menu row is served as: as set by hand, else what the recipe says. */
export const servedAs = ({ line, recipe, label }) => {
  const course = COURSES.includes(line?.course) ? line.course : courseOf(recipe, label);
  return SERVED.find((served) => served.courses.includes(course))?.name || '';
};

/**
 * Menu rows (menuRecipes) under the part of the meal they belong to, each
 * keeping its place on the menu as `index`. Rows that fit nowhere come last.
 */
export const menuByCourse = (rows) => {
  const placed = rows.map((row, index) => ({ ...row, index, served: servedAs(row) }));
  const groups = [...SERVED.map((served) => served.name), '']
    .map((name) => ({ name, rows: placed.filter((row) => row.served === name) }))
    .filter((group) => group.rows.length > 0);
  return groups.map((group) =>
    group.name ? group : { ...group, name: groups.length > 1 ? 'Also on the menu' : '' }
  );
};
