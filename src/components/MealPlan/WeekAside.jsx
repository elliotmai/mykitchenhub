// src/components/MealPlan/WeekAside.jsx
// Beside the day: one amount to check, what needs eating first, what is still
// to buy and the events coming up. Each is short and links to the full page.

import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, PartyPopper } from 'lucide-react';

import { eatBy } from '../../food/foodWords';
import { getExpirationStatus } from '../../hooks/useInventory';
import { amountLeft, amountText } from '../../utils/amounts';
import BatchCookingTips from './BatchCookingTips';
import './Week.css';

const SNOOZE_KEY = 'mkh.amountCheck.snoozedOn';
const dayStamp = () => new Date().toDateString();

const snoozedToday = () => {
  try {
    return window.localStorage.getItem(SNOOZE_KEY) === dayStamp();
  } catch {
    return false;
  }
};

/** Steps down to something a person would say is left. */
const lessThan = (quantity) => {
  const q = Number(quantity) || 0;
  const steps =
    q <= 1 ? [0.75, 0.5, 0.25] : [0.75, 0.5, 0.25].map((f) => Math.round(q * f * 4) / 4);
  return [...new Set(steps.filter((v) => v > 0 && v < q))];
};

/** "Still have this?": one item at a time, answered with one tap. */
export const StillHave = ({ items = [], onConfirm }) => {
  const [answered, setAnswered] = useState(() => new Set());
  const [snoozed, setSnoozed] = useState(snoozedToday);
  const [less, setLess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = items.filter((item) => !answered.has(item.id));
  const item = open[0];
  if (!item || snoozed || !onConfirm) return null;

  const answer = async (quantity) => {
    setBusy(true);
    setError('');
    const result = await onConfirm(item, quantity);
    setBusy(false);
    if (result?.success === false) {
      setError(result.error || 'Could not save that.');
      return;
    }
    setLess(false);
    setAnswered((prev) => new Set(prev).add(item.id));
  };

  return (
    <section className="week-aside__box" data-testid="still-have">
      <h3>Still have this?</h3>
      <p>
        <b>{item.name}</b>, {amountLeft(item.quantity, item.unit).toLowerCase()}
        {open.length > 1 ? (
          <span className="text-muted"> ({open.length - 1} more to check)</span>
        ) : null}
      </p>
      {less ? (
        <div className="week-aside__trio" role="group" aria-label="How much is left?">
          {lessThan(item.quantity).map((value) => (
            <button key={value} type="button" disabled={busy} onClick={() => answer(value)}>
              {amountText(value, item.unit)}
            </button>
          ))}
          <button type="button" disabled={busy} onClick={() => setLess(false)}>
            Back
          </button>
        </div>
      ) : (
        <div className="week-aside__trio">
          <button type="button" disabled={busy} onClick={() => answer(Number(item.quantity))}>
            Yes
          </button>
          <button type="button" disabled={busy} onClick={() => setLess(true)}>
            Less
          </button>
          <button type="button" disabled={busy} onClick={() => answer(0)}>
            All gone
          </button>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-danger mb-0">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        className="week-aside__link"
        onClick={() => {
          try {
            window.localStorage.setItem(SNOOZE_KEY, dayStamp());
          } catch {
            // Private mode: it just asks again next time.
          }
          setSnoozed(true);
        }}
      >
        Not now
      </button>
    </section>
  );
};

/** Expired or down to its last two days, soonest first. */
export const buildUrgentAlerts = (items = [], max = 5) => {
  const at = (item) =>
    item.expiresAt?.toDate ? item.expiresAt.toDate() : new Date(item.expiresAt);
  return items
    .filter(
      (item) =>
        item?.expiresAt &&
        Number(item.quantity ?? 1) > 0 &&
        ['expired', 'critical'].includes(getExpirationStatus(item.expiresAt))
    )
    .sort((a, b) => at(a) - at(b))
    .slice(0, max)
    .map((item) => ({
      id: item.id,
      name: item.name || 'Unnamed item',
      expired: getExpirationStatus(item.expiresAt) === 'expired',
      detail: eatBy(item),
    }));
};

const WeekAside = ({
  toCheck = [],
  onConfirmAmount,
  inventory = [],
  shopping = [],
  shoppingTo = '/shopping-list',
  events = [],
  tips = [],
}) => {
  const urgent = useMemo(() => buildUrgentAlerts(inventory, Number.MAX_SAFE_INTEGER), [inventory]);

  return (
    <aside className="week-aside">
      <StillHave items={toCheck} onConfirm={onConfirmAmount} />

      {urgent.length > 0 && (
        <section className="week-aside__box">
          <h3>Eat these first</h3>
          <ul className="week-aside__list">
            {urgent.slice(0, 4).map((item) => (
              <li key={item.id} className={item.expired ? 'is-late' : ''}>
                <span>{item.name}</span>
                <small>{item.detail}</small>
              </li>
            ))}
          </ul>
          <Link className="week-aside__link" to="/waste-alerts">
            {urgent.length > 4 ? `See all ${urgent.length}` : 'Cook or freeze them'}
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </section>
      )}

      <section className="week-aside__box">
        <h3>Still to buy</h3>
        {shopping.length ? (
          <>
            <ul className="week-aside__list">
              {shopping.slice(0, 4).map((line) => (
                <li key={line.key}>
                  <span>{line.name}</span>
                  <small>{line.amount}</small>
                </li>
              ))}
            </ul>
            <Link className="week-aside__link" to={shoppingTo}>
              {shopping.length > 4 ? `See all ${shopping.length}` : 'Open the list'}
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </>
        ) : (
          <p className="mb-0">You have everything for this week.</p>
        )}
      </section>

      {events.length > 0 && (
        <section className="week-aside__box">
          <h3>Coming up</h3>
          <ul className="week-aside__list">
            {events.map((event) => (
              <li key={event.id}>
                <Link to={`/events?event=${event.id}`}>
                  <PartyPopper size={18} aria-hidden="true" />
                  <span>{event.name}</span>
                </Link>
                <small>{event.when}</small>
              </li>
            ))}
          </ul>
        </section>
      )}

      <BatchCookingTips tips={tips} />
    </aside>
  );
};

export default WeekAside;
