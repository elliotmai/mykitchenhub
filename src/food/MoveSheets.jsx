// src/food/MoveSheets.jsx
// Where a food goes: another place in the kitchen, or a freezer, whole or by
// halves.

import React, { useState } from 'react';
import { Button } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { Package, Refrigerator, Snowflake } from 'lucide-react';

import Sheet from '../components/Common/Sheet';
import { canSplitQuantity } from '../hooks/useWasteAlerts';
import { amountText } from '../utils/amounts';
import { lookupShelfLife } from '../hooks/useIngredientMetadata';
import { locationName } from '../utils/putAway';
import { inSentence } from './foodWords';

export const PLACE_ICONS = { fridge: Refrigerator, freezer: Snowflake, pantry: Package };

export const MoveSheet = ({ item, locations, onMove, onHide }) => (
  <Sheet show onHide={onHide} title={`Move the ${inSentence(item.name)}`}>
    <div className="rows">
      {locations.map((location) => {
        const Icon = PLACE_ICONS[location.type] || Package;
        const here = location.id === item.locationId;
        return (
          <button
            key={location.id}
            type="button"
            disabled={here}
            onClick={() => {
              onMove(item, location);
              onHide();
            }}
          >
            <Icon size={22} aria-hidden="true" />
            <span>
              {locationName(location)}
              {here && <small>It is here now</small>}
            </span>
          </button>
        );
      })}
    </div>
  </Sheet>
);

export const FreezeSheet = ({ item, locations, freezer, onFreeze, onHide }) => {
  const freezers = locations.filter((l) => l.type === 'freezer');
  const [chosen, setChosen] = useState(freezer?.id ?? freezers[0]?.id);
  const to = freezers.find((f) => f.id === chosen);
  const go = (half) => {
    onFreeze(item, to, half);
    onHide();
  };
  return (
    <Sheet
      show
      onHide={onHide}
      title={`Freeze the ${inSentence(item.name)}`}
      lead={`You have ${amountText(item.quantity, item.unit)}.${
        lookupShelfLife(item.name, 'freezer') === null ? ' It does not freeze well.' : ''
      }`}
    >
      {freezers.length === 0 ? (
        <p>
          You have no freezer in your places yet. <Link to="/settings#locations">Add one</Link>,
          then come back.
        </p>
      ) : (
        <>
          {freezers.length > 1 && (
            <>
              <h3>Which freezer?</h3>
              <div className="chipset" role="group" aria-label="Which freezer?">
                {freezers.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className="chip"
                    aria-pressed={f.id === chosen}
                    onClick={() => setChosen(f.id)}
                  >
                    {locationName(f)}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="food-freeze">
            <Button variant="primary" onClick={() => go(false)}>
              Freeze all of it
            </Button>
            {canSplitQuantity(item.quantity) && (
              <Button variant="outline-secondary" onClick={() => go(true)}>
                Freeze half
              </Button>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
};
