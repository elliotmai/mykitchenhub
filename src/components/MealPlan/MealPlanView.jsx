// src/components/MealPlan/MealPlanView.jsx
// The 7-day meal plan board — roadmap 7.1, with AI generation (7.2) and
// batch cooking tips (7.3) alongside it.

import React, { useCallback, useMemo, useState } from 'react';
import { Alert, Button, Spinner } from 'react-bootstrap';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';

import useMealPlan, { fromDayKey, startOfWeek, toDayKey } from '../../hooks/useMealPlan';
import useShoppingList, { findDuplicateNames } from '../../hooks/useShoppingList';
import { useShoppingListActions } from './useShoppingListActions';
import { usePutAway } from './usePutAway';
import { useToast } from '../Common';
import { useAuth } from '../../hooks/useAuth';
import { PageLoader } from '../Common/LoadingSpinner';
import DayCard from './DayCard';
import MealPreviewSheet from './MealPreviewSheet';
import { useRecipeLibrary } from './recipeLibrary';
import ScheduleMealModal, { ingredientsForServings } from './ScheduleMealModal';
import CookingTimeline from './CookingTimeline';
import EditMealModal from './EditMealModal';
import ShoppingList from './ShoppingList';
import AmountCheck from '../Inventory/AmountCheck';
import BatchCookingTips from './BatchCookingTips';
import GeneratePlanModal from './GeneratePlanModal';
import useMealPlanPrefs from '../../hooks/useMealPlanPrefs';
import { useLeftovers } from './useLeftovers';
import { dayLabel, dayKeyOf, isLeftoverItem, leftoverNotes } from '../../utils/leftovers';
import { overloadedDays } from '../../utils/makeAhead';
import './MealPlan.css';

/** "11 – 17 Aug" for the week header. */
export const weekRangeLabel = (weekStart) => {
  const start = fromDayKey(weekStart);
  const end = fromDayKey(weekStart);
  end.setDate(end.getDate() + 6);

  const month = (date) => date.toLocaleDateString(undefined, { month: 'short' });
  const sameMonth = start.getMonth() === end.getMonth();

  return sameMonth
    ? `${start.getDate()} – ${end.getDate()} ${month(end)}`
    : `${start.getDate()} ${month(start)} – ${end.getDate()} ${month(end)}`;
};

/**
 * "This week", "Next week", "In 3 weeks", "Last week", "2 weeks ago": where
 * the week on screen sits relative to today's, so a cook planning ahead can
 * tell at a glance which week they are filling in.
 */
export const relativeWeekLabel = (weekStart, today = new Date()) => {
  const current = startOfWeek(today);
  const shown = fromDayKey(weekStart);
  const weeks = Math.round((shown - current) / (7 * 24 * 60 * 60 * 1000));
  if (weeks === 0) return 'This week';
  if (weeks === 1) return 'Next week';
  if (weeks === -1) return 'Last week';
  return weeks > 1 ? `In ${weeks} weeks` : `${-weeks} weeks ago`;
};

