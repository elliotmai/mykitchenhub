// src/events/MenuLineSheet.jsx
// One dish on the menu: who is bringing it, which part of the meal it is, and
// taking it off.

import React, { useState } from 'react';
import { Button } from 'react-bootstrap';
import { BookOpen, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import Sheet from '../components/Common/Sheet';
import { SERVED, bringingText, claimName, isMine, servedAs } from './eventWords';

const MenuLineSheet = ({ row, people = [], viewer, onWho, onCourse, onRemove, onHide }) => {
  const { label, line, recipe } = row;
  const [typed, setTyped] = useState('');
  const mine = isMine(line.bringing, viewer);
  const names = [
    ...new Set([
      ...people.map((person) => person.name),
      ...(line.bringing && !mine ? [line.bringing] : []),
    ]),
  ].filter((name) => !isMine(name, viewer));
  const served = servedAs(row);

  const give = (who) => {
    onWho(who);
    onHide();
  };

  return (
    <Sheet show onHide={onHide} title={label}>
      <h3 id="menu-line-who">Who has it?</h3>
      <div className="chipset" role="group" aria-labelledby="menu-line-who">
        <button
          type="button"
          className="chip"
          aria-pressed={mine}
          onClick={() => give(claimName(viewer))}
        >
          {viewer.partner ? 'Me' : 'We do'}
        </button>
        {names.map((name) => (
          <button
            key={name}
            type="button"
            className="chip"
            aria-pressed={line.bringing === name}
            onClick={() => give(name)}
          >
            {bringingText(name, viewer)}
          </button>
        ))}
        <button
          type="button"
          className="chip"
          aria-pressed={!line.bringing}
          onClick={() => give('')}
        >
          Nobody yet
        </button>
      </div>
      <form
        className="line-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (typed.trim()) give(typed);
        }}
      >
        <input
          className="form-control"
          aria-label="Someone else"
          placeholder="Someone else"
          maxLength={80}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        <Button type="submit" variant="outline-secondary" disabled={!typed.trim()}>
          Save
        </Button>
      </form>
      <h3 id="menu-line-course">When is it served?</h3>
      <div className="chipset" role="group" aria-labelledby="menu-line-course">
        {SERVED.map(({ name, set }) => (
          <button
            key={name}
            type="button"
            className="chip"
            aria-pressed={served === name}
            onClick={() => onCourse(set)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="rows rows--last">
        {recipe && (
          <Link to={`/recipes?recipe=${recipe.id}`}>
            <BookOpen size={22} aria-hidden="true" /> Open the recipe
          </Link>
        )}
        <button
          type="button"
          className="is-danger"
          onClick={() => {
            onRemove();
            onHide();
          }}
        >
          <Trash2 size={22} aria-hidden="true" /> Take it off the menu
        </button>
      </div>
    </Sheet>
  );
};

export default MenuLineSheet;
