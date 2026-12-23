// src/hooks/useInventory.js
// Custom hook for real-time inventory management
// Provides CRUD operations and Firestore real-time sync

import { useState, useEffect, useCallback } from 'react';
import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  orderBy,
  serverTimestamp,
  setDoc,
} from '../backend/firestore';
import { db } from '../services/firebase';
import { useAuth } from './useAuth';
import {
  SHELF_LIFE_SOURCES,
  calcExpiresAt,
  hasExplicitShelfLife,
  isCustomShelfLife,
  resolveShelfLifeDays,
} from '../utils/shelfLife';
import { friendlyError } from '../utils/firebaseErrors';
import { typedItemsCoveredBy } from '../utils/shoppingMatch';
import {
  addBatch,
  batchSummary,
  fitBatchesTo,
  itemBatches,
  redateBatches,
  shiftBatchesTo,
} from '../utils/stockBatches';

// Shelf life: the defaults, the per-ingredient lookup and expiry dates live in
// ../utils/shelfLife.js, so the board API's server code can use them too.
export {
  SHELF_LIFE_DEFAULTS,
  FALLBACK_SHELF_LIFE_DAYS,
  SHELF_LIFE_SOURCES,
  resolveShelfLifeDays,
  hasExplicitShelfLife,
  isCustomShelfLife,
  calcExpiresAt,
} from '../utils/shelfLife';

// ---------------------------------------------------------------------------
// Older documents
// ---------------------------------------------------------------------------

const VALID_SOURCES = ['manual', 'hellofresh', 'csv-import', 'seed', 'galaxyfarm'];
const VALID_LOCATION_TYPES = ['fridge', 'freezer', 'pantry'];

/**
 * The fields an update must carry for the security rules to accept it, filled
 * in for a document written before those fields were required.
 *
 * The inventory update rule re-checks the whole resulting document — `name`,
 * `normalized`, `quantity`, `unit`, `locationId`, `locationType`, `addedAt`,
 * `source` — so an item seeded by the old test-data function (no `normalized`,
 * no `addedAt`), or imported before `source` replaced `addedBy`, could be read
 * but never edited: every save came back "permission denied". Filling the gaps
 * on the next edit repairs it for good. Only missing or invalid fields are
 * touched; anything already valid is left exactly as it is.
 *
 * @returns {object} fields to merge into the update patch (often empty)
 */
export const missingRequiredFields = (existing, updates = {}) => {
  if (!existing) return {};
  const next = { ...existing, ...updates };
  const fill = {};

  if (!String(next.normalized ?? '').trim() && String(next.name ?? '').trim()) {
    fill.normalized = String(next.name).trim().toLowerCase();
  }
  if (typeof next.unit !== 'string') fill.unit = '';
  if (!VALID_SOURCES.includes(next.source)) fill.source = 'manual';
  if (!next.addedAt) {
    // The old seed function wrote `createdAt` / `purchaseDate` as ISO strings.
    const earlier = existing.createdAt ?? existing.purchaseDate;
    fill.addedAt = earlier || serverTimestamp();
  }
  if (!VALID_LOCATION_TYPES.includes(next.locationType)) {
    // Nothing sensible to infer from; the edit form always sends one, so this
    // only matters for a write that does not (a quick quantity change).
    fill.locationType = 'pantry';
  }
  if (!String(next.locationId ?? '').trim() && existing.locationId === undefined) {
    fill.locationId = 'unassigned';
  }
  if (typeof next.quantity !== 'number' || !(next.quantity >= 0)) {
    // Old documents sometimes stored "2" as a string: keep the amount.
    const parsed = Number(next.quantity);
    fill.quantity = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }

  return fill;
};

// ---------------------------------------------------------------------------
// Staples ("always have")
// ---------------------------------------------------------------------------

/**
 * Something the kitchen always has — salt, spices, bouillon. It covers any
 * recipe's need regardless of quantity, is never deducted when a meal is
 * cooked, and carries no expiry date.
 */
export const isStaple = (item) => item?.alwaysHave === true;

