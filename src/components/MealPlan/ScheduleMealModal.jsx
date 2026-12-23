// src/components/MealPlan/ScheduleMealModal.jsx
// Pick a recipe and put it on a day — roadmap 7.1.
//
// Built for a phone in one hand and a tablet on the fridge: one box to type
// what you're cooking, which searches the whole library as you type (name,
// ingredient and tag, typos forgiven); chips for meat and allergens; your
// favorites and recently planned meals up top before you type anything; and
// a footer that always says what is about to be added. Picking a recipe and
// pressing Add is two taps. Typing something that isn't a recipe ("Takeout")
// and pressing Add plans it as it is.
//
// Reads the shared `recipes` collection per the contract in
// firestore/firestore.rules. The library is kept for the page after the first
// open, so the picker opens instantly the second time and refreshes behind.

import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Form, Modal, Spinner } from 'react-bootstrap';
import { ChevronDown, ChevronRight, Search, Star, X } from 'lucide-react';
import { collection, doc, getDocs, query, updateDoc, where } from '../../backend/firestore';
import { db } from '../../services/firebase';
import { MEAL_TYPES, fromDayKey, shiftDayKey, toDayKey } from '../../hooks/useMealPlan';
import { groupDishes } from '../../dishes/dishLogic';
import { tagLabel } from '../../utils/tags';
import {
  FREE_FROM_TAGS,
  MEAT_TAGS,
  buildSearchIndex,
  foldText,
  popularTags,
  presentTags,
  searchRecipes,
} from '../../utils/recipeSearch';
import {
  patchCachedRecipe,
  recipeLabel,
  resetRecipeLibrary,
  sortByLabel,
  useRecipeLibrary,
} from './recipeLibrary';
import { scaleForShopping, servingsFactor } from '../../utils/recipeScale';
import './MealPlan.css';

export { recipeLabel, sortByLabel };

/** The ingredient shape a meal plan entry stores, from a recipe document. */
export const recipeIngredients = (recipe) =>
  (recipe?.ingredients || []).map((ingredient) => ({
    name: ingredient.name ?? '',
    normalized: (ingredient.normalized ?? ingredient.name ?? '').toString().trim().toLowerCase(),
    quantity: Number(ingredient.quantity) || 0,
    unit: ingredient.unit ?? '',
  }));

/**
 * A recipe's ingredients bought for `servings`: a recipe for 4 planned for 6
 * buys 1½× of everything, the same way the AI and fallback plans do. Linear on
 * purpose (src/utils/recipeScale.js scaleForShopping): the cook scales salt
 * back at the stove, but the shop has to cover the full amount. A recipe that
 * does not say what it serves is bought as written.
 */
export const recipeIngredientsFor = (recipe, servings) =>
  scaleForShopping(recipeIngredients(recipe), servingsFactor(recipe, servings));

/**
 * A planned meal's shopping after its servings change, or null when they did
 * not. From the recipe when it is in the library, so an old entry saved at the
 * recipe's own size comes out right (as written, whatever the servings, when
 * the recipe does not say what it serves); otherwise the saved list, rescaled
 * by new ÷ old.
 */
export const ingredientsForServings = (entry, servings, recipe = null) => {
  const next = Number(servings);
  const before = Number(entry?.servings);
  if (!(next > 0) || next === before) return null;
  if (Array.isArray(recipe?.ingredients) && recipe.ingredients.length) {
    return recipeIngredientsFor(recipe, next);
  }
  const saved = Array.isArray(entry?.usesIngredients) ? entry.usesIngredients : [];
  if (!saved.length || !(before > 0)) return null;
  return scaleForShopping(saved, next / before);
};

/** "Saturday, 5 December" under the date field, so the weekday is never a guess. */
const longDayLabel = (key) =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(key ?? ''))
    ? fromDayKey(key).toLocaleDateString('en-US', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })
    : '';

