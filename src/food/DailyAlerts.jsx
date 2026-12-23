// src/food/DailyAlerts.jsx
// The alert that is written every morning, whether or not a text went out:
// each can be marked read or cleared, and all of them at once.

import React, { useState } from 'react';
import { Button } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { Check, X } from 'lucide-react';

import { toDate } from '../hooks/useInventory';

const when = (alert) => {
  const date = toDate(alert.createdAt);
  const day = date?.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
  return [day, alert.channel === 'sms' && 'also sent by text'].filter(Boolean).join(', ');
};

/** "09:00" is "9:00 AM". */
const clock = (time) => {
  const [h, m] = String(time || '09:00')
    .split(':')
    .map(Number);
  return new Date(2000, 0, 1, h || 0, m || 0).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
};

/**
 * @param {array}    alerts     - from useNotifications
 * @param {object}   [texts]    - preferences.smsAlerts
 * @param {number}   days       - how far ahead they look
 * @param {function} onRead, onDismiss - async (id) => void
 * @param {function} onClearAll - async () => void
 */
const DailyAlerts = ({ alerts = [], texts, days, onRead, onDismiss, onClearAll }) => {
  const [clearing, setClearing] = useState(false);
  const clearAll = async () => {
    setClearing(true);
    try {
      await onClearAll();
    } finally {
      setClearing(false);
    }
  };
  return (
    <section className="alerts" aria-label="Daily alerts">
      <p>
        {texts?.enabled
          ? `You get a text and an alert here at ${clock(texts.time)} for anything within ${days} days of its date.`
          : `You get one alert here each morning for anything within ${days} days of its date.`}{' '}
        <Link to="/settings#alerts">Change</Link>
      </p>
      {alerts.length > 0 && (
        <ul className="food-rows">
          {alerts.map((alert) => (
            <li
              key={alert.id}
              className={`alerts__one${alert.read ? ' is-read' : ''}`}
              data-testid="waste-alert-notification"
            >
              <span>
                <b>
                  {alert.title}
                  {!alert.read && <em>New</em>}
                </b>
                {alert.body}
                <small>{when(alert)}</small>
              </span>
              {!alert.read && (
                <button
                  type="button"
                  className="round-btn btn"
                  aria-label={`Mark "${alert.title}" as read`}
                  title="Mark as read"
                  onClick={() => onRead(alert.id)}
                >
                  <Check size={18} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="round-btn btn"
                aria-label={`Clear "${alert.title}"`}
                title="Clear"
                onClick={() => onDismiss(alert.id)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {alerts.length > 1 && (
        <Button variant="outline-secondary" onClick={clearAll} disabled={clearing}>
          {clearing ? 'Clearing…' : 'Clear all alerts'}
        </Button>
      )}
    </section>
  );
};

export default DailyAlerts;
