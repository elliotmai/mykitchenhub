// src/components/MealPlan/MealPlanView.jsx
// This week, the app's home: every meal of the week as a plate on a table you
// can rearrange, the chosen day in full under it, and beside that the few
// things worth doing now.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-bootstrap';
import { Calendar, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';

import useMealPlan, { fromDayKey, startOfWeek, toDayKey } from '../../hooks/useMealPlan';
import useShoppingList from '../../hooks/useShoppingList';
import { useToast } from '../Common';
import { useAuth } from '../../hooks/useAuth';
import { PageLoader } from '../Common/LoadingSpinner';
import useEvents from '../../events/useEvents';
import { isUpcoming as eventAhead, sortedDays } from '../../events/eventLogic';
import { useRecipeLibrary } from './recipeLibrary';
import ScheduleMealModal, { ingredientsForServings } from './ScheduleMealModal';
import CookingTimeline from './CookingTimeline';
import GeneratePlanModal from './GeneratePlanModal';
import useMealPlanPrefs from '../../hooks/useMealPlanPrefs';
import { useLeftovers } from './useLeftovers';
import {
  dayLabel,
  dayKeyOf,
  isLeftoverItem,
  leftoverLife,
  leftoverNotes,
  leftoverTrails,
  weekdayOf,
} from '../../utils/leftovers';
import { overloadedDays } from '../../utils/makeAhead';
import { weeklyAmountCheck } from '../../utils/amountCheck';
import { readPrepReminderPrefs } from '../../utils/prepReminders';
import { amountText } from '../../utils/amounts';
import WeekBoard from './board/WeekBoard';
import DayDetail from './DayDetail';
import WeekAside from './WeekAside';
import ChangeMealSheet from './ChangeMealSheet';
import PlaceLeftoversSheet from './PlaceLeftoversSheet';
import './MealPlan.css';
import './Week.css';

/** "Dec 21 – 27", or "Dec 28 – Jan 3" across a month end. */
export const weekRangeLabel = (weekStart) => {
  const start = fromDayKey(weekStart);
  const end = fromDayKey(weekStart);
  end.setDate(end.getDate() + 6);
  const month = (date) => date.toLocaleDateString('en-US', { month: 'short' });
  const tail =
    start.getMonth() === end.getMonth() ? end.getDate() : `${month(end)} ${end.getDate()}`;
  return `${month(start)} ${start.getDate()} – ${tail}`;
};

/** "Today", "Tomorrow", "Sat, Jan 9". */
const whenLabel = (key, today) => {
  const days = Math.round((fromDayKey(key) - fromDayKey(today)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 7) return weekdayOf(key);
  return fromDayKey(key).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
};

const eventPlateId = (event, day) => `event:${event.id}:${day.id}`;

const MealPlanView = () => {
  const {
    weekStart,
    weekDays,
    entriesByDay,
    weekEntries,
    plan,
    shoppingList,
    batchTips,
    amountsToCheck,
    confirmAmount,
    updateInventoryItem,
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
    setDayNote,
    goToWeek,
    goToThisWeek,
    goToDate,
    inventoryItems,
  } = useMealPlan();

  const { user, userProfile } = useAuth();
  const { events = [] } = useEvents();
  const { items: manualItems = [] } = useShoppingList();
  const { showSuccess, showError, showInfo, addToast } = useToast();
  const { prefs: planPrefs } = useMealPlanPrefs();
  const { saveLeftovers, finishLeftovers, freezer } = useLeftovers();
  const library = useRecipeLibrary(true);
  const { dinnerTime } = readPrepReminderPrefs(userProfile);

  const today = toDayKey(new Date());
  const isThisWeek = weekStart === toDayKey(startOfWeek());

  const [selected, setSelected] = useState({ day: today, id: null });
  const [adding, setAdding] = useState(null);
  const [changingId, setChangingId] = useState(null);
  const [placing, setPlacing] = useState(null);
  const [busyEntryId, setBusyEntryId] = useState(null);
  const [busyItemId, setBusyItemId] = useState(null);
  const [notice, setNotice] = useState(null);
  const [showPlanner, setShowPlanner] = useState(false);
  const [timeline, setTimeline] = useState(null);
  // After Plan my week: what was there before, so it can be put back.
  const [planned, setPlanned] = useState(null);

  // Moving to another week opens it on today, or else its first day.
  useEffect(() => {
    setSelected((current) =>
      weekDays.some((d) => d.key === current.day)
        ? current
        : { day: weekDays.find((d) => d.isToday)?.key || weekDays[0]?.key, id: null }
    );
  }, [weekDays]);
  useEffect(() => setPlanned(null), [weekStart]);

  const day = weekDays.find((d) => d.key === selected.day) || weekDays[0];
  const byEntryId = useMemo(() => new Map(weekEntries.map((e) => [e.id, e])), [weekEntries]);
  const changing = changingId ? byEntryId.get(changingId) || null : null;
  const trails = useMemo(() => leftoverTrails(weekEntries), [weekEntries]);

  const eventsByDay = useMemo(() => {
    const out = {};
    events.forEach((event) =>
      sortedDays(event).forEach((d) => {
        if (!d.date) return;
        (out[d.date] ||= []).push({ ...event, dayId: d.id, dayName: d.name, day: d });
      })
    );
    return out;
  }, [events]);

  /** Portions past what the household eats, for a dish that keeps. */
  const extraFor = useCallback(
    (entry) => {
      if (!entry || entry.status === 'skipped' || entry.leftoversSavedAt) return 0;
      if (trails.some((t) => t.to === entry.id) || eventsByDay[entry.date]) return 0;
      const extra = Math.round((Number(entry.servings) || 0) - (planPrefs.defaultServings || 2));
      if (extra < 1 || !leftoverLife(entry.recipeName, { servings: entry.servings }).keeps)
        return 0;
      return extra;
    },
    [trails, eventsByDay, planPrefs.defaultServings]
  );

  const plates = useMemo(() => {
    const out = weekEntries.map((entry) => ({
      id: entry.id,
      date: entry.date,
      mealType: entry.mealType || 'dinner',
      name: entry.recipeName,
      image: entry.recipeId ? library.byId.get(entry.recipeId)?.imageUrl || null : null,
      done: entry.status === 'cooked',
      skipped: entry.status === 'skipped',
      extra: entry.status === 'planned' ? extraFor(entry) : 0,
      leftover: trails.some((t) => t.to === entry.id),
    }));
    // An event is that day's dinner unless one is planned as well.
    weekDays.forEach((d) => {
      const event = eventsByDay[d.key]?.[0];
      if (!event || (entriesByDay[d.key] || []).some((e) => e.mealType === 'dinner')) return;
      const dish = (event.day.menu || [])
        .flatMap((m) => [m.recipeId, ...(m.recipeIds || [])])
        .map((id) => library.byId.get(id))
        .find((r) => r?.imageUrl);
      out.push({
        id: eventPlateId(event, event.day),
        date: d.key,
        mealType: 'dinner',
        name: event.name,
        image: dish?.imageUrl || null,
        event: true,
      });
    });
    return out;
  }, [weekEntries, library.byId, extraFor, trails, weekDays, eventsByDay, entriesByDay]);

  // Derived from the live week and the live kitchen, so a meal ticked off or
  // leftovers put away on another phone show up here at once.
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

  // What this week's meals use first, then the weekly round of things used most.
  const toCheck = useMemo(() => {
    const first = amountsToCheck || [];
    const seen = new Set(first.map((i) => i.id));
    return [
      ...first,
      ...weeklyAmountCheck(inventoryItems || [], { entries: weekEntries }).filter(
        (i) => !seen.has(i.id)
      ),
    ];
  }, [amountsToCheck, inventoryItems, weekEntries]);

  const toBuy = useMemo(
    () => [
      ...shoppingList
        .filter((line) => !line.bought && !line.haveInInventory)
        .map((line) => ({
          key: line.key,
          name: line.name,
          amount: amountText(
            Math.max(0, Number(line.quantity || 0) - Number(line.onHand || 0)),
            line.unit
          ),
        })),
      ...manualItems
        .filter((item) => item.status !== 'bought')
        .map((item) => ({
          key: item.id,
          name: item.name,
          amount: amountText(item.quantity, item.unit),
        })),
    ],
    [shoppingList, manualItems]
  );

  const comingUp = useMemo(
    () =>
      events
        .filter(
          (event) => event.days?.some((d) => d.date && d.date >= today) && eventAhead(event, today)
        )
        .map((event) => {
          const next = sortedDays(event).find((d) => d.date >= today);
          return {
            id: event.id,
            name: event.name,
            date: next.date,
            when: whenLabel(next.date, today),
          };
        })
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 3),
    [events, today]
  );

  // ── Doing things ─────────────────────────────────────────────────────────
  const undoToast = useCallback(
    (title, message, actions) =>
      addToast({ variant: 'success', title, message, duration: 8000, actions }),
    [addToast]
  );

  // A meal added for a day in another week would vanish from the board, which
  // only shows one week. Follow it there instead.
  const handleScheduleMeal = useCallback(
    async (meal) => {
      const result = await scheduleMeal(meal);
      if (result?.success && meal?.date) {
        if (!weekDays.some((d) => d.key === meal.date)) goToDate(meal.date);
        setSelected({ day: meal.date, id: null });
      }
      return result;
    },
    [scheduleMeal, weekDays, goToDate]
  );

  /**
   * Put a meal on another day or sitting. If exactly one other meal is
   * sitting there the two trade places; the toast offers to undo that, or to
   * keep both on the one sitting.
   */
  const moveMeal = useCallback(
    async (entryId, dayKey, mealType) => {
      const entry = byEntryId.get(entryId);
      if (!entry || !dayKey) return;
      const type = mealType || entry.mealType;
      if (entry.date === dayKey && entry.mealType === type) return;
      const there = weekEntries.filter(
        (e) => e.id !== entry.id && e.date === dayKey && e.mealType === type
      );
      const other = there.length === 1 && there[0].status === 'planned' ? there[0] : null;
      const from = { date: entry.date, mealType: entry.mealType };

      setSelected({ day: dayKey, id: entryId });
      const results = await Promise.all([
        rescheduleMeal(entryId, dayKey, type),
        other ? rescheduleMeal(other.id, from.date, from.mealType) : { success: true },
      ]);
      const failed = results.find((r) => !r.success);
      if (failed) {
        showError(failed.error || 'Could not move that meal.');
        return;
      }
      const back = () => {
        rescheduleMeal(entryId, from.date, from.mealType);
        if (other) rescheduleMeal(other.id, dayKey, type);
        setSelected({ day: from.date, id: entryId });
      };
      undoToast(
        other ? 'Swapped' : 'Moved',
        other
          ? `${entry.recipeName} is now ${weekdayOf(dayKey)} ${type}, and ${other.recipeName} took its place on ${weekdayOf(from.date)}.`
          : `${entry.recipeName} is now ${weekdayOf(dayKey)} ${type}.`,
        [
          { label: 'Undo', onClick: back },
          ...(other
            ? [
                {
                  label: `Keep both on ${weekdayOf(dayKey)}`,
                  onClick: () => rescheduleMeal(other.id, dayKey, type),
                },
              ]
            : []),
        ]
      );
    },
    [byEntryId, weekEntries, rescheduleMeal, showError, undoToast]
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
      // Handed back so the sheet stays open on a refusal.
      return result;
    },
    [updateMeal, showError, showSuccess, library.byId]
  );

  /** Portions to spare go on a later day, with their share of the shopping. */
  const handlePlace = useCallback(
    async (entry, { date, mealType, servings }) => {
      const recipe = entry.recipeId ? library.byId.get(entry.recipeId) : null;
      const left = Math.max(1, Number(entry.servings) - servings);
      const cooked = entry.status === 'cooked';
      const added = await scheduleMeal({
        date,
        mealType,
        recipeId: entry.recipeId || null,
        dishId: entry.dishId || null,
        recipeName: entry.recipeName,
        servings,
        // Already cooked: the food came out of the kitchen that night.
        usesIngredients: cooked ? [] : ingredientsForServings(entry, servings, recipe) || [],
        notes: '',
      });
      if (!added.success) {
        showError(added.error || 'Could not add that meal.');
        return added;
      }
      const less = await updateMeal(entry.id, {
        servings: left,
        ...(cooked
          ? {}
          : { usesIngredients: ingredientsForServings(entry, left, recipe) || undefined }),
      });
      if (!less.success) showError(less.error);
      else showSuccess(`${entry.recipeName} is also ${weekdayOf(date)} ${mealType}.`);
      return added;
    },
    [library.byId, scheduleMeal, updateMeal, showError, showSuccess]
  );

  const handleCook = useCallback(
    async (entry) => {
      // Only this meal's button waits: a slow write shouldn't freeze the week.
      setBusyEntryId(entry.id);
      const source = trails.some((t) => t.to === entry.id);
      // Cooked once for the later plates too, so their food is used now.
      const later = trails
        .filter((t) => t.from === entry.id)
        .map((t) => byEntryId.get(t.to))
        .filter((e) => e && e.status === 'planned' && e.usesIngredients?.length);
      const result = await markCooked({
        ...entry,
        usesIngredients: [
          ...(entry.usesIngredients || []),
          ...later.flatMap((e) => e.usesIngredients),
        ],
      });
      if (result.success && !result.alreadyCooked) {
        await Promise.all(later.map((e) => updateMeal(e.id, { usesIngredients: [] })));
      }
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
      const names = used.slice(0, 3).map((i) => i.name);
      if (used.length > 3) names.push(`${used.length - 3} more`);
      showSuccess(
        used.length && !source
          ? `${entry.recipeName} cooked. ${names.join(', ')} taken out of your kitchen.`
          : `${entry.recipeName} ${source ? 'eaten' : 'cooked'}.`
      );
      if (result.inventoryError) showError(result.inventoryError);
    },
    [trails, byEntryId, markCooked, updateMeal, showError, showSuccess, showInfo]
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

  /** The eat-by date follows the move: useInventory works it out for a freezer. */
  const handleFreeze = useCallback(
    async (entry) => {
      const item = leftoverItemFor(entry);
      if (!item) return;
      if (!freezer) {
        showError('Add a freezer in Settings first.');
        return;
      }
      const result = await updateInventoryItem(item.id, {
        locationId: freezer.id,
        locationType: 'freezer',
      });
      if (result?.success === false) showError(result.error);
      else showSuccess(`${item.name} moved to the ${freezer.name || 'freezer'}.`);
    },
    [leftoverItemFor, freezer, updateInventoryItem, showError, showSuccess]
  );

  const handleSaveNote = useCallback(
    async (dayKey, text) => {
      const result = await setDayNote(dayKey, text);
      if (!result.success) showError(result.error);
    },
    [setDayNote, showError]
  );

  // ── Plan my week ─────────────────────────────────────────────────────────
  // "Plan my week" opens a dialog of choices; the dialog runs generatePlan
  // and closes with its result. What was there before is kept, so the whole
  // plan can be undone in one tap.
  const openPlanner = () => {
    setNotice(null);
    setPlanned((current) => ({ before: current?.before || weekEntries, open: false }));
    setShowPlanner(true);
  };

  const handlePlanned = useCallback((result) => {
    setShowPlanner(false);
    if (!result) {
      setPlanned((current) => (current?.done ? { ...current, open: true } : null));
      return;
    }
    setNotice(result.degraded || result.warning ? result.warning || null : null);
    setPlanned((current) => ({
      ...current,
      open: true,
      done: true,
      newRecipes: result.newRecipes || 0,
    }));
  }, []);

  const added = useMemo(() => {
    if (!planned?.done) return [];
    const before = new Set(planned.before.map((e) => e.id));
    return weekEntries.filter((e) => !before.has(e.id) && e.source === 'ai');
  }, [planned, weekEntries]);

  const undoPlan = async () => {
    const now = new Set(weekEntries.map((e) => e.id));
    const gone = planned.before.filter((e) => !now.has(e.id));
    const results = await Promise.all([
      ...added.map((e) => removeMeal(e.id)),
      ...gone.map((e) => restoreMeal(e)),
    ]);
    setPlanned(null);
    const failed = results.find((r) => !r.success);
    if (failed) showError(failed.error);
    else showInfo('Your week is back as it was.');
  };

  if (loading) return <PageLoader message="Loading your week…" />;

  const openWeekPicker = (event) => {
    try {
      event.currentTarget.showPicker?.();
    } catch {
      // Already open, or the browser only opens it on its own tap.
    }
  };

  const step = (by) => {
    const i = weekDays.findIndex((d) => d.key === day.key) + by;
    if (weekDays[i]) {
      setSelected({ day: weekDays[i].key, id: null });
      return;
    }
    const next = fromDayKey(day.key);
    next.setDate(next.getDate() + by);
    setSelected({ day: toDayKey(next), id: null });
    goToWeek(by);
  };

  const selectPlate = (dayKey, id) =>
    setSelected({ day: dayKey, id: id && !id.startsWith('event:') ? id : null });

  const changingItem = changing ? leftoverItemFor(changing) : null;

  return (
    <div className="week-page app-bleed">
      <section className="week-top" aria-label="Your week">
        <header className="week-top__head">
          <h1 className="week-top__title">
            {weekRangeLabel(weekStart)}
            <Calendar size={18} aria-hidden="true" />
            <input
              type="date"
              className="week-top__picker"
              aria-label="Go to the week of a date"
              value={day.key}
              onClick={openWeekPicker}
              onChange={(event) => {
                if (!event.target.value) return;
                setSelected({ day: event.target.value, id: null });
                goToDate(event.target.value);
              }}
            />
          </h1>
          <button
            type="button"
            className="week-top__step"
            aria-label="Previous week"
            onClick={() => goToWeek(-1)}
          >
            <ChevronLeft size={22} />
          </button>
          <button
            type="button"
            className="week-top__step"
            aria-label="Next week"
            onClick={() => goToWeek(1)}
          >
            <ChevronRight size={22} />
          </button>
          {!isThisWeek && (
            <button
              type="button"
              className="week-top__now"
              onClick={() => {
                setSelected({ day: today, id: null });
                goToThisWeek();
              }}
            >
              This week
            </button>
          )}
          <button
            type="button"
            className="week-top__plan"
            onClick={openPlanner}
            disabled={generating}
          >
            <Sparkles size={18} aria-hidden="true" />
            {generating ? 'Planning…' : 'Plan my week'}
          </button>
        </header>
        <WeekBoard
          days={weekDays}
          plates={plates}
          trails={trails}
          selectedDay={day.key}
          selectedId={selected.id}
          onSelect={selectPlate}
          onAdd={(date, mealType) => setAdding({ date, mealType })}
          onMove={moveMeal}
        />
        <p className="week-top__key">
          {trails.length > 0 ? (
            <>
              <i aria-hidden="true" /> Leftovers for later. Drag a plate to move it.
            </>
          ) : weekEntries.length ? (
            'Drag a plate to move it to another day.'
          ) : (
            'Tap a + to add a meal, or let Plan my week fill it in.'
          )}
        </p>
      </section>

      {planned?.open && added.length > 0 && (
        <section className="week-new" aria-label="New plan" data-testid="new-plan">
          <div>
            <p>
              {added.length} new {added.length === 1 ? 'meal' : 'meals'} on the board
              {planned.newRecipes
                ? `, with ${planned.newRecipes} new ${planned.newRecipes === 1 ? 'recipe' : 'recipes'} saved`
                : ''}
              . Good?
            </p>
            <button type="button" className="is-main" onClick={() => setPlanned(null)}>
              Keep them
            </button>
            <button type="button" onClick={openPlanner}>
              Try others
            </button>
            <button type="button" onClick={undoPlan}>
              Undo
            </button>
          </div>
        </section>
      )}

      <div className="week-body">
        {error && <Alert variant="danger">{error}</Alert>}
        {notice && (
          <Alert variant="warning" dismissible onClose={() => setNotice(null)}>
            {notice}
          </Alert>
        )}

        <div className="week-cols">
          <DayDetail
            day={day}
            entries={entriesByDay[day.key] || []}
            selectedId={selected.id}
            weekEntries={weekEntries}
            trails={trails}
            events={(eventsByDay[day.key] || []).map((e) => ({
              id: e.id,
              name: e.name,
              dayName: e.dayName,
            }))}
            recipesById={library.byId}
            loadingRecipes={library.loading}
            dinnerTime={dinnerTime}
            extraFor={extraFor}
            leftovers={leftoversByDay[day.key] || []}
            makeAhead={makeAheadByDay[day.key] || null}
            dayNote={plan?.dayNotes?.[day.key] || ''}
            busyEntryId={busyEntryId}
            busyItemId={busyItemId}
            leftoverItemFor={leftoverItemFor}
            leftoverSuggested={Math.max(
              1,
              (Number(byEntryId.get(selected.id)?.servings) || 0) -
                (Number(planPrefs.defaultServings) || 0)
            )}
            onSelect={selectPlate}
            onStep={step}
            onAdd={(date, mealType) => setAdding({ date, mealType })}
            onCook={handleCook}
            onChange={(entry) => setChangingId(entry.id)}
            onPlace={(entry) => setPlacing({ entry, extra: extraFor(entry) })}
            onTimeline={(d, recipes) => setTimeline({ day: d, recipes })}
            onSaveNote={handleSaveNote}
            onSaveLeftovers={handleSaveLeftovers}
            onFinishLeftovers={handleFinishLeftovers}
            onFreezeLeftovers={handleFreeze}
          />
          <WeekAside
            toCheck={toCheck}
            onConfirmAmount={
              confirmAmount ? (item, quantity) => confirmAmount(item.id, quantity) : null
            }
            inventory={inventoryItems || []}
            shopping={toBuy}
            shoppingTo={isThisWeek ? '/shopping-list' : `/shopping-list?week=${weekStart}`}
            events={comingUp}
            tips={batchTips}
          />
        </div>
      </div>

      <CookingTimeline
        show={Boolean(timeline)}
        onHide={() => setTimeline(null)}
        dayKey={timeline?.day.key}
        dayLabel={timeline ? timeline.day.fullLabel || timeline.day.label : ''}
        recipes={timeline?.recipes || []}
        makeAhead={timeline ? makeAheadByDay[timeline.day.key] || null : null}
      />

      <ChangeMealSheet
        entry={changing}
        days={weekDays}
        entriesByDay={entriesByDay}
        canFreeze={Boolean(changingItem) && changingItem.locationType !== 'freezer'}
        onFreeze={(entry) => {
          setChangingId(null);
          handleFreeze(entry);
        }}
        onHide={() => setChangingId(null)}
        onMove={(entry, dayKey, mealType) => moveMeal(entry.id, dayKey, mealType)}
        onSave={handleEditMeal}
        onRemove={handleRemove}
      />

      <PlaceLeftoversSheet
        entry={placing?.entry || null}
        extra={placing?.extra || 1}
        entriesByDay={entriesByDay}
        onHide={() => setPlacing(null)}
        onPlace={handlePlace}
      />

      <GeneratePlanModal
        show={showPlanner}
        onHide={handlePlanned}
        onGenerate={generatePlan}
        weekDays={weekDays}
        entriesByDay={entriesByDay}
        prefs={planPrefs}
      />

      <ScheduleMealModal
        show={Boolean(adding)}
        onHide={() => setAdding(null)}
        onSave={handleScheduleMeal}
        date={adding?.date}
        sitting={adding?.mealType}
        uid={user?.uid}
      />
    </div>
  );
};

export default MealPlanView;
