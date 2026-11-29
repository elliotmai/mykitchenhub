// src/components/Inventory/ItemCard.jsx
// Displays a single inventory item with color-coded expiration status,
// quantity, location, and edit/delete controls.

import React, { useState } from 'react';
import { Card, Badge, Button, Form } from 'react-bootstrap';
import { Pencil, Trash2, Calendar, AlertTriangle, Hash } from 'lucide-react';
import {
  getExpirationLabel,
  getExpirationLevel,
  getExpirationBadgeStyle,
} from '../../hooks/useInventory';
import { farmLine } from '../../utils/farmEggs';
import { itemBatches } from '../../utils/stockBatches';
import { parseNumberField } from './AddItemModal';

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
    <Card
      className={`h-100 shadow-sm ${level.cardClass}`}
      style={{
        borderRadius: 'var(--mkh-radius-lg)',
        border: '1px solid var(--mkh-border)',
        transition: 'box-shadow var(--mkh-transition-fast)',
        cursor: 'default',
      }}
    >
      <Card.Body className="p-3 d-flex flex-column gap-2">
        {/* Top row: name + status badge */}
        <div className="d-flex justify-content-between align-items-start gap-2">
          <span
            className="fw-semibold text-truncate"
            style={{
              fontSize: 'var(--mkh-font-size-base)',
              color: 'var(--mkh-text-primary)',
              textTransform: 'capitalize',
            }}
            title={item.name}
          >
            {item.name}
          </span>
          <Badge
            style={{
              ...badgeStyle,
              borderRadius: 'var(--mkh-radius-full)',
              fontWeight: 'var(--mkh-font-weight-medium)',
              fontSize: 'var(--mkh-font-size-tiny)',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {staple ? 'Always have' : level.label}
          </Badge>
        </div>

        {/* Quantity row */}
        <div
          style={{
            fontSize: 'var(--mkh-font-size-small)',
            color: 'var(--mkh-text-secondary)',
          }}
        >
          <span
            className="fw-semibold"
            style={{ color: 'var(--mkh-text-primary)', fontSize: '1.1rem' }}
          >
            {item.quantity}
          </span>
          {item.unit && <span className="ms-1">{item.unit}</span>}
        </div>

        {fromFarm ? (
          <div
            data-testid="farm-source"
            style={{ fontSize: 'var(--mkh-font-size-tiny)', color: 'var(--mkh-text-secondary)' }}
          >
            🐔 {fromFarm}
          </div>
        ) : null}

        {/* Location row */}
        <div
          className="d-flex align-items-center gap-1"
          style={{ fontSize: 'var(--mkh-font-size-tiny)', color: 'var(--mkh-text-secondary)' }}
        >
          <span>{locationIcon}</span>
          <span className="text-truncate">{locationLabel}</span>
        </div>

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
          <div
            className="d-flex align-items-center gap-1"
            style={{ fontSize: 'var(--mkh-font-size-tiny)', color: 'var(--mkh-text-secondary)' }}
          >
            <Calendar size={12} />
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
            className="d-flex align-items-start gap-1"
            data-testid="expiration-warning"
            style={{
              fontSize: 'var(--mkh-font-size-tiny)',
              color: level.foreground,
              fontWeight: 'var(--mkh-font-weight-medium)',
            }}
          >
            <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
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
        <div className="d-flex gap-2 mt-1">
          {canUpdate && !updating ? (
            <Button
              size="sm"
              variant="light"
              className="flex-grow-1 d-flex align-items-center justify-content-center gap-1"
              style={{
                fontSize: 'var(--mkh-font-size-tiny)',
                borderRadius: 'var(--mkh-radius-md)',
              }}
              aria-label={`Update how much ${item.name} is left`}
              onClick={openUpdate}
            >
              <Hash size={12} />
              Amount
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="light"
            className="flex-grow-1 d-flex align-items-center justify-content-center gap-1"
            style={{ fontSize: 'var(--mkh-font-size-tiny)', borderRadius: 'var(--mkh-radius-md)' }}
            onClick={() => onEdit?.(item)}
          >
            <Pencil size={12} />
            Edit
          </Button>
          <Button
            size="sm"
            variant="light"
            className="d-flex align-items-center justify-content-center"
            style={{
              fontSize: 'var(--mkh-font-size-tiny)',
              borderRadius: 'var(--mkh-radius-md)',
              color: 'var(--mkh-danger-text)',
            }}
            onClick={() => onDelete?.(item)}
          >
            <Trash2 size={12} />
          </Button>
        </div>
      </Card.Body>
    </Card>
  );
};

export default ItemCard;
