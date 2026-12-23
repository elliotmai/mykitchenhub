// src/components/HelloFresh/DeliveryHistory.jsx
// Every box you've logged, newest first.

import React from 'react';
import { Pencil, Trash2 } from 'lucide-react';

import { CardLoader } from '../Common';

const STATUS = { scheduled: 'On its way', received: 'Arrived', cooked: 'Cooked' };

/** Firestore hands back a Timestamp; a fresh local write hands back a Date. */
export const toDate = (value) => {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatDate = (value) => {
  const date = toDate(value);
  if (!date) return 'Date unknown';
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const DeliveryHistory = ({ deliveries = [], loading = false, onDelete, onEdit }) => {
  if (loading) return <CardLoader />;

  if (deliveries.length === 0) {
    return (
      <p className="hellofresh__none">
        No deliveries yet. When a box turns up, add it here: its food goes into your kitchen and its
        meals onto the plan.
      </p>
    );
  }

  return (
    <ul className="deliveries">
      {deliveries.map((delivery) => {
        const meals = delivery.mealCount ?? 0;
        const items = delivery.itemsAdded ?? 0;
        return (
          <li key={delivery.id}>
            <div>
              <h3>
                {formatDate(delivery.deliveredAt)}
                <small>{STATUS[delivery.status] || STATUS.received}</small>
              </h3>
              <p>
                {meals === 1 ? 'One meal' : `${meals} meals`}, {items}{' '}
                {items === 1 ? 'ingredient' : 'ingredients'} put away
              </p>
              {(delivery.recipeNames ?? []).length > 0 && (
                <ul>
                  {delivery.recipeNames.map((name) => (
                    <li key={name}>{name}</li>
                  ))}
                </ul>
              )}
              {delivery.notes && <p>{delivery.notes}</p>}
            </div>
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(delivery)}
                aria-label={`Edit delivery from ${formatDate(delivery.deliveredAt)}`}
              >
                <Pencil size={20} aria-hidden="true" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(delivery)}
                aria-label={`Remove delivery from ${formatDate(delivery.deliveredAt)}`}
              >
                <Trash2 size={20} aria-hidden="true" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default DeliveryHistory;
