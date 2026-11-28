// src/components/MealPlan/usePutAway.js
// Moving bought things from the shopping list's cart into the kitchen.
//
// Shared by both surfaces of the list (the Meal Plan page and the Shopping
// List screen), like useShoppingListActions, so "Add to kitchen" writes the
// same thing and says the same thing wherever it is tapped.
//
// What gets written for each line comes from src/utils/putAway.js. A line the
// cook typed in is taken off the list once it is in the kitchen. A line the
// week's meals produced needs nothing more: with the food now in the
// inventory, the list counts it as already in the kitchen by itself.

import { useCallback, useState } from 'react';

import useInventory from '../../hooks/useInventory';
import useShoppingList from '../../hooks/useShoppingList';
import useStorageLocations from '../../hooks/useStorageLocations';
import { convertQuantity, canonicalUnit } from '../../utils/ingredientMeasure';
import { locationName, putAwayDefaults } from '../../utils/putAway';
import { useToast } from '../Common';

const capitalizeFirst = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text);

/**
 * @returns {{
 *   locations: Array,
 *   defaultsFor: (row: object) => object,
 *   putAway: (lines: Array<{ row: object, manual: boolean, draft?: object }>) => Promise<object>,
 *   puttingAway: boolean,
 * }}
 */
export const usePutAway = () => {
  const { items: inventory, addItem, restockItem } = useInventory();
  const { locations } = useStorageLocations();
  const { removeItem } = useShoppingList();
  const { showError, showSuccess } = useToast();
  const [puttingAway, setPuttingAway] = useState(false);

  const defaultsFor = useCallback(
    (row) => putAwayDefaults(row, { inventory, locations }),
    [inventory, locations]
  );

  /** Write one line. `draft` is what the cook changed in the cart, if anything. */
  const writeOne = useCallback(
    async ({ row, manual, draft = {} }) => {
      const base = defaultsFor(row);
      const chosen = { ...base, ...draft };
      const location = locations.find((l) => l.id === chosen.locationId);
      const locationType = location?.type || chosen.locationType;
      const quantity = Number(chosen.quantity) || 1;

      // Topped up only while the cook kept it where it already lives.
      const topUp = base.topUp && chosen.locationId === base.locationId ? base.topUp : null;
      let result;
      if (topUp) {
        const sameMeasure = canonicalUnit(chosen.unit) && canonicalUnit(topUp.unit);
        const added = sameMeasure
          ? (convertQuantity(quantity, chosen.unit, topUp.unit) ?? quantity)
          : quantity;
        // Its own batch with its own expiry, so the older food keeps its date.
        result = await restockItem(topUp.id, {
          quantity: Math.round(added * 100) / 100,
          unit: topUp.unit,
        });
      } else {
        if (!chosen.locationId) {
          return {
            success: false,
            error: `Add a ${locationType} under Storage locations first, so ${row.name} has somewhere to go.`,
          };
        }
        result = await addItem({
          name: capitalizeFirst(chosen.name || row.name),
          quantity,
          unit: chosen.unit || '',
          locationId: chosen.locationId,
          locationType,
        });
      }

      if (result?.success && manual && row.id) await removeItem(row.id);
      return { ...result, location };
    },
    [defaultsFor, locations, addItem, restockItem, removeItem]
  );

  const putAway = useCallback(
    async (lines) => {
      if (!lines.length) return { success: true, added: 0 };
      setPuttingAway(true);
      const results = [];
      // One at a time: two lines for the same food must top up one after the
      // other, not both from the same starting amount.
      // eslint-disable-next-line no-restricted-syntax
      for (const line of lines) {
        // eslint-disable-next-line no-await-in-loop
        results.push(await writeOne(line));
      }
      setPuttingAway(false);

      const failed = results.filter((r) => !r?.success);
      const added = results.length - failed.length;
      if (failed.length) {
        showError(failed[0].error || 'Could not add that to your kitchen.');
      } else if (lines.length === 1) {
        const where = locationName(results[0].location);
        showSuccess(
          `${capitalizeFirst(lines[0].row.name)} added to your kitchen${where ? `, in ${where}` : ''}.`
        );
      } else {
        showSuccess(`Added ${added} items to your kitchen.`);
      }
      return { success: failed.length === 0, added };
    },
    [writeOne, showError, showSuccess]
  );

  return { locations, defaultsFor, putAway, puttingAway };
};

export default usePutAway;
