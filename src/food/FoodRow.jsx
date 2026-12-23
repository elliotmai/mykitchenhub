// src/food/FoodRow.jsx
// One food at home. Closed, it is a name and how much is left. Open, it is the
// tub itself: use some, top it up, swap it for a new one or throw it out, and
// watch it happen.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpFromLine,
  ChevronDown,
  ChevronUp,
  Egg,
  GlassWater,
  RefreshCw,
  Snowflake,
  Trash2,
  Utensils,
} from 'lucide-react';

import { parseNumberField } from '../components/Inventory/AddItemModal';
import { still } from '../cookbook/motion';
import { amountLeft, amountText, niceNumber } from '../utils/amounts';
import { farmLine } from '../utils/farmEggs';
import { itemBatches } from '../utils/stockBatches';
import FoodPicture from './FoodPicture';
import createTub from './Tub';
import { foodKind } from './foodKind';
import { dayWord, soonLine } from './foodWords';
import { afterRefill, afterUse } from './useFoodActions';

/** "Use 1", "Use ½ lb": short enough for a small button. */
export const labelForUse = (item) => {
  const { step } = foodKind(item);
  const amount = Math.min(step, Number(item.quantity) || step);
  return /^(lbs?|oz|pounds?|ounces?)$/i.test(item.unit || '')
    ? `Use ${amountText(amount, item.unit)}`
    : `Use ${niceNumber(amount)}`;
};

const hintFor = (food, quantity) => {
  if (!(quantity > 0)) return '';
  return food.kind === 'liquid'
    ? 'Drag the level to match what is left.'
    : 'Drag one out when you use it.';
};

/** Everything about it that is not the amount. */
const Details = ({ item }) => {
  const batches = itemBatches(item);
  const farm = farmLine(item);
  const lines = [];
  if (batches.length < 2 && item.expiresAt && !soonLine(item))
    lines.push(`Keeps until ${dayWord(item.expiresAt)}.`);
  if (item.notes) lines.push(item.notes);
  if (!lines.length && !farm && batches.length < 2) return null;
  return (
    <div className="food-more">
      {batches.length > 1 && (
        <ul aria-label={`${item.name} purchases`} data-testid="item-batches">
          {batches.map((batch, i) => (
            <li key={i}>
              <b>{amountText(batch.quantity, item.unit)}</b>
              {batch.expiresAt ? ` use by ${dayWord(batch.expiresAt)}` : ' no date'}
            </li>
          ))}
        </ul>
      )}
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {farm && (
        <p data-testid="farm-source">
          <Egg size={17} aria-hidden="true" /> {farm}
        </p>
      )}
    </div>
  );
};

const AmountForm = ({ item, onSave, onCancel }) => {
  const [value, setValue] = useState(String(Math.round((Number(item.quantity) || 0) * 100) / 100));
  const [error, setError] = useState('');
  const submit = (event) => {
    event.preventDefault();
    const amount = parseNumberField(value);
    if (!(amount >= 0)) {
      setError('Enter how much is left, like 1 or ½. Enter 0 if it is gone.');
      return;
    }
    onSave(amount);
  };
  return (
    <form className="food-amount" onSubmit={submit}>
      <label htmlFor={`left-${item.id}`}>How much is left?</label>
      <div>
        <input
          id={`left-${item.id}`}
          className="form-control"
          inputMode="decimal"
          autoComplete="off"
          maxLength={12}
          autoFocus
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError('');
          }}
        />
        {item.unit ? <span>{item.unit}</span> : null}
        <button type="submit" className="btn btn-primary">
          Save
        </button>
        <button type="button" className="btn btn-link" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
};

