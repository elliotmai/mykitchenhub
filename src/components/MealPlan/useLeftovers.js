// src/components/MealPlan/useLeftovers.js
// Putting a cooked meal's leftovers in the fridge, and taking them out again.
//
// A leftover is an inventory item (src/utils/leftovers.js leftoverItemFor):
// in the fridge, expiring on its eat-by day, so the inventory list and Waste
// Alerts already know about it. It is written here rather than through
// useInventory.addItem because it carries `leftoverOf` and is bought zero
// times, which addItem has no say in; and taken out here too, so the meal
// plan does not open a second inventory subscription to delete one doc.
//
// Saving also stamps the meal with `leftoversSavedAt`, so once the leftovers
// are finished the meal sheet does not offer to put them away again.

import { useCallback } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from '../../backend/firestore';

import { db } from '../../services/firebase';
import { useAuth } from '../../hooks/useAuth';
import useStorageLocations from '../../hooks/useStorageLocations';
import { toDayKey } from '../../hooks/useMealPlan';
import { friendlyError } from '../../utils/firebaseErrors';
import { dayKeyOf, leftoverItemFor } from '../../utils/leftovers';

/**
 * @returns {{
 *   saveLeftovers: (entry: object, servings: number) => Promise<{ success, error? }>,
 *   finishLeftovers: (itemId: string) => Promise<{ success, error? }>,
 * }}
 */
export const useLeftovers = () => {
  const { user } = useAuth();
  const { locations } = useStorageLocations();

  const saveLeftovers = useCallback(
    async (entry, servings) => {
      if (!user?.uid) return { success: false, error: 'Not authenticated' };
      const fridge =
        locations.find((l) => l.type === 'fridge' && l.isDefault) ||
        locations.find((l) => l.type === 'fridge');
      if (!fridge) {
        return {
          success: false,
          error:
            'Add a fridge under Storage locations first, so the leftovers have somewhere to go.',
        };
      }
      const today = toDayKey(new Date());
      // The day it was cooked, not the day the leftovers were saved.
      const cookedOn = dayKeyOf(entry.cookedAt) || today;
      try {
        const item = leftoverItemFor(entry, {
          servings,
          cookedOn: cookedOn > today ? today : cookedOn,
          today,
          location: fridge,
        });
        await addDoc(collection(db, 'users', user.uid, 'inventory'), {
          ...item,
          addedAt: serverTimestamp(),
        });
        if (entry.id) {
          // The leftovers are in the fridge either way; a missed stamp only
          // means the sheet could offer them again once they are finished.
          await updateDoc(doc(db, 'users', user.uid, 'mealPlanEntries', entry.id), {
            leftoversSavedAt: serverTimestamp(),
          }).catch((err) => console.error('Error marking leftovers saved:', err));
        }
        return { success: true, item };
      } catch (err) {
        console.error('Error saving leftovers:', err);
        return { success: false, error: friendlyError(err, { action: 'save the leftovers' }) };
      }
    },
    [user?.uid, locations]
  );

  const finishLeftovers = useCallback(
    async (itemId) => {
      if (!user?.uid) return { success: false, error: 'Not authenticated' };
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'inventory', itemId));
        return { success: true };
      } catch (err) {
        console.error('Error finishing leftovers:', err);
        return { success: false, error: friendlyError(err, { action: 'take the leftovers out' }) };
      }
    },
    [user?.uid]
  );

  const freezer =
    locations.find((l) => l.type === 'freezer' && l.isDefault) ||
    locations.find((l) => l.type === 'freezer') ||
    null;

  return { saveLeftovers, finishLeftovers, freezer };
};

export default useLeftovers;
