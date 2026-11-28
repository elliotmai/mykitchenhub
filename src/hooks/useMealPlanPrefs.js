// src/hooks/useMealPlanPrefs.js
// The cook's meal planning defaults (Settings → Meal planning), filled in
// with the app's own defaults: 2 servings, no restrictions, no AI.

import { useCallback, useMemo } from 'react';
import { useAuth } from './useAuth';
import { readMealPlanPrefs } from '../config/mealPlanOptions';

const useMealPlanPrefs = () => {
  const { userProfile, updateUserProfile } = useAuth();
  const prefs = useMemo(() => readMealPlanPrefs(userProfile), [userProfile]);

  /** Save new defaults, keeping every other preference as it is. */
  const savePrefs = useCallback(
    (next) =>
      updateUserProfile({
        preferences: {
          ...(userProfile?.preferences || {}),
          mealPlan: { ...readMealPlanPrefs({ preferences: { mealPlan: next } }) },
        },
      }),
    [userProfile, updateUserProfile]
  );

  return { prefs, savePrefs };
};

export default useMealPlanPrefs;
