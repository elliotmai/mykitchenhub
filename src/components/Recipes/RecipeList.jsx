// src/components/Recipes/RecipeList.jsx
// The recipe library: search, tag and difficulty filters, sorting, and the
// card grid. All filtering happens in memory — the whole library is already
// streamed by useRecipes, and a cook with a few hundred recipes gets an
// instant response instead of a round trip per keystroke.

import { tagLabel } from '../../utils/tags';
import React, { useState, useMemo } from 'react';
import { Row, Col, Form, InputGroup, Button, Spinner } from 'react-bootstrap';
import { Search, Plus, X, BookOpen, RefreshCw, Upload, Star } from 'lucide-react';

import { FilterPanel, ChipFilter } from '../Common';

import RecipeCard from './RecipeCard';
import DishCard from '../../dishes/DishCard';
import {
  collectTags,
  filterRecipes,
  sortRecipes,
  SORT_MODES,
  DIFFICULTIES,
  RECIPE_SOURCES,
  SOURCE_LABELS,
} from '../../hooks/useRecipes';

const TIME_FILTERS = [
  { value: '', label: 'Any time' },
  { value: '15', label: 'Under 15 min' },
  { value: '30', label: 'Under 30 min' },
  { value: '60', label: 'Under 1 hour' },
];

/**
 * RecipeList
 *
 * @param {array}    recipes     - every recipe from useRecipes
 * @param {boolean}  loading
 * @param {function} onAdd       - () => void
 * @param {function} onView      - (recipe) => void
 * @param {function} onEdit      - (recipe) => void
 * @param {function} onDelete    - (recipe) => void
 * @param {function} onCook      - (recipe) => void
 * @param {string}   currentUid  - the signed-in cook's uid, for the delete guard
 * @param {function} onOpenSync  - () => void — opens the legacy sync dashboard
 * @param {function} onOpenImport - () => void — opens the Pestle import
 * @param {function} onToggleFavorite - (recipe) => void — the star on each card
 */
