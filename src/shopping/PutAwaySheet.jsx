// src/shopping/PutAwaySheet.jsx
// Home from the store: what was bought, how much of it, and where it goes.
// Everything is filled in already, so most trips are one tap.

import React, { useState } from 'react';
import { Button } from 'react-bootstrap';
import { X } from 'lucide-react';

import Sheet from '../components/Common/Sheet';
import { parseNumberField } from '../components/Inventory/AddItemModal';
import { inSentence } from '../food/foodWords';
import { locationName } from '../utils/putAway';

/**
 * @param {array}    lines    - ticked lines, from lines.js
 * @param {object}   putAway  - from usePutAway()
 * @param {function} [onClear] - takes typed lines off without putting them away
 */
const PutAwaySheet = ({ lines, putAway, onClear, onHide }) => {
  const [rows, setRows] = useState(() =>
    lines.map((line) => {
      const start = putAway.defaultsFor(line.row);
      return {
        line,
        topUp: Boolean(start.topUp),
        quantity: String(start.quantity),
        unit: start.unit,
        locationId: start.locationId || '',
      };
    })
  );
  const [error, setError] = useState('');
  const change = (id, patch) => {
    setError('');
    setRows((all) => all.map((r) => (r.line.id === id ? { ...r, ...patch } : r)));
  };

  const go = async () => {
    const wrong = rows.find((r) => !(parseNumberField(r.quantity) > 0));
    if (wrong) {
      setError(`Enter how much ${inSentence(wrong.line.name)} you bought, like 2 or ½.`);
      return;
    }
    const homeless = rows.find((r) => !r.locationId);
    if (homeless) {
      setError(`Pick where the ${inSentence(homeless.line.name)} goes.`);
      return;
    }
    const result = await putAway.putAway(
      rows.map(({ line, quantity, unit, locationId }) => ({
        row: line.row,
        manual: line.typed,
        draft: { quantity: parseNumberField(quantity), unit, locationId },
      }))
    );
    if (result?.success !== false) onHide();
  };

  return (
    <Sheet
      show
      onHide={onHide}
      title="Put it away"
      lead="Change anything that came home different."
      footer={
        <Button onClick={go} disabled={putAway.puttingAway || !rows.length}>
          {putAway.puttingAway
            ? 'Putting it away…'
            : `Put away ${rows.length === 1 ? 'one thing' : `${rows.length} things`}`}
        </Button>
      }
    >
      {error && (
        <p role="alert" className="shop-form__error">
          {error}
        </p>
      )}
      <ul className="put-away">
        {rows.map(({ line, quantity, unit, locationId, topUp }) => (
          <li key={line.id}>
            <div>
              <b>{line.name}</b>
              {topUp && <small>Adds to what you have</small>}
            </div>
            <button
              type="button"
              className="shop-line__more"
              aria-label={`Leave ${line.name} for later`}
              title="Leave it for later"
              onClick={() => setRows((all) => all.filter((r) => r.line.id !== line.id))}
            >
              <X size={18} aria-hidden="true" />
            </button>
            <input
              className="form-control"
              inputMode="decimal"
              autoComplete="off"
              value={quantity}
              aria-label={`How much ${line.name}`}
              onChange={(event) => change(line.id, { quantity: event.target.value })}
            />
            <input
              className="form-control"
              autoCapitalize="none"
              value={unit}
              placeholder="each"
              aria-label={`What ${line.name} is counted in`}
              onChange={(event) => change(line.id, { unit: event.target.value })}
            />
            <select
              className="form-select"
              value={locationId}
              aria-label={`Where ${line.name} goes`}
              onChange={(event) => change(line.id, { locationId: event.target.value })}
            >
              {!locationId && <option value="">Pick a place</option>}
              {putAway.locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {locationName(location)}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      {onClear && rows.some((r) => r.line.typed) && (
        <Button
          variant="link"
          className="px-0"
          onClick={() => {
            onClear();
            onHide();
          }}
        >
          Clear what you typed in without putting it away
        </Button>
      )}
    </Sheet>
  );
};

export default PutAwaySheet;