const FoodPanel = ({ item, actions, onFreeze, onMove, onEdit, onClose }) => {
  const canvas = useRef(null);
  const tub = useRef(null);
  const latest = useRef(item);
  latest.current = item;
  const [saving, setSaving] = useState(false);
  const [typing, setTyping] = useState(false);
  const [dragged, setDragged] = useState(null);
  // What it is and what a full one holds stay put while it is open.
  const food = useMemo(() => foodKind(latest.current), [item.id, item.name, item.unit]); // eslint-disable-line react-hooks/exhaustive-deps
  const frozen = item.locationType === 'freezer';
  const quantity = Number(item.quantity) || 0;
  const shown = dragged ?? quantity;

  /** Saves, and lets the tub act it out at the same time. */
  const doIt = async (save, act) => {
    if (saving) return;
    setSaving(true);
    const moving = still() ? null : act?.(tub.current);
    const result = await save();
    setSaving(false);
    await moving;
    if (result?.success === false || !tub.current) {
      tub.current?.sync(Number(latest.current.quantity) || 0);
      return;
    }
    tub.current.sync(Number(latest.current.quantity) || 0);
  };

  const use = () => {
    const from = latest.current;
    doIt(
      () => actions.use(from),
      (t) => t?.use(afterUse(from))
    );
  };

  const handlers = useRef({});
  handlers.current = {
    onLevel: async (next, done) => {
      setDragged(next);
      if (!done) return;
      if (Math.abs(next - quantity) > 0.004) await doIt(() => actions.setAmount(item, next));
      setDragged(null);
    },
    onPullOut: () => {
      const from = latest.current;
      doIt(
        () => actions.use(from),
        (t) => t?.took(afterUse(from))
      );
    },
  };

  useEffect(() => {
    const made = createTub(canvas.current, {
      food,
      quantity: Number(latest.current.quantity) || 0,
      cold: frozen,
      calm: still(),
      onLevel: (...args) => handlers.current.onLevel(...args),
      onPullOut: () => handlers.current.onPullOut(),
    });
    tub.current = made;
    return () => {
      tub.current = null;
      made?.destroy();
    };
  }, [food, frozen]);

  useEffect(() => tub.current?.sync(quantity), [quantity]);

  const toss = async () => {
    if (saving) return;
    setSaving(true);
    // It is out of the kitchen once it is in the bin, even if the page has
    // been left before the lid closed.
    if (!still()) await tub.current?.toss();
    await actions.toss(latest.current);
    setSaving(false);
  };

  const step = Math.min(food.step, quantity || food.step);
  const Use = food.kind === 'liquid' ? GlassWater : Utensils;

  return (
    <div className="food-panel">
      <canvas
        ref={canvas}
        role="img"
        aria-label={`${item.name}, ${amountLeft(shown, item.unit)}`}
      />
      {typing ? (
        <AmountForm
          item={item}
          onCancel={() => setTyping(false)}
          onSave={(amount) => {
            setTyping(false);
            doIt(() => actions.setAmount(item, amount));
          }}
        />
      ) : (
        <div className="food-now">
          <b aria-live="polite">{amountLeft(shown, item.unit)}</b>
          <span>{hintFor(food, shown)}</span>
          <button type="button" className="food-link" onClick={() => setTyping(true)}>
            Type the amount
          </button>
        </div>
      )}

      {quantity > 0 ? null : (
        <div className="food-gone">
          <p>That was the last of it.</p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving}
            onClick={() => actions.buyAgain(item)}
          >
            Put it on the list
          </button>
          <button
            type="button"
            className="btn btn-outline-secondary"
            disabled={saving}
            onClick={() => actions.runOut(item)}
          >
            Take it off
          </button>
        </div>
      )}

      <div className="food-acts" role="group" aria-label={`What happened to the ${item.name}?`}>
        <button
          type="button"
          disabled={saving || !(quantity > 0)}
          onClick={use}
          aria-label={`Use ${amountText(step, item.unit)}`}
        >
          <Use size={22} aria-hidden="true" />
          {labelForUse(item)}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            const from = latest.current;
            doIt(
              () => actions.refill(from),
              (t) => t?.refill(afterRefill(from))
            );
          }}
        >
          <ArrowUpFromLine size={22} aria-hidden="true" />
          Refill
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() =>
            doIt(
              () => actions.replace(latest.current),
              (t) => t?.replace(food.full)
            )
          }
        >
          <RefreshCw size={22} aria-hidden="true" />
          Replace
        </button>
        <button type="button" className="is-danger" disabled={saving} onClick={toss}>
          <Trash2 size={22} aria-hidden="true" />
          Toss
        </button>
      </div>

      <Details item={item} />

      <div className="food-also">
        {!frozen && quantity > 0 && (
          <button
            type="button"
            className="food-link"
            disabled={saving}
            onClick={() => onFreeze(item)}
          >
            <Snowflake size={17} aria-hidden="true" />
            Freeze
          </button>
        )}
        <button type="button" className="food-link" disabled={saving} onClick={() => onMove(item)}>
          Move
        </button>
        <button type="button" className="food-link" disabled={saving} onClick={() => onEdit(item)}>
          Edit
        </button>
        <button type="button" className="btn btn-outline-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
};

/**
 * @param {object}   item
 * @param {string}   [place]   - said under the name when the list mixes places
 * @param {boolean}  open
 * @param {boolean}  [landed]  - it just arrived here
 * @param {function} onToggle  - () => void
 * @param {object}   actions   - from useFoodActions
 */
const FoodRow = ({ item, place, open, landed, onToggle, actions, onFreeze, onMove, onEdit }) => {
  const row = useRef(null);
  const soon = soonLine(item);
  const Chevron = open ? ChevronUp : ChevronDown;

  useEffect(() => {
    if (!open) return;
    row.current?.scrollIntoView?.({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' });
  }, [open]);

  return (
    <li
      ref={row}
      className={`food-row${open ? ' is-open' : ''}${landed ? ' is-landed' : ''}`}
      data-food={item.id}
    >
      <button type="button" className="food-row__head" aria-expanded={open} onClick={onToggle}>
        <FoodPicture item={item} />
        <span className="food-row__name">
          {item.name}
          {soon && <small className="is-soon">{soon}</small>}
          {place && <small>{place}</small>}
        </span>
        <span className="food-row__amount">{amountLeft(item.quantity, item.unit)}</span>
        <Chevron size={18} aria-hidden="true" />
      </button>
      {open && (
        <FoodPanel
          item={item}
          actions={actions}
          onFreeze={onFreeze}
          onMove={onMove}
          onEdit={onEdit}
          onClose={onToggle}
        />
      )}
    </li>
  );
};

export default FoodRow;
