// src/components/Inventory/InventoryList.jsx
// Food at home: every place in the kitchen side by side, what is in each, and
// one search box over all of it. Opening a food shows its tub (food/FoodRow).

import React, { useMemo, useState } from 'react';
import { Alert, Button, Spinner } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { ArrowLeft, Pencil, Plus, Search, X } from 'lucide-react';

import {
  byExpirySoonestFirst,
  getDaysUntilExpiration,
  isStaple,
  toDate,
} from '../../hooks/useInventory';
import { locationName } from '../../utils/putAway';
import FoodRow from '../../food/FoodRow';
import Staples from '../../food/Staples';
import { placeIcon } from '../../food/placeIcons';
import { foodKind } from '../../food/foodKind';
import '../../food/Food.css';

const DAY = 86_400_000;
const KINDS = ['fridge', 'freezer', 'pantry'];

const daysLeft = (item) =>
  Number(item.quantity) > 0 ? getDaysUntilExpiration(item.expiresAt) : null;
const lastIn = (item) =>
  Math.max(
    toDate(item.addedAt)?.getTime() ?? 0,
    ...(item.batches || []).map((b) => toDate(b?.addedAt)?.getTime() ?? 0)
  );

/** The ways of looking at it. Each says yes or no to one item. */
export const FOOD_FILTERS = [
  {
    value: 'soon',
    label: 'Use soon',
    none: 'Nothing has to be used soon',
    test: (item) => daysLeft(item) !== null && daysLeft(item) <= 2,
  },
  {
    value: 'week',
    label: 'Dated this week',
    none: 'Nothing is dated this week',
    test: (item) => daysLeft(item) !== null && daysLeft(item) >= 0 && daysLeft(item) <= 7,
  },
  {
    value: 'past',
    label: 'Past its date',
    none: 'Nothing is past its date',
    test: (item) => daysLeft(item) !== null && daysLeft(item) < 0,
  },
  {
    value: 'new',
    label: 'Bought lately',
    none: 'Nothing new lately',
    test: (item) => Date.now() - lastIn(item) < 4 * DAY,
  },
  {
    value: 'low',
    label: 'Running out',
    none: 'Nothing is running out',
    test: (item) => (Number(item.quantity) || 0) <= foodKind(item).full * 0.34,
  },
];

const byName = (a, b) => String(a.name).localeCompare(String(b.name));

/** What goes off this week first, then the rest by name. */
const shelfOrder = (list, openId) => {
  // The open one keeps its spot while its last bit is used.
  const days = (i) => (i.id === openId ? getDaysUntilExpiration(i.expiresAt) : daysLeft(i));
  const soon = list.filter((i) => days(i) !== null && days(i) <= 5);
  const rest = list.filter((i) => !soon.includes(i));
  return [...soon.sort(byExpirySoonestFirst), ...rest.sort(byName)];
};

const things = (n) => (n === 1 ? 'One thing' : `${n} things`);

/**
 * @param {array}    items, locations
 * @param {boolean}  loading
 * @param {object}   actions     - from useFoodActions
 * @param {node}     [useFirst]  - said above the places while nothing is searched
 * @param {string}   [openId], {function} onOpen - the food whose tub is out
 * @param {string}   [landedId]  - it just arrived where it is
 * @param {function} onAdd       - ({ alwaysHave }) => void
 * @param {function} [onImport]
 * @param {function} onEdit, onMove, onFreeze - (item) => void
 * @param {function} isLow, onLow - staples and the shopping list
 * @param {function} [onWant]    - (name) => void, put something not here on the list
 */
