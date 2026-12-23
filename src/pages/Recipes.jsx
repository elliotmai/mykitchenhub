// src/pages/Recipes.jsx
// The cookbook.
//
// One route, four things on it: the library (shelves, dishes, every recipe),
// a book open at its contents (`?book=<id>`), a recipe in its book
// (`?recipe=<id>`), and a dish (`?dish=<id>`). Search params keep them
// linkable and the browser's Back button working. Opening something adds to
// the history; turning a page only changes where you are.
//
// `servings` opens a recipe at that size, and `from=week` or `from=board` makes
// the way out lead back to the week, or the fridge display, it was opened on.

import React, { useCallback, useLayoutEffect, useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert } from 'react-bootstrap';

import useRecipes from '../hooks/useRecipes';
import useInventory from '../hooks/useInventory';
import useShoppingList from '../hooks/useShoppingList';
import { useKitchen } from '../components/Auth/HouseholdGate';
import { useToast } from '../components/Common';
import RecipeList, { LIBRARY_START } from '../components/Recipes/RecipeList';
import AddRecipeModal from '../components/Recipes/AddRecipeModal';
import SyncDashboard from '../components/Recipes/SyncDashboard';
import RecipeImportModal from '../components/Recipes/RecipeImportModal';
import ConfirmModal from '../components/Common/ConfirmModal';
import RecipeDetail from './RecipeDetail';
import useDishes from '../dishes/useDishes';
import DishView from '../dishes/DishView';
import { dishOf } from '../dishes/dishLogic';
import RecipeFinish from '../dishes/RecipeFinish';
import { firstUrl, takeSharedImage } from '../utils/shareTarget';
import PutOnDaySheet from '../cookbook/PutOnDaySheet';
import { TIN, shelveRecipes } from '../cookbook/books';
import { fly } from '../cookbook/flight';
import { still } from '../cookbook/motion';
import { canDeleteRecipe } from '../hooks/useRecipes';
import { adoptWebCover, dishFor, placeInDish } from '../dishes/newRecipe';

const RECIPE_PARAM = 'recipe';
const DISH_PARAM = 'dish';
const BOOK_PARAM = 'book';

/** Pages a recipe is opened from that its way out goes back to. */
const CAME_FROM = {
  week: { path: '/meal-plan', label: 'Back to the week' },
  board: { path: '/kiosk', label: 'Back to the display' },
};

// The Android share sheet (manifest.json `share_target`) lands here with the
// shared text in these params, which open the importer's paste tab.
export const SHARE_PARAMS = ['share-text', 'share-title', 'share-url', 'share-image'];

