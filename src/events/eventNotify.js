// src/events/eventNotify.js
// Phone notifications for the household's planners when an event is added or
// its menu changes. Sent through Hive (POST /api/notify, to: 'household': the
// other people in the person's household, never the one who made the change).
//
// Menu edits come in bursts (add Pie, add Rolls, remove Beans), so changes to
// one event are gathered and sent as one ping after a minute of quiet.

import { sendToHousehold } from '../backend/phoneNotifications';

const QUIET_MS = 60 * 1000;
const keyOf = (line) =>
  line.dishId || line.recipeId || `label:${String(line.label || '').toLowerCase()}`;
const nameOf = (line) => String(line.label || '').trim();

/** What the menus gained and lost between two versions of an event. */
export function menuChanges(before, after) {
  const lines = (event) =>
    (event?.days || []).flatMap((d) => (d.menu || []).map((line) => ({ day: d.id, line })));
  const was = new Map(lines(before).map(({ day, line }) => [`${day}|${keyOf(line)}`, line]));
  const now = new Map(lines(after).map(({ day, line }) => [`${day}|${keyOf(line)}`, line]));
  const added = [...now].filter(([k]) => !was.has(k)).map(([, line]) => line);
  const removed = [...was].filter(([k]) => !now.has(k)).map(([, line]) => line);
  return { added, removed };
}

const phrase = (verb, lines) => {
  if (!lines.length) return '';
  const names = lines.map(nameOf).filter(Boolean).slice(0, 3);
  const more = lines.length - names.length;
  const what = names.length
    ? `${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}`
    : `${lines.length} ${lines.length === 1 ? 'dish' : 'dishes'}`;
  return `${verb} ${what}`;
};

/** "Jo changed the menu for Christmas dinner: added Pie; removed Rolls." */
export const menuMessage = (who, eventName, { added, removed }) =>
  `${who} changed the menu for ${eventName}: ${[phrase('added', added), phrase('removed', removed)]
    .filter(Boolean)
    .join('; ')}.`;

const pending = new Map();

/** Gather one more menu change for an event; the ping goes after a quiet minute. */
export function queueMenuChange({
  eventId,
  eventName,
  who,
  changes,
  send = sendToHousehold,
  wait = QUIET_MS,
}) {
  if (!changes.added.length && !changes.removed.length) return;
  const slot = pending.get(eventId) || { added: [], removed: [] };
  clearTimeout(slot.timer);
  slot.added.push(...changes.added);
  slot.removed.push(...changes.removed);
  slot.timer = setTimeout(() => flush(eventId, eventName, who, send), wait);
  slot.flush = () => flush(eventId, eventName, who, send);
  pending.set(eventId, slot);
}

function flush(eventId, eventName, who, send) {
  const slot = pending.get(eventId);
  if (!slot) return;
  clearTimeout(slot.timer);
  pending.delete(eventId);
  // An add and a remove of the same dish within the minute cancel out.
  const gone = new Set(slot.removed.map(keyOf));
  const added = slot.added.filter((l) => !gone.has(keyOf(l)));
  const removed = slot.removed.filter((l) => !slot.added.some((a) => keyOf(a) === keyOf(l)));
  if (!added.length && !removed.length) return;
  send({
    title: eventName,
    message: menuMessage(who, eventName, { added, removed }),
    tags: ['fork_and_knife'],
  }).catch(() => {});
}

/** Send what is still waiting now (the tab is going away). */
export const flushMenuChanges = () => [...pending.values()].forEach((slot) => slot.flush?.());

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushMenuChanges();
  });
}
