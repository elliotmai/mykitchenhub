/*
 * Dinner prep reminders (netlify/lib/prepReminders.mjs): every 15 minutes,
 * for every household with a kitchen, the thaw, marinade, make-ahead and
 * start-dinner reminders that are due go to the cook's phone through Hive.
 *
 * The day and clock arithmetic is local, so the process runs on the
 * kitchen's clock (KITCHEN_TIME_ZONE, default America/New_York), the same
 * zone the waste alerts count in.
 */
import { env, service } from '../lib/kitchen.mjs';
import { makeServerDb } from '../../src/backend/serverDb.js';
import { runPrepReminders, sendToHive } from '../lib/prepReminders.mjs';

export default async () => {
  process.env.TZ = env('KITCHEN_TIME_ZONE', 'America/New_York');
  const now = new Date();

  const { data, error } = await service()
    .schema('kitchen')
    .from('docs')
    .select('household_id')
    .like('path', 'users/%');
  if (error) throw new Error(error.message);
  const households = [...new Set((data || []).map((r) => r.household_id))];

  const send = (n) => sendToHive(n, { env });
  const totals = { cooks: 0, due: 0, sent: 0, failed: 0, errors: 0 };
  for (const householdId of households) {
    try {
      const s = await runPrepReminders({
        db: makeServerDb({ client: service(), householdId }),
        now,
        send,
      });
      Object.keys(totals).forEach((k) => (totals[k] += s[k] || 0));
    } catch (err) {
      totals.errors += 1;
      console.error(`Prep reminders failed for a household: ${err.message}`);
    }
  }
  const line = `Prep reminders: ${totals.sent} sent, ${totals.failed} not sent, ${totals.due} due, ${totals.cooks} cooks, ${totals.errors} errors.`;
  if (totals.due || totals.errors) console.log(line);
  return new Response(line);
};

export const config = { schedule: '*/15 * * * *' };
