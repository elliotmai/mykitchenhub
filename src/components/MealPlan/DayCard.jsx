// src/components/MealPlan/DayCard.jsx
// One day of the week agenda — roadmap 7.1.
//
// A date rail on the left (a line across the top on a phone) and the day's
// meals as tiles beside it. A tile shows what the meal is and, where the
// recipe has one, its photo; tapping it opens the recipe preview, which holds
// everything else you can do with the meal (cook, move, edit). Two actions sit
// on the tile itself: the tick for "cooked", because that is the one you reach
// for with a spoon in the other hand, and the bin to take the meal off the
// plan, because hunting for it inside the preview was too hard.
//
// Doubles as a drop target: dragging a meal tile onto another day reschedules
// it. The native HTML5 drag events are enough here; the Move control in the
// preview is the keyboard and touch path to the same thing.

import React, { useState } from 'react';
import { Check, Clock, Plus, Trash2 } from 'lucide-react';

import { mealTypeLabel, MealTypeIcon, entrySourceNote } from './mealDisplay';
import DayNotes from './DayNotes';

export const DRAG_TYPE = 'application/x-mykitchenhub-meal';

/** "4 h 15", "35 min", or null. */
export const minutesLabel = (minutes) => {
  const total = Math.round(Number(minutes) || 0);
  if (total <= 0) return null;
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${m}` : `${h} h`;
};

const recipeMinutes = (recipe) => (Number(recipe?.prepTime) || 0) + (Number(recipe?.cookTime) || 0);

export const MealTile = ({ entry, recipe, onOpen, onCook, onRemove, busy }) => {
  const cooked = entry.status === 'cooked';
  const skipped = entry.status === 'skipped';
  // `skipped` is part of the shared entry contract, so it has to render as
  // something other than "still for dinner".
  const settled = cooked || skipped;
  const time = minutesLabel(recipeMinutes(recipe));
  const image = recipe?.imageUrl;
  const note = entrySourceNote(entry);

  const handleDragStart = (event) => {
    event.dataTransfer?.setData?.(DRAG_TYPE, entry.id);
    event.dataTransfer?.setData?.('text/plain', entry.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  };

  const meta = [
    mealTypeLabel(entry.mealType),
    `${entry.servings} serving${entry.servings === 1 ? '' : 's'}`,
    time,
  ].filter(Boolean);

  return (
    <div
      draggable={!settled}
      onDragStart={handleDragStart}
      data-testid={`meal-entry-${entry.id}`}
      className={`meal-tile meal-tile--${entry.mealType || 'dinner'}${settled ? ' is-settled' : ''}`}
    >
      <button
        type="button"
        className="meal-tile__open"
        onClick={() => onOpen?.(entry)}
        aria-label={`Open ${entry.recipeName}`}
      >
        <span className="meal-tile__thumb" aria-hidden="true">
          {image ? (
            <img src={image} alt="" loading="lazy" />
          ) : (
            <MealTypeIcon type={entry.mealType} size={20} />
          )}
        </span>
        <span className="meal-tile__text">
          <span className="meal-tile__name">{entry.recipeName}</span>
          <span className="meal-tile__meta">{meta.join(', ')}</span>
          {note && <span className="meal-tile__note">{note}</span>}
        </span>
      </button>

      {settled ? (
        <span className={`meal-tile__status${cooked ? ' is-cooked' : ''}`}>
          {cooked ? (
            <>
              <Check size={14} aria-hidden="true" /> Cooked
            </>
          ) : (
            'Skipped'
          )}
        </span>
      ) : (
        <button
          type="button"
          className="meal-tile__tick"
          aria-label={`Mark ${entry.recipeName} cooked`}
          title="Mark cooked"
          disabled={busy}
          onClick={() => onCook(entry)}
        >
          <Check size={18} aria-hidden="true" />
        </button>
      )}

      {onRemove && (
        <button
          type="button"
          className="meal-tile__remove"
          aria-label={`Remove ${entry.recipeName} from the plan`}
          title="Remove from the plan"
          disabled={busy}
          onClick={() => onRemove(entry)}
        >
          <Trash2 size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

/**
 * DayCard
 *
 * @param {object}   day        - one entry from buildWeekDays()
 * @param {array}    entries    - meals scheduled on this day, already sorted
 * @param {Map}      recipesById - the library, for photos and cooking times
 * @param {function} onAdd      - (dayKey) => void
 * @param {function} onOpen     - (entry) => void, shows the recipe preview
 * @param {function} onCook     - (entry) => void
 * @param {function} [onRemove] - (entry) => void, takes the meal off the plan
 * @param {function} onDropMeal - (entryId, dayKey) => void
 * @param {string}   busyEntryId - the one meal whose "Cooked" write is in flight
 * @param {function} [onTimeline] - (day, recipes) => void, opens the cooking
 *                                 timeline; shown when a meal still to cook has steps
 * @param {Array}    [leftovers]  - the day's leftover notes (src/utils/leftovers.js)
 * @param {object}   [makeAhead]  - the day's overload and what to do sooner
 *                                 (src/utils/makeAhead.js), when it has too much
 * @param {function} [onFinishLeftover] - (itemId) => void
 * @param {string}   [busyItemId] - the leftover whose removal is in flight
 */
const DayCard = ({
  day,
  entries = [],
  recipesById,
  onAdd,
  onOpen,
  onCook,
  onRemove,
  onDropMeal,
  busyEntryId = null,
  onTimeline,
  leftovers = [],
  makeAhead = null,
  onFinishLeftover,
  busyItemId = null,
}) => {
  const [dragOver, setDragOver] = useState(false);

  const handleDragOver = (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    setDragOver(true);
  };

  // Dragging across a child element fires dragleave on the card. Ignoring the
  // ones that stay inside keeps the drop outline from strobing.
  const handleDragLeave = (event) => {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    setDragOver(false);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragOver(false);
    const entryId =
      event.dataTransfer?.getData?.(DRAG_TYPE) || event.dataTransfer?.getData?.('text/plain');
    if (entryId) onDropMeal?.(entryId, day.key);
  };

  const empty = entries.length === 0;
  // The recipes still to cook today that have steps to plan.
  const toCook = entries
    .filter((entry) => entry.status !== 'cooked' && entry.status !== 'skipped' && entry.recipeId)
    .map((entry) => recipesById?.get?.(entry.recipeId))
    .filter((recipe) => recipe && recipe.instructions && recipe.instructions.length);

  return (
    <section
      id={`day-${day.key}`}
      data-testid={`day-card-${day.key}`}
      aria-label={`${day.fullLabel || day.label} ${day.dayOfMonth}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={[
        'meal-day',
        day.isToday && 'is-today',
        day.isPast && 'is-past',
        empty && 'is-empty',
        dragOver && 'is-drop-target',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <header className="meal-day__date">
        <span className="meal-day__weekday">{day.label}</span>
        <span className="meal-day__num">{day.dayOfMonth}</span>
        <span className="meal-day__month">{day.monthLabel}</span>
        {day.isToday && <span className="meal-day__today">Today</span>}
      </header>

      <div className="meal-day__meals">
        {entries.map((entry) => (
          <MealTile
            key={entry.id}
            entry={entry}
            recipe={entry.recipeId ? recipesById?.get?.(entry.recipeId) : null}
            onOpen={onOpen}
            onCook={onCook}
            onRemove={onRemove}
            busy={busyEntryId === entry.id}
          />
        ))}

        <button
          type="button"
          className="meal-day__add"
          onClick={() => onAdd(day.key)}
          aria-label={`Add a meal on ${day.label} ${day.dayOfMonth}`}
        >
          <Plus size={16} aria-hidden="true" />
          <span>{empty ? 'Add a meal' : 'Add'}</span>
        </button>
        {onTimeline && toCook.length > 0 && (
          <button
            type="button"
            className="meal-day__timeline"
            onClick={() => onTimeline(day, toCook)}
            aria-label={`Plan the cooking for ${day.label} ${day.dayOfMonth}`}
          >
            <Clock size={16} aria-hidden="true" />
            <span>Timeline</span>
          </button>
        )}
        <DayNotes
          leftovers={leftovers}
          makeAhead={makeAhead}
          onFinishLeftover={onFinishLeftover}
          busyItemId={busyItemId}
        />
      </div>
    </section>
  );
};

export default DayCard;
