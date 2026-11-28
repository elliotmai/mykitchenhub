// src/components/MealPlan/recipeLibrary.js
// The household's recipe library, read once per page and shared by the meal
// plan board (thumbnails, the recipe preview) and the "Add a meal" picker.
//
// One read of every recipe, kept for the page: the second open of anything
// that needs it is instant, and a refresh happens behind it.

import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs } from '../../backend/firestore';
import { db } from '../../services/firebase';

/** Recipes are written with `name`; older legacy imports use `title`. Accept both. */
export const recipeLabel = (recipe) => recipe?.name || recipe?.title || 'Untitled recipe';

/** Alphabetical by the label the cook actually reads. */
export const sortByLabel = (recipes) =>
  [...recipes].sort((a, b) => recipeLabel(a).localeCompare(recipeLabel(b)));

let cache = null;
let inflight = null;
const listeners = new Set();

/** What has been read so far, or null before the first read. */
export const cachedLibrary = () => cache;

/** Forget the library (tests). */
export const resetRecipeLibrary = () => {
  cache = null;
  inflight = null;
};

/** Change one recipe in the kept copy, and tell every screen showing it. */
export const patchCachedRecipe = (id, changes) => {
  if (!cache) return;
  cache = {
    ...cache,
    recipes: cache.recipes.map((r) => (r.id === id ? { ...r, ...changes } : r)),
  };
  listeners.forEach((fn) => fn(cache));
};

/**
 * Read every recipe and dish document. Concurrent callers share one read.
 * Deliberately no orderBy('name'): it would drop legacy recipes that only
 * carry `title`. Sorting here costs nothing.
 */
export const loadRecipeLibrary = () => {
  if (inflight) return inflight;
  inflight = Promise.all([
    getDocs(collection(db, 'recipes')),
    getDocs(collection(db, 'dishes')).catch(() => ({ docs: [] })),
  ])
    .then(([snapshot, dishSnap]) => {
      cache = {
        recipes: sortByLabel(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))),
        dishDocs: Object.fromEntries((dishSnap?.docs || []).map((d) => [d.id, d.data()])),
      };
      listeners.forEach((fn) => fn(cache));
      return cache;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
};

/**
 * The library for a component: what is kept straight away, then a fresh read
 * whenever `active` turns on.
 */
export const useRecipeLibrary = (active = true) => {
  const [library, setLibrary] = useState(cache);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    listeners.add(setLibrary);
    return () => listeners.delete(setLibrary);
  }, []);

  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;
    if (!cache) setLoading(true);
    setFailed(false);
    loadRecipeLibrary()
      .catch((err) => {
        console.error('Error loading recipes:', err);
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active]);

  const byId = useMemo(() => new Map((library?.recipes || []).map((r) => [r.id, r])), [library]);

  return {
    recipes: library?.recipes || [],
    dishDocs: library?.dishDocs || {},
    byId,
    loading,
    failed,
  };
};
