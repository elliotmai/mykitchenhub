// src/pages/RecipeDetail.jsx
// A recipe, in the book it came from — `/recipes?recipe=<id>`, or
// `/recipes?book=<id>` for a book opened at its contents.
//
// The page itself is small: a way back, the open book (src/cookbook), and what
// to do with the recipe on show. Handwritten cards come out of the tin as
// cards instead. Turning a page changes the address too, so a link always
// opens the recipe that was on the table.
//
// The servings control rescales every amount for the screen only
// (src/utils/recipeScale.js): salt and spice are scaled back past 2×, eggs
// stay whole, and baking gets a warning outside ½×–2×. Cook mode opens at the
// same size.

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Button, Spinner } from 'react-bootstrap';
import {
  ArrowLeft,
  Bookmark,
  CalendarPlus,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  List,
  MoreHorizontal,
  RefreshCw,
} from 'lucide-react';

import CookMode from '../components/Recipes/CookMode';
import OpenBook from '../cookbook/OpenBook';
import RecipeMenuSheet from '../cookbook/RecipeMenuSheet';
import { openAsk } from '../components/Ask/AskKitchen';
import { isKioskDevice } from '../utils/kioskMode';
import { ContentsPage, IngredientsPage, MethodPage, TitlePage } from '../cookbook/RecipePages';
import TinCard from '../cookbook/TinCard';
import { cardImage } from '../cookbook/RecipeTin';
import { TIN, shelveRecipes } from '../cookbook/books';
import { baseServings, servingsFactor } from '../utils/recipeScale';
import '../cookbook/Cookbook.css';

const NOTHING = [];

/**
 * @param {object}   recipe     - recipes/{id} document; null when missing
 * @param {object}   [book]     - the book it is in (from shelveRecipes)
 * @param {boolean}  [contents] - a book opened with no recipe picked yet
 * @param {string}   [backLabel]
 * @param {number}   [servings] - open it scaled to this many (from a planned meal)
 * @param {boolean}  [kitchen]  - false for someone who shares only events and recipes
 * @param {object}   [arrival]  - ref describing the spine it came off the shelf from
 * @param {function} onBack     - (shut) => void; `shut` says where the closed book lies
 * @param {function} [onShow]   - (recipeId | null) => void, when a page is turned
 * @param {function} [onPutOnDay]   - (recipe, servings) => void
 * @param {function} [onAddMissing] - (rows, recipe, factor) => Promise
 */
