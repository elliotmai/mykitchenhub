// src/utils/shelfLife.js
// How long food keeps, and when it goes off: shared by the inventory hook
// (src/hooks/useInventory.js) and the board API's server code
// (netlify/lib/boardInventory.mjs), so an item added from either side gets
// the same expiry date.

import { lookupShelfLife } from '../hooks/useIngredientMetadata';

// ---------------------------------------------------------------------------
// Shelf life defaults (days) by location type
//
// Used when the ingredient shelf-life table has never heard of an item. When it
// *has* heard of it, `resolveShelfLifeDays` prefers the per-ingredient number:
// chicken keeps for 2 days in the fridge, ketchup for 180, and one blanket
// number for "fridge" would be wrong for both.
// ---------------------------------------------------------------------------
export const SHELF_LIFE_DEFAULTS = {
  freezer: 180,
  fridge: 7,
  pantry: 90,
};

/** Last-resort shelf life when even the location type is unrecognised. */
export const FALLBACK_SHELF_LIFE_DAYS = 30;

/**
 * How an item's stored `shelfLifeDays` came to be:
 *
 *   'default' — we calculated it, so we may recalculate it when things change
 *   'custom'  — the cook typed it in, so it is theirs and we leave it alone
 *
 * Without this, moving an item to the freezer could not extend its life: the
 * hook had no way to tell a number it had picked from one a person had.
 */
export const SHELF_LIFE_SOURCES = {
  DEFAULT: 'default',
  CUSTOM: 'custom',
};

// ---------------------------------------------------------------------------
// Shelf life lookup by ingredient + location (roadmap 6.1)
// ---------------------------------------------------------------------------

/**
 * Days an ingredient keeps in a given location.
 *
 * Falls back to the location default both when the ingredient is unknown and
 * when the table says it does not belong there at all — an item the cook has
 * actually put in the pantry still needs *some* expiry date.
 */
export const resolveShelfLifeDays = (name, locationType) => {
  const known = lookupShelfLife(name, locationType);
  if (typeof known === 'number') return known;

  return SHELF_LIFE_DEFAULTS[locationType] ?? FALLBACK_SHELF_LIFE_DAYS;
};

/** True when a caller actually supplied a shelf life, rather than leaving it blank. */
export const hasExplicitShelfLife = (value) =>
  value !== undefined && value !== null && value !== '' && !Number.isNaN(Number(value));

/**
 * Did a person choose this item's shelf life, or did we?
 *
 * Documents written before `shelfLifeSource` existed carry no answer, so they
 * are compared against what the lookup would have produced: a value that
 * matches was ours, anything else was deliberate.
 */
export const isCustomShelfLife = (item) => {
  if (!item) return false;
  if (item.shelfLifeSource === SHELF_LIFE_SOURCES.CUSTOM) return true;
  if (item.shelfLifeSource === SHELF_LIFE_SOURCES.DEFAULT) return false;

  if (item.shelfLifeDays === null || item.shelfLifeDays === undefined) return false;
  return Number(item.shelfLifeDays) !== resolveShelfLifeDays(item.name, item.locationType);
};

// ---------------------------------------------------------------------------
// Helper: calculate expiresAt from locationType + addedAt
// ---------------------------------------------------------------------------
export const calcExpiresAt = (locationType, shelfLifeDays) => {
  const days = shelfLifeDays ?? SHELF_LIFE_DEFAULTS[locationType] ?? FALLBACK_SHELF_LIFE_DAYS;
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
};
