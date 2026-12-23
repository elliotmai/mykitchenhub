// src/components/Recipes/RecipeList.jsx
// The cookbook's front page: the shelves and the recipe tin, the plates of
// dishes, or every recipe in one list, under one search box. All filtering
// happens in memory: the whole library is already streamed by useRecipes, and
// a cook with a few hundred recipes gets an instant response instead of a
// round trip per keystroke.

import React, { useMemo, useState } from 'react';
import { Button, Form, Spinner } from 'react-bootstrap';
import { Plus, Search, SlidersHorizontal, Star, X } from 'lucide-react';

import Sheet from '../Common/Sheet';
import BookShelves from '../../cookbook/BookShelves';
import RecipeTin from '../../cookbook/RecipeTin';
import { TIN, shelveRecipes } from '../../cookbook/books';
import DishTable from '../../dishes/DishTable';
import RecipeCard from './RecipeCard';
import {
  filterRecipes,
  normalizeName,
  sortRecipes,
  SORT_MODES,
  DIFFICULTIES,
  RECIPE_SOURCES,
  SOURCE_LABELS,
} from '../../hooks/useRecipes';
import { FREE_FROM_TAGS, MEAT_TAGS, popularTags, presentTags } from '../../utils/recipeSearch';
import { tagLabel } from '../../utils/tags';
import '../../cookbook/Cookbook.css';

/** Everything about how the library is being looked at. The page keeps it while a recipe is open. */
export const LIBRARY_START = {
  view: 'books',
  search: '',
  tags: [],
  book: '',
  source: '',
  difficulty: '',
  maxMinutes: '',
  sort: 'newest',
  favorites: false,
  allBooks: false,
  allDishes: false,
  shown: 60,
};
const PAGE = 60;
const TOP_TAGS = 6;

const TIME_FILTERS = [
  { value: '', label: 'Any' },
  { value: '15', label: 'Under 15 min' },
  { value: '30', label: 'Under 30 min' },
  { value: '60', label: 'Under 1 hour' },
];

const Chip = ({ on, onClick, children, ...rest }) => (
  <button type="button" className="cb-chip" aria-pressed={on} onClick={onClick} {...rest}>
    {children}
  </button>
);

const ChipSet = ({ title, options, isOn, onPick }) =>
  options.length === 0 ? null : (
    <>
      <h3>{title}</h3>
      <div className="cb-chipset" role="group" aria-label={title}>
        {options.map(({ value, label }) => (
          <Chip key={value} on={isOn(value)} onClick={() => onPick(value)}>
            {label}
          </Chip>
        ))}
      </div>
    </>
  );

const tagOption = (tag) => ({ value: tag, label: tagLabel(tag) });
/** "dairy-free" under "Free of" is just "Dairy". */
const freeOption = (tag) => ({ value: tag, label: tagLabel(tag).replace(/[ -]free$/i, '') });