const InventoryList = ({
  items = [],
  locations = [],
  loading,
  actions,
  useFirst = null,
  openId = null,
  onOpen,
  landedId = null,
  onAdd,
  onImport,
  onEdit,
  onMove,
  onFreeze,
  isLow = () => false,
  onLow,
  onWant,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');

  const placeOf = useMemo(() => Object.fromEntries(locations.map((l) => [l.id, l])), [locations]);
  const counted = useMemo(() => items.filter((i) => !isStaple(i)), [items]);
  const staples = useMemo(() => items.filter(isStaple).sort(byName), [items]);

  const q = search.trim().toLowerCase();
  const narrowed = Boolean(q || filter);
  const found = useMemo(() => {
    if (!q && !filter) return [];
    const test = FOOD_FILTERS.find((f) => f.value === filter)?.test;
    return shelfOrder(
      (filter ? counted : items).filter(
        (item) =>
          (!test || test(item)) &&
          (!q ||
            [
              item.name,
              item.notes,
              ...(item.alsoCovers || []),
              locationName(placeOf[item.locationId]),
            ].some((text) =>
              String(text ?? '')
                .toLowerCase()
                .includes(q)
            ))
      ),
      openId
    );
  }, [q, filter, items, counted, placeOf, openId]);

  /** Every place, and anything whose place no longer exists. */
  const places = useMemo(() => {
    const lost = counted.filter((i) => !placeOf[i.locationId]);
    return [
      ...locations,
      ...(lost.length ? [{ id: undefined, label: 'No place yet', type: 'pantry' }] : []),
    ].map((place) => ({
      ...place,
      items: shelfOrder(place.id ? counted.filter((i) => i.locationId === place.id) : lost, openId),
    }));
  }, [locations, counted, placeOf, openId]);

  if (loading) {
    return (
      <div className="cb-loading">
        <Spinner size="sm" /> Looking in the kitchen…
      </div>
    );
  }

  const row = (item, place) => (
    <FoodRow
      key={item.id}
      item={item}
      place={place}
      open={openId === item.id}
      landed={landedId === item.id}
      onToggle={() => onOpen(openId === item.id ? null : item.id)}
      actions={actions}
      onFreeze={onFreeze}
      onMove={onMove}
      onEdit={onEdit}
    />
  );
  const clear = () => {
    setSearch('');
    setFilter('');
    onOpen(null);
  };

  const results = () => (
    <section className="food-found">
      <div className="food-found__head">
        <h2>
          {found.length
            ? things(found.length)
            : (!q && FOOD_FILTERS.find((f) => f.value === filter)?.none) ||
              'Nothing like that at home'}
        </h2>
        <Button variant="link" onClick={clear}>
          <ArrowLeft size={18} aria-hidden="true" /> Show everything
        </Button>
      </div>
      <ul className="food-rows">
        {found.map((item) =>
          isStaple(item) ? (
            <li key={item.id} className="food-row">
              <button type="button" className="food-row__head" onClick={() => onEdit(item)}>
                <span className="food-row__name">
                  {item.name}
                  <small>
                    {item.alsoCovers?.length
                      ? `Also counts as ${item.alsoCovers.join(', ')}`
                      : 'Always kept'}
                  </small>
                </span>
                <Pencil size={17} aria-hidden="true" />
              </button>
            </li>
          ) : (
            row(item, locationName(placeOf[item.locationId]) || 'No place yet')
          )
        )}
      </ul>
      {!found.length && q && onWant && (
        <Button variant="outline-secondary" onClick={() => onWant(search.trim())}>
          Put {search.trim()} on the shopping list
        </Button>
      )}
    </section>
  );

  const shelves = () => (
    <>
      <nav className="chips food-jump" aria-label="Places">
        {places.map((place) => (
          <a key={place.id ?? 'none'} className="chip" href={`#place-${place.id}`}>
            {locationName(place)}
          </a>
        ))}
        <a className="chip" href="#place-staples">
          Always kept
        </a>
      </nav>
      <div className="places">
        {KINDS.map((kind) => {
          const here = places.filter((p) => (KINDS.includes(p.type) ? p.type : 'pantry') === kind);
          if (!here.length) return null;
          return (
            <div key={kind}>
              {here.map((place) => {
                const Icon = placeIcon(place);
                return (
                  <section
                    key={place.id ?? 'none'}
                    className="place"
                    id={`place-${place.id}`}
                    aria-labelledby={`place-${place.id}-title`}
                  >
                    <h2 id={`place-${place.id}-title`}>
                      <Icon
                        size={24}
                        aria-hidden="true"
                        style={place.color ? { color: place.color } : undefined}
                      />
                      {locationName(place)}
                      <small>{things(place.items.length)}</small>
                    </h2>
                    {place.items.length ? (
                      <ul className="food-rows">{place.items.map((item) => row(item))}</ul>
                    ) : (
                      <p className="place__none">Nothing in here right now.</p>
                    )}
                  </section>
                );
              })}
            </div>
          );
        })}
      </div>
      <Staples
        items={staples}
        isLow={isLow}
        onLow={onLow}
        onEdit={onEdit}
        onAdd={() => onAdd({ alwaysHave: true })}
      />
      <p className="food-foot">
        <Link to="/settings#locations">Add or rename the places you keep food</Link>
      </p>
    </>
  );

  return (
    <div className="page-wrap food">
      <header className="page-top">
        <h1>Food at home</h1>
        <Button variant="primary" onClick={() => onAdd({})}>
          <Plus size={18} aria-hidden="true" className="me-1" />
          Add food
        </Button>
      </header>

      {locations.length === 0 && (
        <Alert variant="warning">
          You have no place to keep food yet.{' '}
          <Link to="/settings#locations">Add a fridge or a shelf</Link> first.
        </Alert>
      )}

      {items.length === 0 ? (
        <div className="cb-none">
          <h2>Nothing here yet</h2>
          <p>Add what is in the fridge, or put your shopping away and it fills itself.</p>
          <div className="food-freeze">
            <Button variant="primary" onClick={() => onAdd({})}>
              Add your first food
            </Button>
            {onImport && (
              <Button variant="outline-secondary" onClick={onImport}>
                Import a spreadsheet
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="find-box food-find">
            <div>
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                autoComplete="off"
                placeholder="Find food"
                aria-label="Find food"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="find-box__clear"
                  aria-label="Clear search"
                  onClick={() => setSearch('')}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <div className="chips" role="group" aria-label="Show">
            {FOOD_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                className="chip"
                aria-pressed={filter === f.value}
                onClick={() => {
                  setFilter(filter === f.value ? '' : f.value);
                  onOpen(null);
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
          {!narrowed && useFirst}
          {narrowed ? results() : shelves()}
        </>
      )}
    </div>
  );
};

export default InventoryList;
