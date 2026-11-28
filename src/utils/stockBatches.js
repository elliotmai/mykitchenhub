// src/utils/stockBatches.js
// One inventory item, bought more than once.
//
// Buying milk you already have should add to the milk, not make a second
// "Milk" card, but the new carton keeps longer than the old one. So an item
// can carry `batches`: one entry per purchase, each with its own amount and
// expiry date, all in the item's unit.
//
//   batches: [{ quantity: 1, addedAt: Date, expiresAt: Date|null }, ...]
//
// The item's own `quantity` is always the sum, and its `expiresAt` is the
// soonest batch, so everything that reads one date (Waste Alerts, the expiry
// badge, the meal planner) warns about the food that goes off first. Using
// food up takes it from the soonest batch first, the way a fridge is emptied.
//
// An item with no `batches` field is one batch made of its quantity and dates.

const round = (n) => Math.round(Number(n) * 100) / 100;

/** A Date from a Date, a Timestamp, milliseconds or an ISO string; else null. */
export const asDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value.toDate === 'function') return value.toDate();
  if (typeof value.seconds === 'number') return new Date(value.seconds * 1000);
  if (typeof value === 'number' || typeof value === 'string') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
};

const time = (value) => asDate(value)?.getTime() ?? null;

/** Soonest expiry first; batches that never expire last, oldest purchase first. */
const bySoonest = (a, b) => {
  const ea = time(a.expiresAt);
  const eb = time(b.expiresAt);
  if (ea !== eb) {
    if (ea === null) return 1;
    if (eb === null) return -1;
    return ea - eb;
  }
  return (time(a.addedAt) ?? 0) - (time(b.addedAt) ?? 0);
};

const clean = (batch) => ({
  quantity: round(batch.quantity),
  addedAt: asDate(batch.addedAt),
  expiresAt: asDate(batch.expiresAt),
});

const total = (batches) => round(batches.reduce((sum, b) => sum + Number(b.quantity || 0), 0));

/** Two dates on the same calendar day. */
const sameDay = (a, b) => {
  const da = asDate(a);
  const db = asDate(b);
  if (!da || !db) return !da && !db;
  return da.toDateString() === db.toDateString();
};

/**
 * Take `amount` out, soonest-expiring first. Empty batches are dropped.
 */
export const takeFromBatches = (batches, amount) => {
  let left = Math.max(0, Number(amount) || 0);
  return [...batches]
    .sort(bySoonest)
    .map((batch) => {
      const used = Math.min(batch.quantity, left);
      left = round(left - used);
      return { ...batch, quantity: round(batch.quantity - used) };
    })
    .filter((batch) => batch.quantity > 0);
};

/**
 * Batches that add up to `quantity`.
 *
 * Less than before means some was used, so it comes off the soonest batch.
 * More than before, without a purchase, is a correction to the count, so it
 * goes on the newest batch rather than inventing a new expiry date.
 */
export const fitBatchesTo = (batches, quantity) => {
  const target = Math.max(0, round(quantity));
  const sorted = [...batches].sort(bySoonest);
  const have = total(sorted);
  if (target === have) return sorted;
  if (target < have) return takeFromBatches(sorted, have - target);
  if (!sorted.length) return [];

  const newest = sorted.reduce(
    (latest, batch, index) =>
      (time(batch.addedAt) ?? 0) >= (time(sorted[latest].addedAt) ?? 0) ? index : latest,
    0
  );
  return sorted.map((batch, index) =>
    index === newest ? { ...batch, quantity: round(batch.quantity + target - have) } : batch
  );
};

/**
 * The item's batches, soonest-expiring first.
 *
 * Kept in step with `quantity` even if something wrote the quantity without
 * touching the batches (an older screen, a CSV re-import).
 */
export const itemBatches = (item) => {
  const quantity = Number(item?.quantity) || 0;
  const stored = Array.isArray(item?.batches)
    ? item.batches.filter((b) => b && Number(b.quantity) > 0).map(clean)
    : [];

  if (stored.length) return fitBatchesTo(stored, quantity);
  if (quantity <= 0) return [];
  return [clean({ quantity, addedAt: item?.addedAt, expiresAt: item?.expiresAt })];
};

/**
 * Add a purchase. One bought the same day with the same expiry joins its batch.
 */
export const addBatch = (batches, batch) => {
  const incoming = clean(batch);
  if (!(incoming.quantity > 0)) return [...batches].sort(bySoonest);
  const twin = batches.findIndex(
    (b) => sameDay(b.expiresAt, incoming.expiresAt) && sameDay(b.addedAt, incoming.addedAt)
  );
  const next =
    twin === -1
      ? [...batches, incoming]
      : batches.map((b, i) =>
          i === twin ? { ...b, quantity: round(b.quantity + incoming.quantity) } : b
        );
  return next.sort(bySoonest);
};

/** The item-level fields the batches imply: the total and the soonest expiry. */
export const batchSummary = (batches) => {
  const dated = batches.map((b) => asDate(b.expiresAt)).filter(Boolean);
  return {
    quantity: total(batches),
    expiresAt: dated.length ? new Date(Math.min(...dated.map((d) => d.getTime()))) : null,
  };
};

/**
 * Move every batch's expiry by the same amount, keeping the gaps between
 * purchases. Used when the whole item moves (fridge to freezer) or its shelf
 * life changes: the soonest batch lands on `soonest` and the rest follow.
 */
export const shiftBatchesTo = (batches, soonest) => {
  const target = asDate(soonest);
  if (!target) return batches.map((b) => ({ ...b, expiresAt: null }));
  const current = batchSummary(batches).expiresAt;
  if (!current) return batches.map((b) => ({ ...b, expiresAt: target }));
  const delta = target.getTime() - current.getTime();
  return batches.map((b) => {
    const at = asDate(b.expiresAt);
    return { ...b, expiresAt: at ? new Date(at.getTime() + delta) : target };
  });
};

/**
 * Each batch's expiry worked out again from the day it was bought, for a new
 * shelf life or a rename. A batch with no purchase date keeps the date it has.
 */
export const redateBatches = (batches, shelfLifeDays) => {
  const days = Number(shelfLifeDays);
  if (!Number.isFinite(days)) return batches;
  return batches.map((b) => {
    const added = asDate(b.addedAt);
    if (!added) return b;
    const at = new Date(added);
    at.setDate(at.getDate() + days);
    return { ...b, expiresAt: at };
  });
};

export default itemBatches;
