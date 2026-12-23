// src/events/GuestsSheet.jsx
// Who is coming: names with what they answered, and how many in all when that
// is more than the names say.

import React, { useState } from 'react';
import { Button } from 'react-bootstrap';
import { Minus, Plus, X } from 'lucide-react';

import Sheet from '../components/Common/Sheet';
import { ANSWERS, guestList } from './eventWords';

const GuestsSheet = ({ event, onSave, onHide }) => {
  const { people, count } = guestList(event);
  const [name, setName] = useState('');
  const named = people.filter((person) => person.answer !== 'Not coming').length;
  const total = count ?? named;

  const add = (submit) => {
    submit.preventDefault();
    const clean = name.replace(/[,;\n]+/g, ' ').trim();
    if (!clean) return;
    if (!people.some((person) => person.name.toLowerCase() === clean.toLowerCase()))
      onSave({ people: [...people, { name: clean, answer: ANSWERS[0] }], count });
    setName('');
  };

  return (
    <Sheet show onHide={onHide} title="Guests" footer={<Button onClick={onHide}>Done</Button>}>
      <div className="guest-count">
        <span>
          How many in all
          <small>{count ? 'Set by hand' : 'Counted from the names below'}</small>
        </span>
        <div className="guest-count__step">
          <button
            type="button"
            aria-label="One fewer"
            disabled={total <= 1}
            onClick={() => onSave({ people, count: total - 1 })}
          >
            <Minus size={18} aria-hidden="true" />
          </button>
          <output aria-live="polite">{total}</output>
          <button
            type="button"
            aria-label="One more"
            onClick={() => onSave({ people, count: total + 1 })}
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      <ul className="guest-rows">
        {people.map((person) => (
          <li key={person.name}>
            <b>{person.name}</b>
            <select
              className="form-select"
              aria-label={`What ${person.name} said`}
              value={person.answer}
              onChange={(change) =>
                onSave({
                  people: people.map((p) =>
                    p === person ? { ...p, answer: change.target.value } : p
                  ),
                  count,
                })
              }
            >
              {ANSWERS.map((answer) => (
                <option key={answer}>{answer}</option>
              ))}
            </select>
            <button
              type="button"
              className="guest-rows__off"
              aria-label={`Take ${person.name} off the list`}
              onClick={() => onSave({ people: people.filter((p) => p !== person), count })}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <form className="line-form" onSubmit={add}>
        <input
          className="form-control"
          aria-label="Add a guest"
          placeholder="Add someone by name"
          maxLength={60}
          value={name}
          onChange={(change) => setName(change.target.value)}
        />
        <Button type="submit" variant="outline-secondary" disabled={!name.trim()}>
          Add
        </Button>
      </form>
    </Sheet>
  );
};

export default GuestsSheet;
