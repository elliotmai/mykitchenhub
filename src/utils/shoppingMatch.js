// src/utils/shoppingMatch.js
// Which typed shopping items a bit of new stock takes care of.
//
// When food goes into the kitchen (put away from the cart, added by hand in
// Inventory, or through Hive's kitchen_add_inventory from a receipt), a typed
// item for the same food is done: buying "yellow onions" ticks off a typed
// "onions", and "whole milk" ticks off "milk". Exact names were too strict for
// that, so this uses the shopping list's own idea of "the same food":
// `ingredientKey` (prep notes, plurals, a clove of garlic) and `satisfies`
// from the ingredient ontology (a kind of the thing, never the reverse of a
// general thing for a specific one: buying "cream" does not tick "heavy cream").
//
// Used by the app (src/hooks/useInventory.js) and the board API
// (netlify/lib/boardInventory.mjs), so the two tick off the same items.

import { ingredientKey } from './ingredientMeasure';
import { satisfies } from './ingredientOntology';

/** Does stock named `have` take care of a typed item named `typed`? */
export const coversTyped = (have, typed) => {
  const h = ingredientKey(have);
  const w = ingredientKey(typed);
  if (!h || !w) return false;
  return h === w || satisfies(h, w);
};

/**
 * The typed items still to buy that any of `names` covers.
 *
 * @param {string[]} names        what went into the kitchen (as named on the
 *                                receipt and as the inventory item it joined)
 * @param {Array<{id, name, normalized?, status}>} manualItems
 */
export const typedItemsCoveredBy = (names = [], manualItems = []) => {
  const have = names.filter(Boolean);
  if (!have.length) return [];
  return manualItems.filter(
    (item) =>
      item &&
      item.status !== 'bought' &&
      have.some((name) => coversTyped(name, item.normalized || item.name))
  );
};
