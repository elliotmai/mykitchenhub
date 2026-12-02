/*
 * Dinner prep reminders, sent to the cook's phone through Hive's notify
 * service (Fridge-Board netlify/functions/notify.mjs, POST /api/notify): never
 * to ntfy directly, so Hive keeps the topics and the household rules.
 *
 * netlify/functions/prep-reminders.mjs runs this every 15 minutes. For each
 * cook with reminders on (Settings → Prep reminders) it works out the
 * reminders for their planned dinners (src/utils/prepReminders.js) and sends
 * the ones that are due. Each one sent leaves a `prep-reminder` notification
 * under the cook's profile with the reminder's id, so it goes out once even
 * though the run repeats; those are tidied after a week.
 *
 * Environment (this site):
 *   HIVE_NOTIFY_KEY  this app's key, one of Hive's HIVE_NOTIFY_KEYS
 *                    (`kitchenhub=<key>`). Without it nothing is sent to
 *                    phones and nothing is marked sent, so the reminders
 *                    start the moment it is set.
 *   HIVE_ORIGIN      Hive's address (default https://hive.flyingdoublemranch.com)
 *   KITCHEN_TIME_ZONE the kitchen's clock (default America/New_York)
 */
import { isDue, prepReminders, readPrepReminderPrefs } from '../../src/utils/prepReminders.js';

export const NOTIFICATION_TYPE = 'prep-reminder';
const LIFESPAN_MS = 7 * 24 * 60 * 60 * 1000;
const APP_URL = 'https://kitchen.flyingdoublemranch.com/meal-plan';

/**
 * Send one notification to a Hive person through Hive's notify service.
 * Returns { sent: boolean, reason? }. Never throws.
 */
export async function sendToHive({ uid, title, message }, { env, fetchImpl = fetch } = {}) {
  const key = env('HIVE_NOTIFY_KEY');
  if (!key) return { sent: false, reason: 'unconfigured' };
  const origin = env('HIVE_ORIGIN', 'https://hive.flyingdoublemranch.com');
  try {
    const res = await fetchImpl(`${origin}/api/notify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-hive-notify-key': key },
      body: JSON.stringify({
        to: { user: uid },
        title,
        message,
        click: APP_URL,
        tags: ['fork_and_knife'],
      }),
    });
    if (!res.ok) return { sent: false, reason: `hive ${res.status}` };
    const body = await res.json().catch(() => ({}));
    return {
      sent: Number(body?.sent) > 0,
      reason: Number(body?.sent) > 0 ? undefined : 'no phone',
    };
  } catch (err) {
    return { sent: false, reason: err.message };
  }
}

async function docsOf(query) {
  const snap = await query.get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Delete this cook's prep reminders older than a week. */
async function prune(notifications, now) {
  const cutoff = new Date(now.getTime() - LIFESPAN_MS).toISOString();
  const snap = await notifications.where('createdAt', '<', cutoff).get();
  const old = snap.docs.filter((d) => d.data()?.type === NOTIFICATION_TYPE);
  for (const d of old) await notifications.doc(d.id).delete();
  return old.length;
}

/**
 * One household's run.
 *
 * @param {object} options
 * @param {object} options.db    the household's kitchen (src/backend/serverDb.js)
 * @param {Date}   options.now
 * @param {function} options.send  ({ uid, title, message }) → { sent, reason? }
 * @returns {Promise<{ cooks, due, sent, failed, errors }>}
 */
export async function runPrepReminders({ db, now = new Date(), send }) {
  const summary = { cooks: 0, due: 0, sent: 0, failed: 0, errors: 0 };
  const users = await db.collection('users').get();

  for (const userDoc of users.docs) {
    try {
      const prefs = readPrepReminderPrefs(userDoc.data() || {});
      const user = db.collection('users').doc(userDoc.id);
      const notifications = user.collection('notifications');
      try {
        await prune(notifications, now);
      } catch (err) {
        console.error(`Tidying prep reminders failed: ${err.message}`);
      }
      if (!prefs.enabled) continue;
      summary.cooks += 1;

      const entries = await docsOf(user.collection('mealPlanEntries'));
      const due = entries.length ? await dueFor({ db, user, entries, now, prefs }) : [];

      for (const reminder of due) {
        const marker = notifications.doc(reminder.id);
        if ((await marker.get()).exists) continue;
        summary.due += 1;
        const result = await send({
          uid: userDoc.id,
          title: reminder.title,
          message: reminder.message,
        });
        // Not set up yet: leave it unmarked so it can still go once it is.
        if (result.reason === 'unconfigured') {
          summary.failed += 1;
          continue;
        }
        if (result.sent) summary.sent += 1;
        else summary.failed += 1;
        await marker.set({
          type: NOTIFICATION_TYPE,
          kind: reminder.kind,
          title: reminder.title,
          body: reminder.message,
          mealDate: reminder.date,
          remindAt: reminder.at.toISOString(),
          createdAt: now.toISOString(),
          read: false,
          channel: result.sent ? 'phone' : 'none',
          ...(result.sent ? {} : { failure: String(result.reason || 'unknown').slice(0, 200) }),
        });
      }
    } catch (err) {
      summary.errors += 1;
      console.error(`Prep reminders failed for a cook: ${err.message}`);
    }
  }
  return summary;
}

/** The reminders due now, with the freezer and recipes read in. */
async function dueFor({ db, user, entries, now, prefs }) {
  const ids = [
    ...new Set(
      entries
        .map((e) => e.recipeId)
        .filter((id) => typeof id === 'string' && id && !id.includes('/'))
    ),
  ];
  const [inventory, recipes] = await Promise.all([
    docsOf(user.collection('inventory')),
    Promise.all(ids.map((id) => db.collection('recipes').doc(id).get())),
  ]);
  const recipesById = {};
  recipes.forEach((snap) => {
    if (snap.exists) recipesById[snap.id] = snap.data();
  });
  return prepReminders({
    entries,
    inventory,
    recipesById,
    now,
    dinnerTime: prefs.dinnerTime,
  }).filter((reminder) => isDue(reminder, now));
}
