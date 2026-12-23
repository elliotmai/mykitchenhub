// src/shopping/ChangeLineSheet.jsx
// Everything about one line: what it is called, how much, where it is bought
// and which meals it is for.

import React, { useState } from 'react';
import { Button } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { Check, HelpCircle, Store } from 'lucide-react';

import Sheet from '../components/Common/Sheet';
import { parseNumberField } from '../components/Inventory/AddItemModal';
import { inSentence } from '../food/foodWords';
import { NO_STORE } from '../stores/storeLogic';

const TypedForm = ({ line, onSave, onRemove, onHide }) => {
  const { row } = line;
  const [name, setName] = useState(row.name);
  const [amount, setAmount] = useState(row.quantity ? String(row.quantity) : '');
  const [unit, setUnit] = useState(row.unit ?? '');
  const [notes, setNotes] = useState(row.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (event) => {
    event.preventDefault();
    const quantity = amount.trim() ? parseNumberField(amount) : null;
    if (!name.trim()) return setError('Give it a name.');
    if (quantity !== null && !(quantity > 0))
      return setError('Enter the amount as a number, like 2 or ½, or leave it empty.');
    setSaving(true);
    const result = await onSave(row, { name, quantity, unit, notes });
    setSaving(false);
    // Left open when it did not save, so the change is not lost.
    if (result?.success) return onHide();
    return setError(result?.error || 'Could not save that.');
  };

  return (
    <form onSubmit={save} className="shop-form">
      <label>
        Name
        <input
          className="form-control"
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label>
        Amount
        <input
          className="form-control"
          inputMode="decimal"
          autoComplete="off"
          placeholder="Like 2"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
      </label>
      <label>
        Counted in
        <input
          className="form-control"
          autoCapitalize="none"
          placeholder="Like lb or cans"
          value={unit}
          onChange={(event) => setUnit(event.target.value)}
        />
      </label>
      <label>
        Note
        <input
          className="form-control"
          placeholder="Like the big ones"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="shop-form__error">
          {error}
        </p>
      )}
      <div className="shop-form__acts">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
        <Button
          variant="outline-secondary"
          disabled={saving}
          onClick={() => {
            onRemove(row);
            onHide();
          }}
        >
          Take it off
        </Button>
      </div>
    </form>
  );
};

/**
 * @param {object}   line
 * @param {array}    [stores]  - none for someone who only shares events
 * @param {string}   storeId   - where it goes now
 * @param {function} onStore   - (line, storeId) => void
 * @param {function} onSave, onRemove - typed lines only
 */
const ChangeLineSheet = ({ line, stores, storeId, onStore, onSave, onRemove, onHide }) => (
  <Sheet show onHide={onHide} title={line.typed ? `Change ${inSentence(line.name)}` : line.name}>
    {line.typed ? (
      <TypedForm line={line} onSave={onSave} onRemove={onRemove} onHide={onHide} />
    ) : (
      <>
        {line.amount && <p className="shop-amount">{line.amount}</p>}
        {line.meals.length > 0 && (
          <>
            <h3>This week’s meals need it</h3>
            <div className="rows">
              {line.meals.map((meal) =>
                meal.recipeId ? (
                  <Link key={meal.name} to={`/recipes?recipe=${meal.recipeId}`}>
                    <span>{meal.name}</span>
                  </Link>
                ) : (
                  <p key={meal.name}>{meal.name}</p>
                )
              )}
            </div>
          </>
        )}
      </>
    )}
    {stores && (
      <>
        <h3>Where do you buy it?</h3>
        <div className="rows">
          {[...stores, { id: NO_STORE, name: 'No store' }].map((store) => {
            const Icon = store.id === NO_STORE ? HelpCircle : Store;
            const here = store.id === storeId;
            return (
              <button
                key={store.id}
                type="button"
                aria-current={here || undefined}
                onClick={() => {
                  if (!here) onStore(line, store.id);
                  onHide();
                }}
              >
                <Icon size={21} aria-hidden="true" />
                <span>{store.name}</span>
                {here && <Check size={20} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </>
    )}
  </Sheet>
);

export default ChangeLineSheet;