/**
 * The `normalized` key an edit should write, or null to leave it alone.
 *
 * Everything that compares the kitchen against a recipe (the meal plan's
 * shopping list, cooking a meal, recipe suggestions) matches on `normalized`
 * before `name`. Renaming "Whole milk" to "Milk" used to keep the old key, so
 * the shopping list went on matching the old name.
 *
 * Only a rename rewrites it. The edit form sends the name on every save, and
 * an item's key can be deliberately shorter than its name ("chicken breast"
 * for "Boneless Skinless Chicken Breasts"), so a save that keeps the name
 * keeps the key.
 */
export const normalizedKeyFor = (existing, updates = {}) => {
  const name = String(updates.name ?? '').trim();
  if (!existing || !name || 'normalized' in updates) return null;
  if (name === String(existing.name ?? '').trim()) return null;
  const plain = name.toLowerCase();
  return plain === existing.normalized ? null : plain;
};

/**
 * "chicken broth, Chicken stock ," → ["chicken broth", "chicken stock"]: the
 * other names a staple stands in for (bouillon covers broth). Accepts a
 * comma-separated string or an array.
 */
export const cleanAlsoCovers = (value) => {
  const list = Array.isArray(value) ? value : String(value ?? '').split(',');
  const seen = new Set();
  return list
    .map((name) =>
      String(name ?? '')
        .trim()
        .toLowerCase()
    )
    .filter((name) => name && !seen.has(name) && seen.add(name))
    .slice(0, 20);
};

