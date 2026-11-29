// src/components/Inventory/AmountCheck.jsx
// "Is this how much you still have?"
//
// A short list of items with the amount the app holds for each. The cook
// keeps the number ("Right") or types what is really there ("Save"). Either
// answer records that it was checked, so the item drops off the list and is
// not asked about again for a while (src/utils/amountCheck.js decides who is
// asked and when).
//
// Used for the weekend check on the dashboard and inventory, and on the meal
// plan for what the week's meals will use.

import React, { useState } from 'react';
import { Button, Form } from 'react-bootstrap';
import { ClipboardCheck } from 'lucide-react';

import { parseNumberField } from './AddItemModal';
import './AmountCheck.css';

const shown = (value) => String(Math.round(Number(value) * 100) / 100);

const CheckRow = ({ item, busy, onAnswer }) => {
  const [value, setValue] = useState(shown(item.quantity));
  const [error, setError] = useState('');
  const typed = parseNumberField(value);
  const changed = typed !== Number(shown(item.quantity));
  const unit = item.unit ? ` ${item.unit}` : '';

  const answer = async (event) => {
    event.preventDefault();
    if (!Number.isFinite(typed) || typed < 0) {
      setError('Enter how much is left, like 1 or 0.5. Enter 0 if it is gone.');
      return;
    }
    setError('');
    const result = await onAnswer(item, typed);
    if (result?.success === false) setError(result.error || 'Could not save that.');
  };

  return (
    <li className="amount-check__row">
      <Form className="amount-check__form" onSubmit={answer}>
        <label className="amount-check__name" htmlFor={`amount-check-${item.id}`}>
          {item.name}
        </label>
        <span className="amount-check__answer">
          <Form.Control
            id={`amount-check-${item.id}`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={12}
            className="amount-check__input"
            value={value}
            aria-label={`How much ${item.name} is left${unit ? `, in${unit}` : ''}`}
            onChange={(e) => {
              setValue(e.target.value);
              setError('');
            }}
          />
          {item.unit ? <span className="amount-check__unit">{item.unit}</span> : null}
          <Button
            type="submit"
            size="sm"
            variant={changed ? 'primary' : 'outline-success'}
            disabled={busy}
            aria-label={
              changed
                ? `Save ${value || 0}${unit} of ${item.name}`
                : `${shown(item.quantity)}${unit} of ${item.name} is right`
            }
          >
            {changed ? 'Save' : 'Right'}
          </Button>
        </span>
      </Form>
      {error ? (
        <span role="alert" className="amount-check__error">
          {error}
        </span>
      ) : null}
    </li>
  );
};

/**
 * @param {object[]} items      Inventory items to ask about
 * @param {string}   title      The question, e.g. "Is this how much you still have?"
 * @param {string}   intro      One line on why it is asking
 * @param {function} onConfirm  async (item, quantity) => result
 * @param {function} [onDismiss] Hides the check for now
 */
const AmountCheck = ({
  items = [],
  title,
  intro,
  onConfirm,
  onDismiss,
  testId = 'amount-check',
}) => {
  const [busy, setBusy] = useState(false);
  // Answered here: hidden at once, before the saved count comes back.
  const [answered, setAnswered] = useState(() => new Set());
  const open = items.filter((item) => !answered.has(item.id));
  if (!onConfirm || open.length === 0) return null;

  const answer = async (item, quantity) => {
    setBusy(true);
    const result = await onConfirm(item, quantity);
    setBusy(false);
    if (result?.success !== false) setAnswered((prev) => new Set(prev).add(item.id));
    return result;
  };

  const allRight = async () => {
    setBusy(true);
    const results = await Promise.all(
      open.map((item) => onConfirm(item, Number(item.quantity)).then((r) => [item.id, r]))
    );
    setBusy(false);
    setAnswered((prev) => {
      const next = new Set(prev);
      results.forEach(([id, r]) => r?.success !== false && next.add(id));
      return next;
    });
  };

  return (
    <section className="amount-check" aria-label={title} data-testid={testId}>
      <header className="amount-check__head">
        <ClipboardCheck size={20} aria-hidden="true" className="amount-check__icon" />
        <div>
          <h2 className="amount-check__title">{title}</h2>
          {intro ? <p className="amount-check__intro">{intro}</p> : null}
        </div>
      </header>
      <ul className="amount-check__list">
        {open.map((item) => (
          <CheckRow key={item.id} item={item} busy={busy} onAnswer={answer} />
        ))}
      </ul>
      <div className="amount-check__actions">
        {open.length > 1 ? (
          <Button size="sm" variant="outline-success" disabled={busy} onClick={allRight}>
            They're all right
          </Button>
        ) : null}
        {onDismiss ? (
          <Button size="sm" variant="link" onClick={onDismiss}>
            Not now
          </Button>
        ) : null}
      </div>
    </section>
  );
};

export default AmountCheck;