const MealPlanView = () => {
  const {
    weekStart,
    weekDays,
    entriesByDay,
    weekEntries,
    plan,
    shoppingList,
    setDerivedBought,
    batchTips,
    amountsToCheck,
    confirmAmount,
    loading,
    error,
    generating,
    scheduleMeal,
    updateMeal,
    rescheduleMeal,
    removeMeal,
    restoreMeal,
    markCooked,
    generatePlan,
    goToWeek,
    goToThisWeek,
    goToDate,
    inventoryItems,
  } = useMealPlan();

  const { user } = useAuth();
  const isThisWeek = weekStart === toDayKey(startOfWeek());

  // A meal added for a day in another week would vanish from the board, which
  // only shows one week. Follow it there instead.
  const handleScheduleMeal = useCallback(
    async (meal) => {
      const result = await scheduleMeal(meal);
      if (result?.success && meal?.date && !weekDays.some((day) => day.key === meal.date)) {
        goToDate(meal.date);
      }
      return result;
    },
    [scheduleMeal, weekDays, goToDate]
  );

  // The week label doubles as a date picker: tapping it opens the phone's own
  // calendar, which is the quick way to plan a month out.
  const openWeekPicker = useCallback((event) => {
    try {
      event.currentTarget.showPicker?.();
    } catch {
      // Already open, or the browser only opens it on its own tap. Either way
      // the native control still works.
    }
  }, []);

  // The manual half of the shopping list. Its own collection and its own hook:
  // the derived half is a function of this week's meals, and "buy batteries" is
  // not, so it does not belong to a week at all.
  // Read here, written through the shared actions hook — the same wiring the
  // standalone Shopping List page uses, so the two cannot drift.
  const { items: manualItems } = useShoppingList();
  const shoppingActions = useShoppingListActions({ setDerivedBought });
  const putAway = usePutAway();

  const { showSuccess, showError, showInfo, addToast } = useToast();

  const [addDay, setAddDay] = useState(null);
  const [editingEntry, setEditingEntry] = useState(null);
  const [busyEntryId, setBusyEntryId] = useState(null);
  const [notice, setNotice] = useState(null);
  const [showPlanner, setShowPlanner] = useState(false);
  const [openEntryId, setOpenEntryId] = useState(null);
  // The day whose cooking timeline is open: { day, recipes }.
  const [timeline, setTimeline] = useState(null);
  // The recipe library, for photos, cooking times and the preview.
  const library = useRecipeLibrary(true);
  const openEntry = useMemo(
    () => (openEntryId ? weekEntries.find((e) => e.id === openEntryId) || null : null),
    [openEntryId, weekEntries]
  );
  const { prefs: planPrefs } = useMealPlanPrefs();
  const { saveLeftovers, finishLeftovers } = useLeftovers();
  const [busyItemId, setBusyItemId] = useState(null);

  // Derived from the live week and the live kitchen (both onSnapshot), so a
  // meal ticked off or leftovers put away on another phone show up here at once.
  const today = toDayKey(new Date());
  const leftoversByDay = useMemo(
    () =>
      leftoverNotes({
        days: weekDays,
        entries: weekEntries,
        inventory: inventoryItems || [],
        today,
        defaultServings: planPrefs.defaultServings,
      }),
    [weekDays, weekEntries, inventoryItems, today, planPrefs.defaultServings]
  );
  const makeAheadByDay = useMemo(
    () => overloadedDays({ days: weekDays, entriesByDay, recipesById: library.byId, today }),
    [weekDays, entriesByDay, library.byId, today]
  );
  const leftoverItemFor = useCallback(
    (entry) =>
      (inventoryItems || []).find(
        (item) =>
          isLeftoverItem(item) && item.leftoverOf.entryId === entry?.id && Number(item.quantity) > 0
      ) || null,
    [inventoryItems]
  );

  const handleSaveLeftovers = useCallback(
    async (entry, servings) => {
      const result = await saveLeftovers(entry, servings);
      if (!result.success) {
        showError(result.error || 'Could not save the leftovers.');
        return;
      }
      const eatBy = dayKeyOf(result.item.expiresAt);
      showSuccess(`${result.item.name} is in the fridge. Eat by ${dayLabel(eatBy)}.`);
    },
    [saveLeftovers, showError, showSuccess]
  );

  const handleFinishLeftovers = useCallback(
    async (itemId) => {
      const item = (inventoryItems || []).find((i) => i.id === itemId);
      setBusyItemId(itemId);
      const result = await finishLeftovers(itemId);
      setBusyItemId(null);
      if (result?.success) showInfo(`${item?.name || 'Leftovers'} taken out of your kitchen.`);
      else showError(result?.error || 'Could not remove the leftovers.');
    },
    [finishLeftovers, inventoryItems, showError, showInfo]
  );

  // Which typed items the week's meals also ask for. Not merged — see
  // findDuplicateNames and SCHEMA_DOCUMENTATION.md §8.
  const duplicateNames = useMemo(
    () => findDuplicateNames(manualItems, shoppingList),
    [manualItems, shoppingList]
  );

  const handleEditMeal = useCallback(
    async (entry, changes) => {
      // New servings, new shopping: the list buys for the people at the table.
      const recipe = entry.recipeId ? library.byId.get(entry.recipeId) : null;
      const usesIngredients = ingredientsForServings(entry, changes.servings, recipe);
      const result = await updateMeal(
        entry.id,
        usesIngredients ? { ...changes, usesIngredients } : changes
      );
      if (result.success) showSuccess('Meal updated.');
      else showError(result.error || 'Could not save that change.');
      // Handed back so the dialog stays open on a refusal rather than closing
      // over an edit that never landed.
      return result;
    },
    [updateMeal, showError, showSuccess, library.byId]
  );

  const handleCook = useCallback(
    async (entry) => {
      // Only this meal's button waits — a slow write shouldn't freeze the
      // whole week.
      setBusyEntryId(entry.id);
      const result = await markCooked(entry);
      setBusyEntryId(null);

      if (!result.success) {
        showError(result.error || 'Could not mark that meal as cooked.');
        return;
      }

      if (result.alreadyCooked) {
        showInfo(`${entry.recipeName} was already logged as cooked.`);
        return;
      }

      const used = result.decremented || [];
      showSuccess(
        used.length
          ? `${entry.recipeName} cooked — took ${used.map((i) => i.name).join(', ')} out of your kitchen.`
          : `${entry.recipeName} cooked.`
      );
      if (result.inventoryError) showError(result.inventoryError);
    },
    [markCooked, showError, showSuccess, showInfo]
  );

  const handleRemove = useCallback(
    async (entry) => {
      const result = await removeMeal(entry.id);
      if (!result.success) {
        showError(result.error || 'Could not remove that meal.');
        return;
      }
      // One tap removes, so the toast carries the way back.
      addToast({
        variant: 'info',
        title: 'Removed',
        message: `${entry.recipeName} is off the plan, and the shopping list no longer counts it.`,
        duration: 8000,
        action: {
          label: 'Undo',
          onClick: async () => {
            const restored = await restoreMeal(entry);
            if (!restored.success) showError(restored.error || 'Could not put that meal back.');
          },
        },
      });
    },
    [removeMeal, restoreMeal, addToast, showError]
  );

  /**
   * Move a meal to another day.
   *
   * Both paths to rescheduling land here: dropping a card onto a day, and the
   * "Move to" select beside each meal — which is how this works with a keyboard
   * or on a phone, where HTML5 drag events never fire.
   */
  const moveEntryTo = useCallback(
    async (entryId, dayKey) => {
      const entry = weekEntries.find((candidate) => candidate.id === entryId);
      // Dropping a meal back on the day it already occupies is a no-op, not a
      // write — and an id from outside the board is not ours to move.
      if (!entry || !dayKey || entry.date === dayKey) return;

      const result = await rescheduleMeal(entryId, dayKey);
      if (!result.success) showError(result.error || 'Could not move that meal.');
    },
    [weekEntries, rescheduleMeal, showError]
  );

  const handleMove = useCallback((entry, dayKey) => moveEntryTo(entry.id, dayKey), [moveEntryTo]);

  // "Plan my week" opens a dialog of choices; the dialog runs generatePlan
  // and closes with its result.
  const handlePlanned = useCallback(
    (result) => {
      setShowPlanner(false);
      if (!result) return;
      setNotice(result.degraded || result.warning ? result.warning || null : null);
      const added = result.newRecipes
        ? ` ${result.newRecipes} new ${result.newRecipes === 1 ? 'recipe was' : 'recipes were'} added to your recipes.`
        : '';
      showSuccess(`Your week is planned.${added}`);
    },
    [showSuccess]
  );

  if (loading) return <PageLoader message="Loading your meal plan…" />;

  const hasPlannedMeals = weekEntries.length > 0;
  const plannedCount = weekEntries.filter((e) => e.status !== 'skipped').length;
  const cookedCount = weekEntries.filter((e) => e.status === 'cooked').length;

  return (
    <div className="meal-plan-page">
      <header className="meal-plan-header">
        <div className="meal-plan-header__title">
          <h1 className="meal-plan-header__h1">Meal Plan</h1>
          <p className="meal-plan-header__summary">
            {hasPlannedMeals
              ? `${plannedCount} meal${plannedCount === 1 ? '' : 's'} planned${
                  cookedCount ? `, ${cookedCount} cooked` : ''
                }`
              : 'Nothing planned yet'}
          </p>
        </div>

        <div className="meal-week-nav" role="group" aria-label="Choose a week">
          <Button
            variant="light"
            className="meal-week-nav__step"
            aria-label="Previous week"
            onClick={() => goToWeek(-1)}
          >
            <ChevronLeft size={20} />
          </Button>
          <label className="meal-week-nav__label">
            <span className="meal-week-nav__relative">{relativeWeekLabel(weekStart)}</span>
            <span className="meal-week-nav__range">{weekRangeLabel(weekStart)}</span>
            <input
              type="date"
              className="meal-week-nav__picker"
              aria-label="Jump to the week of a date"
              value={weekStart}
              onClick={openWeekPicker}
              onChange={(event) => goToDate(event.target.value)}
            />
          </label>
          <Button
            variant="light"
            className="meal-week-nav__step"
            aria-label="Next week"
            onClick={() => goToWeek(1)}
          >
            <ChevronRight size={20} />
          </Button>
          {/* Beside the arrows but after them, so the arrows never move under a
              thumb that is tapping through the weeks. */}
          {!isThisWeek && (
            <Button variant="link" className="meal-plan-header__today" onClick={goToThisWeek}>
              This week
            </Button>
          )}
        </div>

        <Button
          variant="primary"
          className="meal-plan-header__generate"
          onClick={() => {
            setNotice(null);
            setShowPlanner(true);
          }}
          disabled={generating}
        >
          {generating ? <Spinner animation="border" size="sm" /> : <Sparkles size={18} />}
          {generating ? 'Planning…' : plan ? 'Plan again' : 'Plan my week'}
        </Button>
      </header>

      {/* The week at a glance: a dot for each meal. Tapping a day scrolls to it. */}
      <nav className="meal-week-strip" aria-label="Days this week">
        {weekDays.map((day) => {
          const count = (entriesByDay[day.key] || []).length;
          return (
            <a
              key={day.key}
              href={`#day-${day.key}`}
              onClick={(event) => {
                event.preventDefault();
                document
                  .getElementById(`day-${day.key}`)
                  ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
              }}
              className={`meal-week-strip__day${day.isToday ? ' is-today' : ''}${
                day.isPast ? ' is-past' : ''
              }`}
              aria-label={`${day.label} ${day.dayOfMonth}: ${count} meal${count === 1 ? '' : 's'}`}
            >
              <span className="meal-week-strip__label">{day.label}</span>
              <span className="meal-week-strip__num">{day.dayOfMonth}</span>
              <span className="meal-week-strip__dots" aria-hidden="true">
                {Array.from({ length: Math.min(count, 3) }, (_, i) => (
                  <i key={i} />
                ))}
              </span>
            </a>
          );
        })}
      </nav>

      {error && (
        <Alert variant="danger" className="mb-3">
          {error}
        </Alert>
      )}

      {notice && (
        <Alert variant="warning" dismissible onClose={() => setNotice(null)} className="mb-3">
          {notice}
        </Alert>
      )}

      <div className="meal-plan-layout">
        <div className="meal-plan-week">
          {!hasPlannedMeals && (
            <p className="meal-plan-week__empty">
              Add a meal to any day, or tap Plan my week to build the week around what is about to
              go off in your fridge.
            </p>
          )}
          {weekDays.map((day) => (
            <DayCard
              key={day.key}
              day={day}
              entries={entriesByDay[day.key] || []}
              recipesById={library.byId}
              onAdd={setAddDay}
              onOpen={(entry) => setOpenEntryId(entry.id)}
              onCook={handleCook}
              onRemove={handleRemove}
              onDropMeal={moveEntryTo}
              busyEntryId={busyEntryId}
              onTimeline={(day, recipes) => setTimeline({ day, recipes })}
              leftovers={leftoversByDay[day.key] || []}
              makeAhead={makeAheadByDay[day.key] || null}
              onFinishLeftover={handleFinishLeftovers}
              busyItemId={busyItemId}
            />
          ))}
        </div>

        <aside className="meal-plan-side">
          {confirmAmount ? (
            <AmountCheck
              testId="plan-amount-check"
              title="Is this how much you still have?"
              intro="This week's meals use these. Check them before you shop, so the list buys only what is missing."
              items={amountsToCheck || []}
              onConfirm={(item, quantity) => confirmAmount(item.id, quantity)}
            />
          ) : null}
          <ShoppingList
            items={shoppingList}
            manualItems={manualItems}
            duplicateNames={duplicateNames}
            {...shoppingActions}
            putAway={putAway}
          />
          <BatchCookingTips tips={batchTips} />
        </aside>
      </div>

      <CookingTimeline
        show={Boolean(timeline)}
        onHide={() => setTimeline(null)}
        dayKey={timeline?.day.key}
        dayLabel={
          timeline
            ? fromDayKey(timeline.day.key).toLocaleDateString(undefined, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })
            : ''
        }
        recipes={timeline?.recipes || []}
        makeAhead={timeline ? makeAheadByDay[timeline.day.key] || null : null}
      />

      <MealPreviewSheet
        entry={openEntry}
        recipe={openEntry?.recipeId ? library.byId.get(openEntry.recipeId) : null}
        loadingRecipe={library.loading}
        days={weekDays}
        busy={busyEntryId === openEntry?.id}
        leftoverItem={openEntry ? leftoverItemFor(openEntry) : null}
        leftoverServings={Math.max(
          1,
          (Number(openEntry?.servings) || 0) - (Number(planPrefs.defaultServings) || 0)
        )}
        onSaveLeftovers={handleSaveLeftovers}
        onFinishLeftovers={handleFinishLeftovers}
        onHide={() => setOpenEntryId(null)}
        onCook={handleCook}
        onMove={handleMove}
        onEdit={(entry) => {
          setOpenEntryId(null);
          setEditingEntry(entry);
        }}
        onRemove={(entry) => {
          setOpenEntryId(null);
          handleRemove(entry);
        }}
      />

      <GeneratePlanModal
        show={showPlanner}
        onHide={handlePlanned}
        onGenerate={generatePlan}
        weekDays={weekDays}
        entriesByDay={entriesByDay}
        prefs={planPrefs}
      />

      <EditMealModal
        show={Boolean(editingEntry)}
        onHide={() => setEditingEntry(null)}
        onSave={handleEditMeal}
        entry={editingEntry}
      />

      <ScheduleMealModal
        show={Boolean(addDay)}
        onHide={() => setAddDay(null)}
        onSave={handleScheduleMeal}
        date={addDay}
        uid={user?.uid}
      />
    </div>
  );
};

export default MealPlanView;
