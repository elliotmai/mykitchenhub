// src/components/MealPlan/ChangeMealSheet.jsx
// Everything you can change about a planned meal: when it is, how many it
// feeds, what it is called, a note, and taking it off the plan.
//
// The grid is the way to move a meal without dragging: every day and sitting
// of the week, with what is already there. Picking one moves it at once (the
// board shows it land); the fields below save together.

import React, { useEffect, useState } from 'react';
import { Button, Form, Spinner } from 'react-bootstrap';
import { Snowflake, Trash2, Utensils } from 'lucide-react';

import Sheet from '../Common/Sheet';
import ServingsStepper from './ServingsStepper';
import { mealTypeLabel } from './mealDisplay';

const ROWS = ['breakfast', 'lunch', 'dinner', 'snack'];

export const MoveGrid = ({ days, entriesByDay, current, onPick, canPick }) => (
  <div className="move-grid" role="group" aria-label="Move to">
    <span />
    {days.map((d) => (
      <span key={d.key} className="move-grid__day">
        {d.label}
        <b>{d.dayOfMonth}</b>
      </span>
    ))}
    {ROWS.map((row) => (
      <React.Fragment key={row}>
        <span className="move-grid__row">{mealTypeLabel(row)}</span>
        {days.map((d) => {
          const here = current?.date === d.key && current?.mealType === row;
          const there = (entriesByDay[d.key] || []).filter(
            (e) => e.mealType === row && e.id !== current?.id
          );
          return (
            <button
              key={d.key}
              type="button"
              className={`move-grid__cell${here ? ' is-here' : ''}${there.length ? ' is-full' : ''}`}
              aria-current={here ? 'true' : undefined}
              disabled={canPick ? !canPick(d.key, row) : false}
              aria-label={`${d.fullLabel || d.label} ${row}${
                there.length ? `, has ${there.map((e) => e.recipeName).join(' and ')}` : ', free'
              }`}
              onClick={() => !here && onPick(d.key, row)}
            >
              {here || there.length ? <Utensils size={15} aria-hidden="true" /> : null}
            </button>
          );
        })}
      </React.Fragment>
    ))}
  </div>
);

/**
 * @param {object}   entry     - the meal, or null when closed
 * @param {boolean}  canFreeze - its leftovers are in the fridge and freeze well
 * @param {function} onMove    - (entry, dayKey, mealType) => void
 * @param {function} onSave    - (entry, { recipeName, servings, notes }) => Promise<{ success }>
 * @param {function} onRemove  - (entry) => void
 * @param {function} [onFreeze] - (entry) => void
 */
const ChangeMealSheet = ({
  entry,
  days,
  entriesByDay,
  canFreeze = false,
  onHide,
  onMove,
  onSave,
  onRemove,
  onFreeze,
}) => {
  const [name, setName] = useState('');
  const [servings, setServings] = useState(2);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const id = entry?.id;

  // Seeded when a different meal opens; a live update must not wipe typing.
  useEffect(() => {
    if (!entry) return;
    setName(entry.recipeName ?? '');
    setServings(Number(entry.servings) || 2);
    setNotes(entry.notes ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const settled = entry?.status === 'cooked' || entry?.status === 'skipped';
  const changed =
    entry &&
    (name.trim() !== (entry.recipeName ?? '') ||
      Number(servings) !== Number(entry.servings) ||
      notes.trim() !== (entry.notes ?? ''));

  const submit = async (event) => {
    event.preventDefault();
    if (!name.trim() || saving) return;
    if (!changed) {
      onHide();
      return;
    }
    setSaving(true);
    const result = await onSave(entry, { recipeName: name, servings, notes });
    setSaving(false);
    if (result?.success) onHide();
  };

  return (
    <Sheet
      show={Boolean(entry)}
      onHide={onHide}
      title={`Change ${entry?.recipeName ?? 'this meal'}`}
      footer={
        <Button
          type="submit"
          form="change-meal"
          variant="primary"
          disabled={!name.trim() || saving}
        >
          {saving ? <Spinner animation="border" size="sm" /> : changed ? 'Save' : 'Done'}
        </Button>
      }
    >
      {entry && (
        <Form id="change-meal" onSubmit={submit}>
          {!settled && (
            <>
              <h3 className="mt-2">Move it</h3>
              <MoveGrid
                days={days}
                entriesByDay={entriesByDay}
                current={entry}
                onPick={(dayKey, row) => {
                  onHide();
                  onMove(entry, dayKey, row);
                }}
              />
            </>
          )}

          {!settled && (
            <div className="change-meal__servings">
              <span className="sheet__label">People it feeds</span>
              <ServingsStepper value={servings} onChange={setServings} label="Servings" />
            </div>
          )}

          <Form.Group controlId="change-meal-name">
            <Form.Label className="sheet__label">Name on the plan</Form.Label>
            <Form.Control value={name} onChange={(e) => setName(e.target.value)} />
          </Form.Group>

          <Form.Group controlId="change-meal-notes">
            <Form.Label className="sheet__label">Note</Form.Label>
            <Form.Control
              as="textarea"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Double the sauce, use the big dish"
            />
          </Form.Group>

          <div className="change-meal__more">
            {canFreeze && onFreeze && (
              <button type="button" onClick={() => onFreeze(entry)}>
                <Snowflake size={20} aria-hidden="true" /> Freeze the leftovers
              </button>
            )}
            <button
              type="button"
              className="is-danger"
              aria-label={`Remove ${entry.recipeName}`}
              onClick={() => {
                onHide();
                onRemove(entry);
              }}
            >
              <Trash2 size={20} aria-hidden="true" /> Take it off the plan
            </button>
          </div>
        </Form>
      )}
    </Sheet>
  );
};

export default ChangeMealSheet;
