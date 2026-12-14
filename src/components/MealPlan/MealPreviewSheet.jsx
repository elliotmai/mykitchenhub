// src/components/MealPlan/MealPreviewSheet.jsx
// Tap a meal on the plan and see the recipe without leaving the week: photo,
// time, ingredients and steps, with everything you can do to the meal in one
// place. Slides up from the bottom on a phone and in from the side on the
// fridge tablet, so the week stays in view behind it.
//
// A recipe's amounts are shown for the meal's servings (src/utils/
// recipeScale.js), and cook mode opens at that size, so a recipe for 4 planned
// for 6 reads 1½× everywhere the cook looks.

import React, { useState } from 'react';
import { Button, Form, Offcanvas, Spinner } from 'react-bootstrap';
import { ChefHat, Check, ExternalLink, Pencil, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import CookMode from '../Recipes/CookMode';
import DishPicker from '../../dishes/DishPicker';
import { ingredientLine } from '../Recipes/cookPlan';
import StepNeeds from '../Recipes/StepNeeds';
import { instructionSteps } from '../../hooks/useRecipes';
import { glyphs, knownServings, scaleRecipe, servingsFactor } from '../../utils/recipeScale';
import { minutesLabel } from './DayCard';
import { MealTypeIcon, entrySourceNote, mealTypeLabel } from './mealDisplay';
import LeftoversPanel from './LeftoversPanel';

/** Bottom sheet below this width, side panel above it. */
const SIDE_PANEL_MIN_WIDTH = 768;

const useSidePanel = () => {
  try {
    return window.matchMedia?.(`(min-width: ${SIDE_PANEL_MIN_WIDTH}px)`)?.matches ?? false;
  } catch {
    return false;
  }
};

/**
 * @param {object}   entry       - the meal plan entry on show, or null when closed
 * @param {object}   recipe      - its recipe document, when it has one in the library
 * @param {boolean}  loadingRecipe - the library is still being read
 * @param {array}    days        - the week's days, for Move
 * @param {function} onHide
 * @param {function} onCook      - (entry) => void
 * @param {function} onMove      - (entry, dayKey) => void
 * @param {function} onEdit      - (entry) => void
 * @param {function} onRemove    - (entry) => void
 * @param {object}   [leftoverItem] - the cooked meal's leftovers in the fridge
 * @param {number}   [leftoverServings] - servings to suggest putting away
 * @param {function} [onSaveLeftovers]  - (entry, servings) => Promise
 * @param {function} [onFinishLeftovers] - (itemId) => Promise
 */
const MealPreviewSheet = ({
  entry,
  recipe,
  loadingRecipe = false,
  days = [],
  onHide,
  onCook,
  onMove,
  onEdit,
  onRemove,
  busy = false,
  leftoverItem = null,
  leftoverServings = 1,
  onSaveLeftovers,
  onFinishLeftovers,
}) => {
  const side = useSidePanel();
  const [cooking, setCooking] = useState(false);

  // The meal's servings against what the recipe is written for; as written
  // when the recipe does not say.
  const factor = recipe ? servingsFactor(recipe, entry?.servings) : 1;
  const scaledToMeal = Math.abs(factor - 1) > 1e-6;

  if (cooking && recipe && entry) {
    return (
      <CookMode
        recipe={recipe}
        initialFactor={factor}
        onClose={() => setCooking(false)}
        onCooked={() => onCook(entry)}
      />
    );
  }

  const show = Boolean(entry);
  const settled = entry?.status === 'cooked' || entry?.status === 'skipped';
  const steps = recipe ? instructionSteps(recipe.instructions) : [];
  const ingredients = recipe
    ? scaledToMeal
      ? scaleRecipe(recipe, { factor })
          .lines.filter(Boolean)
          .map((line) => line.line)
          .filter(Boolean)
      : (recipe.ingredients || []).map(ingredientLine).filter(Boolean)
    : (entry?.usesIngredients || []).map(ingredientLine).filter(Boolean);
  const prep = minutesLabel(recipe?.prepTime);
  const cook = minutesLabel(recipe?.cookTime);
  const total = minutesLabel((Number(recipe?.prepTime) || 0) + (Number(recipe?.cookTime) || 0));
  const note = entrySourceNote(entry);
  const day = days.find((d) => d.key === entry?.date);

  return (
    <Offcanvas
      show={show}
      onHide={onHide}
      placement={side ? 'end' : 'bottom'}
      className={`meal-sheet${side ? ' meal-sheet--side' : ' meal-sheet--bottom'}`}
      aria-labelledby="meal-sheet-title"
    >
      {entry && (
        <>
          <Offcanvas.Header closeButton className="meal-sheet__header">
            <div className="meal-sheet__heading">
              <span className="meal-sheet__when">
                <MealTypeIcon type={entry.mealType} size={14} />
                {mealTypeLabel(entry.mealType)}
                {day ? `, ${day.label} ${day.dayOfMonth} ${day.monthLabel}` : ''}
              </span>
              <Offcanvas.Title id="meal-sheet-title" className="meal-sheet__title">
                {entry.recipeName}
              </Offcanvas.Title>
            </div>
          </Offcanvas.Header>

          <Offcanvas.Body className="meal-sheet__body">
            {recipe?.imageUrl && (
              <img className="meal-sheet__photo" src={recipe.imageUrl} alt="" loading="lazy" />
            )}

            <dl className="meal-sheet__facts">
              <div>
                <dt>Servings</dt>
                <dd>{entry.servings}</dd>
              </div>
              {total && (
                <div>
                  <dt>Total time</dt>
                  <dd>{total}</dd>
                </div>
              )}
              {prep && cook && (
                <div>
                  <dt>Prep, cook</dt>
                  <dd>
                    {prep}, {cook}
                  </dd>
                </div>
              )}
              {entry.status === 'cooked' && (
                <div>
                  <dt>Status</dt>
                  <dd className="text-success">Cooked</dd>
                </div>
              )}
            </dl>

            {note && <p className="meal-sheet__note">{note}</p>}
            {entry.notes && <p className="meal-sheet__note">{entry.notes}</p>}

            {!settled && entry.dishId && !entry.recipeId && <DishPicker entry={entry} />}

            <div className="meal-sheet__actions">
              {recipe && steps.length > 0 && (
                <Button
                  variant="primary"
                  className="meal-sheet__primary"
                  onClick={() => setCooking(true)}
                >
                  <ChefHat size={18} aria-hidden="true" /> Start cooking
                </Button>
              )}
              {!settled && (
                <Button
                  variant="light"
                  className="meal-sheet__secondary"
                  disabled={busy}
                  onClick={() => onCook(entry)}
                >
                  <Check size={18} aria-hidden="true" /> Mark cooked
                </Button>
              )}
            </div>

            {loadingRecipe && entry.recipeId && !recipe && (
              <div className="d-flex align-items-center gap-2 text-muted small my-3">
                <Spinner size="sm" animation="border" /> Loading the recipe…
              </div>
            )}

            {ingredients.length > 0 && (
              <section className="meal-sheet__section">
                <h3>{recipe ? 'Ingredients' : 'Shopping for this meal'}</h3>
                {recipe && scaledToMeal && (
                  <p className="meal-sheet__scaled" data-testid="meal-scaled">
                    For {glyphs(Number(entry.servings))} servings. The recipe makes{' '}
                    {glyphs(knownServings(recipe))}.
                  </p>
                )}
                <ul className="meal-sheet__ingredients">
                  {ingredients.map((line, i) => (
                    <li key={`${line}-${i}`}>{line}</li>
                  ))}
                </ul>
              </section>
            )}

            {steps.length > 0 && (
              <section className="meal-sheet__section">
                <h3>Steps</h3>
                <ol className="meal-sheet__steps">
                  {steps.map((step, i) => (
                    <li key={i}>
                      {step}
                      {recipe && (
                        <StepNeeds
                          step={step}
                          recipe={recipe}
                          index={i}
                          factor={factor}
                          lines={scaledToMeal ? scaleRecipe(recipe, { factor }).lines : []}
                        />
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {!recipe && !loadingRecipe && !entry.dishId && (
              <p className="text-muted small">
                This meal has no recipe attached. Edit it to change the name, servings or notes.
              </p>
            )}

            {entry.status === 'cooked' && onSaveLeftovers && (
              <LeftoversPanel
                key={entry.id}
                entry={entry}
                item={leftoverItem}
                suggested={leftoverServings}
                onSave={onSaveLeftovers}
                onFinish={onFinishLeftovers}
              />
            )}

            <section className="meal-sheet__section meal-sheet__manage">
              {!settled && days.length > 0 && (
                <Form.Group controlId="meal-sheet-move" className="meal-sheet__move">
                  <Form.Label>Move to</Form.Label>
                  <Form.Select
                    aria-label={`Move ${entry.recipeName} to another day`}
                    value={entry.date}
                    onChange={(event) => onMove(entry, event.target.value)}
                  >
                    {!days.some((d) => d.key === entry.date) && (
                      <option value={entry.date}>{entry.date}</option>
                    )}
                    {days.map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.label} {d.dayOfMonth} {d.monthLabel}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>
              )}
              <div className="meal-sheet__links">
                {onEdit && (
                  <Button
                    variant="light"
                    aria-label={`Edit ${entry.recipeName}`}
                    onClick={() => onEdit(entry)}
                  >
                    <Pencil size={16} aria-hidden="true" /> Edit
                  </Button>
                )}
                {recipe && (
                  <Link
                    className="btn btn-light"
                    to={`/recipes?recipe=${encodeURIComponent(recipe.id)}`}
                  >
                    <ExternalLink size={16} aria-hidden="true" /> Full recipe
                  </Link>
                )}
                <Button
                  variant="light"
                  className="meal-sheet__remove"
                  aria-label={`Remove ${entry.recipeName}`}
                  onClick={() => onRemove(entry)}
                >
                  <Trash2 size={16} aria-hidden="true" /> Remove
                </Button>
              </div>
            </section>
          </Offcanvas.Body>
        </>
      )}
    </Offcanvas>
  );
};

export default MealPreviewSheet;
