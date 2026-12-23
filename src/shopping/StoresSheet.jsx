// src/shopping/StoresSheet.jsx
// The stores this household shops at.

import React, { useState } from 'react';
import { Button } from 'react-bootstrap';
import { Trash2 } from 'lucide-react';

import Sheet from '../components/Common/Sheet';

const StoresSheet = ({ stores, onAdd, onRemove, onHide }) => {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const add = async (event) => {
    event.preventDefault();
    const result = await onAdd(name);
    if (result?.success) setName('');
    setError(result?.success ? '' : result?.error || 'Could not add that store.');
  };
  return (
    <Sheet
      show
      onHide={onHide}
      title="Your stores"
      lead={stores.length ? null : 'Add the stores you use, then send each item to one.'}
    >
      <ul className="shop-storelist">
        {stores.map((store) => (
          <li key={store.id}>
            <span>{store.name}</span>
            <button
              type="button"
              className="shop-line__more"
              aria-label={`Remove ${store.name}`}
              onClick={() => onRemove(store)}
            >
              <Trash2 size={20} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="shop-newstore">
        <label htmlFor="new-store">Add a store</label>
        <div>
          <input
            id="new-store"
            className="form-control"
            placeholder="Like Aldi"
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" disabled={!name.trim()}>
            Add
          </Button>
        </div>
        {error && (
          <p role="alert" className="shop-form__error">
            {error}
          </p>
        )}
      </form>
    </Sheet>
  );
};

export default StoresSheet;