const RecipeList = ({
  recipes = [],
  loading = false,
  onAdd,
  onView,
  onEdit,
  onDelete,
  onCook,
  onOpenSync,
  onOpenImport,
  currentUid,
  groupDishes,
  onOpenDish,
  onToggleFavorite,
}) => {
  // Dishes (recipes for the same food together) when the page can group them.
  const [byDish, setByDish] = useState(Boolean(groupDishes));
  const [search, setSearch] = useState('');
  const [selectedTags, setSelectedTags] = useState([]);
  const [source, setSource] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [maxMinutes, setMaxMinutes] = useState('');
  const [sortMode, setSortMode] = useState('newest');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const favoriteCount = useMemo(() => recipes.filter((r) => r.favorite).length, [recipes]);

  const allTags = useMemo(() => collectTags(recipes), [recipes]);

  const visibleRecipes = useMemo(
    () =>
      sortRecipes(
        filterRecipes(recipes, {
          search,
          tags: selectedTags,
          source,
          difficulty,
          maxMinutes: maxMinutes ? Number(maxMinutes) : null,
          favorites: favoritesOnly,
        }),
        sortMode
      ),
    [recipes, search, selectedTags, source, difficulty, maxMinutes, sortMode, favoritesOnly]
  );

  const visibleDishes = useMemo(
    () => (byDish && groupDishes ? groupDishes(visibleRecipes) : []),
    [byDish, groupDishes, visibleRecipes]
  );

  const openDish = (dish) =>
    dish.recipes.length === 1 || !onOpenDish ? onView(dish.recipes[0]) : onOpenDish(dish);

  const toggleTag = (tag) =>
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );

  // What the collapsed panel reports. Search sits outside the panel — it is the
  // one control worth permanent space — so it is deliberately not counted.
  const activeFilterCount =
    selectedTags.length + (source ? 1 : 0) + (difficulty ? 1 : 0) + (maxMinutes ? 1 : 0);

  const filtersActive =
    favoritesOnly ||
    Boolean(search) ||
    selectedTags.length > 0 ||
    Boolean(source) ||
    Boolean(difficulty) ||
    Boolean(maxMinutes);

  const clearFilters = () => {
    setFavoritesOnly(false);
    setSearch('');
    setSelectedTags([]);
    setSource('');
    setDifficulty('');
    setMaxMinutes('');
  };

  if (loading) {
    return (
      <div className="d-flex align-items-center justify-content-center py-5 text-muted gap-2">
        <Spinner size="sm" /> Loading recipes…
      </div>
    );
  }

  return (
    <div className="recipe-list">
      {/* ── Header ── */}
      <div className="page-header">
        <div>
          <h1 className="h3 mb-0">Recipes</h1>
          <small className="text-muted">
            {recipes.length} recipe{recipes.length !== 1 ? 's' : ''} in your library
            {groupDishes &&
              byDish &&
              `, as ${visibleDishes.length} dish${visibleDishes.length === 1 ? '' : 'es'}`}
          </small>
        </div>
        <div className="page-header__actions">
          {onOpenSync && (
            <Button
              variant="link"
              className="d-flex align-items-center gap-2 page-header__quiet"
              onClick={onOpenSync}
            >
              <RefreshCw size={16} aria-hidden="true" />
              Legacy Sync
            </Button>
          )}
          {onOpenImport && (
            <Button
              variant="outline-secondary"
              className="d-flex align-items-center gap-2"
              onClick={onOpenImport}
            >
              <Upload size={16} />
              Import
            </Button>
          )}
          <Button variant="primary" className="d-flex align-items-center gap-2" onClick={onAdd}>
            <Plus size={18} />
            Add Recipe
          </Button>
        </div>
      </div>

      {/* ── Search: always visible, never folded away ── */}
      <Row className="g-2 mb-2 align-items-center">
        <Col xs={12} md={6}>
          <InputGroup>
            <InputGroup.Text
              style={{ background: 'var(--mkh-bg-card)', border: '1px solid var(--mkh-border)' }}
            >
              <Search size={16} className="text-muted" />
            </InputGroup.Text>
            <Form.Control
              type="text"
              placeholder="Search recipes…"
              aria-label="Search recipes"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ border: '1px solid var(--mkh-border)', borderLeft: 'none' }}
            />
            {search && (
              <Button variant="light" aria-label="Clear search" onClick={() => setSearch('')}>
                <X size={14} />
              </Button>
            )}
          </InputGroup>
        </Col>
        <Col xs="auto">
          <Button
            variant={favoritesOnly ? 'primary' : 'outline-secondary'}
            aria-pressed={favoritesOnly}
            className="d-flex align-items-center gap-2"
            onClick={() => setFavoritesOnly((v) => !v)}
          >
            <Star size={16} aria-hidden="true" fill={favoritesOnly ? 'currentColor' : 'none'} />
            Favorites
            <span className="opacity-75">{favoriteCount}</span>
          </Button>
        </Col>
        {groupDishes && (
          <Col xs="auto">
            <div className="btn-group" role="group" aria-label="Show recipes">
              <Button
                variant={byDish ? 'primary' : 'outline-secondary'}
                aria-pressed={byDish}
                onClick={() => setByDish(true)}
              >
                Dishes
              </Button>
              <Button
                variant={byDish ? 'outline-secondary' : 'primary'}
                aria-pressed={!byDish}
                onClick={() => setByDish(false)}
              >
                All recipes
              </Button>
            </div>
          </Col>
        )}
      </Row>

      {/* ── Everything else folds away ── */}
      <FilterPanel activeCount={activeFilterCount} className="mb-3">
        <Row className="g-2">
          <Col xs={6} md={3}>
            <Form.Select
              aria-label="Filter by difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
            >
              <option value="">Any difficulty</option>
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Form.Select>
          </Col>

          <Col xs={6} md={3}>
            <Form.Select
              aria-label="Filter by time"
              value={maxMinutes}
              onChange={(e) => setMaxMinutes(e.target.value)}
            >
              {TIME_FILTERS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Form.Select>
          </Col>

          <Col xs={6} md={3}>
            <Form.Select
              aria-label="Sort recipes"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value)}
            >
              {SORT_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Form.Select>
          </Col>

          <Col xs={6} md={3}>
            <Form.Select
              aria-label="Filter by source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="">Any source</option>
              {RECIPE_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {SOURCE_LABELS[s]}
                </option>
              ))}
            </Form.Select>
          </Col>
        </Row>

        {/* Only the first dozen tags; the rest are behind "show more". A tag
            that is switched on is always shown, wherever it falls in the list. */}
        <ChipFilter
          options={allTags}
          selected={selectedTags}
          onToggle={toggleTag}
          label="Filter by tag"
          formatLabel={tagLabel}
          className="mt-2"
        />
      </FilterPanel>

      {filtersActive && (
        <div className="d-flex align-items-center gap-2 mb-3">
          <span className="text-muted" style={{ fontSize: 'var(--mkh-font-size-small)' }}>
            Showing {visibleRecipes.length} of {recipes.length} recipes
          </span>
          <Button variant="link" size="sm" className="p-0" onClick={clearFilters}>
            Clear filters
          </Button>
        </div>
      )}

      {/* ── Grid / empty states ── */}
      {recipes.length === 0 ? (
        <div className="text-center py-5 text-muted">
          <BookOpen size={56} className="mb-3 opacity-50" />
          <h5>No recipes yet</h5>
          <p className="mb-3">Add your first recipe and it will show up here.</p>
          <Button variant="primary" onClick={onAdd}>
            <Plus size={16} className="me-1" /> Add Recipe
          </Button>
        </div>
      ) : visibleRecipes.length === 0 && favoritesOnly && favoriteCount === 0 ? (
        <div className="text-center py-5 text-muted">
          <Star size={48} className="mb-3 opacity-50" aria-hidden="true" />
          <h6>No favorites yet</h6>
          <p className="mb-2">Tap the star on a recipe to keep it here.</p>
          <Button variant="link" onClick={() => setFavoritesOnly(false)}>
            Show all recipes
          </Button>
        </div>
      ) : visibleRecipes.length === 0 ? (
        <div className="text-center py-5 text-muted">
          <Search size={48} className="mb-3 opacity-50" />
          <h6>No recipes match your filters</h6>
          <Button variant="link" onClick={clearFilters}>
            Clear filters
          </Button>
        </div>
      ) : byDish && groupDishes ? (
        <Row xs={1} sm={2} md={3} lg={4} className="g-3">
          {visibleDishes.map((dish) => (
            <Col key={dish.id}>
              <DishCard dish={dish} onOpen={openDish} onToggleFavorite={onToggleFavorite} />
            </Col>
          ))}
        </Row>
      ) : (
        <Row xs={1} sm={2} md={3} lg={4} className="g-3">
          {visibleRecipes.map((recipe) => (
            <Col key={recipe.id}>
              <RecipeCard
                recipe={recipe}
                onView={onView}
                onEdit={onEdit}
                onDelete={onDelete}
                onCook={onCook}
                currentUid={currentUid}
                onToggleFavorite={onToggleFavorite}
              />
            </Col>
          ))}
        </Row>
      )}
    </div>
  );
};

export default RecipeList;