const RecipeDetail = ({
  recipe,
  book: bookProp = null,
  contents = false,
  loading = false,
  inventoryNames = NOTHING,
  inventoryItems = NOTHING,
  backLabel = 'Back to the shelf',
  servings = null,
  kitchen = true,
  mayDelete,
  arrival = null,
  onBack,
  onShow,
  onCook,
  onEdit,
  onDelete,
  dish = null,
  onOpenDish,
  dishes = NOTHING,
  onMoveDish,
  onMoveNewDish,
  onUseAsCover,
  onRename,
  onToggleFavorite,
  onSaveNotes,
  onPutOnDay,
  onAddMissing,
}) => {
  const [cooking, setCooking] = useState(false);
  const [menu, setMenu] = useState(false);
  const [turned, setTurned] = useState(false);
  // The size on show for each recipe looked at; the rest are as written.
  const [sizes, setSizes] = useState({});
  const openBook = useRef(null);
  const opened = useRef({ id: recipe?.id ?? null, servings });

  const ownBook = useMemo(
    () => (!bookProp && recipe ? shelveRecipes([recipe]).bookOf(recipe.id) : null),
    [bookProp, recipe]
  );
  const book = bookProp || ownBook;

  const sizeOf = useCallback(
    (r) => {
      if (!r) return 1;
      if (sizes[r.id]) return sizes[r.id];
      return r.id === opened.current.id && opened.current.servings
        ? servingsFactor(r, opened.current.servings)
        : 1;
    },
    [sizes]
  );
  const resize = (r, factor) => setSizes((prev) => ({ ...prev, [r.id]: factor }));

  const leave = async () => {
    const shut = await openBook.current?.close();
    onBack?.(shut || null);
  };

  if (loading) {
    return (
      <div className="cb-loading">
        <Spinner size="sm" /> Loading recipe…
      </div>
    );
  }

  if (!recipe && !(contents && book)) {
    return (
      <div className="cb-gone">
        <Button variant="link" className="px-0 mb-3" onClick={() => onBack?.(null)}>
          <ArrowLeft size={18} aria-hidden="true" /> {backLabel}
        </Button>
        <Alert variant="warning">
          That recipe is no longer in the library. It may have been deleted.
        </Alert>
      </div>
    );
  }

  const factor = sizeOf(recipe);
  const mayEdit = recipe?.source === 'user-created';
  const isCard = book?.id === TIN && recipe;

  const ingredientsFor = (r, extra = {}) => (
    <IngredientsPage
      recipe={r}
      kitchen={kitchen}
      items={inventoryItems}
      names={inventoryNames}
      factor={sizeOf(r)}
      onFactor={(f) => resize(r, f)}
      onAddMissing={onAddMissing}
      onRename={onRename}
      {...extra}
    />
  );
  const methodFor = (r, extra = {}) => (
    <MethodPage
      recipe={r}
      factor={sizeOf(r)}
      kitchen={kitchen}
      onSaveNotes={onSaveNotes}
      {...extra}
    />
  );

  const renderPage = (page) => {
    if (page.type === 'title') return <TitlePage book={book} />;
    if (page.type === 'contents') return <ContentsPage book={book} onPick={(id) => onShow?.(id)} />;
    const r = book.recipes.find((x) => x.id === page.id);
    if (!r) return null;
    return page.type === 'ingredients' ? ingredientsFor(r) : methodFor(r);
  };

  const actions = (
    <>
      <Button
        variant="light"
        className={`round-btn cb-mark${recipe?.favorite ? ' is-on' : ''}`}
        aria-pressed={Boolean(recipe?.favorite)}
        aria-label={recipe ? `Favorite ${recipe.name}` : 'Favorite'}
        title={recipe?.favorite ? 'Take it out of favorites' : 'Add to favorites'}
        onClick={() => onToggleFavorite?.(recipe)}
      >
        <Bookmark size={20} aria-hidden="true" fill={recipe?.favorite ? 'currentColor' : 'none'} />
      </Button>
      {onPutOnDay && (
        <Button
          variant="primary"
          className="cb-actions__main"
          onClick={() => onPutOnDay(recipe, Math.round(baseServings(recipe) * factor) || 1)}
        >
          <CalendarPlus size={18} aria-hidden="true" />
          {kitchen ? 'Put on a day' : 'Add to a menu'}
        </Button>
      )}
      <Button variant="light" className="cb-actions__cook" onClick={() => setCooking(true)}>
        <ChefHat size={18} aria-hidden="true" /> Cook
      </Button>
    </>
  );

  const top = (more) => (
    <div className="cb-top">
      <Button variant="link" className="cb-top__back" onClick={leave}>
        <ArrowLeft size={18} aria-hidden="true" /> {backLabel}
      </Button>
      <span />
      {more}
      {recipe && (
        <Button
          variant="link"
          className="round-btn round-btn--bare"
          aria-label={`More for ${recipe.name}`}
          onClick={() => setMenu(true)}
        >
          <MoreHorizontal size={22} aria-hidden="true" />
        </Button>
      )}
    </div>
  );

  const step = (dir) => {
    const list = book.recipes;
    const i = list.findIndex((r) => r.id === recipe.id) + dir;
    if (list[i]) {
      setTurned(false);
      onShow?.(list[i].id);
    }
  };

  return (
    <div className={`cb-table${isCard ? ' cb-table--deep' : ''}`}>
      {isCard ? (
        <>
          {top(
            <Button variant="link" className="cb-top__link" onClick={() => setTurned((t) => !t)}>
              <RefreshCw size={18} aria-hidden="true" />
              {cardImage(recipe)
                ? turned
                  ? 'Handwriting'
                  : 'Typed'
                : turned
                  ? 'Ingredients'
                  : 'Method'}
            </Button>
          )}
          <TinCard
            recipe={recipe}
            turned={turned}
            ingredients={ingredientsFor(recipe, { photo: false })}
            method={methodFor(recipe, { heading: !cardImage(recipe) })}
          />
          <div className="cb-actions">
            <Button
              variant="light"
              className="round-btn"
              aria-label="Card before"
              disabled={book.recipes[0]?.id === recipe.id}
              onClick={() => step(-1)}
            >
              <ChevronLeft size={22} aria-hidden="true" />
            </Button>
            {actions}
            <Button
              variant="light"
              className="round-btn"
              aria-label="Next card"
              disabled={book.recipes[book.recipes.length - 1]?.id === recipe.id}
              onClick={() => step(1)}
            >
              <ChevronRight size={22} aria-hidden="true" />
            </Button>
          </div>
        </>
      ) : (
        <OpenBook
          key={book.id}
          ref={openBook}
          book={book}
          recipeId={recipe?.id ?? null}
          renderPage={renderPage}
          isBookmarked={(id) => Boolean(book.recipes.find((r) => r.id === id)?.favorite)}
          onShow={onShow}
          arrival={arrival}
          pageVersion={`${factor}:${inventoryItems.length}:${recipe?.updatedAt ? String(recipe.updatedAt.seconds ?? recipe.updatedAt) : ''}`}
          top={({ contents: toContents, at }) =>
            top(
              at ? (
                <Button variant="link" className="cb-top__link" onClick={toContents}>
                  <List size={18} aria-hidden="true" /> Contents
                </Button>
              ) : null
            )
          }
        >
          {({ first, last, turn }) => (
            <div className="cb-actions">
              <Button
                variant="light"
                className="round-btn"
                aria-label="Page before"
                disabled={first}
                onClick={() => turn(-1)}
              >
                <ChevronLeft size={22} aria-hidden="true" />
              </Button>
              {recipe ? actions : <span className="cb-actions__hint">Pick a recipe</span>}
              <Button
                variant="light"
                className="round-btn"
                aria-label="Next page"
                disabled={last}
                onClick={() => turn(1)}
              >
                <ChevronRight size={22} aria-hidden="true" />
              </Button>
            </div>
          )}
        </OpenBook>
      )}

      {menu && recipe && (
        <RecipeMenuSheet
          recipe={recipe}
          dish={dish}
          dishes={dishes}
          kitchen={kitchen}
          mayEdit={mayEdit}
          mayDelete={mayDelete}
          onHide={() => setMenu(false)}
          onCook={onCook}
          onEdit={onEdit}
          onDelete={onDelete}
          onOpenDish={onOpenDish}
          onMoveDish={onMoveDish}
          onMoveNewDish={onMoveNewDish}
          onUseAsCover={onUseAsCover}
          onAsk={kitchen && !isKioskDevice() ? openAsk : undefined}
        />
      )}

      {cooking && recipe && (
        <CookMode
          recipe={recipe}
          initialFactor={factor}
          onClose={() => setCooking(false)}
          onCooked={kitchen ? onCook : undefined}
        />
      )}
    </div>
  );
};

export default RecipeDetail;
