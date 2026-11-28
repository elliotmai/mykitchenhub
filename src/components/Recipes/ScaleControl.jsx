// src/components/Recipes/ScaleControl.jsx
// How big to cook a recipe: servings, plus ½× 1× 2× 3× for the usual jumps.
//
// It only changes what the screen shows (src/utils/recipeScale.js). The saved
// recipe is never touched, which is why the line under it says so once the
// size has changed. The notes are the chef's guardrails for this size: pan
// and timing, baking outside ½×–2×, jam that should not be scaled at all, and
// a reminder to taste when salt and spices were scaled back.

import React from 'react';
import { AlertTriangle, Info } from 'lucide-react';

import ServingsStepper from '../MealPlan/ServingsStepper';
import { MAX_SERVINGS, MIN_SERVINGS } from '../../config/mealPlanOptions';
import { QUICK_FACTORS, glyphs } from '../../utils/recipeScale';
import './ScaleControl.css';

const same = (a, b) => Math.abs(a - b) < 1e-6;

/** "8", "1½", "2.4" → how many people, as a cook says it. */
const servingsText = (n) => glyphs(Math.round(n * 100) / 100);

/**
 * @param {number}   baseServings - what the recipe is written for
 * @param {number}   factor       - the size on show (1 = as written)
 * @param {function} onChange     - (factor) => void
 * @param {Array}    [notes]      - from scaleRecipe, shown under the control
 * @param {boolean}  [compact]    - no "saved recipe" line, for cook mode
 */
const ScaleControl = ({ baseServings, factor, onChange, notes = [], compact = false }) => {
  const servings = baseServings * factor;
  // From "2½" the steps go to 3 and 2, not 3½ rounded up to 4.
  const setServings = (next) => {
    const step = next > servings ? Math.floor(servings) + 1 : Math.ceil(servings) - 1;
    const n = Math.max(MIN_SERVINGS, Math.min(MAX_SERVINGS, step));
    onChange(n / baseServings);
  };

  return (
    <div className={`scale-control${compact ? ' scale-control--compact' : ''}`}>
      <div className="scale-control__row">
        <div className="scale-control__servings">
          <span className="scale-control__label" aria-hidden="true">
            Servings
          </span>
          <ServingsStepper
            value={servings}
            onChange={setServings}
            label="Servings"
            format={servingsText}
          />
        </div>
        <div className="scale-control__factors" role="group" aria-label="Scale the recipe">
          {QUICK_FACTORS.map(({ factor: f, label }) => (
            <button
              key={f}
              type="button"
              className="scale-control__factor"
              aria-pressed={same(factor, f)}
              aria-label={f === 1 ? 'As written' : `Make ${label}`}
              onClick={() => onChange(f)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {!compact && (
        <p className="scale-control__status" aria-live="polite">
          {same(factor, 1)
            ? `Amounts as written, for ${servingsText(baseServings)}.`
            : `Amounts for ${servingsText(servings)}, scaled from ${servingsText(baseServings)}. Your saved recipe stays the same.`}
        </p>
      )}

      {notes.length > 0 && (
        <ul className="scale-control__notes">
          {notes.map((note) => (
            <li key={note.text} className={`scale-note scale-note--${note.level}`}>
              {note.level === 'info' ? (
                <Info size={16} aria-hidden="true" />
              ) : (
                <AlertTriangle size={16} aria-hidden="true" />
              )}
              <span>
                {note.level !== 'info' && (
                  <span className="visually-hidden">
                    {note.level === 'stop' ? 'Important: ' : 'Heads up: '}
                  </span>
                )}
                {note.text}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default ScaleControl;
