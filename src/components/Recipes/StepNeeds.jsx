// src/components/Recipes/StepNeeds.jsx
// The ingredients one step uses, as small chips under the step: amount first.
// Read from the step's words (or the recipe's own `stepIngredients`), so every
// recipe gets them, old or new.

import React from 'react';
import { fractionText, recipeAmount } from '../../utils/amounts';
import { ingredientParts, scaleAmountText, shortName, stepNeeds } from './cookPlan';
import './StepNeeds.css';

/**
 * @param {string}   step
 * @param {object}   recipe  - recipes/{id} document
 * @param {number}   index   - which step this is
 * @param {number}   [factor] - the size the page is showing
 * @param {object[]} [lines] - scaled ingredient lines at `factor` ({ amount, name })
 */
const StepNeeds = ({ step, recipe, index, factor = 1, lines = [] }) => {
  const ingredients = Array.isArray(recipe?.ingredients) ? recipe.ingredients : [];
  const needs = stepNeeds(step, ingredients, recipe?.stepIngredients?.[index]);
  if (!needs.length) return null;
  const asWritten = Math.abs(factor - 1) < 1e-6;
  return (
    <ul className="step-needs" aria-label={`Ingredients for step ${index + 1}`}>
      {needs.map(({ index: n, amount }) => {
        const whole =
          asWritten || !lines[n]
            ? ingredientParts(ingredients[n])
            : { amount: lines[n].amount, name: lines[n].name };
        const shown = amount
          ? asWritten
            ? amount
            : scaleAmountText(amount, factor)
          : whole.amount;
        return (
          <li key={n}>
            {shown && <strong>{recipeAmount(shown)}</strong>}{' '}
            {fractionText(shortName(whole.name).replace(/^units? /i, ''))}
          </li>
        );
      })}
    </ul>
  );
};

export default StepNeeds;