/** "Tue 1 Dec" for the footer. */
const shortDayLabel = (key) =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(key ?? ''))
    ? fromDayKey(key).toLocaleDateString(undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
    : '';

const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** "35 min", "1 h 10", or null. */
const timeLabel = (recipe) => {
  const total = (Number(recipe?.prepTime) || 0) + (Number(recipe?.cookTime) || 0);
  if (!total) return null;
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${m}` : `${h} h`;
};

/** The meat tags on a recipe, for the row's second line. */
const meatOf = (recipe) =>
  (recipe?.tags || []).map((t) => String(t).toLowerCase()).filter((t) => MEAT_TAGS.includes(t));

/** How many rows to draw before "Show more": enough to scroll, cheap to render. */
export const PAGE_SIZE = 40;

/** How far back "Recently planned" looks. */
const RECENT_DAYS = 60;

/** Forget the cached library (tests). */
export const resetRecipePickerCache = resetRecipeLibrary;

/** Touch screens get no autofocus: the keyboard would hide favorites and recents. */
const finePointer = () => {
  try {
    return window.matchMedia?.('(pointer: fine)')?.matches ?? false;
  } catch {
    return false;
  }
};

const EMPTY_FILTERS = { meats: [], freeFrom: [], tags: [], favorites: false };

/**
 * @param {string} date - the day the cook tapped "Add meal" on (YYYY-MM-DD).
 *                        Any other day can be picked, in any week.
 * @param {string} [sitting] - breakfast, lunch, dinner or snack, when a gap was tapped.
 * @param {string} [uid] - the signed-in cook, for "Recently planned".
 */
const ScheduleMealModal = ({ show, onHide, onSave, date, sitting = 'dinner', uid }) => {
  // The whole library: a cook with 600 recipes has to be able to find number 601.
  const { recipes, dishDocs, loading: loadingRecipes } = useRecipeLibrary(show);
  const [recentEntries, setRecentEntries] = useState([]);
  const [recipeId, setRecipeId] = useState('');
  const [text, setText] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [showMoreTags, setShowMoreTags] = useState(false);
  const [expandedDish, setExpandedDish] = useState(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [mealType, setMealType] = useState('dinner');
  const [servings, setServings] = useState(2);
  const [day, setDay] = useState(date || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const searchRef = useRef(null);

  useEffect(() => {
    if (!show) return;
    setDay(date || '');
    setError('');
    setRecipeId('');
    setText('');
    setFilters(EMPTY_FILTERS);
    setShowMoreTags(false);
    setExpandedDish(null);
    setLimit(PAGE_SIZE);
    setMealType(sitting);
    setServings(2);
  }, [show, date, sitting]);

  // ── Recently planned ────────────────────────────────────────────────────
  useEffect(() => {
    if (!show || !uid) return;
    let cancelled = false;
    const since = shiftDayKey(toDayKey(new Date()), -RECENT_DAYS);
    getDocs(query(collection(db, 'users', uid, 'mealPlanEntries'), where('date', '>=', since)))
      .then((snap) => {
        if (!cancelled) setRecentEntries((snap?.docs || []).map((d) => d.data()));
      })
      .catch(() => {
        if (!cancelled) setRecentEntries([]);
      });
    return () => {
      cancelled = true;
    };
  }, [show, uid]);

  useEffect(() => {
    if (show && finePointer()) {
      const t = setTimeout(() => searchRef.current?.focus(), 150);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [show]);

  // ── Derived ─────────────────────────────────────────────────────────────
  // Recipes for the same food sit under their dish; a dish can be planned
  // as itself ("Lasagna", which one decided when cooking) or as one recipe.
  const dishes = useMemo(() => groupDishes(recipes, dishDocs), [recipes, dishDocs]);
  const dishByRecipe = useMemo(() => {
    const map = new Map();
    dishes.forEach((d) => d.recipes.forEach((r) => map.set(r.id, d)));
    return map;
  }, [dishes]);
  const index = useMemo(() => buildSearchIndex(recipes), [recipes]);

  const meatChips = useMemo(() => presentTags(recipes, MEAT_TAGS), [recipes]);
  const freeFromChips = useMemo(() => presentTags(recipes, FREE_FROM_TAGS), [recipes]);
  const tagChips = useMemo(() => popularTags(recipes), [recipes]);

  const selectedDish = recipeId.startsWith('dish:')
    ? dishes.find((d) => `dish:${d.id}` === recipeId) || null
    : null;
  const selectedRecipe = useMemo(
    () => recipes.find((recipe) => recipe.id === recipeId) || null,
    [recipes, recipeId]
  );

  // Typing stays smooth on an old tablet: the list catches up a frame later.
  const deferredText = useDeferredValue(text);
  const searching = foldText(deferredText).length > 0;
  const filtering =
    filters.favorites ||
    filters.meats.length > 0 ||
    filters.freeFrom.length > 0 ||
    filters.tags.length > 0;

  /**
   * Rows for the list: a recipe, or a dish with several recipes under it.
   * A dish ranks as its best-matching recipe.
   */
  const results = useMemo(() => {
    const hits = searchRecipes(index, deferredText, filters);
    const rows = [];
    const seen = new Map();
    for (const { recipe } of hits) {
      const dish = dishByRecipe.get(recipe.id);
      if (dish && dish.recipes.length > 1) {
        if (seen.has(dish.id)) {
          seen.get(dish.id).matches.push(recipe);
          continue;
        }
        const row = { kind: 'dish', key: `dish:${dish.id}`, dish, matches: [recipe] };
        seen.set(dish.id, row);
        rows.push(row);
      } else {
        rows.push({ kind: 'recipe', key: recipe.id, recipe });
      }
    }
    return rows;
  }, [index, deferredText, filters, dishByRecipe]);

  const favorites = useMemo(() => results.filter((row) => rowFavorite(row)), [results]);

  const recents = useMemo(() => {
    const byId = new Map(recipes.map((r) => [r.id, r]));
    const sorted = [...recentEntries].sort((a, b) => String(b.date).localeCompare(a.date));
    const out = [];
    const keys = new Set();
    for (const entry of sorted) {
      const dish = entry.dishId ? dishes.find((d) => d.id === entry.dishId) : null;
      const recipe = entry.recipeId ? byId.get(entry.recipeId) : null;
      const row = dish
        ? { kind: 'dish', key: `dish:${dish.id}`, dish, matches: dish.recipes }
        : recipe
          ? { kind: 'recipe', key: recipe.id, recipe }
          : null;
      if (!row || keys.has(row.key) || rowFavorite(row)) continue;
      keys.add(row.key);
      out.push(row);
      if (out.length >= 6) break;
    }
    return out;
  }, [recentEntries, recipes, dishes]);

  // The typed text names a recipe exactly: use it, even without a tap.
  const exactMatch = useMemo(() => {
    const typed = foldText(text);
    if (!typed) return null;
    const found = recipes.filter((r) => foldText(recipeLabel(r)) === typed);
    return found.length === 1 ? found[0] : null;
  }, [recipes, text]);

  // ── Actions ─────────────────────────────────────────────────────────────
  const toggleIn = (key, value) =>
    setFilters((prev) => ({
      ...prev,
      [key]: prev[key].includes(value)
        ? prev[key].filter((v) => v !== value)
        : [...prev[key], value],
    }));

  const clearFilters = () => setFilters(EMPTY_FILTERS);

  const pick = (key) => {
    setError('');
    setRecipeId((current) => (current === key ? '' : key));
  };

  const toggleFavorite = async (recipe) => {
    const next = !recipe.favorite;
    patchCachedRecipe(recipe.id, { favorite: next });
    try {
      await updateDoc(doc(db, 'recipes', recipe.id), { favorite: next });
    } catch (err) {
      console.error('Error saving favorite:', err);
      patchCachedRecipe(recipe.id, { favorite: !next });
      setError('Could not save that favorite. Please try again.');
    }
  };

  const chosen = selectedDish
    ? { name: selectedDish.name, recipe: null, dish: selectedDish }
    : selectedRecipe
      ? { name: recipeLabel(selectedRecipe), recipe: selectedRecipe, dish: null }
      : exactMatch
        ? { name: recipeLabel(exactMatch), recipe: exactMatch, dish: null }
        : text.trim()
          ? { name: text.trim(), recipe: null, dish: null, custom: true }
          : null;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    if (!chosen) {
      setError('Choose a recipe, or type what you are cooking.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      setError('Pick a day for this meal.');
      return;
    }

    setSaving(true);
    const result = await onSave({
      date: day,
      mealType,
      servings: Math.max(1, Number(servings) || 1),
      recipeId: chosen.recipe?.id ?? null,
      recipeName: chosen.name,
      // A dish's shopping comes from the recipe it would be cooked with.
      usesIngredients: chosen.recipe
        ? recipeIngredientsFor(chosen.recipe, servings)
        : chosen.dish?.favorite
          ? recipeIngredientsFor(chosen.dish.favorite, servings)
          : [],
      ...(chosen.dish ? { dishId: chosen.dish.id } : {}),
    });
    setSaving(false);

    if (result?.success) onHide();
    else setError(result?.error || 'Could not add that meal. Please try again.');
  };

  // Enter in the search box picks the best match; a second Enter adds it.
  const handleSearchKey = (event) => {
    if (event.key !== 'Enter') return;
    if (!recipeId && !exactMatch && searching && results.length > 0) {
      event.preventDefault();
      pick(results[0].key);
      event.currentTarget.blur();
    }
  };

  // ── Rendering ───────────────────────────────────────────────────────────
  const renderRecipeRow = (recipe, { nested = false } = {}) => {
    const selected = recipeId === recipe.id || (!recipeId && exactMatch?.id === recipe.id);
    const time = timeLabel(recipe);
    const meat = meatOf(recipe);
    const cooked = Number(recipe.timesCooked) || 0;
    const meta = [
      time,
      meat.length ? meat.map(capitalize).join(', ') : null,
      cooked ? `Cooked ${cooked}×` : null,
    ].filter(Boolean);
    return (
      <li
        key={recipe.id}
        className={`meal-pick__row${nested ? ' meal-pick__row--nested' : ''}${
          selected ? ' is-selected' : ''
        }`}
      >
        <button
          type="button"
          className="meal-pick__main"
          aria-pressed={selected}
          onClick={() => pick(recipe.id)}
        >
          {recipe.imageUrl ? (
            <img className="meal-pick__pic" src={recipe.imageUrl} alt="" loading="lazy" />
          ) : (
            <span className="meal-pick__pic" aria-hidden="true">
              {recipeLabel(recipe).charAt(0)}
            </span>
          )}
          <span className="meal-pick__text">
            <span className="meal-pick__name">{recipeLabel(recipe)}</span>
            {meta.length > 0 && <span className="meal-pick__meta">{meta.join(', ')}</span>}
          </span>
        </button>
        <button
          type="button"
          className={`meal-pick__star${recipe.favorite ? ' is-on' : ''}`}
          aria-pressed={Boolean(recipe.favorite)}
          aria-label={`Favorite ${recipeLabel(recipe)}`}
          onClick={() => toggleFavorite(recipe)}
        >
          <Star size={18} aria-hidden="true" fill={recipe.favorite ? 'currentColor' : 'none'} />
        </button>
      </li>
    );
  };

  const renderRow = (row) => {
    if (row.kind === 'recipe') return renderRecipeRow(row.recipe);
    const { dish } = row;
    const key = `dish:${dish.id}`;
    const selected = recipeId === key;
    // While searching, open a dish when the match is one particular version of it.
    const open =
      expandedDish === dish.id || (searching && row.matches.length < dish.recipes.length);
    const shown = searching ? row.matches : dish.recipes;
    return (
      <li key={key} className="meal-pick__group">
        <div className={`meal-pick__row${selected ? ' is-selected' : ''}`}>
          <button
            type="button"
            className="meal-pick__main"
            aria-pressed={selected}
            onClick={() => pick(key)}
          >
            {dish.recipes.find((r) => r.imageUrl) ? (
              <img
                className="meal-pick__pic"
                src={dish.recipes.find((r) => r.imageUrl).imageUrl}
                alt=""
                loading="lazy"
              />
            ) : (
              <span className="meal-pick__pic" aria-hidden="true">
                {dish.name.charAt(0)}
              </span>
            )}
            <span className="meal-pick__text">
              <span className="meal-pick__name">{dish.name}</span>
              <span className="meal-pick__meta">
                {dish.recipes.length} recipes, choose which when cooking
              </span>
            </span>
          </button>
          <button
            type="button"
            className="meal-pick__star"
            aria-expanded={open}
            aria-label={`${open ? 'Hide' : 'Show'} the ${dish.name} recipes`}
            onClick={() => setExpandedDish(open ? '' : dish.id)}
          >
            {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
          </button>
        </div>
        {open && (
          <ul className="meal-pick__list">
            {shown.map((r) => renderRecipeRow(r, { nested: true }))}
          </ul>
        )}
      </li>
    );
  };

  const chip = (labelText, active, onClick, key = labelText) => (
    <button
      key={key}
      type="button"
      className={`meal-pick__chip${active ? ' is-on' : ''}`}
      aria-pressed={active}
      onClick={onClick}
    >
      {labelText}
    </button>
  );

  const anyFavorites = recipes.some((r) => r.favorite);
  const browsing = !searching && !filtering;
  const listRows = browsing
    ? results.filter((row) => !rowFavorite(row) && !recents.some((r) => r.key === row.key))
    : results;
  const visibleTags = showMoreTags
    ? tagChips
    : [...tagChips.slice(0, 8), ...filters.tags.filter((t) => !tagChips.slice(0, 8).includes(t))];

  return (
    <Modal
      show={show}
      onHide={onHide}
      centered
      scrollable
      fullscreen="sm-down"
      size="lg"
      className="meal-pick-modal"
    >
      <Form onSubmit={handleSubmit} className="meal-pick">
        <Modal.Header closeButton>
          <Modal.Title style={{ fontSize: 'var(--mkh-font-size-large, 1.15rem)' }}>
            Add a meal
          </Modal.Title>
        </Modal.Header>

        <Modal.Body className="meal-pick__body">
          {error && <Alert variant="danger">{error}</Alert>}

          <div className="meal-pick__when">
            <Form.Group controlId="meal-day" className="meal-pick__day">
              <Form.Label className="visually-hidden">Day</Form.Label>
              {/* A real date field rather than this week's seven days, so a meal
                  can go on any day ahead. The phone shows its own calendar. */}
              <Form.Control
                type="date"
                value={day}
                onChange={(event) => setDay(event.target.value)}
                required
              />
              {longDayLabel(day) && (
                <Form.Text className="text-muted">{longDayLabel(day)}</Form.Text>
              )}
            </Form.Group>

            <div className="meal-pick__meals" role="radiogroup" aria-label="Meal">
              {MEAL_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={mealType === type}
                  className={`meal-pick__meal${mealType === type ? ' is-on' : ''}`}
                  onClick={() => setMealType(type)}
                >
                  {capitalize(type)}
                </button>
              ))}
            </div>
          </div>

          <div className="meal-pick__search">
            <Search size={18} className="meal-pick__search-icon" aria-hidden="true" />
            <Form.Control
              ref={searchRef}
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              aria-label="What are you cooking?"
              placeholder="Search recipes, or type any meal"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setLimit(PAGE_SIZE);
                if (recipeId) setRecipeId('');
              }}
              onKeyDown={handleSearchKey}
            />
            {text && (
              <button
                type="button"
                className="meal-pick__clear"
                aria-label="Clear search"
                onClick={() => {
                  setText('');
                  searchRef.current?.focus();
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>

          <div className="meal-pick__chips" role="group" aria-label="Filter recipes">
            {anyFavorites &&
              chip(
                <>
                  <Star size={12} aria-hidden="true" fill="currentColor" /> Favorites
                </>,
                filters.favorites,
                () => setFilters((f) => ({ ...f, favorites: !f.favorites })),
                'favorites'
              )}
            {meatChips.map((t) =>
              chip(tagLabel(t), filters.meats.includes(t), () => toggleIn('meats', t))
            )}
          </div>
          {freeFromChips.length > 0 && (
            <div className="meal-pick__chips" role="group" aria-label="Allergens">
              {freeFromChips.map((t) =>
                chip(tagLabel(t), filters.freeFrom.includes(t), () => toggleIn('freeFrom', t))
              )}
            </div>
          )}
          {tagChips.length > 0 && (
            <div className="meal-pick__chips" role="group" aria-label="Tags">
              {visibleTags.map((t) =>
                chip(tagLabel(t), filters.tags.includes(t), () => toggleIn('tags', t))
              )}
              {tagChips.length > 8 && (
                <button
                  type="button"
                  className="meal-pick__chip meal-pick__chip--more"
                  aria-expanded={showMoreTags}
                  onClick={() => setShowMoreTags((v) => !v)}
                >
                  {showMoreTags ? 'Fewer tags' : `+${tagChips.length - 8} tags`}
                </button>
              )}
            </div>
          )}

          {loadingRecipes && recipes.length === 0 ? (
            <div className="d-flex align-items-center gap-2 text-muted py-3">
              <Spinner animation="border" size="sm" /> Loading your recipes…
            </div>
          ) : (
            <div className="meal-pick__results" aria-live="polite">
              {browsing && favorites.length > 0 && (
                <section>
                  <h3 className="meal-pick__heading">Favorites</h3>
                  <ul className="meal-pick__list">{favorites.map(renderRow)}</ul>
                </section>
              )}
              {browsing && recents.length > 0 && (
                <section>
                  <h3 className="meal-pick__heading">Recently planned</h3>
                  <ul className="meal-pick__list">{recents.map(renderRow)}</ul>
                </section>
              )}

              <section>
                <h3 className="meal-pick__heading d-flex justify-content-between">
                  <span>
                    {browsing
                      ? `All recipes (${recipes.length})`
                      : `${results.length} match${results.length === 1 ? '' : 'es'}`}
                  </span>
                  {filtering && (
                    <button type="button" className="meal-pick__link" onClick={clearFilters}>
                      Clear filters
                    </button>
                  )}
                </h3>
                {listRows.length === 0 ? (
                  <p className="text-muted small mb-0">
                    {text.trim()
                      ? `No recipe matches. Add to plan saves “${text.trim()}” as its own meal.`
                      : recipes.length === 0
                        ? 'No recipes yet. Type what you are cooking and add it.'
                        : 'Nothing matches those filters.'}
                  </p>
                ) : (
                  <ul className="meal-pick__list">{listRows.slice(0, limit).map(renderRow)}</ul>
                )}
                {listRows.length > limit && (
                  <Button
                    variant="light"
                    className="w-100 mt-2"
                    onClick={() => setLimit((n) => n + PAGE_SIZE * 3)}
                  >
                    Show more ({listRows.length - limit} left)
                  </Button>
                )}
              </section>
            </div>
          )}
        </Modal.Body>

        <Modal.Footer className="meal-pick__footer">
          <div className="meal-pick__summary" aria-live="polite">
            {chosen ? (
              <>
                <strong className="meal-pick__summary-name">{chosen.name}</strong>
                <span className="text-muted">
                  {[shortDayLabel(day), capitalize(mealType), chosen.custom ? 'no recipe' : null]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </>
            ) : (
              <span className="text-muted">Pick a recipe or type a meal</span>
            )}
          </div>
          <div className="meal-pick__actions">
            <div className="meal-pick__servings">
              <button
                type="button"
                aria-label="Fewer servings"
                onClick={() => setServings((s) => Math.max(1, (Number(s) || 1) - 1))}
              >
                −
              </button>
              <Form.Control
                type="number"
                inputMode="numeric"
                min="1"
                aria-label="Servings"
                value={servings}
                onChange={(event) => setServings(event.target.value)}
              />
              <button
                type="button"
                aria-label="More servings"
                onClick={() => setServings((s) => (Number(s) || 0) + 1)}
              >
                +
              </button>
            </div>
            <Button type="submit" variant="primary" disabled={saving} className="meal-pick__add">
              {saving ? 'Adding…' : 'Add to plan'}
            </Button>
          </div>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

/** A row is a favorite when its recipe is, or any recipe of its dish is. */
function rowFavorite(row) {
  return row.kind === 'recipe'
    ? Boolean(row.recipe.favorite)
    : row.dish.recipes.some((r) => r.favorite);
}

export default ScheduleMealModal;
