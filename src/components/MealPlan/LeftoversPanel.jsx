// src/components/MealPlan/LeftoversPanel.jsx
// In the meal sheet, once a meal is cooked: put what is left in the fridge,
// with the day to eat it by and the day to freeze it by. Saved, it says where
// it is and when it has to go.

import React, { useState } from 'react';
import { Button } from 'react-bootstrap';
import { Refrigerator, Snowflake } from 'lucide-react';

import ServingsStepper from './ServingsStepper';
import { toDayKey } from '../../hooks/useMealPlan';
import { dayKeyOf, dayLabel, leftoverPlan } from '../../utils/leftovers';

/**
 * @param {object}   entry      - the cooked meal
 * @param {object}   [item]     - its leftovers in the inventory, once saved
 * @param {number}   [suggested] - servings to start the stepper at
 * @param {function} onSave     - (entry, servings) => Promise
 * @param {function} onFinish   - (itemId) => Promise
 * @param {function} [onFreeze] - (entry) => Promise, when there is a freezer
 */
const LeftoversPanel = ({ entry, item = null, suggested = 1, onSave, onFinish, onFreeze }) => {
  const [servings, setServings] = useState(Math.max(1, suggested));
  const [saving, setSaving] = useState(false);
  const today = toDayKey(new Date());
  const cookedOn = dayKeyOf(entry.cookedAt) || today;
  const plan = leftoverPlan(entry.recipeName, cookedOn > today ? today : cookedOn, {
    servings: entry.servings,
  });

  const run = async (action) => {
    setSaving(true);
    await action();
    setSaving(false);
  };

  if (item) {
    const eatBy = dayKeyOf(item.expiresAt);
    const frozen = item.locationType === 'freezer';
    const Icon = frozen ? Snowflake : Refrigerator;
    return (
      <section className="meal-sheet__section leftovers" data-testid="leftovers-saved">
        <h3>Leftovers</h3>
        <p className="leftovers__line">
          <Icon size={16} aria-hidden="true" />
          <span>
            {item.quantity} {item.unit || 'servings'} in the {frozen ? 'freezer' : 'fridge'}.
            {eatBy ? ` Eat by ${dayLabel(eatBy)}.` : ''}
          </span>
        </p>
        {item.notes && !frozen && <p className="meal-sheet__note">{item.notes}</p>}
        <div className="leftovers__save">
          {!frozen && plan.freezer && onFreeze && (
            <Button
              variant="light"
              className="leftovers__action"
              disabled={saving}
              onClick={() => run(() => onFreeze(entry))}
            >
              Freeze them
            </Button>
          )}
          <Button
            variant="light"
            className="leftovers__action"
            disabled={saving}
            onClick={() => run(() => onFinish(item.id))}
          >
            Finished the leftovers
          </Button>
        </div>
      </section>
    );
  }

  // Put away once and since finished or thrown out: nothing left to offer.
  if (entry.leftoversSavedAt) {
    return (
      <section className="meal-sheet__section leftovers" data-testid="leftovers-done">
        <h3>Leftovers</h3>
        <p className="meal-sheet__note">All eaten or cleared out of the fridge.</p>
      </section>
    );
  }

  if (!plan.keeps) {
    return (
      <section className="meal-sheet__section leftovers">
        <h3>Leftovers</h3>
        <p className="meal-sheet__note">{plan.note}</p>
      </section>
    );
  }

  return (
    <section className="meal-sheet__section leftovers" data-testid="leftovers-offer">
      <h3>Any left over?</h3>
      <p className="meal-sheet__note">
        Cooked {entry.recipeName} keeps until {dayLabel(plan.eatBy)} in the fridge.
        {plan.freezeHint ? ` ${plan.freezeHint}` : ''}
        {plan.note ? ` ${plan.note}` : ''}
      </p>
      {plan.cooling && <p className="meal-sheet__note">{plan.cooling}</p>}
      <div className="leftovers__save">
        <span className="leftovers__label" aria-hidden="true">
          Servings left
        </span>
        <ServingsStepper value={servings} onChange={setServings} label="Servings left" />
        <Button
          variant="primary"
          className="leftovers__action"
          disabled={saving}
          onClick={() => run(() => onSave(entry, servings))}
        >
          Put in the fridge
        </Button>
      </div>
    </section>
  );
};

export default LeftoversPanel;
