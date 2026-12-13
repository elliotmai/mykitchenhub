/*
 * Taking food out of the kitchen through the board API, for Hive's chatbot
 * (Hive netlify/lib/actions/kitchen.mjs, kitchen_remove_inventory): Eli
 * composts the squash or throws out the celery, and says so in a Claude chat.
 *
 *   POST /api/board/inventory/remove
 *     { items: [{ itemId, remove?: true, take?: n, setTo?: n }],
 *       reason?, dryRun?, key? }
 *     → { lines: [...] }  (dryRun: what it would do)
 *
 * Each line does one of three things to an inventory item (ids come from the
 * chatbot's pantry listing):
 *   - remove: the whole item goes, like the Delete button.
 *   - take:   n comes off what is there.
 *   - setTo:  the amount becomes n, like the Amount button.
 * A lower amount comes off the soonest-expiring batch first (fitBatchesTo, the
 * same as useInventory.confirmAmount). An item that reaches 0 is deleted,
 * except a staple ("always have"), which stays at 0 so it shows as run out.
 * `reason` (composted, spoiled, used up) is kept on the item's `removals` log.
 *
 * A retry with the same `key` changes nothing twice: a reduction records the
 * key on the item, and deleting an item that is already gone counts as done.
 */
import { batchSummary, fitBatchesTo, itemBatches } from '../../src/utils/stockBatches.js';

const KEY = /^[A-Za-z0-9_-]{8,40}$/;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const MAX_LINES = 40;

const fail = (status, error) => ({ status, body: { error } });
const round = (n) => Math.round(Number(n) * 100) / 100;
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const isNum = (v) => v !== undefined && v !== null && v !== '';

/** One line as sent, cleaned; or an error string. */
export function cleanRemoval(raw) {
  if (!raw || typeof raw !== 'object') return 'Each item must be an object.';
  const itemId = String(raw.itemId ?? '');
  if (!ID.test(itemId)) return 'Each item needs the itemId from the pantry listing.';
  const chosen = [raw.remove === true, isNum(raw.take), isNum(raw.setTo)].filter(Boolean).length;
  if (chosen !== 1) return `${itemId}: give exactly one of remove, take or setTo.`;
  if (raw.remove === true) return { itemId, mode: 'remove' };
  if (isNum(raw.take)) {
    const n = Number(raw.take);
    if (!(Number.isFinite(n) && n > 0 && n <= 100000)) return `${itemId}: take must be more than 0.`;
    return { itemId, mode: 'take', amount: round(n) };
  }
  const n = Number(raw.setTo);
  if (!(Number.isFinite(n) && n >= 0 && n <= 100000)) return `${itemId}: setTo must be 0 or more.`;
  return { itemId, mode: 'set', amount: round(n) };
}

/**
 * What one line does to an item (already looked up).
 *
 * @returns {{ action: 'delete'|'reduce'|'none', before: number, after: number, kept?: boolean }}
 */
export function planRemoval(line, item) {
  const before = round(item.quantity || 0);
  const staple = item.alwaysHave === true;
  let after;
  if (line.mode === 'remove') return { action: 'delete', before, after: 0 };
  if (line.mode === 'take') after = Math.max(0, round(before - line.amount));
  else after = line.amount;
  if (after === before) return { action: 'none', before, after };
  if (after === 0 && !staple) return { action: 'delete', before, after: 0 };
  return { action: 'reduce', before, after, kept: after === 0 };
}

const lineView = (line, item, plan) => ({
  itemId: line.itemId,
  name: item?.name ?? null,
  unit: item?.unit || '',
  ...(plan || {}),
  ...(item ? {} : { missing: true }),
});

/** POST /api/board/inventory/remove for the caller's own household (`db`). */
export async function removeInventory({ db, uid, body, serverTimestamp }) {
  if (!Array.isArray(body.items) || !body.items.length) return fail(400, 'items must list at least one thing.');
  if (body.items.length > MAX_LINES) return fail(400, `At most ${MAX_LINES} items at a time.`);
  if (!body.dryRun && !KEY.test(String(body.key ?? ''))) return fail(400, 'key must be 8 to 40 letters, digits, _ or -.');
  const lines = [];
  for (const raw of body.items) {
    const line = cleanRemoval(raw);
    if (typeof line === 'string') return fail(400, line);
    lines.push(line);
  }
  if (new Set(lines.map((l) => l.itemId)).size !== lines.length) return fail(400, 'Each item can appear once.');
  const reason = text(body.reason, 80);

  const items = db.collection('users').doc(uid).collection('inventory');
  const snaps = await Promise.all(lines.map((l) => items.doc(l.itemId).get()));
  const views = lines.map((line, n) => {
    const item = snaps[n].exists ? { id: line.itemId, ...snaps[n].data() } : null;
    return lineView(line, item, item ? planRemoval(line, item) : { action: 'none', before: 0, after: 0 });
  });

  if (body.dryRun) return { status: 200, body: { lines: views, reason } };

  let changed = 0;
  for (const [n, line] of lines.entries()) {
    const view = views[n];
    if (view.missing || view.action === 'none') continue; // already gone, or already that amount
    const existing = { id: line.itemId, ...snaps[n].data() };
    const log = Array.isArray(existing.removals) ? existing.removals : [];
    const key = `${body.key}-${n}`;
    if (log.some((r) => r && r.key === key)) continue;
    const ref = items.doc(line.itemId);
    if (view.action === 'delete') {
      // eslint-disable-next-line no-await-in-loop
      await ref.delete();
    } else {
      const batches = fitBatchesTo(itemBatches(existing), view.after);
      const summary = batchSummary(batches);
      // eslint-disable-next-line no-await-in-loop
      await ref.update({
        quantity: view.after,
        expiresAt: summary.expiresAt,
        batches,
        removals: [...log, { key, at: new Date(), from: view.before, to: view.after, reason }].slice(-50),
        updatedAt: serverTimestamp(),
      });
    }
    changed += 1;
  }
  return { status: 200, body: { lines: views, reason, changed } };
}
