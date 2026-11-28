// src/utils/putAway.js
// From the cart to the kitchen: what to write to the inventory for a line the
// cook has just bought.
//
// Every line gets a sensible default, so "Add all to kitchen" needs no typing:
//
//   * Something the kitchen already keeps (same ingredient, not a staple) is
//     topped up where it already lives, in the unit it is already counted in.
//   * Anything else goes to the default storage of the kind it keeps best in:
//     frozen peas to the freezer, milk and chicken to the fridge, potatoes and
//     pasta to the pantry (the shelf-life table first, then the shop aisle).
//   * The amount is what was bought: the list's amount less what was already
//     on hand, or 1 when the line had no number.
//
// Pure, so the cart and its tests agree on every default.

import { sectionFor } from '../config/storeSections';
import { lookupShelfLife } from '../hooks/useIngredientMetadata';
import { canonicalUnit, convertQuantity, ingredientCore, ingredientKey } from './ingredientMeasure';

const LOCATION_TYPES = ['fridge', 'freezer', 'pantry'];

/** The shelf-life entry for a name, trying it as written, singular and plural. */
const shelfLifeEntry = (name) => {
  const base = String(name ?? '')
    .toLowerCase()
    .trim();
  const tries = [base, `${base}s`, `${base}es`, base.replace(/e?s$/, '')];
  for (const candidate of tries) {
    const fridge = lookupShelfLife(candidate, 'fridge');
    const pantry = lookupShelfLife(candidate, 'pantry');
    if (fridge !== undefined || pantry !== undefined) return { fridge, pantry };
  }
  return null;
};

/** Where a newly bought thing usually goes: 'fridge', 'freezer' or 'pantry'. */
export const locationTypeFor = (name) => {
  const text = String(name ?? '').toLowerCase();
  if (/\bfrozen\b|\bice cream\b/.test(text)) return 'freezer';
  const section = sectionFor(text);
  if (section === 'frozen') return 'freezer';

  // "Russet potatoes" keeps the way potatoes do.
  const entry =
    shelfLifeEntry(text) ||
    shelfLifeEntry(ingredientKey(text)) ||
    shelfLifeEntry(ingredientCore(ingredientKey(text)));
  if (entry) {
    if (entry.pantry) return 'pantry';
    if (entry.fridge) return 'fridge';
  }
  if (section === 'meat' || section === 'dairy' || section === 'produce') return 'fridge';
  return 'pantry';
};

/**
 * The storage location to use for a kind of storage: the one marked default,
 * else the first in the cook's order. Null when they have none of that kind.
 */
export const defaultLocationFor = (locations = [], type) => {
  const ofType = locations
    .filter((location) => location?.type === type)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  return ofType.find((location) => location.isDefault) || ofType[0] || null;
};

/** What a storage location is called on screen. */
export const locationName = (location) =>
  location ? location.label || location.name || location.type : '';

const round = (value) => Math.round(Number(value) * 100) / 100;

/** How much was bought: what the list asked for, less what was already there. */
export const boughtAmount = (row) => {
  const quantity = Number(row?.quantity) || 0;
  const onHand = Number(row?.onHand) || 0;
  const amount = onHand > 0 && onHand < quantity ? quantity - onHand : quantity;
  return amount > 0 ? round(amount) : 1;
};

/** The non-staple inventory item a bought line tops up, if the kitchen keeps one. */
export const matchingStock = (row, inventory = []) => {
  const key = ingredientKey(row?.normalized || row?.name);
  if (!key) return null;
  return (
    inventory.find(
      (item) =>
        item &&
        item.alwaysHave !== true &&
        ingredientKey(item.normalized || item.name) === key &&
        (!canonicalUnit(item.unit) ||
          !canonicalUnit(row.unit) ||
          convertQuantity(1, row.unit, item.unit) !== null)
    ) || null
  );
};

/**
 * The item a new purchase should be added to, if the kitchen already keeps it
 * in the same place: same food, a unit that converts, not a staple.
 *
 * @returns {{ item: object, quantity: number }|null} quantity in the item's unit
 */
export const restockTarget = (inventory = [], { name, unit, locationId, quantity } = {}) => {
  const here = inventory.filter((item) => item && item.locationId === locationId);
  const item = matchingStock({ name, unit }, here);
  if (!item) return null;
  // Two bags of spinach do not top up a pound of it: the units must agree.
  const sameWord = String(item.unit || '').toLowerCase() === String(unit || '').toLowerCase();
  const converted =
    canonicalUnit(unit) && canonicalUnit(item.unit)
      ? convertQuantity(Number(quantity), unit, item.unit)
      : null;
  if (!sameWord && converted === null) return null;
  return { item, quantity: round(sameWord ? Number(quantity) : converted) };
};

/**
 * The default write for one cart line.
 *
 * @returns {{ name, quantity, unit, locationType, locationId, topUp: object|null }}
 *   `topUp` is the inventory item to add the amount to; null means a new item.
 */
export const putAwayDefaults = (row, { inventory = [], locations = [] } = {}) => {
  const name = String(row?.name ?? '').trim();
  const quantity = boughtAmount(row);
  const unit = row?.unit || '';
  const topUp = matchingStock(row, inventory);

  if (topUp) {
    const locationType = LOCATION_TYPES.includes(topUp.locationType)
      ? topUp.locationType
      : locationTypeFor(name);
    const sameUnit = canonicalUnit(topUp.unit) && canonicalUnit(unit);
    return {
      name,
      quantity: sameUnit ? round(convertQuantity(quantity, unit, topUp.unit)) : quantity,
      unit: sameUnit ? topUp.unit : unit || topUp.unit || '',
      locationType,
      locationId: topUp.locationId || defaultLocationFor(locations, locationType)?.id || null,
      topUp,
    };
  }

  const locationType = locationTypeFor(name);
  return {
    name,
    quantity,
    unit,
    locationType,
    locationId: defaultLocationFor(locations, locationType)?.id || null,
    topUp: null,
  };
};

export default putAwayDefaults;
