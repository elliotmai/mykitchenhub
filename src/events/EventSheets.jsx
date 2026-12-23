// src/events/EventSheets.jsx
// Starting an event, and changing one: its name, its days and their dates.

import React, { useState } from 'react';
import { Button } from 'react-bootstrap';
import { Copy, Plus, Trash2 } from 'lucide-react';

import Sheet from '../components/Common/Sheet';
import { addDay, addDays, removeDay, sortedDays, updateDay } from './eventLogic';

/** @param {function} onCreate - ({name, date, dayCount, guests}) => Promise<{success, error}> */
export const NewEventSheet = ({ onCreate, onHide }) => {
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [dayCount, setDayCount] = useState('1');
  const [guests, setGuests] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Give it a name, like Super Bowl party.');
      return;
    }
    setSaving(true);
    const result = await onCreate({ name, date: date || null, dayCount, guests });
    if (!result?.success) {
      setSaving(false);
      setError(result?.error || 'That did not save. Try again.');
    }
  };

  return (
    <Sheet show onHide={onHide} title="New event">
      <form className="event-form" onSubmit={submit} noValidate>
        <label>
          What is it?
          <input
            className="form-control"
            placeholder="Like Super Bowl party"
            maxLength={120}
            value={name}
            aria-invalid={Boolean(error && !name.trim()) || undefined}
            aria-describedby={error ? 'new-event-error' : undefined}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="event-form__pair">
          <label>
            First day
            <input
              className="form-control"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          <label>
            How many days?
            <input
              className="form-control"
              type="number"
              inputMode="numeric"
              min="1"
              max="14"
              value={dayCount}
              onChange={(event) => setDayCount(event.target.value)}
            />
          </label>
        </div>
        <p className="event-form__hint">No date yet is fine.</p>
        <label>
          Who’s coming?
          <input
            className="form-control"
            placeholder="Names, or just a number"
            maxLength={500}
            value={guests}
            onChange={(event) => setGuests(event.target.value)}
          />
        </label>
        {error && (
          <p id="new-event-error" role="alert" className="event-form__error">
            {error}
          </p>
        )}
        <Button type="submit" disabled={saving}>
          {saving ? 'Starting…' : 'Start the menu'}
        </Button>
      </form>
    </Sheet>
  );
};

/**
 * A date that saves once it is a real one. Typing a year by hand passes through
 * year 2 and year 20 on the way to 2026, and none of those is the date.
 */
const DateField = ({ value, label, onSave }) => {
  const [typed, setTyped] = useState(value || '');
  return (
    <input
      className="form-control"
      type="date"
      aria-label={label}
      value={typed}
      onChange={(event) => {
        setTyped(event.target.value);
        if (event.target.value >= '2000' && event.target.value !== value)
          onSave(event.target.value);
      }}
      onBlur={() => !typed && value && onSave(null)}
    />
  );
};

const dishes = (n) => (n === 0 ? 'No dishes' : n === 1 ? 'One dish' : `${n} dishes`);

/**
 * Name and days save as they are left; nothing here waits for a Save button.
 *
 * @param {function} onSave - (nextEvent, said) => void; `said` is a removed day's line
 */
export const ChangeEventSheet = ({ event, onSave, onReuse, onDelete, onHide }) => {
  const [name, setName] = useState(event.name);
  const days = sortedDays(event);

  const rename = () => {
    const clean = name.trim().slice(0, 120);
    if (!clean) setName(event.name);
    else if (clean !== event.name)
      onSave({
        ...event,
        name: clean,
        // The only day carries the event's name until it is given its own.
        days: event.days.map((day) =>
          event.days.length === 1 && day.name === event.name ? { ...day, name: clean } : day
        ),
      });
  };

  const another = () => {
    const last = [...days].reverse().find((day) => day.date)?.date;
    const date = last ? addDays(last, 1) : null;
    onSave(
      addDay(event, {
        date,
        name: date
          ? new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
          : '',
      })
    );
  };

  return (
    <Sheet
      show
      onHide={onHide}
      title="Change this event"
      footer={<Button onClick={onHide}>Done</Button>}
    >
      <div className="event-form">
        <label>
          Name
          <input
            className="form-control"
            maxLength={120}
            value={name}
            onChange={(change) => setName(change.target.value)}
            onBlur={rename}
          />
        </label>
      </div>
      <h3>{days.length > 1 ? 'Days' : 'When'}</h3>
      <ul className="event-days">
        {days.map((day) => (
          <li key={day.id}>
            {days.length > 1 && (
              <input
                className="form-control"
                aria-label={`Name of ${day.name}`}
                defaultValue={day.name}
                maxLength={120}
                onBlur={(change) =>
                  change.target.value.trim() !== day.name &&
                  onSave(updateDay(event, day.id, { name: change.target.value }))
                }
              />
            )}
            <DateField
              value={day.date}
              label={`Date of ${day.name}`}
              onSave={(date) => onSave(updateDay(event, day.id, { date }))}
            />
            {days.length > 1 && (
              <button
                type="button"
                className="guest-rows__off"
                aria-label={`Remove ${day.name}`}
                onClick={() => onSave(removeDay(event, day.id), `${day.name} removed.`)}
              >
                <Trash2 size={20} aria-hidden="true" />
              </button>
            )}
            <small>{dishes((day.menu || []).length)}</small>
          </li>
        ))}
      </ul>
      <Button variant="outline-secondary" onClick={another}>
        <Plus size={18} aria-hidden="true" /> Add a day
      </Button>
      {(onReuse || onDelete) && (
        <div className="rows rows--last">
          {onReuse && (
            <button type="button" onClick={onReuse}>
              <Copy size={22} aria-hidden="true" /> Use this menu again
            </button>
          )}
          {onDelete && (
            <button type="button" className="is-danger" onClick={onDelete}>
              <Trash2 size={22} aria-hidden="true" /> Delete this event
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
};
