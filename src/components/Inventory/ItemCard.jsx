// src/components/Inventory/ItemCard.jsx
// Displays a single inventory item with color-coded expiration status,
// quantity, location, and edit/delete controls.

import React, { useState } from 'react';
import { Card, Button, Form } from 'react-bootstrap';
import { Pencil, Trash2, Calendar, AlertTriangle, Hash } from 'lucide-react';
import {
  getExpirationLabel,
  getExpirationLevel,
  getExpirationBadgeStyle,
} from '../../hooks/useInventory';
import { farmLine } from '../../utils/farmEggs';
import { itemBatches } from '../../utils/stockBatches';
import { parseNumberField } from './AddItemModal';
import './ItemCard.css';

const shortDate = (date) => date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

const LOCATION_TYPE_ICONS = {
  fridge: '🧊',
  freezer: '❄️',
  pantry: '🏺',
};

/**
 * ItemCard
 *
 * @param {object}   item         - Inventory document from Firestore
 * @param {object}   location     - Matching storageLocation document (for label/icon)
 * @param {function} onEdit       - (item) => void — open edit modal
 * @param {function} onDelete     - (item) => void — open delete confirm
 * @param {function} onUpdateAmount - async (item, quantity) => result — how much is left now
 */
const ItemCard = ({ item, location, onEdit, onDelete, onUpdateAmount }) => {
  const [updating, setUpdating] = useState(false);
  const [amount, setAmount] = useState('');
  const [useError, setUseError] = useState('');
  const [busy, setBusy] = useState(false);
  const staple = item.alwaysHave === true;
  const level = getExpirationLevel(item.expiresAt);
  const badgeStyle = getExpirationBadgeStyle(item.expiresAt);
  const locationIcon = location?.icon ?? LOCATION_TYPE_ICONS[item.locationType] ?? '📦';
  const locationLabel = location?.label ?? item.locationType ?? 'Unknown';

  // Only the two levels a cook has to act on today get a written warning —
  // a warning on every card is a warning on none.
  const showWarning = level.status === 'expired' || level.status === 'critical';
  // Eggs the farm keeps in step: say so, and how many came in today.
  const fromFarm = farmLine(item);
  // Bought more than once: each purchase and when it goes off, soonest first.
  const batches = staple ? [] : itemBatches(item);
  // A staple's amount is not tracked, so there is no amount to correct.
  const canUpdate = Boolean(onUpdateAmount) && !staple;
  const current = String(Math.round((Number(item.quantity) || 0) * 100) / 100);

  const openUpdate = () => {
    setAmount(current);
    setUseError('');
    setUpdating(true);
  };

  const saveAmount = async (event) => {
    event.preventDefault();
    const left = parseNumberField(amount);
    if (!Number.isFinite(left) || left < 0) {
      setUseError('Enter how much is left, like 1 or 0.5. Enter 0 if it is gone.');
      return;
    }
    setBusy(true);
    const result = await onUpdateAmount(item, left);
    setBusy(false);
    if (result?.success === false) {
      setUseError(result.error || 'Could not save that.');
      return;
    }
    setUpdating(false);
    setUseError('');
  };

  return (
    <Card className={`h-100 item-card ${staple ? 'item-card--staple' : level.cardClass}`}>
      <Card.Body className="item-card__body">
        {/* Top row: name + status badge */}
        <div className="d-flex justify-content-between align-items-start gap-2">
          <span className="item-card__name" title={item.name}>
            {item.name}
          </span>
          <span className="badge item-card__chip" style={staple ? undefined : badgeStyle}>
            {staple ? 'Always have' : level.label}
          </span>
        </div>

        {/* Quantity row */}
        <div className="item-card__row">
          <div className="item-card__qty">
            <span className="item-card__qty-num">{item.quantity}</span>
            {item.unit && <span className="ms-1">{item.unit}</span>}
          </div>
          <div className="item-card__line item-card__where">
            <span aria-hidden="true">{locationIcon}</span>
            <span className="text-truncate">{locationLabel}</span>
          </div>
        </div>

        {fromFarm ? (
          <div
            data-testid="farm-source"
            style={{ fontSize: 'var(--mkh-font-size-tiny)', color: 'var(--mkh-text-secondary)' }}
          >
            🐔 {fromFarm}
          </div>
        ) : null}

        {/* Expiration row — or, for a staple, what else it stands in for */}
        {staple ? (
          item.alsoCovers?.length ? (
            <div
              style={{ fontSize: 'var(--mkh-font-size-tiny)', color: 'var(--mkh-text-secondary)' }}
            >
              Also counts as {item.alsoCovers.join(', ')}
            </div>
          ) : null
        ) : (
          <div className="item-card__line">
            <Calendar size={14} aria-hidden="true" />
            <span>{getExpirationLabel(item.expiresAt)}</span>
          </div>
        )}

        {batches.length > 1 ? (
          <ul
            className="list-unstyled mb-0"
            data-testid="item-batches"
            aria-label={`${item.name} purchases`}
            style={{ fontSize: 'var(--mkh-font-size-tiny)', color: 'var(--mkh-text-secondary)' }}
          >
            {batches.map((batch, index) => (
              <li key={index}>
                {batch.quantity}
                {item.unit ? ` ${item.unit}` : ''}
                {batch.expiresAt ? `, use by ${shortDate(batch.expiresAt)}` : ', no date'}
              </li>
            ))}
          </ul>
        ) : null}

        {/* Expiration warning — what to do about it, not just that it's red */}
        {showWarning && level.warning ? (
          <div
            data-testid="expiration-warning"
            className="item-card__warning"
            style={{ color: level.foreground }}
          >
            <AlertTriangle
              size={14}
              aria-hidden="true"
              style={{ flexShrink: 0, marginTop: '0.15rem' }}
            />
            <span>{level.warning}</span>
          </div>
        ) : null}

        {/* Notes (if present) */}
        {item.notes ? (
          <div
            className="text-truncate"
            style={{
              fontSize: 'var(--mkh-font-size-tiny)',
              color: 'var(--mkh-text-muted)',
              fontStyle: 'italic',
            }}
            title={item.notes}
          >
            {item.notes}
          </div>
        ) : null}

        {/* Spacer */}
        <div className="flex-grow-1" />

        {updating ? (
          <Form
            onSubmit={saveAmount}
            data-testid="update-amount"
            className="d-flex flex-column gap-2"
            style={{ fontSize: 'var(--mkh-font-size-small)' }}
          >
            <label htmlFor={`left-${item.id}`} style={{ color: 'var(--mkh-text-secondary)' }}>
              How much is left?
              {batches.length > 1 ? ' Less comes off the oldest first.' : ''}
            </label>
            <div className="d-flex gap-2 align-items-center">
              <Form.Control
                id={`left-${item.id}`}
                size="sm"
                type="text"
                inputMode="decimal"
                aria-label={`How much ${item.name} is left`}
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setUseError('');
                }}
                maxLength={12}
                autoComplete="off"
                autoFocus
                style={{ maxWidth: '6rem' }}
              />
              {item.unit ? <span>{item.unit}</span> : null}
              <Button size="sm" type="submit" disabled={busy}>
                Save
              </Button>
              <Button
                size="sm"
                variant="link"
                onClick={() => {
                  setUpdating(false);
                  setUseError('');
                }}
              >
                Cancel
              </Button>
            </div>
            {useError ? (
              <span role="alert" style={{ color: 'var(--mkh-danger-text)' }}>
                {useError}
              </span>
            ) : null}
          </Form>
        ) : null}

        {/* Action buttons */}
        <div className="item-card__actions">
          {canUpdate && !updating ? (
            <Button
              size="sm"
              variant="light"
              className="item-card__action"
              aria-label={`Update how much ${item.name} is left`}
              onClick={openUpdate}
            >
              <Hash size={14} aria-hidden="true" />
              Amount
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="light"
            className="item-card__action"
            onClick={() => onEdit?.(item)}
          >
            <Pencil size={14} aria-hidden="true" />
            Edit
          </Button>
          <Button
            size="sm"
            variant="link"
            className="item-card__delete"
            aria-label={`Delete ${item.name}`}
            onClick={() => onDelete?.(item)}
          >
            <Trash2 size={16} aria-hidden="true" />
          </Button>
        </div>
      </Card.Body>
    </Card>
  );
};

export default ItemCard;
