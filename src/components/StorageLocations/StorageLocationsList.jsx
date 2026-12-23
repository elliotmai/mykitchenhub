// src/components/StorageLocations/StorageLocationsList.jsx
// The places food is kept, with a way to add, change and remove them.

import React, { useState } from 'react';
import { Alert, Button } from 'react-bootstrap';
import { Pencil, Plus, Trash2 } from 'lucide-react';

import ConfirmModal from '../Common/ConfirmModal';
import { placeIcon } from '../../food/placeIcons';
import PlaceSheet from './PlaceSheet';

const GROUPS = [
  { type: 'fridge', heading: 'Fridges' },
  { type: 'freezer', heading: 'Freezers' },
  { type: 'pantry', heading: 'Cabinets and pantry' },
];
const groupOf = (place) => (GROUPS.some((g) => g.type === place.type) ? place.type : 'pantry');

/**
 * @param {Array}    locations - from useStorageLocations
 * @param {boolean}  loading
 * @param {function} onAdd     - ({ label, type, icon, color }) => Promise<{ success, error }>
 * @param {function} onEdit    - (id, changes) => Promise<{ success, error }>
 * @param {function} onDelete  - (id) => Promise<{ success, error }>
 */
const StorageLocationsList = ({ locations, loading, onAdd, onEdit, onDelete }) => {
  // null, 'new', or the place being changed
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const remove = async () => {
    setBusy(true);
    const result = await onDelete(removing.id);
    setBusy(false);
    setRemoving(null);
    setProblem(result?.success ? '' : result?.error || 'It could not be removed. Try again.');
  };

  if (loading) return <p role="status">Loading your places…</p>;

  return (
    <>
      {problem && (
        <Alert variant="warning" dismissible onClose={() => setProblem('')}>
          {problem}
        </Alert>
      )}
      {!locations.length && <p>No places yet. Add the first one below.</p>}
      {GROUPS.map(({ type, heading }) => {
        const here = locations.filter((place) => groupOf(place) === type);
        if (!here.length) return null;
        return (
          <section key={type} className="settings-places">
            <h3>{heading}</h3>
            <ul>
              {here.map((place) => {
                const Icon = placeIcon(place);
                return (
                  <li key={place.id}>
                    <Icon size={24} aria-hidden="true" style={{ color: place.color }} />
                    <span>
                      {place.label}
                      {place.isDefault && <small>Came with the kitchen, so it stays</small>}
                    </span>
                    <button
                      type="button"
                      aria-label={`Change ${place.label}`}
                      onClick={() => setEditing(place)}
                    >
                      <Pencil size={20} aria-hidden="true" />
                    </button>
                    {!place.isDefault && (
                      <button
                        type="button"
                        aria-label={`Remove ${place.label}`}
                        onClick={() => setRemoving(place)}
                      >
                        <Trash2 size={20} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <Button className="settings-places__add" onClick={() => setEditing('new')}>
        <Plus size={20} aria-hidden="true" /> Add a place
      </Button>

      {editing && (
        <PlaceSheet
          place={editing === 'new' ? null : editing}
          onHide={() => setEditing(null)}
          onSave={(data) => {
            if (editing === 'new') return onAdd(data);
            // The kind stays as it was: moving food between a fridge and a
            // freezer changes how long it keeps, so that is done food by food.
            const { type: _kind, ...changes } = data;
            return onEdit(editing.id, changes);
          }}
        />
      )}
      <ConfirmModal
        show={Boolean(removing)}
        onHide={() => setRemoving(null)}
        onConfirm={remove}
        loading={busy}
        variant="danger"
        title={removing ? `Remove ${removing.label}?` : ''}
        message="A place with food in it can’t be removed until the food is moved."
        confirmText="Remove"
      />
    </>
  );
};

export default StorageLocationsList;