// ---------------------------------------------------------------------------
// Helper: days between now and an expiry (Firestore Timestamp, Date or string)
// ---------------------------------------------------------------------------
export const toDate = (value) => {
  if (!value) return null;
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/** Local midnight on the day `value` falls in, or null if it is not a date. */
export const startOfDay = (value) => {
  const date = toDate(value);
  if (!date) return null;
  date.setHours(0, 0, 0, 0);
  return date;
};

/**
 * Whole days from today until an expiry, counted by calendar day.
 *
 * Deliberately *not* `(expiry - now) / 24h`. Food expires on a date, not at a
 * moment: milk stamped for today is "today" at 09:00 and still "today" at
 * 23:59. Rolling-24h arithmetic called that "tomorrow" for all but the last
 * hour of the day, so the app and the daily alert
 * (functions/src/wasteAlerts/alertMessage.js, which has always counted
 * calendar days) described the same item differently.
 *
 * Both sides are floored to local midnight before subtracting, so the answer
 * does not depend on the time of day the page happens to be open, and an item
 * added in one timezone reads correctly in another — it is compared against
 * the reader's own calendar. `Math.round` absorbs the 23- or 25-hour day a DST
 * changeover produces, which would otherwise round the wrong way.
 */
export const getDaysUntilExpiration = (expiresAt, now = new Date()) => {
  const expiry = startOfDay(expiresAt);
  if (!expiry) return null;
  return Math.round((expiry - startOfDay(now)) / MS_PER_DAY);
};

// ---------------------------------------------------------------------------
// Helper: expiration status from expiresAt timestamp
// Returns: 'expired' | 'critical' | 'warning' | 'safe'
// ---------------------------------------------------------------------------
export const getExpirationStatus = (expiresAt) => {
  if (!expiresAt) return 'safe';
  const days = getDaysUntilExpiration(expiresAt);
  if (days === null) return 'safe';

  if (days < 0) return 'expired';
  if (days <= 2) return 'critical';
  if (days <= 5) return 'warning';
  return 'safe';
};

// ---------------------------------------------------------------------------
// Expiration color-coding system (roadmap 6.1)
//
// One table so the inventory card, the waste-alerts page and the freezer
// suggestions all agree on what "critical" looks like and what it means. The
// colors are design-system tokens, defined in src/styles/design-system.css.
// ---------------------------------------------------------------------------
export const EXPIRATION_LEVELS = {
  expired: {
    status: 'expired',
    label: 'Expired',
    rank: 0,
    cardClass: 'expiration-critical',
    variant: 'danger',
    background: 'var(--mkh-danger)',
    foreground: 'var(--mkh-danger-text)',
    warning: 'Past its date — check it before you cook with it.',
  },
  critical: {
    status: 'critical',
    label: 'Use today',
    rank: 1,
    cardClass: 'expiration-critical',
    variant: 'danger',
    background: 'var(--mkh-danger)',
    foreground: 'var(--mkh-danger-text)',
    warning: 'Use it in the next day or two, or move it to the freezer.',
  },
  warning: {
    status: 'warning',
    label: 'Soon',
    rank: 2,
    cardClass: 'expiration-warning',
    variant: 'warning',
    background: 'var(--mkh-warning)',
    foreground: 'var(--mkh-warning-text)',
    warning: 'Plan a meal around this one this week.',
  },
  safe: {
    status: 'safe',
    label: 'Fresh',
    rank: 3,
    cardClass: 'expiration-safe',
    variant: 'success',
    background: 'var(--mkh-success)',
    foreground: 'var(--mkh-success-text)',
    warning: null,
  },
};

/** The color-coding entry for an expiry date. Never returns undefined. */
export const getExpirationLevel = (expiresAt) =>
  EXPIRATION_LEVELS[getExpirationStatus(expiresAt)] ?? EXPIRATION_LEVELS.safe;

/** Inline badge styling for an expiry, shared by every card in the app. */
export const getExpirationBadgeStyle = (expiresAt) => {
  const level = getExpirationLevel(expiresAt);
  return {
    background: level.background,
    color: level.foreground,
    border: '1px solid transparent',
  };
};

/**
 * Is this item inside the "use it or lose it" window?
 *
 * The single definition of that window. The waste-alerts page, the dashboard's
 * expiring count and `useInventory.getExpiringItems` each used to spell it out
 * themselves, and one of the three compared raw timestamps while the other two
 * went through the status table — so the same item could be counted on one
 * screen and not the other. Already-expired items have a negative day count and
 * are caught by the same comparison.
 */
export const isExpiringWithin = (item, withinDays = 5) => {
  const days = getDaysUntilExpiration(item?.expiresAt);
  return days !== null && days <= withinDays;
};

/** Soonest-first, so the thing most at risk of being thrown away is on top. */
export const byExpirySoonestFirst = (a, b) => {
  const aDate = toDate(a?.expiresAt);
  const bDate = toDate(b?.expiresAt);
  if (!aDate && !bDate) return 0;
  if (!aDate) return 1;
  if (!bDate) return -1;
  return aDate - bDate;
};

// ---------------------------------------------------------------------------
// Helper: human-readable expiration label
// ---------------------------------------------------------------------------
export const getExpirationLabel = (expiresAt) => {
  const exp = toDate(expiresAt);
  // An unparseable date is no more useful than a missing one, and saying so
  // beats the "Expired NaNd ago" the old inline arithmetic produced.
  if (!exp) return 'No expiry';

  // Shares getDaysUntilExpiration rather than repeating the arithmetic: this
  // label used to have its own rolling-24h copy, so the card could read
  // "Expires tomorrow" while the badge beside it was already color-coded
  // critical for today.
  const days = getDaysUntilExpiration(exp);
  if (days < 0) return `Expired ${Math.abs(days)}d ago`;
  if (days === 0) return 'Expires today';
  if (days === 1) return 'Expires tomorrow';
  if (days <= 30) return `Expires in ${days}d`;
  return exp.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

/**
 * useInventory Hook
 *
 * Manages inventory items with real-time Firestore updates.
 *
 * Usage:
 * const {
 *   items, loading, error,
 *   addItem, updateItem, deleteItem
 * } = useInventory();
 */
const useInventory = () => {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // ---------------------------------------------------------------------------
  // Real-time listener
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!user?.uid) {
      setItems([]);
      setLoading(false);
      return;
    }

    const inventoryRef = collection(db, 'users', user.uid, 'inventory');
    const q = query(inventoryRef, orderBy('name', 'asc'));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const docs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        setItems(docs);
        setLoading(false);
        setError(null);
      },
      (err) => {
        console.error('Error fetching inventory:', err);
        setError(friendlyError(err, { action: 'load your kitchen' }));
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user?.uid]);

  // ---------------------------------------------------------------------------
  // Add item
  // ---------------------------------------------------------------------------
  /**
   * Take typed shopping items the new stock takes care of off the list: buying yellow
   * onions is the "onions" someone typed (src/utils/shoppingMatch.js, the
   * same matching Hive's receipt route uses). Lines from the week's meals
   * need nothing; the list subtracts the kitchen every time it is read.
   *
   * Best effort: the food is in the kitchen whatever happens here, so a
   * failure is logged rather than turned into an error about the add.
   * Returns the names it ticked off.
   */
  const tickTypedItems = useCallback(
    async (names) => {
      if (!user?.uid) return [];
      try {
        const snap = await getDocs(collection(db, 'users', user.uid, 'shoppingItems'));
        const pending = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const covered = typedItemsCoveredBy(names, pending);
        await Promise.all(
          // Off the list, not into the Cart: the Cart is "picked up, not yet
          // put away", and this food is already in the kitchen. The same as
          // "Add to kitchen" does with a typed line (usePutAway).
          covered.map((item) => deleteDoc(doc(db, 'users', user.uid, 'shoppingItems', item.id)))
        );
        return covered.map((item) => item.name);
      } catch (err) {
        console.error('Error ticking off the shopping list:', err);
        return [];
      }
    },
    [user?.uid]
  );

  const addItem = useCallback(
    async ({
      name,
      quantity,
      unit,
      locationId,
      locationType,
      notes,
      shelfLifeDays,
      price,
      store,
      alwaysHave = false,
      alsoCovers = [],
    }) => {
      if (!user?.uid) return { success: false, error: 'Not authenticated' };

      if (!name?.trim()) return { success: false, error: 'Name is required.' };
      if (!quantity || quantity <= 0)
        return { success: false, error: 'Quantity must be greater than 0.' };
      if (!locationId) return { success: false, error: 'Please select a storage location.' };
      if (!['fridge', 'freezer', 'pantry'].includes(locationType))
        return { success: false, error: 'Invalid location type.' };

      try {
        const chosenShelfLife = hasExplicitShelfLife(shelfLifeDays);
        const resolvedShelfLife = chosenShelfLife
          ? Number(shelfLifeDays)
          : resolveShelfLifeDays(name, locationType);
        // A staple is topped up before it runs out, so it has no expiry date
        // to warn about — null keeps it off every expiry alert at once.
        const expiresAt = alwaysHave ? null : calcExpiresAt(locationType, resolvedShelfLife);
        const now = new Date();

        const ref = await addDoc(collection(db, 'users', user.uid, 'inventory'), {
          name: name.trim(),
          normalized: name.trim().toLowerCase(),
          quantity: Number(quantity),
          unit: unit || '',
          locationId,
          locationType,
          addedAt: serverTimestamp(),
          expiresAt,
          shelfLifeDays: resolvedShelfLife,
          shelfLifeSource: chosenShelfLife ? SHELF_LIFE_SOURCES.CUSTOM : SHELF_LIFE_SOURCES.DEFAULT,
          notes: notes || '',
          alwaysHave: Boolean(alwaysHave),
          alsoCovers: cleanAlsoCovers(alsoCovers),
          source: 'manual',
          purchaseHistory: [
            {
              addedAt: now,
              quantity: Number(quantity),
              unit: unit || '',
              price: price ? Number(price) : null,
              store: store || '',
            },
          ],
          totalTimesPurchased: 1,
        });

        const ticked = await tickTypedItems([name.trim()]);
        return { success: true, id: ref?.id ?? null, ticked };
      } catch (err) {
        console.error('Error adding inventory item:', err);
        return { success: false, error: friendlyError(err, { action: 'add that item' }) };
      }
    },
    [user?.uid, tickTypedItems]
  );

  // ---------------------------------------------------------------------------
  // Update item
  // ---------------------------------------------------------------------------
  const updateItem = useCallback(
    async (itemId, updates) => {
      if (!user?.uid) return { success: false, error: 'Not authenticated' };

      try {
        const itemRef = doc(db, 'users', user.uid, 'inventory', itemId);
        const existing = items.find((i) => i.id === itemId);

        const patch = {
          ...missingRequiredFields(existing, updates),
          ...updates,
          updatedAt: serverTimestamp(),
        };
        const freshKey = normalizedKeyFor(existing, updates);
        if (freshKey) patch.normalized = freshKey;
        if ('alsoCovers' in updates) patch.alsoCovers = cleanAlsoCovers(updates.alsoCovers);
        if ('alwaysHave' in updates) patch.alwaysHave = Boolean(updates.alwaysHave);
        const staple = 'alwaysHave' in updates ? Boolean(updates.alwaysHave) : isStaple(existing);
        const stoppedBeingStaple =
          'alwaysHave' in updates && !updates.alwaysHave && isStaple(existing);

        // Anything that can change how long the item keeps: an explicit shelf
        // life, a move to another kind of storage, or a rename that lands on a
        // different ingredient in the shelf-life table.
        //
        // A move or a rename is only recognized as such against an item we
        // hold. With no local copy — an id from outside the current snapshot —
        // every field would look changed and the shelf life would be
        // recalculated from `undefined`, landing on the 30-day last resort. An
        // explicit shelf life needs no comparison, so it still applies.
        const chosenShelfLife = hasExplicitShelfLife(updates.shelfLifeDays);
        const movedLocation =
          Boolean(existing) &&
          Boolean(updates.locationType) &&
          updates.locationType !== existing.locationType;
        const renamed =
          Boolean(existing) && Boolean(updates.name) && updates.name !== existing.name;

        let redatedDays = null;
        if (staple) {
          // Staples carry no expiry date; see addItem.
          patch.expiresAt = null;
        } else if (chosenShelfLife || movedLocation || renamed || stoppedBeingStaple) {
          const nextLocationType = updates.locationType ?? existing?.locationType;
          const nextName = updates.name ?? existing?.name;
          let days;

          if (chosenShelfLife) {
            // The cook typed a number: that wins, and it is theirs from now on.
            days = Number(updates.shelfLifeDays);
            patch.shelfLifeDays = days;
            patch.shelfLifeSource = SHELF_LIFE_SOURCES.CUSTOM;
          } else if (isCustomShelfLife(existing)) {
            // They chose this shelf life earlier; moving the item does not
            // give us license to overwrite it.
            days = Number(existing.shelfLifeDays);
          } else {
            // The stored shelf life was ours, so recalculate it for where the
            // item now lives — this is what makes freezing extend its life.
            days = resolveShelfLifeDays(nextName, nextLocationType);
            patch.shelfLifeDays = days;
            patch.shelfLifeSource = SHELF_LIFE_SOURCES.DEFAULT;
          }

          patch.expiresAt = calcExpiresAt(nextLocationType, days);
          // A move starts the clock again for everything in it; a typo fix or
          // a new shelf life does not, so each purchase keeps its own start.
          if (!movedLocation && !stoppedBeingStaple) redatedDays = days;
        }

        // An item bought more than once keeps its purchases apart
        // (src/utils/stockBatches.js): using some takes it from the batch that
        // goes off first, and a move shifts every batch's date together.
        if (Array.isArray(updates.batches)) {
          // The cook edited the purchases themselves: those amounts and dates
          // are the item now, and the total and soonest date follow from them.
          const given = updates.batches.filter((b) => b && Number(b.quantity) > 0);
          const total = given.reduce((sum, b) => sum + Number(b.quantity), 0);
          const batches = itemBatches({ quantity: total, batches: given });
          const summary = batchSummary(batches);
          patch.batches = batches;
          patch.quantity = summary.quantity;
          patch.expiresAt = staple ? null : summary.expiresAt;
          if (staple) patch.batches = batches.map((b) => ({ ...b, expiresAt: null }));
        } else if (existing && Array.isArray(existing.batches)) {
          let batches = itemBatches(existing);
          if ('quantity' in updates) batches = fitBatchesTo(batches, Number(updates.quantity));
          if (redatedDays !== null) {
            batches = redateBatches(batches, redatedDays);
            patch.expiresAt = batchSummary(batches).expiresAt ?? patch.expiresAt;
          } else if ('expiresAt' in patch) {
            batches = shiftBatchesTo(batches, patch.expiresAt);
          } else if (!staple) {
            const soonest = batchSummary(batches).expiresAt;
            if (soonest) patch.expiresAt = soonest;
          }
          patch.batches = batches;
        }

        // The edit form sends `shelfLifeDays: undefined` when the cook left it
        // alone; Firestore refuses undefined values outright.
        Object.keys(patch).forEach((key) => patch[key] === undefined && delete patch[key]);

        await updateDoc(itemRef, patch);
        return { success: true };
      } catch (err) {
        console.error('Error updating inventory item:', err);
        return { success: false, error: friendlyError(err, { action: 'save that item' }) };
      }
    },
    [user?.uid, items]
  );

  // ---------------------------------------------------------------------------
  // Restock: a new purchase of something already in the kitchen
  // ---------------------------------------------------------------------------

  /**
   * Add a purchase to an existing item instead of making a second card.
   *
   * The amount (in the item's unit) joins the item as its own batch, with an
   * expiry worked out from today, so the older food keeps its earlier date
   * and is the one Waste Alerts warns about and cooking uses first.
   *
   * @param {string} itemId
   * @param {{ quantity: number, shelfLifeDays?: number, price?: number, store?: string, unit?: string }} purchase
   */
  const restockItem = useCallback(
    async (itemId, { quantity, shelfLifeDays, price, store, unit, notes } = {}) => {
      if (!user?.uid) return { success: false, error: 'Not authenticated' };
      const amount = Number(quantity);
      if (!(amount > 0)) return { success: false, error: 'Quantity must be greater than 0.' };

      try {
        const itemRef = doc(db, 'users', user.uid, 'inventory', itemId);
        // Read it fresh: putting away a cart restocks one line after another,
        // and the snapshot this hook holds has not caught up with the last one.
        const snap = await getDoc(itemRef).catch(() => null);
        const existing = snap?.exists?.()
          ? { id: itemId, ...snap.data() }
          : items.find((i) => i.id === itemId);
        if (!existing) return { success: false, error: 'That item is no longer in your kitchen.' };

        const now = new Date();
        const staple = isStaple(existing);
        const days = hasExplicitShelfLife(shelfLifeDays)
          ? Number(shelfLifeDays)
          : Number(existing.shelfLifeDays) ||
            resolveShelfLifeDays(existing.name, existing.locationType);
        const batches = addBatch(itemBatches(existing), {
          quantity: amount,
          addedAt: now,
          expiresAt: staple ? null : calcExpiresAt(existing.locationType, days),
        });
        const summary = batchSummary(batches);

        const patch = {
          ...missingRequiredFields(existing, {}),
          quantity: summary.quantity,
          expiresAt: staple ? null : summary.expiresAt,
          batches,
          purchaseHistory: [
            ...(Array.isArray(existing.purchaseHistory) ? existing.purchaseHistory : []),
            {
              addedAt: now,
              quantity: amount,
              unit: unit ?? existing.unit ?? '',
              price: price ? Number(price) : null,
              store: store || '',
            },
          ],
          totalTimesPurchased: (Number(existing.totalTimesPurchased) || 1) + 1,
          updatedAt: serverTimestamp(),
        };
        // A note typed for this purchase joins the item's, rather than vanishing.
        const note = String(notes ?? '').trim();
        const kept = String(existing.notes ?? '').trim();
        if (note && !kept.includes(note)) patch.notes = kept ? `${kept}\n${note}` : note;

        await updateDoc(itemRef, patch);
        const ticked = await tickTypedItems([existing.name]);
        return { success: true, restocked: true, item: existing, ticked };
      } catch (err) {
        console.error('Error restocking inventory item:', err);
        return { success: false, error: friendlyError(err, { action: 'add to that item' }) };
      }
    },
    [user?.uid, items, tickTypedItems]
  );

  // ---------------------------------------------------------------------------
  // Amount check: "is this how much you still have?"
  // ---------------------------------------------------------------------------

  /**
   * The cook looked and says how much there is (src/utils/amountCheck.js).
   *
   * The same number keeps the amount and only notes when it was checked. A
   * lower one comes off the purchase that goes off soonest, like any use; a
   * higher one is a correction to the count.
   */
  const confirmAmount = useCallback(
    (itemId, quantity) => {
      const existing = items.find((i) => i.id === itemId);
      const next = Math.max(0, Math.round(Number(quantity) * 100) / 100);
      if (!Number.isFinite(next)) {
        return Promise.resolve({ success: false, error: 'Enter an amount, like 1 or 0.5.' });
      }
      const changes = { countedAt: new Date() };
      if (!existing || next !== Number(existing.quantity)) changes.quantity = next;
      return updateItem(itemId, changes);
    },
    [items, updateItem]
  );

  // ---------------------------------------------------------------------------
  // Replace: a new one, and the old one is gone
  // ---------------------------------------------------------------------------

  /**
   * Swap what is there for a fresh purchase: whatever was left goes, and the
   * new amount starts its own use-by date today.
   */
  const replaceItem = useCallback(
    (itemId, quantity) => {
      const existing = items.find((i) => i.id === itemId);
      const amount = Number(quantity);
      if (!existing || !(amount > 0)) {
        return Promise.resolve({
          success: false,
          error: 'That item is no longer in your kitchen.',
        });
      }
      const now = new Date();
      const days =
        Number(existing.shelfLifeDays) ||
        resolveShelfLifeDays(existing.name, existing.locationType);
      return updateItem(itemId, {
        batches: [
          {
            quantity: amount,
            addedAt: now,
            expiresAt: isStaple(existing) ? null : calcExpiresAt(existing.locationType, days),
          },
        ],
        purchaseHistory: [
          ...(Array.isArray(existing.purchaseHistory) ? existing.purchaseHistory : []),
          { addedAt: now, quantity: amount, unit: existing.unit || '', price: null, store: '' },
        ],
        totalTimesPurchased: (Number(existing.totalTimesPurchased) || 1) + 1,
        countedAt: now,
      });
    },
    [items, updateItem]
  );

  // ---------------------------------------------------------------------------
  // Restore: put an item back exactly as it was, for Undo
  // ---------------------------------------------------------------------------
  const restoreItem = useCallback(
    async (item) => {
      if (!user?.uid) return { success: false, error: 'Not authenticated' };
      const { id, ...data } = item || {};
      if (!id) return { success: false, error: 'Nothing to put back.' };
      try {
        await setDoc(doc(db, 'users', user.uid, 'inventory', id), data);
        return { success: true };
      } catch (err) {
        console.error('Error restoring inventory item:', err);
        return { success: false, error: friendlyError(err, { action: 'put that back' }) };
      }
    },
    [user?.uid]
  );

  // ---------------------------------------------------------------------------
  // Delete item
  // ---------------------------------------------------------------------------
  const deleteItem = useCallback(
    async (itemId) => {
      if (!user?.uid) return { success: false, error: 'Not authenticated' };

      try {
        await deleteDoc(doc(db, 'users', user.uid, 'inventory', itemId));
        return { success: true };
      } catch (err) {
        console.error('Error deleting inventory item:', err);
        return { success: false, error: friendlyError(err, { action: 'remove that item' }) };
      }
    },
    [user?.uid]
  );

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  const getItemById = useCallback((id) => items.find((i) => i.id === id) || null, [items]);

  const getItemsByLocation = useCallback(
    (locationId) => items.filter((i) => i.locationId === locationId),
    [items]
  );

  const getItemsByLocationType = useCallback(
    (type) => items.filter((i) => i.locationType === type),
    [items]
  );

  const getExpiringItems = useCallback(
    (withinDays = 5) =>
      items.filter((i) => isExpiringWithin(i, withinDays)).sort(byExpirySoonestFirst),
    [items]
  );

  return {
    items,
    loading,
    error,
    addItem,
    updateItem,
    restockItem,
    confirmAmount,
    replaceItem,
    restoreItem,
    deleteItem,
    getItemById,
    getItemsByLocation,
    getItemsByLocationType,
    getExpiringItems,
  };
};

export default useInventory;