const Recipes = () => {
  const {
    recipes,
    loading,
    error,
    addRecipe,
    updateRecipe,
    deleteRecipe,
    markCooked,
    getRecipeById,
    currentUid,
    tags,
  } = useRecipes();

  const { items } = useInventory();
  // Someone sharing only events and recipes sees nothing of the kitchen's own.
  const kitchen = !useKitchen().active;
  const navigate = useNavigate();
  const { addToast, showError } = useToast();

  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get(RECIPE_PARAM);
  const selectedDishId = searchParams.get(DISH_PARAM);
  const selectedBookId = searchParams.get(BOOK_PARAM);
  const cameFrom = CAME_FROM[searchParams.get('from')];
  const servings = Number(searchParams.get('servings')) || null;
  const dishActions = useDishes(recipes);
  const shelf = useMemo(() => shelveRecipes(recipes), [recipes]);
  const selectedDish = selectedDishId
    ? dishActions.dishes.find((d) => d.id === selectedDishId) || null
    : null;

  const [showRecipeModal, setShowRecipeModal] = useState(false);
  const [editRecipe, setEditRecipe] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [showSync, setShowSync] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [sharedText, setSharedText] = useState('');
  const [sharedLink, setSharedLink] = useState('');
  const [sharedImage, setSharedImage] = useState(null);

  // Something shared from another app: open the importer with it, then tidy
  // the URL so Back and refresh don't import it twice.
  // The "Import Recipe" home-screen shortcut opens /recipes?action=import.
  useEffect(() => {
    const text = searchParams.get('share-text') || searchParams.get('share-url') || '';
    const hasImage = searchParams.get('share-image') === '1';
    const fromShortcut = searchParams.get('action') === 'import';
    if (!text.trim() && !fromShortcut && !hasImage) return;
    // A reel or post shared from Instagram/Facebook is a link (often with a
    // line of words in front): read the link instead of pasting it as a recipe.
    const link = firstUrl(searchParams.get('share-url'), text);
    const wordsAreJustTheLink = link && text.replace(link, '').trim().split(/\s+/).length < 12;
    setSharedLink(wordsAreJustTheLink ? link : '');
    setSharedText(wordsAreJustTheLink ? '' : text);
    setSharedImage(null);
    if (hasImage) takeSharedImage(window.caches).then(setSharedImage);
    setShowImport(true);
    const next = new URLSearchParams(searchParams);
    [...SHARE_PARAMS, 'action'].forEach((key) => next.delete(key));
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const closeImport = () => {
    setShowImport(false);
    setSharedText('');
    setSharedLink('');
    setSharedImage(null);
  };
  const [actionError, setActionError] = useState('');
  const report = (result) => {
    if (result && !result.success) setActionError(result.error);
    return result;
  };

  // Inventory feeds both the ingredient autocomplete and the "in your kitchen"
  // markers on the detail view.
  const inventoryNames = useMemo(() => items.map((i) => i.normalized ?? i.name), [items]);
  const ingredientSuggestions = useMemo(() => items.map((i) => i.name).filter(Boolean), [items]);

  const selectedRecipe = selectedId ? getRecipeById(selectedId) : null;

  const openedBook = selectedId
    ? shelf.bookOf(selectedId)
    : selectedBookId
      ? shelf.books.find((b) => b.id === selectedBookId) || null
      : null;

  // ── Navigation ───────────────────────────────────────────────────────────
  const [library, setLibrary] = useState(LIBRARY_START);
  const [landedDish, setLandedDish] = useState(null);
  // The dish a recipe was opened from, so its way out leads back there.
  const [cameFromDish, setCameFromDish] = useState(null);
  const page = useRef(null);
  const tinAt = useRef(0);
  const libraryScroll = useRef(0);
  const arrival = useRef(null);
  const homing = useRef(null);
  const inLibrary = !selectedId && !selectedBookId && !selectedDishId;

  const leaveLibrary = () => {
    if (inLibrary) libraryScroll.current = window.scrollY;
  };
  const openRecipe = (recipe) => {
    leaveLibrary();
    setCameFromDish(selectedDishId);
    setSearchParams({ [RECIPE_PARAM]: recipe.id });
  };
  const openDish = (dish) => {
    leaveLibrary();
    setSearchParams({ [DISH_PARAM]: dish.id });
  };
  const recipeDish = selectedId ? dishOf(dishActions.dishes, selectedId) : null;
  const closeRecipe = () => setSearchParams({});

  /** Pull a book off the shelf. The page as it was fades out behind it (cookbook/flight.js). */
  const openBook = (book, spine) => {
    leaveLibrary();
    setCameFromDish(null);
    if (spine && !still() && page.current) {
      const box = page.current.getBoundingClientRect();
      const ghost = page.current.cloneNode(true);
      ghost.classList.add('cb-ghost');
      ghost.setAttribute('inert', '');
      ghost.setAttribute('aria-hidden', 'true');
      const gone = ghost.querySelector(`[data-book="${CSS.escape(book.id)}"]`);
      if (gone) gone.style.visibility = 'hidden';
      Object.assign(ghost.style, {
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      });
      arrival.current = {
        book: book.id,
        at: performance.now(),
        spine: spine.cloneNode(true),
        from: spine.getBoundingClientRect(),
        ghost,
      };
    }
    setSearchParams({ [BOOK_PARAM]: book.id });
  };

  /** A page was turned: the address follows, without filling up the history. */
  const showPage = useCallback(
    (id) => {
      setSearchParams(
        (prev) => {
          const next = {};
          if (id) next[RECIPE_PARAM] = id;
          else next[BOOK_PARAM] = shelf.bookOf(prev.get(RECIPE_PARAM))?.id || prev.get(BOOK_PARAM);
          if (prev.get('from')) next.from = prev.get('from');
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams, shelf]
  );

  const leaveBook = (shut) => {
    if (cameFrom) {
      navigate(cameFrom.path);
      return;
    }
    if (cameFromDish) {
      setSearchParams({ [DISH_PARAM]: cameFromDish });
      return;
    }
    if (shut && openedBook) homing.current = { ...shut, book: openedBook.id };
    if (openedBook?.id === TIN)
      tinAt.current = Math.max(
        0,
        openedBook.recipes.findIndex((r) => r.id === selectedId)
      );
    closeRecipe();
  };

  // Back in the library: where it was left, and the book back in its gap.
  const wasInLibrary = useRef(inLibrary);
  useLayoutEffect(() => {
    const before = wasInLibrary.current;
    wasInLibrary.current = inLibrary;
    if (!inLibrary) {
      if (before) window.scrollTo(0, 0);
      return;
    }
    if (before) return;
    window.scrollTo(0, libraryScroll.current);
    const trip = homing.current;
    homing.current = null;
    const spine = trip && page.current?.querySelector(`[data-book="${CSS.escape(trip.book)}"]`);
    if (!spine) return;
    const from = spine.getBoundingClientRect();
    fly({ spine, from, cover: trip.cover, table: trip.table, way: 'back' }, () => {
      spine.style.visibility = '';
    });
    spine.style.visibility = 'hidden';
  }, [inLibrary]);

  const backLabel = cameFrom
    ? cameFrom.label
    : cameFromDish
      ? dishActions.dishes.find((d) => d.id === cameFromDish)?.name || 'Back to the dish'
      : library.view === 'dishes'
        ? 'All dishes'
        : library.view === 'books'
          ? 'Back to the shelf'
          : 'All recipes';

  // ── Dishes put together ──────────────────────────────────────────────────
  const afterMerge = (fromName, intoId, result) => {
    if (result?.success === false) {
      showError(result.error);
      return;
    }
    const into = dishActions.dishes.find((d) => d.id === intoId);
    setLandedDish(intoId);
    addToast({
      variant: 'success',
      message: `${fromName} is on the ${into?.name || 'same'} plate now.`,
      duration: 8000,
      action: result?.undo && {
        label: 'Undo',
        onClick: async () => {
          const undone = await result.undo();
          if (!undone.success) showError(undone.error);
        },
      },
    });
  };
  const mergeDishes = async (fromId, intoId) => {
    const from = dishActions.dishes.find((d) => d.id === fromId);
    afterMerge(from?.name, intoId, await dishActions.mergeDish(fromId, intoId));
  };

  // ── Onto the plan, and onto the shopping list ────────────────────────────
  const [placing, setPlacing] = useState(null);
  const { addItem, removeItem } = useShoppingList();
  const addMissing = async (rows, recipe, factor) => {
    const results = await Promise.all(
      rows.map((row) =>
        addItem({
          name: row.ingredient.name || row.name,
          quantity: Number(row.ingredient.quantity) * factor || 1,
          unit: row.ingredient.unit || '',
          recipeName: recipe.name,
        })
      )
    );
    const added = results.filter((r) => r?.success);
    if (added.length < rows.length) showError('Some of those did not reach the shopping list.');
    if (!added.length) return;
    addToast({
      variant: 'success',
      message: `${added.length} ${added.length === 1 ? 'thing is' : 'things are'} on the shopping list.`,
      duration: 8000,
      action: added.every((r) => r.id)
        ? { label: 'Undo', onClick: () => added.forEach((r) => removeItem(r.id)) }
        : undefined,
    });
  };

  // ── Create / edit ────────────────────────────────────────────────────────
  // The one Add button opens the Claude-read sheet; "Type it in myself" goes on to the form.
  const openAdd = () => setShowImport(true);
  const openManual = () => {
    closeImport();
    setEditRecipe(null);
    setShowRecipeModal(true);
  };

  const openEdit = (recipe) => {
    setEditRecipe(recipe);
    setShowRecipeModal(true);
  };

  const handleSave = async (data) => {
    if (editRecipe) return updateRecipe(editRecipe.id, data);
    const result = await addRecipe(data);
    if (result?.success && result.id) setFinishing({ id: result.id, ...data });
    return result;
  };

  // ── A recipe just added: its dish and cover (src/dishes/newRecipe.js) ──────
  const [finishing, setFinishing] = useState(null);
  const handleImported = async ({ recipes: added = [] }) => {
    const covered = await Promise.all(
      added.map(async (r) => ({ ...r, imageUrl: await adoptWebCover(r) }))
    );
    if (covered.length === 1) {
      closeImport();
      setFinishing(covered[0]);
      return;
    }
    // Several at once: each takes its suggested dish, else is a dish of its own.
    for (const r of covered) {
      await placeInDish(r, dishFor(r, dishActions.dishes), dishActions.dishes, dishActions);
    }
  };

  // ── The household's own touches: favorite, name, notes ───────────────────
  // A second tap while the first is saving would send the same value again.
  const favoriteSaving = useRef(new Set());
  const handleToggleFavorite = async (recipe) => {
    if (favoriteSaving.current.has(recipe.id)) return null;
    favoriteSaving.current.add(recipe.id);
    setActionError('');
    const result = await updateRecipe(recipe.id, { favorite: !recipe.favorite });
    favoriteSaving.current.delete(recipe.id);
    if (!result?.success) setActionError(result?.error || 'Could not save that favorite.');
    return result;
  };
  const handleRename = (recipe, name) => updateRecipe(recipe.id, { name });
  const handleSaveNotes = (recipe, text) => updateRecipe(recipe.id, { ourNotes: text });

  // ── Cook counter ─────────────────────────────────────────────────────────
  const handleCook = async (recipe) => {
    setActionError('');
    const result = await markCooked(recipe.id);
    if (!result?.success) setActionError(result?.error || 'Could not record that cook.');
    else {
      const times = (Number(recipe.timesCooked) || 0) + 1;
      addToast({
        variant: 'success',
        message: `Counted. You've cooked it ${times} ${times === 1 ? 'time' : 'times'}.`,
      });
    }
    return result;
  };

  // ── Delete ───────────────────────────────────────────────────────────────
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const result = await deleteRecipe(deleteTarget.id);
    setDeleting(false);

    if (result?.success) {
      // Deleting from the detail view leaves nothing to look at.
      if (selectedId === deleteTarget.id) {
        const left = openedBook?.recipes.length > 1 && openedBook.id !== TIN;
        setSearchParams(left ? { [BOOK_PARAM]: openedBook.id } : {}, { replace: true });
      }
      setDeleteTarget(null);
    } else {
      setActionError(result?.error || 'Could not delete that recipe.');
      setDeleteTarget(null);
    }
  };

  return (
    <div className="recipes-page cookbook app-bleed" ref={page}>
      {(error || actionError) && (
        <div className="page-wrap pt-3">
          {error && <Alert variant="danger">{error}</Alert>}
          {actionError && (
            <Alert variant="warning" dismissible onClose={() => setActionError('')}>
              {actionError}
            </Alert>
          )}
        </div>
      )}

      {selectedId || selectedBookId ? (
        <RecipeDetail
          recipe={selectedRecipe}
          book={openedBook}
          contents={Boolean(selectedBookId)}
          loading={loading}
          inventoryNames={inventoryNames}
          inventoryItems={items}
          backLabel={backLabel}
          servings={servings}
          kitchen={kitchen}
          arrival={arrival}
          mayDelete={selectedRecipe ? canDeleteRecipe(selectedRecipe, currentUid) : false}
          onBack={leaveBook}
          onShow={showPage}
          onCook={handleCook}
          onEdit={openEdit}
          onDelete={setDeleteTarget}
          dish={recipeDish}
          onOpenDish={openDish}
          dishes={dishActions.dishes}
          onMoveDish={(r, to) => dishActions.moveRecipe(r.id, to).then(report)}
          onMoveNewDish={(r, n) => dishActions.moveToNewDish(r.id, n).then(report)}
          onUseAsCover={(d, r) => dishActions.setCover(d.id, r.imageUrl, r.id).then(report)}
          onRename={handleRename}
          onToggleFavorite={handleToggleFavorite}
          onSaveNotes={handleSaveNotes}
          onPutOnDay={(recipe, people) => setPlacing({ recipe, people })}
          onAddMissing={addMissing}
        />
      ) : selectedDishId ? (
        <DishView
          dish={selectedDish}
          dishes={dishActions.dishes}
          kitchen={kitchen}
          onBack={closeRecipe}
          onView={openRecipe}
          onEdit={openEdit}
          onDelete={setDeleteTarget}
          onCook={kitchen ? handleCook : undefined}
          onMerged={(into, result) => {
            afterMerge(selectedDish?.name, into, result);
            setSearchParams({ [DISH_PARAM]: into }, { replace: true });
          }}
          currentUid={currentUid}
          actions={dishActions}
        />
      ) : (
        <RecipeList
          recipes={recipes}
          loading={loading}
          shelf={shelf}
          library={library}
          onLibrary={setLibrary}
          tinAt={tinAt.current}
          onTinAt={(i) => {
            tinAt.current = i;
          }}
          onAdd={openAdd}
          onView={openRecipe}
          onOpenBook={openBook}
          onEdit={openEdit}
          onDelete={setDeleteTarget}
          onCook={kitchen ? handleCook : undefined}
          onOpenSync={kitchen ? () => setShowSync(true) : undefined}
          currentUid={currentUid}
          groupDishes={dishActions.group}
          onOpenDish={openDish}
          onMergeDishes={mergeDishes}
          landedDish={landedDish}
          onToggleFavorite={handleToggleFavorite}
        />
      )}

      {placing && (
        <PutOnDaySheet
          recipe={placing.recipe}
          servings={placing.people}
          kitchen={kitchen}
          onHide={() => setPlacing(null)}
        />
      )}

      <AddRecipeModal
        show={showRecipeModal}
        onHide={() => setShowRecipeModal(false)}
        onSave={handleSave}
        editRecipe={editRecipe}
        ingredientSuggestions={ingredientSuggestions}
        tagSuggestions={tags}
      />

      <SyncDashboard show={showSync} onHide={() => setShowSync(false)} />

      <RecipeImportModal
        show={showImport}
        onHide={closeImport}
        existingRecipes={recipes}
        initialText={sharedText}
        initialLink={sharedLink}
        initialImage={sharedImage}
        onManual={openManual}
        onOpenRecipe={(id) => setSearchParams({ [RECIPE_PARAM]: id })}
        onImported={handleImported}
      />

      {finishing && (
        <RecipeFinish
          recipe={finishing}
          dishes={dishActions.dishes}
          actions={dishActions}
          onDone={() => {
            const id = finishing.id;
            setFinishing(null);
            setSearchParams({ [RECIPE_PARAM]: id });
          }}
        />
      )}

      <ConfirmModal
        show={Boolean(deleteTarget)}
        onHide={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        variant="danger"
        title="Delete Recipe"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.name}"? This removes it for everyone and cannot be undone.`
            : ''
        }
        confirmText="Delete"
      />
    </div>
  );
};

export default Recipes;
