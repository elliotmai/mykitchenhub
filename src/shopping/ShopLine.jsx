// src/shopping/ShopLine.jsx
// One thing to buy: tick it when it is in the cart, tap the store to change
// where it is bought, or hold it and drag it there.

import React from 'react';
import { Check, Pencil, Store } from 'lucide-react';

/**
 * @param {object}   line     - from lines.js
 * @param {string}   [store]  - the name of the store it goes to
 * @param {array}    photos   - of the recipes it is for
 * @param {boolean}  stores   - stores can be changed here
 * @param {function} onGot    - (line, got, element) => void
 * @param {function} [onOpen] - (line) => void
 */
const ShopLine = ({ line, store, photos = [], stores, busy, moved, onGot, onOpen, drag }) => {
  const toggle = (event) => onGot(line, !line.got, event.currentTarget);
  const names = line.meals.map((m) => m.name).join(' and ');
  return (
    <li
      className={`shop-line${line.got ? ' is-got' : ''}${moved ? ' is-moved' : ''}`}
      data-line={line.id}
      {...drag}
    >
      <button
        type="button"
        className="shop-tick"
        aria-pressed={line.got}
        aria-label={line.got ? `Put ${line.name} back on the list` : `Got ${line.name}`}
        disabled={busy}
        onClick={toggle}
      >
        <i>
          <Check size={18} aria-hidden="true" />
        </i>
      </button>
      <div className="shop-line__text" onClick={toggle} aria-hidden={undefined}>
        <b>{line.name}</b>
        {line.amount && <span>{line.amount}</span>}
        {!line.got && line.notes.map((note) => <small key={note}>{note}</small>)}
      </div>
      {photos.length > 0 && (
        <button
          type="button"
          className="shop-line__meals"
          aria-label={`For ${names}`}
          title={`For ${names}`}
          onClick={() => onOpen?.(line)}
        >
          {photos.slice(0, 3).map((src) => (
            <img key={src} src={src} alt="" loading="lazy" decoding="async" />
          ))}
        </button>
      )}
      {onOpen && (stores || line.typed) && (
        <button
          type="button"
          className="shop-line__more"
          aria-label={
            stores
              ? `${line.name}: change it or its store, now ${store || 'no store'}`
              : `Change ${line.name}`
          }
          onClick={() => onOpen(line)}
        >
          {stores ? (
            <Store size={20} aria-hidden="true" />
          ) : (
            <Pencil size={18} aria-hidden="true" />
          )}
        </button>
      )}
    </li>
  );
};

export default ShopLine;