const FilterSheet = ({ recipes, books, state, set, toggleTag, count, onHide, onClear }) => {
  const others = useMemo(() => popularTags(recipes), [recipes]);
  const [all, setAll] = useState(false);
  const picked = (tag) => state.tags.includes(tag);
  const pickOne = (key) => (value) => set({ [key]: state[key] === value ? '' : value });
  const shownTags = all ? others : others.filter((t, i) => i < 14 || picked(t));

  return (
    <Sheet
      show
      onHide={onHide}
      title="Filter recipes"
      footer={
        <>
          <Button variant="light" onClick={onClear}>
            Clear
          </Button>
          <Button variant="primary" onClick={onHide}>
            Show {count} {count === 1 ? 'recipe' : 'recipes'}
          </Button>
        </>
      }
    >
      <ChipSet
        title="Free of"
        options={presentTags(recipes, FREE_FROM_TAGS).map(freeOption)}
        isOn={picked}
        onPick={toggleTag}
      />
      <ChipSet
        title="Meat"
        options={presentTags(recipes, MEAT_TAGS).map(tagOption)}
        isOn={picked}
        onPick={toggleTag}
      />
      <ChipSet
        title="Time"
        options={TIME_FILTERS}
        isOn={(v) => state.maxMinutes === v}
        onPick={(v) => set({ maxMinutes: v })}
      />
      <ChipSet
        title="Difficulty"
        options={DIFFICULTIES.map(tagOption)}
        isOn={(v) => state.difficulty === v}
        onPick={pickOne('difficulty')}
      />
      <ChipSet title="Kind" options={shownTags.map(tagOption)} isOn={picked} onPick={toggleTag} />
      {others.length > shownTags.length && (
        <Button variant="link" className="px-0" onClick={() => setAll(true)}>
          Show all {others.length}
        </Button>
      )}
      <Form.Label className="sheet__label" htmlFor="library-book">
        Book
      </Form.Label>
      <Form.Select
        id="library-book"
        value={state.book}
        onChange={(e) => set({ book: e.target.value })}
      >
        <option value="">Any book</option>
        {books.map((b) => (
          <option key={b.id} value={b.id}>
            {b.title}
          </option>
        ))}
      </Form.Select>
      <Form.Label className="sheet__label" htmlFor="library-source">
        How it was added
      </Form.Label>
      <Form.Select
        id="library-source"
        value={state.source}
        onChange={(e) => set({ source: e.target.value })}
      >
        <option value="">Any way</option>
        {RECIPE_SOURCES.map((s) => (
          <option key={s} value={s}>
            {SOURCE_LABELS[s]}
          </option>
        ))}
      </Form.Select>
      <Form.Label className="sheet__label" htmlFor="library-sort">
        Order
      </Form.Label>
      <Form.Select
        id="library-sort"
        value={state.sort}
        onChange={(e) => set({ sort: e.target.value })}
      >
        {SORT_MODES.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </Form.Select>
    </Sheet>
  );
};

/**
 * @param {array}    recipes     - every recipe from useRecipes
 * @param {boolean}  loading
 * @param {function} onAdd
 * @param {function} onView      - (recipe, origin) => void
 * @param {function} [onOpenBook] - (book, spine element) => void
 * @param {function} onEdit, onDelete, [onCook], [onToggleFavorite] - (recipe) => void
 * @param {string}   currentUid  - the signed-in cook's uid, for the delete guard
 * @param {function} [onOpenSync] - opens the legacy sync dashboard
 * @param {function} [groupDishes] - (recipes) => dishes
 * @param {function} [onOpenDish], [onMergeDishes]
 * @param {object}   [shelf]     - shelveRecipes(recipes), when the page has it already
 * @param {object}   [library], {function} [onLibrary] - see LIBRARY_START
 */
const RecipeList = ({
  recipes = [],
  loading = false,
  onAdd,
  onView,
  onOpenBook,
  onEdit,
  onDelete,
  onCook,
  onOpenSync,
  currentUid,
  groupDishes,
  onOpenDish,
  onMergeDishes,
  landedDish = null,
  onToggleFavorite,
  shelf: shelfProp,
  library,
  onLibrary,
  tinAt = 0,
  onTinAt,
}) => {
  const [own, setOwn] = useState(LIBRARY_START);
  const state = library ?? own;
  const change = onLibrary ?? setOwn;
  const set = (patch) => change((prev) => ({ ...prev, shown: PAGE, ...patch }));
  const [filtering, setFiltering] = useState(false);

  const shelf = useMemo(() => shelfProp ?? shelveRecipes(recipes), [shelfProp, recipes]);
  const allBooks = useMemo(() => (shelf.tin ? [...shelf.books, shelf.tin] : shelf.books), [shelf]);
  const favoriteCount = useMemo(() => recipes.filter((r) => r.favorite).length, [recipes]);
  const topTags = useMemo(() => popularTags(recipes).slice(0, TOP_TAGS), [recipes]);

  const { search, tags, source, difficulty, maxMinutes, sort, favorites, book } = state;
  const visible = useMemo(() => {
    const list = filterRecipes(recipes, {
      search,
      tags,
      source,
      difficulty,
      maxMinutes: maxMinutes ? Number(maxMinutes) : null,
      favorites,
    });
    return sortRecipes(book ? list.filter((r) => shelf.bookOf(r.id)?.id === book) : list, sort);
  }, [recipes, search, tags, source, difficulty, maxMinutes, favorites, book, sort, shelf]);

  const inSheet = tags.length + [source, difficulty, maxMinutes, book].filter(Boolean).length;
  const narrowed = Boolean(search.trim()) || favorites || inSheet > 0;
  const view = state.view === 'dishes' && !groupDishes ? 'all' : state.view;

  const dishes = useMemo(
    () => (view === 'dishes' ? groupDishes(visible) : []),
    [view, groupDishes, visible]
  );
  const foundBooks = useMemo(() => {
    const q = normalizeName(search);
    return q.length < 2 ? [] : allBooks.filter((b) => normalizeName(b.title).includes(q));
  }, [allBooks, search]);

  const toggleTag = (tag) =>
    set({ tags: tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag] });
  const clear = () =>
    set({
      search: '',
      tags: [],
      source: '',
      difficulty: '',
      maxMinutes: '',
      favorites: false,
      book: '',
    });

  if (loading) {
    return (
      <div className="cb-loading">
        <Spinner size="sm" /> Loading recipes…
      </div>
    );
  }

  const openDish = (dish) =>
    dish.recipes.length === 1 || !onOpenDish ? onView(dish.recipes[0]) : onOpenDish(dish);

  const empty = () => {
    if (favorites && favoriteCount === 0)
      return (
        <div className="cb-none">
          <h2>No favorites yet</h2>
          <p>Tap the star on a recipe to keep it here.</p>
          <Button variant="outline-primary" onClick={() => set({ favorites: false })}>
            Show all recipes
          </Button>
        </div>
      );
    return (
      <div className="cb-none">
        <h2>No recipes match</h2>
        <p>Try fewer words, or take a filter off.</p>
        <Button variant="outline-primary" onClick={clear}>
          Clear filters
        </Button>
      </div>
    );
  };

  const grid = () => (
    <>
      <div className="cb-results">
        {visible.slice(0, state.shown).map((recipe) => (
          <RecipeCard
            key={recipe.id}
            recipe={recipe}
            onView={onView}
            onEdit={onEdit}
            onDelete={onDelete}
            onCook={onCook}
            currentUid={currentUid}
            onToggleFavorite={onToggleFavorite}
          />
        ))}
      </div>
      {visible.length > state.shown && (
        <div className="cb-foot">
          <Button
            variant="outline-primary"
            onClick={() => change((prev) => ({ ...prev, shown: prev.shown + PAGE }))}
          >
            Show more
          </Button>
        </div>
      )}
    </>
  );

  const showShelves = view === 'books' && !narrowed;

  return (
    <div className="recipe-list">
      <div className="cookbook__wrap">
        <header className="cookbook__head">
          <h1>Cookbook</h1>
          <Button variant="primary" onClick={onAdd}>
            <Plus size={18} aria-hidden="true" className="me-1" />
            Add recipe
          </Button>
        </header>

        {recipes.length === 0 ? (
          <div className="cb-none">
            <h2>No recipes yet</h2>
            <p>
              Add one from a link, a photo, a file or typed in. It goes on the shelf with the book
              or site it came from.
            </p>
          </div>
        ) : (
          <>
            <div className="cookbook__bar">
              <div className="cookbook__find">
                <div>
                  <Search size={18} aria-hidden="true" />
                  <input
                    type="search"
                    placeholder={`Search ${recipes.length} recipes`}
                    aria-label="Search recipes"
                    value={search}
                    onChange={(e) => set({ search: e.target.value })}
                  />
                  {search && (
                    <button
                      type="button"
                      className="cookbook__clear"
                      aria-label="Clear search"
                      onClick={() => set({ search: '' })}
                    >
                      <X size={18} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <Button
                  variant={inSheet ? 'primary' : 'outline-secondary'}
                  className={
                    inSheet ? 'd-inline-flex align-items-center gap-2' : 'cookbook__filter'
                  }
                  onClick={() => setFiltering(true)}
                >
                  <SlidersHorizontal size={18} aria-hidden="true" />
                  {inSheet ? `Filters, ${inSheet} on` : 'Filters'}
                </Button>
              </div>
              <div className="cb-seg" role="group" aria-label="Show recipes">
                {[
                  ['books', 'Books'],
                  ...(groupDishes ? [['dishes', 'Dishes']] : []),
                  ['all', 'All recipes'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={view === value}
                    onClick={() => set({ view: value })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="cb-chips" role="group" aria-label="Quick filters">
              <Chip on={favorites} onClick={() => set({ favorites: !favorites })}>
                <Star size={16} aria-hidden="true" fill={favorites ? 'currentColor' : 'none'} />
                Favorites
              </Chip>
              <Chip
                on={maxMinutes === '30'}
                onClick={() => set({ maxMinutes: maxMinutes === '30' ? '' : '30' })}
              >
                Under 30 min
              </Chip>
              {[...topTags, ...tags.filter((t) => !topTags.includes(t))].map((tag) => (
                <Chip key={tag} on={tags.includes(tag)} onClick={() => toggleTag(tag)}>
                  {tagLabel(tag)}
                </Chip>
              ))}
            </div>
          </>
        )}
      </div>

      {recipes.length > 0 && showShelves && (
        <>
          <BookShelves
            books={shelf.books}
            onOpen={(b, spine) => (onOpenBook ? onOpenBook(b, spine) : onView(b.recipes[0]))}
            showAll={state.allBooks}
            onShowAll={(allOn) => change((prev) => ({ ...prev, allBooks: allOn }))}
          />
          {shelf.tin && (
            <RecipeTin tin={shelf.tin} onOpen={onView} startAt={tinAt} onSettle={onTinAt} />
          )}
        </>
      )}

      {recipes.length > 0 && !showShelves && (
        <>
          <div className="cookbook__wrap">
            {foundBooks.length > 0 && (
              <div className="cb-found">
                {foundBooks.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    style={{ background: b.cover, color: b.ink }}
                    onClick={() => (b.id === TIN ? onView(b.recipes[0]) : onOpenBook?.(b, null))}
                  >
                    {b.title} <small>{b.count}</small>
                  </button>
                ))}
              </div>
            )}
            {narrowed && (
              <p className="cb-count">
                Showing {visible.length} of {recipes.length} recipes
                <Button variant="link" className="px-0" onClick={clear}>
                  Clear filters
                </Button>
              </p>
            )}
            {visible.length === 0 ? empty() : view !== 'dishes' && grid()}
          </div>
          {view === 'dishes' && visible.length > 0 && (
            <DishTable
              dishes={dishes}
              onOpen={openDish}
              onMerge={narrowed ? undefined : onMergeDishes}
              landed={landedDish}
              showAll={state.allDishes}
              onShowAll={(allOn) => change((prev) => ({ ...prev, allDishes: allOn }))}
            />
          )}
        </>
      )}

      {onOpenSync && view === 'all' && (
        <div className="cb-foot">
          <Button variant="link" onClick={onOpenSync}>
            Legacy Sync
          </Button>
        </div>
      )}

      {filtering && (
        <FilterSheet
          recipes={recipes}
          books={allBooks}
          state={state}
          set={set}
          toggleTag={toggleTag}
          count={visible.length}
          onHide={() => setFiltering(false)}
          onClear={clear}
        />
      )}
    </div>
  );
};

export default RecipeList;
