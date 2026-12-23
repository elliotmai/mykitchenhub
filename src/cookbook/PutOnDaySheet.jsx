// src/cookbook/PutOnDaySheet.jsx
// "Put on a day": from a recipe straight onto the week, or onto an event's
// menu. One tap on the grid plans it; the toast can take it back.
//
// Someone sharing only events and recipes sees the menus alone.

import React, { useState } from 'react';
import { Button } from 'react-bootstrap';
import { ChevronLeft, ChevronRight, PartyPopper } from 'lucide-react';

import { useToast } from '../components/Common';
import Sheet from '../components/Common/Sheet';
import { MoveGrid } from '../components/MealPlan/ChangeMealSheet';
import { weekRangeLabel } from '../components/MealPlan/MealPlanView';
import { recipeIngredientsFor } from '../components/MealPlan/ScheduleMealModal';
import ServingsStepper from '../components/MealPlan/ServingsStepper';
import { addToMenu, removeFromMenu, sortEvents } from '../events/eventLogic';
import useEvents from '../events/useEvents';
import useMealPlan, { fromDayKey, toDayKey } from '../hooks/useMealPlan';
import './Cookbook.css';

const dayText = (key) =>
  key
    ? fromDayKey(key).toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      })
    : 'No date yet';

const OnTheWeek = ({ recipe, servings: startServings, source, onDone }) => {
  const plan = useMealPlan();
  const { addToast, showError } = useToast();
  const [servings, setServings] = useState(startServings);
  const [busy, setBusy] = useState(false);

  const pick = async (date, mealType) => {
    if (busy) return;
    setBusy(true);
    const result = await plan.scheduleMeal({
      date,
      mealType,
      recipeId: recipe.id,
      recipeName: recipe.name,
      servings,
      usesIngredients: recipeIngredientsFor(recipe, servings),
      source,
    });
    setBusy(false);
    if (!result?.success) {
      showError(result?.error || 'Could not put that on the plan.');
      return;
    }
    const day = plan.weekDays.find((d) => d.key === date);
    addToast({
      variant: 'success',
      message: `${recipe.name} is ${mealType} on ${day?.fullLabel || dayText(date)}.`,
      duration: 7000,
      action: result.id ? { label: 'Undo', onClick: () => plan.removeMeal(result.id) } : undefined,
    });
    onDone();
  };

  return (
    <>
      <div className="cb-put__row">
        <span className="sheet__label m-0">How many are eating</span>
        <ServingsStepper value={servings} onChange={setServings} />
      </div>
      <div className="cb-put__week">
        <Button
          variant="light"
          className="round-btn"
          aria-label="Week before"
          disabled={plan.weekStart <= toDayKey(new Date())}
          onClick={() => plan.goToWeek(-1)}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </Button>
        <b>{weekRangeLabel(plan.weekStart)}</b>
        <Button
          variant="light"
          className="round-btn"
          aria-label="Next week"
          onClick={() => plan.goToWeek(1)}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </Button>
      </div>
      <MoveGrid
        days={plan.weekDays}
        entriesByDay={plan.entriesByDay}
        current={null}
        onPick={pick}
        canPick={(day) => !busy && day >= toDayKey(new Date())}
      />
    </>
  );
};

/**
 * @param {object}  recipe
 * @param {number}  servings
 * @param {boolean} [kitchen] - may plan the household's own week
 * @param {string}  [source]  - why it was planned, like 'waste-prevention'
 */
const PutOnDaySheet = ({ recipe, servings = 2, kitchen = true, source, onHide }) => {
  const { events, save } = useEvents();
  const { addToast, showError } = useToast();
  const today = toDayKey(new Date());
  const ahead = sortEvents(events, today).upcoming;

  const putOnMenu = async (event, day) => {
    const next = addToMenu(event, day.id, { recipeId: recipe.id, label: recipe.name });
    const before = event.days.find((d) => d.id === day.id)?.menu || [];
    const after = next.days.find((d) => d.id === day.id)?.menu || [];
    if (after.length === before.length) {
      addToast({ variant: 'info', message: `${recipe.name} is already on that menu.` });
      onHide();
      return;
    }
    const result = await save(next);
    if (!result.success) {
      showError(result.error);
      return;
    }
    addToast({
      variant: 'success',
      message: `${recipe.name} is on the ${event.name} menu.`,
      duration: 7000,
      action: {
        label: 'Undo',
        onClick: () => save(removeFromMenu(next, day.id, after.length - 1)),
      },
    });
    onHide();
  };

  return (
    <Sheet
      show
      onHide={onHide}
      title={kitchen ? 'Put it on a day' : 'Add it to a menu'}
      lead={recipe.name}
    >
      {kitchen && <OnTheWeek source={source} recipe={recipe} servings={servings} onDone={onHide} />}
      {ahead.length > 0 && (
        <>
          {kitchen && <h3>Or on an event’s menu</h3>}
          <div className="rows">
            {ahead.flatMap((event) =>
              (event.days || []).map((day) => (
                <button
                  key={`${event.id}-${day.id}`}
                  type="button"
                  onClick={() => putOnMenu(event, day)}
                >
                  <PartyPopper size={20} aria-hidden="true" />
                  <span>
                    {event.name}
                    <small>
                      {event.days.length > 1 &&
                      day.name &&
                      !dayText(day.date).startsWith(day.name.slice(0, 3))
                        ? `${day.name}, `
                        : ''}
                      {dayText(day.date)}
                    </small>
                  </span>
                </button>
              ))
            )}
          </div>
        </>
      )}
      {!kitchen && ahead.length === 0 && <p>No events coming up yet. Start one under Events.</p>}
    </Sheet>
  );
};

export default PutOnDaySheet;
