// src/food/Staples.jsx
// Salt, oil and the rest: assumed to be in the house, never counted. A tap
// says one is running low and puts it on the shopping list; another takes it
// back off.

import React, { useState } from 'react';
import { Check, Pencil, Plus, ShoppingBasket } from 'lucide-react';

/**
 * @param {array}    items   - staples only
 * @param {function} isLow   - (item) => boolean, it is on the shopping list
 * @param {function} onLow   - (item, low) => void
 * @param {function} onEdit  - (item) => void
 * @param {function} onAdd   - () => void
 */
const Staples = ({ items, isLow, onLow, onEdit, onAdd }) => {
  const [editing, setEditing] = useState(false);
  return (
    <section className="staples" id="place-staples" aria-labelledby="staples-title">
      <h2 id="staples-title">Always kept</h2>
      <p>
        {editing
          ? 'Tap one to change its name, what else it counts as, or to take it off.'
          : 'You always have these. Tap one when it runs low and it goes on the shopping list.'}
      </p>
      <div className="chipset">
        {items.map((item) => {
          const low = isLow(item);
          return (
            <button
              key={item.id}
              type="button"
              className={`chip${low && !editing ? ' is-low' : ''}`}
              aria-pressed={editing ? undefined : low}
              onClick={() => (editing ? onEdit(item) : onLow(item, !low))}
            >
              {editing && <Pencil size={16} aria-hidden="true" />}
              {!editing && low && <ShoppingBasket size={16} aria-hidden="true" />}
              {item.name}
              {!editing && low ? ', running low' : ''}
            </button>
          );
        })}
        <button type="button" className="chip chip--quiet" onClick={onAdd}>
          <Plus size={16} aria-hidden="true" />
          Add one
        </button>
        {items.length > 0 && (
          <button type="button" className="chip chip--quiet" onClick={() => setEditing((e) => !e)}>
            {editing ? (
              <Check size={16} aria-hidden="true" />
            ) : (
              <Pencil size={16} aria-hidden="true" />
            )}
            {editing ? 'Done' : 'Edit these'}
          </button>
        )}
      </div>
    </section>
  );
};

export default Staples;
