// src/components/MealPlan/PlaceLeftoversSheet.jsx
// A dinner that makes more than tonight needs: put the rest on a later day.
// Only the days it keeps for are offered.

import React, { useEffect, useMemo, useState } from 'react';
import { Button, Spinner } from 'react-bootstrap';

import Sheet from '../Common/Sheet';
import ServingsStepper from './ServingsStepper';
import { fromDayKey } from '../../hooks/useMealPlan';
import { addDays, leftoverLife, weekdayOf } from '../../utils/leftovers';

/**
 * @param {object}   entry   - the meal with portions to spare, or null
 * @param {number}   extra   - how many
 * @param {object}   entriesByDay
 * @param {function} onPlace - (entry, { date, mealType, servings }) => Promise<{ success }>
 */
const PlaceLeftoversSheet = ({ entry, extra = 1, entriesByDay = {}, onHide, onPlace }) => {
  const [date, setDate] = useState('');
  const [mealType, setMealType] = useState('lunch');
  const [servings, setServings] = useState(1);
  const [saving, setSaving] = useState(false);
  const id = entry?.id;

  const days = useMemo(() => {
    if (!entry) return [];
    const life = leftoverLife(entry.recipeName, { servings: entry.servings });
    return Array.from({ length: Math.min(6, life.days || 3) }, (_, i) =>
      addDays(entry.date, i + 1)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const has = (key, type) => (entriesByDay[key] || []).find((e) => e.mealType === type);

  useEffect(() => {
    if (!entry) return;
    setDate(days.find((key) => !has(key, 'lunch')) || days[0] || '');
    setMealType('lunch');
    setServings(Math.max(1, Math.round(extra)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const taken = entry && date ? has(date, mealType) : null;

  const place = async () => {
    setSaving(true);
    const result = await onPlace(entry, { date, mealType, servings });
    setSaving(false);
    if (result?.success) onHide();
  };

  return (
    <Sheet
      show={Boolean(entry)}
      onHide={onHide}
      title="When will you eat the rest?"
      lead={
        entry ? `${entry.recipeName} makes ${extra} more than ${weekdayOf(entry.date)} needs.` : ''
      }
      footer={
        <Button variant="primary" disabled={!date || saving} onClick={place}>
          {saving ? (
            <Spinner animation="border" size="sm" />
          ) : date ? (
            `Put it on ${weekdayOf(date)} ${mealType}`
          ) : (
            'Pick a day'
          )}
        </Button>
      }
    >
      <h3 className="mt-2">Day</h3>
      <div className="pick-row">
        {days.map((key) => (
          <button
            key={key}
            type="button"
            className="pick-row__item"
            aria-pressed={key === date}
            onClick={() => setDate(key)}
          >
            {weekdayOf(key)}
            <small>{fromDayKey(key).getDate()}</small>
          </button>
        ))}
      </div>
      <h3>Meal</h3>
      <div className="pick-row">
        {['lunch', 'dinner', 'breakfast'].map((type) => (
          <button
            key={type}
            type="button"
            className="pick-row__item"
            aria-pressed={type === mealType}
            onClick={() => setMealType(type)}
          >
            {type[0].toUpperCase() + type.slice(1)}
          </button>
        ))}
      </div>
      {taken && (
        <p className="text-muted mt-2 mb-0">
          {taken.recipeName} is already there. Both will be on the plan.
        </p>
      )}
      <div className="change-meal__servings">
        <span className="sheet__label">Portions</span>
        <ServingsStepper value={servings} onChange={setServings} label="Portions" />
      </div>
    </Sheet>
  );
};

export default PlaceLeftoversSheet;
