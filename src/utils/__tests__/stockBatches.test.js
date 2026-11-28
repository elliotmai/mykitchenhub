// Purchases of one item, each keeping its own expiry date.

import {
  addBatch,
  asDate,
  batchSummary,
  fitBatchesTo,
  itemBatches,
  redateBatches,
  shiftBatchesTo,
  takeFromBatches,
} from '../stockBatches';

const day = (n) => new Date(2026, 11, n, 12);
const batch = (quantity, added, expires) => ({
  quantity,
  addedAt: day(added),
  expiresAt: expires === null ? null : day(expires),
});

describe('itemBatches', () => {
  it('treats an item never restocked as one batch of what it holds', () => {
    expect(itemBatches({ quantity: 2, addedAt: day(1), expiresAt: day(8) })).toEqual([
      batch(2, 1, 8),
    ]);
  });

  it('is empty for an item with nothing left', () => {
    expect(itemBatches({ quantity: 0, expiresAt: day(8) })).toEqual([]);
  });

  it('sorts stored batches soonest-expiring first', () => {
    const item = { quantity: 3, batches: [batch(2, 5, 12), batch(1, 1, 8)] };
    expect(itemBatches(item).map((b) => b.quantity)).toEqual([1, 2]);
  });

  it('follows a quantity written without the batches', () => {
    // Something lowered the total to 2 without touching the batches: the
    // difference was used, so it comes off the one that goes off first.
    const item = { quantity: 2, batches: [batch(1, 1, 8), batch(2, 5, 12)] };
    expect(itemBatches(item)).toEqual([batch(2, 5, 12)]);
  });

  it('reads stored timestamps', () => {
    const item = {
      quantity: 1,
      batches: [{ quantity: 1, addedAt: { toDate: () => day(1) }, expiresAt: { seconds: 1e9 } }],
    };
    expect(itemBatches(item)[0].expiresAt).toEqual(new Date(1e12));
  });
});

describe('addBatch', () => {
  it('keeps a new purchase apart, with its own date', () => {
    const next = addBatch([batch(1, 1, 8)], batch(2, 5, 12));
    expect(next).toEqual([batch(1, 1, 8), batch(2, 5, 12)]);
    expect(batchSummary(next)).toEqual({ quantity: 3, expiresAt: day(8) });
  });

  it('joins a second purchase on the same day with the same date', () => {
    expect(addBatch([batch(1, 5, 12)], batch(2, 5, 12))).toEqual([batch(3, 5, 12)]);
  });

  it('ignores an empty purchase', () => {
    expect(addBatch([batch(1, 1, 8)], batch(0, 5, 12))).toEqual([batch(1, 1, 8)]);
  });
});

describe('using food up', () => {
  const two = [batch(2, 5, 12), batch(1, 1, 8)];

  it('takes from the batch that goes off first', () => {
    expect(takeFromBatches(two, 1)).toEqual([batch(2, 5, 12)]);
    expect(takeFromBatches(two, 2)).toEqual([batch(1, 5, 12)]);
  });

  it('puts a raised count on the newest purchase', () => {
    expect(fitBatchesTo(two, 4)).toEqual([batch(1, 1, 8), batch(3, 5, 12)]);
  });

  it('leaves the batches alone when the total is unchanged', () => {
    expect(fitBatchesTo(two, 3)).toEqual([batch(1, 1, 8), batch(2, 5, 12)]);
  });

  it('has nothing to raise when nothing is left', () => {
    expect(fitBatchesTo([], 2)).toEqual([]);
  });
});

describe('shiftBatchesTo', () => {
  const two = [batch(1, 1, 8), batch(2, 5, 12)];

  it('moves every date by the same amount, keeping the gap', () => {
    const moved = shiftBatchesTo(two, day(20));
    expect(moved.map((b) => b.expiresAt.getDate())).toEqual([20, 24]);
  });

  it('clears every date for a staple', () => {
    expect(shiftBatchesTo(two, null).every((b) => b.expiresAt === null)).toBe(true);
  });

  it('dates undated batches with the new date', () => {
    expect(shiftBatchesTo([batch(1, 1, null)], day(9))[0].expiresAt).toEqual(day(9));
  });
});

describe('batchSummary', () => {
  it('has no date when nothing expires', () => {
    expect(batchSummary([batch(1, 1, null)])).toEqual({ quantity: 1, expiresAt: null });
  });
});

describe('asDate', () => {
  it('reads what the app stores dates as', () => {
    expect(asDate('2026-12-01T00:00:00Z')).toEqual(new Date('2026-12-01T00:00:00Z'));
    expect(asDate(0)).toBeNull();
    expect(asDate('nonsense')).toBeNull();
    expect(asDate(new Date('x'))).toBeNull();
    expect(asDate({})).toBeNull();
  });
});

describe('redateBatches', () => {
  it('dates each batch from the day it was bought', () => {
    const next = redateBatches([batch(1, 1, 8), batch(2, 5, 12)], 10);
    expect(next.map((b) => b.expiresAt.getDate())).toEqual([11, 15]);
  });

  it('leaves a batch with no purchase date, or a bad shelf life, alone', () => {
    const undated = { quantity: 1, addedAt: null, expiresAt: day(8) };
    expect(redateBatches([undated], 10)).toEqual([undated]);
    expect(redateBatches([batch(1, 1, 8)], 'soon')).toEqual([batch(1, 1, 8)]);
  });
});
