// src/utils/recipeSearch.js
// Finding a recipe quickly in a library of hundreds, for the meal plan picker.
//
// Forgiving on purpose: case, accents and punctuation don't matter
// ("creme brulee" finds "Crème Brûlée"), plurals don't matter ("potato" finds
// "Potatoes"), every typed word may be the start of a word ("chick enchil"),
// and a small typo still finds the recipe ("lasagnia", "chiken"). Every typed
// word has to match something (the name, a tag or an ingredient), and a match
// in the name ranks above a tag, which ranks above an ingredient.
//
// Pure functions over a prebuilt index, so a keystroke costs a few
// milliseconds even across 600+ recipes and the ranking is easy to test.

import { singular } from '../dishes/dishLogic';
import { normalizeTag, normalizeTags } from './tags';

/** The meat tags the database keeps on every recipe (kitchen.recipe_diet_tags). */
export const MEAT_TAGS = ['beef', 'pork', 'poultry', 'lamb', 'fish', 'shellfish', 'no meat'];

/** The allergen tags, written as what the recipe is free of so they can be ANDed. */
export const FREE_FROM_TAGS = [
  'dairy-free',
  'egg-free',
  'gluten-free',
  'nut-free',
  'soy-free',
  'sesame-free',
];

const DIET_TAGS = new Set([...MEAT_TAGS, ...FREE_FROM_TAGS]);

/** Is this one of the automatic meat or allergen tags? */
export const isDietTag = (tag) => DIET_TAGS.has(normalizeTag(tag));

/** Lower case, no accents, no punctuation, single spaces. */
export const foldText = (text) =>
  String(text ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** The words of a text as they are compared: folded and singular. */
export const searchWords = (text) => {
  const folded = foldText(text);
  return folded ? folded.split(' ').map(singular) : [];
};

/**
 * Edit distance between `a` and `b`, counting a swap of two neighbouring
 * letters as one edit, giving up (returning max + 1) once it is over `max`.
 */
export const editDistance = (a, b, max = 2) => {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prevPrev = null;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (prevPrev && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prevPrev[j - 2] + 1);
      }
      row.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prevPrev = prev;
    prev = row;
  }
  return prev[b.length];
};

/** How many typos a typed word may carry: none when short, one, then two. */
const allowedTypos = (word) => (word.length < 4 ? 0 : word.length < 8 ? 1 : 2);

/**
 * How well one typed word matches a list of words: 3 for the same word,
 * 2 for the start of one, 1 for a near miss (a typo), 0 for nothing.
 */
const wordMatch = (typed, words) => {
  let best = 0;
  const typos = allowedTypos(typed);
  for (const w of words) {
    if (w === typed) return 3;
    if (w.startsWith(typed)) best = 2;
    else if (best < 1 && typos > 0) {
      // A typo in a whole word ("chiken"), or in the part typed so far ("lasagnia" for
      // "lasagna", "chikn" for the start of "chicken").
      if (
        editDistance(typed, w, typos) <= typos ||
        (w.length > typed.length && editDistance(typed, w.slice(0, typed.length), typos) <= typos)
      ) {
        best = 1;
      }
    }
  }
  return best;
};

const label = (recipe) => recipe?.name || recipe?.title || '';

/** One recipe's searchable words, worked out once rather than on every keystroke. */
export const indexRecipe = (recipe) => {
  const tags = normalizeTags(recipe?.tags);
  const ingredients = Array.isArray(recipe?.ingredients) ? recipe.ingredients : [];
  return {
    recipe,
    folded: foldText(label(recipe)),
    name: searchWords(label(recipe)),
    tags,
    tagWords: [...new Set(tags.flatMap(searchWords))],
    ingredients: [
      ...new Set(ingredients.flatMap((i) => searchWords(i?.name ?? i?.normalized ?? ''))),
    ],
  };
};

/** The index for a whole library. */
export const buildSearchIndex = (recipes = []) => recipes.map(indexRecipe);

/**
 * How well an indexed recipe matches what was typed: 0 for not at all, more
 * for better. An empty search matches everything with a score of 1.
 */
export const scoreEntry = (entry, query) => {
  const typed = searchWords(query);
  if (typed.length === 0) return 1;

  let score = 0;
  for (const word of typed) {
    const inName = wordMatch(word, entry.name);
    if (inName) {
      score += [0, 4, 9, 10][inName];
      continue;
    }
    const inTag = wordMatch(word, entry.tagWords);
    if (inTag >= 2) {
      score += 6;
      continue;
    }
    const inIngredient = wordMatch(word, entry.ingredients);
    if (inIngredient >= 2) score += 3;
    else if (inTag || inIngredient) score += 1;
    else return 0;
  }

  const phrase = foldText(query);
  if (entry.folded === phrase) score += 30;
  else if (entry.folded.startsWith(phrase)) score += 15;
  else if (entry.folded.includes(phrase)) score += 6;
  return score;
};

/**
 * The picker's filters.
 *
 * @param {object}   filters
 * @param {string[]} filters.meats     - any of these (beef OR poultry)
 * @param {string[]} filters.freeFrom  - all of these (dairy-free AND nut-free)
 * @param {string[]} filters.tags      - all of these
 * @param {boolean}  filters.favorites - favourites only
 */
export const passesFilters = (recipe, { meats = [], freeFrom = [], tags = [], favorites } = {}) => {
  if (favorites && !recipe?.favorite) return false;
  if (meats.length === 0 && freeFrom.length === 0 && tags.length === 0) return true;
  const own = normalizeTags(recipe?.tags);
  if (meats.length > 0 && !meats.some((t) => own.includes(normalizeTag(t)))) return false;
  if (!freeFrom.every((t) => own.includes(normalizeTag(t)))) return false;
  if (!tags.every((t) => own.includes(normalizeTag(t)))) return false;
  return true;
};

/**
 * The recipes that match, best first. With nothing typed: favourites, then
 * the most cooked, then A to Z.
 *
 * @returns {{ recipe: object, score: number }[]}
 */
export const searchRecipes = (index = [], query = '', filters = {}) => {
  const typed = foldText(query).length > 0;
  const out = [];
  for (const entry of index) {
    if (!passesFilters(entry.recipe, filters)) continue;
    const score = scoreEntry(entry, query);
    if (score > 0) out.push({ recipe: entry.recipe, score });
  }
  const cooked = (r) => Number(r?.timesCooked) || 0;
  return out.sort(
    (a, b) =>
      (typed ? b.score - a.score : 0) ||
      Boolean(b.recipe.favorite) - Boolean(a.recipe.favorite) ||
      (typed ? 0 : cooked(b.recipe) - cooked(a.recipe)) ||
      label(a.recipe).localeCompare(label(b.recipe))
  );
};

/**
 * Tags worth offering as chips: the ones the library actually uses, most used
 * first, without the meat and allergen tags (they have their own rows).
 */
export const popularTags = (recipes = []) => {
  const counts = new Map();
  for (const r of recipes) {
    for (const t of normalizeTags(r?.tags)) {
      if (!DIET_TAGS.has(t)) counts.set(t, (counts.get(t) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([t]) => t);
};

/** The meat and allergen tags present in the library, in their usual order. */
export const presentTags = (recipes = [], wanted = []) => {
  const seen = new Set(recipes.flatMap((r) => normalizeTags(r?.tags)));
  return wanted.filter((t) => seen.has(t));
};
