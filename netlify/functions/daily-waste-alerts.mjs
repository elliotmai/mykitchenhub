/*
 * The 9 AM waste alert (functions/src/wasteAlerts): for every household with
 * a kitchen, what is about to expire, sent to each cook's phone through
 * Hive's notify service (HIVE_NOTIFY_KEY; it joins Hive's 9 AM batch),
 * texted to whoever asked for texts, and always left as an in-app
 * notification.
 *
 * Netlify schedules in UTC. 9 AM in New York is 14:00 UTC in winter and 13:00
 * in summer, so this fires at both and runs in the one isAlertHour( ) says is
 * 9 AM there. The notification id is the day, so a second run would update,
 * not duplicate.
 */
import alertsModule from '../../functions/src/wasteAlerts/sendDailyWasteAlerts.js';
import { makeServerDb } from '../../src/backend/serverDb.js';
import { service } from '../lib/kitchen.mjs';

const { isAlertHour, runDailyWasteAlerts } = alertsModule;

const INVENTORY_URL = 'https://kitchen.flyingdoublemranch.com/inventory';

/**
 * The cook's phone, through Hive (never ntfy directly). `digest` puts it in
 * Hive's 9 AM batch with the other apps' morning reminders; `app` lets the
 * cook turn KitchenHub off in Hive's Phone notifications. Never throws.
 */
export async function pushToPhone({ uid, title, message }, { env = process.env, fetchImpl = fetch } = {}) {
  const key = env.HIVE_NOTIFY_KEY;
  if (!key) return { sent: false, reason: 'unconfigured' };
  const origin = (env.HIVE_ORIGIN || 'https://hive.flyingdoublemranch.com').replace(/\/$/, '');
  try {
    const res = await fetchImpl(`${origin}/api/notify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-hive-notify-key': key },
      body: JSON.stringify({
        to: { user: uid },
        app: 'kitchenhub',
        digest: true,
        title,
        message,
        click: INVENTORY_URL,
        tags: ['hourglass_flowing_sand'],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { sent: false, reason: `hive ${res.status}` };
    const body = await res.json().catch(() => ({}));
    return { sent: Number(body?.sent) > 0 || body?.queued === true };
  } catch (err) {
    return { sent: false, reason: err.message };
  }
}

export default async () => {
  const now = new Date();
  if (!isAlertHour(now)) return new Response('Not 9 AM in the kitchen yet.');

  const { data, error } = await service()
    .schema('kitchen')
    .from('docs')
    .select('household_id')
    .like('path', 'users/%');
  if (error) throw new Error(error.message);
  const households = [...new Set((data || []).map((r) => r.household_id))];

  for (const householdId of households) {
    try {
      await runDailyWasteAlerts({ db: makeServerDb({ client: service(), householdId }), now, push: (n) => pushToPhone(n) });
    } catch (err) {
      console.error(`Waste alerts failed for a household: ${err.message}`);
    }
  }
  return new Response(`Checked ${households.length} kitchens.`);
};

export const config = { schedule: '0 13,14 * * *' };
