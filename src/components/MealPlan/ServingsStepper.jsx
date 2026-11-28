// src/components/MealPlan/ServingsStepper.jsx
// − 2 + : how many people a meal feeds. Big enough to hit on a phone.

import { Minus, Plus } from 'lucide-react';
import { MAX_SERVINGS, MIN_SERVINGS, clampServings } from '../../config/mealPlanOptions';
import './GeneratePlanModal.css';

const ServingsStepper = ({
  value,
  onChange,
  disabled = false,
  label = 'Servings',
  // How the number reads: a scaled recipe can serve "1½".
  format = (n) => n,
}) => {
  const set = (next) => onChange(clampServings(next, value));
  return (
    <div className="plan-stepper" role="group" aria-label={label}>
      <button
        type="button"
        className="plan-stepper__btn"
        aria-label={`Fewer ${label.toLowerCase()}`}
        onClick={() => set(value - 1)}
        disabled={disabled || value <= MIN_SERVINGS}
      >
        <Minus size={16} />
      </button>
      <output className="plan-stepper__value" aria-live="polite">
        {format(value)}
      </output>
      <button
        type="button"
        className="plan-stepper__btn"
        aria-label={`More ${label.toLowerCase()}`}
        onClick={() => set(value + 1)}
        disabled={disabled || value >= MAX_SERVINGS}
      >
        <Plus size={16} />
      </button>
    </div>
  );
};

export default ServingsStepper;
