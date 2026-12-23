// src/hooks/useRecipeSuggestions.js
// Matches the shared recipe library against the food that is about to go off —
// roadmap 6.3.
//
// Reads the `recipes` collection per firestore.rules (any signed-in user may
// read it) and matches recipe `ingredients[].name` / `.normalized` against the
// inventory's `normalized` field.

import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit as limitTo, query } from '../backend/firestore';

import { db } from '../services/firebase';
import { useAuth } from './useAuth';
import { byExpirySoonestFirst } from './useInventory';
import { friendlyError } from '../utils/firebaseErrors';
import { makeFrom, stockKeys } from '../utils/homemade';
import { ingredientKey } from '../utils/ingredientMeasure';

/** Recipes pulled per lookup — plenty for matching, small enough to stay cheap. */
export const RECIPE_FETCH_LIMIT = 200;

/**
 * How meals scheduled from here are tagged.
 *
 * This is one of the `source` values Phase 7's mealPlanEntries rules allow —
 * it is their vocabulary, not ours, so it stays spelled their way.
 */
export const MEAL_PLAN_SOURCE = 'waste-prevention';

/** A stable empty list, so a missing argument does not re-run the matching. */
const EMPTY = [];

const normalize = (value) =>
  String(value ?? '')
    .toLowerCase()
    .trim();

/** The normalized names a recipe ingredient could be known by. */
export const ingredientNames = (ingredient) => {
  if (typeof ingredient === 'string') return [normalize(ingredient)];
  return [normalize(ingredient?.normalized), normalize(ingredient?.name)].filter(Boolean);
};

/** Minimum name length before containment matching is allowed. */
const MIN_CONTAINMENT_LENGTH = 4;

/**
 * Crude singular form — enough for a kitchen, not for a dictionary.
 *
 * Recipes and shopping habits disagree about number: a recipe asks for "egg"
 * and the fridge holds "Eggs". Comparing the singular forms catches that
 * without loosening the containment rule below, which is what keeps "egg"
 * away from "eggplant".
 */
export const singularize = (word) => {
  if (word.length < 3) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (/(ch|sh|ss|x|z)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
};

/**
 * Does a recipe ingredient refer to this inventory item?
 *
 * Three rules, loosest last:
 *   1. the same name (already lower-cased and trimmed by `normalize`)
 *   2. the same name but for plural — "egg" is "eggs"
 *   3. one contains the other, so a cook's "chicken" matches a recipe's
 *      "chicken breast"
 *
 * Rule 3 only applies to names of four characters or more; without that,
 * "egg" would match "eggplant" and put an aubergine curry at the top of the
 * list for someone with eggs to use up.
 */
export const ingredientMatchesItem = (ingredientName, itemName) => {
  const a = normalize(ingredientName);
  const b = normalize(itemName);
  if (!a || !b) return false;
  if (a === b) return true;
  if (singularize(a) === singularize(b)) return true;
  if (a.length < MIN_CONTAINMENT_LENGTH || b.length < MIN_CONTAINMENT_LENGTH) return false;
  return a.includes(b) || b.includes(a);
};

/** A recipe's display name, tolerating both documented and legacy field names. */
export const recipeTitle = (recipe) => recipe?.name ?? recipe?.title ?? 'Untitled recipe';

/**
 * Score every recipe by how much of the at-risk food it would use up.
 *
 * Sorted by the number of expiring items used, then by which of those expires
 * soonest — a recipe that saves three things beats one that saves two, and a
 * tie is broken by urgency.
 */
export const matchRecipesToItems = (recipes, expiringItems, inventoryItems = []) => {
  // Neither list is guaranteed: the recipe collection can be empty or still
  // loading, and a caller can pass whatever it has.
  if (!Array.isArray(recipes) || !Array.isArray(expiringItems)) return [];

  // What the rest of the kitchen has, for ingredients made from other ones.
  const stock = stockKeys([
    ...(Array.isArray(inventoryItems) ? inventoryItems : []),
    ...expiringItems,
  ]);
  const inStock = (key) => stock.has(key);
  const expiringFor = (key) =>
    expiringItems.filter((item) => ingredientMatchesItem(key, item.normalized ?? item.name));

  const matches = recipes.map((recipe) => {
    const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];

    const usesItems = expiringItems.filter((item) =>
      ingredients.some((ingredient) =>
        ingredientNames(ingredient).some((name) =>
          ingredientMatchesItem(name, item.normalized ?? item.name)
        )
      )
    );

    // An ingredient the cook can make uses up what it is made from: a recipe
    // that wants buttermilk rescues the milk about to turn.
    const makes = [];
    ingredients.forEach((ingredient) => {
      const names = ingredientNames(ingredient);
      if (names.some((name) => stock.has(ingredientKey(name)))) return;
      const made = names
        .map((name) => makeFrom(name, inStock, (key) => expiringFor(key).length > 0))
        .find(Boolean);
      if (!made) return;
      const rescued = made.uses.flatMap(expiringFor);
      if (!rescued.length) return;
      makes.push(made);
      rescued.forEach((item) => {
        if (!usesItems.includes(item)) usesItems.push(item);
      });
    });

    return {
      recipe,
      title: recipeTitle(recipe),
      usesItems,
      makes,
      matchCount: usesItems.length,
      soonestExpiry: usesItems.slice().sort(byExpirySoonestFirst)[0]?.expiresAt ?? null,
    };
  });

  return matches
    .filter((match) => match.matchCount > 0)
    .sort((a, b) => {
      if (b.matchCount !== a.matchCount) return b.matchCount - a.matchCount;
      const byExpiry = byExpirySoonestFirst(
        { expiresAt: a.soonestExpiry },
        { expiresAt: b.soonestExpiry }
      );
      if (byExpiry !== 0) return byExpiry;
      return a.title.localeCompare(b.title);
    });
};

/**
 * useRecipeSuggestions
 *
 * @param {Array} expiringItems  - inventory documents to cook through
 * @param {Array} inventoryItems - the whole inventory, for ingredients the cook
 *                                 can make from what they have
 */
const useRecipeSuggestions = (expiringItems = [], inventoryItems = EMPTY) => {
  const { user } = useAuth();
  const [recipes, setRecipes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;

    if (!user?.uid) {
      setRecipes([]);
      setLoading(false);
      return undefined;
    }

    const load = async () => {
      setLoading(true);
      try {
        const snapshot = await getDocs(
          query(collection(db, 'recipes'), limitTo(RECIPE_FETCH_LIMIT))
        );
        if (cancelled) return;
        setRecipes(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
        setError(null);
      } catch (err) {
        if (cancelled) return;
        console.error('Error loading recipes for suggestions:', err);
        setError(friendlyError(err, { action: 'find recipe ideas' }));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  const suggestions = useMemo(
    () => matchRecipesToItems(recipes, expiringItems, inventoryItems),
    [recipes, expiringItems, inventoryItems]
  );

  return {
    recipes,
    suggestions,
    loading,
    error,
  };
};

export default useRecipeSuggestions;
