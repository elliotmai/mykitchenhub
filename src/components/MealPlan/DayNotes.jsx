// src/components/MealPlan/DayNotes.jsx
// Under a day's meals: the leftovers to eat by then, and, on a night with
// more cooking than time, what to do on an earlier day.
//
// Both come from the live week (entries and inventory), worked out in
// src/utils/leftovers.js and src/utils/makeAhead.js; this only shows them.

import React from 'react';
import { Check, Hourglass, Refrigerator } from 'lucide-react';

import { durationLabel } from '../../utils/cookingTimeline';

/**
 * @param {Array}    leftovers - notes for the day, from leftoverNotes()
 * @param {object}   [makeAhead] - { handsOn, capacity, tips } from overloadedDays()
 * @param {function} [onFinishLeftover] - (itemId) => void
 * @param {string}   [busyItemId]
 */
const DayNotes = ({ leftovers = [], makeAhead = null, onFinishLeftover, busyItemId = null }) => {
  if (!leftovers.length && !makeAhead?.tips?.length) return null;

  return (
    <div className="meal-day__notes">
      {leftovers.length > 0 && (
        <ul className="day-note__list" aria-label="Leftovers">
          {leftovers.map((note) => (
            <li
              key={note.id}
              className={`day-note${note.urgent ? ' is-urgent' : ''}`}
              data-testid="leftover-note"
            >
              <Refrigerator size={16} aria-hidden="true" className="day-note__icon" />
              <span className="day-note__text">{note.text}</span>
              {note.itemId && onFinishLeftover && (
                <button
                  type="button"
                  className="day-note__done"
                  disabled={busyItemId === note.itemId}
                  onClick={() => onFinishLeftover(note.itemId)}
                  aria-label={`${note.expired ? 'Thrown out' : 'Finished'}: ${note.name}`}
                >
                  <Check size={16} aria-hidden="true" />
                  <span>{note.expired ? 'Thrown out' : 'Finished'}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {makeAhead?.tips?.length > 0 && (
        <div className="day-ahead" data-testid="make-ahead">
          <p className="day-ahead__load">
            <Hourglass size={16} aria-hidden="true" className="day-note__icon" />
            <span>
              About {durationLabel(makeAhead.handsOn)} of hands-on cooking, more than the{' '}
              {durationLabel(makeAhead.capacity)} a{' '}
              {makeAhead.capacity > 60 ? 'weekend day' : 'weeknight'} usually has. Do some of it
              sooner:
            </span>
          </p>
          <ul className="day-ahead__tips">
            {makeAhead.tips.map((tip) => (
              <li key={tip.id}>
                {tip.title} {tip.when}
                {tip.title.includes(tip.recipeName) ? '' : `, for ${tip.recipeName}`}.
                {tip.saves >= 5 ? ` Saves about ${durationLabel(tip.saves)}.` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default DayNotes;
