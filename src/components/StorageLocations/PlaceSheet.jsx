// src/components/StorageLocations/PlaceSheet.jsx
// Add a place food is kept, or change one: its name, kind, picture and color.

import React, { useState } from 'react';
import { Alert, Button, Form } from 'react-bootstrap';

import Sheet from '../Common/Sheet';
import { PLACE_ICONS, PLACE_ICON_CHOICES } from '../../food/placeIcons';

const KINDS = [
  { value: 'fridge', label: 'Fridge', icon: '🧊', color: '#2c7fb8' },
  { value: 'freezer', label: 'Freezer', icon: '❄️', color: '#7a5bb5' },
  { value: 'pantry', label: 'Cabinet', icon: '📦', color: '#c0591f' },
];

const COLORS = [
  { value: '#2f5d46', label: 'Green' },
  { value: '#5b8c2a', label: 'Leaf' },
  { value: '#1b8a83', label: 'Teal' },
  { value: '#2c7fb8', label: 'Blue' },
  { value: '#7a5bb5', label: 'Purple' },
  { value: '#b83a72', label: 'Pink' },
  { value: '#b02a18', label: 'Red' },
  { value: '#c0591f', label: 'Orange' },
  { value: '#6b4f3a', label: 'Brown' },
  { value: '#46545c', label: 'Gray' },
];

/**
 * @param {function} onHide
 * @param {function} onSave  - async ({ label, type, icon, color }) => { success, error }
 * @param {object}   [place] - the one being changed
 */
const PlaceSheet = ({ onHide, onSave, place = null }) => {
  const id = React.useId();
  const [label, setLabel] = useState(place?.label || '');
  const [type, setType] = useState(place?.type || 'fridge');
  const [icon, setIcon] = useState(place?.icon || KINDS[0].icon);
  const [color, setColor] = useState(place?.color || KINDS[0].color);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // A place added years ago keeps the color it was given.
  const colors = COLORS.some((c) => c.value === color)
    ? COLORS
    : [{ value: color, label: 'The color it has now' }, ...COLORS];

  const submit = async (event) => {
    event.preventDefault();
    if (!label.trim()) {
      setError('Give it a name first, like Garage freezer.');
      return;
    }
    setSaving(true);
    setError('');
    const result = await onSave({ label: label.trim(), type, icon, color });
    setSaving(false);
    if (result?.success) onHide();
    else setError(result?.error || 'It could not be saved. Try again.');
  };

  return (
    <Sheet
      show
      onHide={onHide}
      title={place ? `Change ${place.label}` : 'Add a place'}
      footer={
        <Button type="submit" form={id} disabled={saving}>
          {saving ? 'Saving…' : place ? 'Save' : 'Add it'}
        </Button>
      }
    >
      <Form id={id} onSubmit={submit} className="place-form">
        <Form.Label htmlFor={`${id}-name`}>Name</Form.Label>
        <Form.Control
          id={`${id}-name`}
          value={label}
          maxLength={40}
          placeholder="Like Garage freezer"
          onChange={(e) => setLabel(e.target.value)}
        />

        {!place && (
          <>
            <span className="sheet__label">What kind of place</span>
            <div className="seg" role="group" aria-label="What kind of place">
              {KINDS.map((kind) => {
                const Icon = PLACE_ICONS[kind.value];
                return (
                  <button
                    key={kind.value}
                    type="button"
                    aria-pressed={type === kind.value}
                    onClick={() => {
                      setType(kind.value);
                      setIcon(kind.icon);
                      setColor(kind.color);
                    }}
                  >
                    <Icon size={18} aria-hidden="true" /> {kind.label}
                  </button>
                );
              })}
            </div>
          </>
        )}

        <span className="sheet__label">Picture</span>
        <div className="place-form__picks" role="group" aria-label="Picture">
          {PLACE_ICON_CHOICES.map(({ value, label: name, Icon }) => (
            <button
              key={value}
              type="button"
              aria-label={name}
              aria-pressed={icon === value}
              style={{ color }}
              onClick={() => setIcon(value)}
            >
              <Icon size={24} aria-hidden="true" />
            </button>
          ))}
        </div>

        <span className="sheet__label">Color</span>
        <div className="place-form__picks" role="group" aria-label="Color">
          {colors.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-label={c.label}
              aria-pressed={color === c.value}
              onClick={() => setColor(c.value)}
            >
              <i style={{ background: c.value }} />
            </button>
          ))}
        </div>

        {error && (
          <Alert variant="danger" className="mt-3 mb-0">
            {error}
          </Alert>
        )}
      </Form>
    </Sheet>
  );
};

export default PlaceSheet;
