// src/components/MealPlan/ChoiceChips.jsx
// A row of toggle chips: kinds of food, restrictions. Used by "Plan my week"
// and by the Meal planning section of Settings, so both look and behave alike.

import { Check } from 'lucide-react';
import './GeneratePlanModal.css';

const ChoiceChips = ({ options, selected = [], onChange, label, idPrefix = 'chip' }) => {
  const chosen = new Set(selected);
  const toggle = (id) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(options.map((o) => o.id).filter((optionId) => next.has(optionId)));
  };

  return (
    <div className="plan-chips" role="group" aria-label={label}>
      {options.map((option) => {
        const on = chosen.has(option.id);
        return (
          <button
            key={option.id}
            id={`${idPrefix}-${option.id}`}
            type="button"
            className={`plan-chip${on ? ' plan-chip--on' : ''}`}
            aria-pressed={on}
            onClick={() => toggle(option.id)}
          >
            {on && <Check size={14} aria-hidden="true" />}
            {option.label}
          </button>
        );
      })}
    </div>
  );
};

export default ChoiceChips;
