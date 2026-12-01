// src/components/MealPlan/ShoppingList.jsx
// What the week's meals still need from the shop — roadmap 7.1 — plus the
// things a cook asked for that no recipe did, and a cart for what is already
// picked up.
//
// Two kinds of row, from two different places, deliberately not merged:
//
//   Derived   computed by buildShoppingList() from the week's meals minus the
//             kitchen, with names and amounts standardized (prep notes off,
//             units converted and summed, fractions not decimals). Ticking one
//             off records its key on the week's mealPlans document, so the
//             tick belongs to the week that produced the line.
//   Manual    a document in users/{uid}/shoppingItems (see useShoppingList).
//             Survives a reload and the week rolling over, and can be ticked
//             off.
//
// Ticking either kind moves it to the Cart. From the cart, one tap (or "Add
// all to kitchen") writes it to the inventory with a sensible location and
// amount (src/utils/putAway.js), and the line leaves the list for good.

import React, { useMemo, useState } from 'react';
import { Button, Form, Spinner } from 'react-bootstrap';
import { Check, ChevronDown, PackagePlus, Pencil, Plus, ShoppingCart, X } from 'lucide-react';

import { amountLabel } from '../../hooks/useShoppingList';
import { groupByStoreSection } from '../../config/storeSections';
import { ingredientKey } from '../../utils/ingredientMeasure';
import { locationName } from '../../utils/putAway';
import { NO_STORE, groupByStore } from '../../stores/storeLogic';
import StoreBar, { StoreSelect } from '../../stores/StoreBar';
import { describeStandIn } from '../../utils/ingredientOntology';
import './ShoppingList.css';

// Re-exported because the fridge board renders the same rows from the same
// helper: one definition, two surfaces.
export { amountLabel };

/**
 * What the kitchen already has of something still on the list.
 *
 * Two cases worth telling the cook about: a partly-stocked item (buy the
 * difference, not the whole amount), and stock recorded in a unit the recipe
 * does not use — which cannot be counted against it, but is still there.
 */
export const stockNote = (item) => {
  const notes = [];

  const onHand = Number(item?.onHand || 0);
  const needed = Number(item?.quantity || 0);
  if (onHand > 0 && onHand < needed) {
    notes.push(`${Math.round(onHand * 100) / 100}${item.unit ? ` ${item.unit}` : ''} in stock`);
  }

  (item?.otherUnits || []).forEach(({ quantity, unit }) => {
    if (!quantity) return;
    notes.push(`${Math.round(quantity * 100) / 100} ${unit} in stock — different measure`);
  });

  return notes.length ? notes.join(' · ') : null;
};

const TickBox = ({ checked, disabled, onChange, label }) => (
  <Form.Check
    type="checkbox"
    // mkh-tickbox: this box has no <label> bound to it — the item name beside
    // it is a span — so the box itself has to meet the 44px floor.
    className="flex-shrink-0 mkh-tickbox sl-tick"
    checked={checked}
    disabled={disabled}
    onChange={onChange}
    aria-label={label}
  />
);

/** Keeps a row's text lined up with the checkboxes when it cannot be ticked. */
const TickSpacer = () => <span aria-hidden="true" className="sl-tick-spacer" />;

/**
 * One thing a cook typed in themselves.
 *
 * Bucketed by its own `status`, never by `haveInInventory` — a manual item has
 * no needed-versus-on-hand comparison behind it, so it does not carry that
 * field at all.
 *
 * Editing happens in place rather than in a modal: the edit is nearly always a
 * small correction made while looking at the row next to it.
 */
const ManualRow = ({ item, duplicate, busy, onToggleBought, onRemove, onEdit, storeControl }) => {
  const amount = amountLabel(item);

  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(item.name);
  const [draftQuantity, setDraftQuantity] = useState(String(item.quantity ?? ''));
  const [draftUnit, setDraftUnit] = useState(item.unit ?? '');
  const [saving, setSaving] = useState(false);

  const startEditing = () => {
    // Seeded from the item each time it opens: the row may have changed
    // underneath from another device since the last edit.
    setDraftName(item.name);
    setDraftQuantity(String(item.quantity ?? ''));
    setDraftUnit(item.unit ?? '');
    setEditing(true);
  };

  const save = async (event) => {
    event.preventDefault();
    if (!draftName.trim() || saving) return;
    setSaving(true);
    const result = await onEdit(item, {
      name: draftName,
      quantity: draftQuantity,
      unit: draftUnit,
    });
    setSaving(false);
    // Left open on failure so the correction is not lost.
    if (result?.success) setEditing(false);
  };

  if (editing) {
    return (
      <li className="sl-row sl-row--editing">
        <Form onSubmit={save} className="sl-edit">
          <Form.Control
            size="sm"
            value={draftName}
            autoFocus
            onChange={(event) => setDraftName(event.target.value)}
            aria-label={`Name for ${item.name}`}
          />
          <div className="sl-edit__line">
            <Form.Control
              size="sm"
              type="number"
              min="0"
              step="any"
              value={draftQuantity}
              onChange={(event) => setDraftQuantity(event.target.value)}
              aria-label={`How many ${item.name}`}
              className="sl-qty"
            />
            <Form.Control
              size="sm"
              value={draftUnit}
              onChange={(event) => setDraftUnit(event.target.value)}
              placeholder="unit"
              aria-label={`Unit for ${item.name}`}
            />
            <Button
              type="submit"
              size="sm"
              variant="outline-secondary"
              disabled={!draftName.trim() || saving}
              className="flex-shrink-0"
            >
              {saving ? <Spinner animation="border" size="sm" /> : 'Save'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="link"
              className="text-muted flex-shrink-0"
              onClick={() => setEditing(false)}
              disabled={saving}
            >
              Cancel
            </Button>
          </div>
        </Form>
      </li>
    );
  }

  return (
    <li className="sl-row">
      <TickBox
        checked={false}
        disabled={busy}
        onChange={() => onToggleBought(item, true)}
        label={`Tick ${item.name} off`}
      />
      <div className="sl-row__body">
        <div className="sl-row__line">
          <span className="sl-row__name">{item.name}</span>
          {amount && <span className="sl-row__amount">{amount}</span>}
        </div>
        {item.notes && <div className="sl-row__note">{item.notes}</div>}
        {item.recipeName && <div className="sl-row__note">for {item.recipeName}</div>}
        {duplicate && (
          // Shown, not merged. The two quantities come from different places
          // and one of them is a guess, so the cook decides which they meant.
          <div className="sl-row__note">this week&rsquo;s meals need it too</div>
        )}
      </div>
      <div className="sl-row__tools">
        {storeControl}
        {onEdit && (
          <Button
            variant="link"
            size="sm"
            className="sl-icon-btn"
            disabled={busy}
            onClick={startEditing}
            aria-label={`Edit ${item.name}`}
          >
            <Pencil size={14} />
          </Button>
        )}
        <Button
          variant="link"
          size="sm"
          className="sl-icon-btn"
          disabled={busy}
          onClick={() => onRemove(item)}
          aria-label={`Remove ${item.name}`}
        >
          <X size={14} />
        </Button>
      </div>
    </li>
  );
};

/**
 * One line the week's meals produced. Tickable when the surface can record it
 * (`onToggle`); the tick is stored on the week, not on a document of its own.
 */
const DerivedRow = ({ item, busy, onToggle, storeControl }) => {
  const note = stockNote(item);
  const amount = amountLabel(item);

  return (
    <li className="sl-row">
      {onToggle ? (
        <TickBox
          checked={false}
          disabled={busy}
          onChange={() => onToggle(item, true)}
          label={`Tick ${item.name} off`}
        />
      ) : (
        <TickSpacer />
      )}
      <div className="sl-row__body">
        <div className="sl-row__line">
          <span className="sl-row__name">{item.name}</span>
          {amount && <span className="sl-row__amount">{amount}</span>}
        </div>
        {note && <div className="sl-row__note">{note}</div>}
        {item.standIn && (
          <div className="sl-row__note" data-testid="stand-in">
            Or use your {describeStandIn(item.standIn)}: {item.standIn.badge.toLowerCase()}.
            {item.standIn.note ? ` ${item.standIn.note}` : ''}
          </div>
        )}
      </div>
      {storeControl && <div className="sl-row__tools">{storeControl}</div>}
    </li>
  );
};

/**
 * One line in the cart: already picked up, not yet in the kitchen.
 *
 * Shows where it will go and how much, both defaulted, so "Add" is usually
 * one tap. "Change" opens the amount, unit and place for the odd one that
 * needs it, in the row itself.
 */
const CartRow = ({ line, putAway, busy, onPutBack, onAdd }) => {
  const { row } = line;
  const defaults = putAway ? putAway.defaultsFor(row) : null;
  const [draft, setDraft] = useState(null);
  const chosen = { ...(defaults || {}), ...(draft || {}) };
  const locations = putAway?.locations || [];
  const where = locations.find((location) => location.id === chosen.locationId);
  const amount = amountLabel(defaults ? { quantity: chosen.quantity, unit: chosen.unit } : row);

  return (
    <li className="sl-row sl-row--cart">
      <TickBox
        checked
        disabled={busy}
        onChange={onPutBack}
        label={`Put ${row.name} back on the list`}
      />
      <div className="sl-row__body">
        <div className="sl-row__line">
          <span className="sl-row__name">{row.name}</span>
          {amount && <span className="sl-row__amount">{amount}</span>}
        </div>
        {defaults && !draft && (
          <div className="sl-row__note">
            {defaults.topUp ? 'Tops up what you have' : 'Goes'}
            {where ? `${defaults.topUp ? ' in' : ' to'} ${locationName(where)}` : ''}
            {' · '}
            <button
              type="button"
              className="sl-link"
              onClick={() =>
                setDraft({
                  quantity: chosen.quantity,
                  unit: chosen.unit,
                  locationId: chosen.locationId,
                })
              }
              aria-label={`Change how ${row.name} goes in your kitchen`}
            >
              Change
            </button>
          </div>
        )}
        {defaults && draft && (
          <div className="sl-edit__line sl-cart-edit">
            <Form.Control
              size="sm"
              type="number"
              min="0"
              step="any"
              value={draft.quantity}
              onChange={(event) => setDraft({ ...draft, quantity: event.target.value })}
              aria-label={`How much ${row.name} to add`}
              className="sl-qty"
            />
            <Form.Control
              size="sm"
              value={draft.unit}
              onChange={(event) => setDraft({ ...draft, unit: event.target.value })}
              placeholder="unit"
              aria-label={`Unit for ${row.name}`}
              className="sl-unit"
            />
            <Form.Select
              size="sm"
              value={draft.locationId || ''}
              onChange={(event) => setDraft({ ...draft, locationId: event.target.value })}
              aria-label={`Where ${row.name} goes`}
            >
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {locationName(location)}
                </option>
              ))}
            </Form.Select>
          </div>
        )}
      </div>
      {putAway && (
        <div className="sl-row__tools">
          <Button
            size="sm"
            variant="outline-secondary"
            className="sl-add-btn"
            disabled={busy || putAway.puttingAway}
            onClick={() => onAdd(draft || {})}
            aria-label={`Add ${row.name} to kitchen`}
          >
            <PackagePlus size={15} aria-hidden="true" />
            <span className="sl-add-btn__text">Add</span>
          </Button>
        </div>
      )}
    </li>
  );
};

const rowKey = (item) => item.key ?? item.id ?? `${item.normalized} ${item.unit}`;

/**
 * ShoppingList
 *
 * @param {array}    items           derived rows from buildShoppingList():
 *                                   { key, name, quantity, unit, onHand, haveInInventory }
 * @param {array}    manualItems     documents from useShoppingList()
 * @param {Set}      duplicateNames  normalized names on both lists at once
 * @param {string}   busyItemId      the manual row with a write in flight
 * @param {function} onAddItem       ({ name, quantity, unit }) => Promise
 * @param {function} onToggleBought  (item, bought) => Promise
 * @param {function} onRemoveItem    (item) => Promise
 * @param {function} onClearBought   () => Promise
 * @param {function} onToggleDerived (item, bought) => Promise — ticks a derived
 *                                   row; without it derived rows have no box
 * @param {object}   putAway         from usePutAway(): adds cart lines to the
 *                                   inventory; without it the cart has no Add
 *
 * The manual half renders only when `onAddItem` is supplied, so a caller that
 * wants the derived list alone still gets exactly what it always did.
 */
const ShoppingList = ({
  items = [],
  manualItems = [],
  duplicateNames = new Set(),
  busyItemId = null,
  onAddItem,
  onToggleBought,
  onRemoveItem,
  onEditItem,
  onClearBought,
  onToggleDerived,
  putAway = null,
  headingLevel = 2,
  stores = null,
  storeOf = () => NO_STORE,
  usualStore = () => null,
  onSetStore,
  onAddStore,
  onRemoveStore,
}) => {
  // Shopping by store: read the list store by store, or just one store's part
  // of it, and send each line to the store you buy it at.
  const byStores = Array.isArray(stores);
  const [groupBy, setGroupBy] = useState('aisle');
  const [storeFilter, setStoreFilter] = useState('');
  const [newStore, setNewStore] = useState('');
  const [busyDerivedKey, setBusyDerivedKey] = useState(null);
  const toggleDerived = onToggleDerived
    ? async (item, bought) => {
        setBusyDerivedKey(item.key);
        try {
          await onToggleDerived(item, bought);
        } finally {
          setBusyDerivedKey(null);
        }
      }
    : null;

  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('');
  const [adding, setAdding] = useState(false);

  // `haveInInventory` is only ever set on a derived row, and only ever by
  // buildShoppingList. Bucketing on `=== true` rather than on truthiness means
  // a row that never carried the field cannot drift into "already in your
  // kitchen" — the one bucket where something silently stops being a thing the
  // cook still has to buy.
  const toBuy = items.filter((item) => item.haveInInventory !== true && item.bought !== true);
  const covered = items.filter((item) => item.haveInInventory === true);
  const boughtDerived = items.filter(
    (item) => item.haveInInventory !== true && item.bought === true
  );

  const canAdd = Boolean(onAddItem);
  const pendingManual = manualItems.filter((item) => item.status !== 'bought');
  const boughtManual = manualItems.filter((item) => item.status === 'bought');

  const outstanding = toBuy.length + pendingManual.length;
  const cart = [
    ...boughtManual.map((row) => ({ row, manual: true })),
    ...boughtDerived.map((row) => ({ row, manual: false })),
  ];
  const total = outstanding + cart.length;

  // One list of errands, grouped the way the shop is laid out. Manual and
  // derived rows sit together inside an aisle: "milk" is one errand whether a
  // recipe asked for it or the cook did.
  const manualIds = new Set(pendingManual.map((item) => item.id));
  const aisles = useMemo(() => {
    const rows = [...pendingManual, ...toBuy].filter(
      (row) => !storeFilter || storeOf(row) === storeFilter
    );
    return byStores && groupBy === 'store'
      ? groupByStore(rows, stores, storeOf)
      : groupByStoreSection(rows);
  }, [pendingManual, toBuy, storeFilter, storeOf, byStores, groupBy, stores]);

  const storeControl = (item) =>
    byStores && stores.length > 0 && onSetStore ? (
      <StoreSelect
        item={item}
        stores={stores}
        value={storeOf(item)}
        onChange={(storeId) => onSetStore(item, storeId)}
      />
    ) : null;
  const isEmpty = items.length === 0 && manualItems.length === 0;
  // Aisle and cart headings sit one level under the list's own.
  const Sub = `h${Math.min(headingLevel + 1, 6)}`;

  const putBack = (line) =>
    line.manual ? onToggleBought(line.row, false) : toggleDerived?.(line.row, false);
  const busyLine = (line) =>
    line.manual ? busyItemId === line.row.id : busyDerivedKey === line.row.key;

  const handleAdd = async (event) => {
    event.preventDefault();
    if (!name.trim() || adding) return;

    setAdding(true);
    const store = byStores ? newStore || usualStore(name) || null : null;
    const result = await onAddItem({ name, quantity, unit, ...(store ? { store } : {}) });
    setAdding(false);

    // Only empty the boxes on a write that landed — a cook whose item was
    // refused should not have to retype it as well.
    if (result?.success) {
      setName('');
      setQuantity('');
      setUnit('');
    }
  };

  return (
    <section className="sl" aria-label="Shopping list">
      <header className="sl-head">
        <ShoppingCart size={20} aria-hidden="true" className="sl-head__icon" />
        {React.createElement(`h${headingLevel}`, { className: 'sl-head__title' }, 'Shopping list')}
        <span className="sl-head__count">
          {outstanding}
          <span className="visually-hidden"> to buy</span>
        </span>
      </header>

      {total > 0 && (
        <div className="sl-progress">
          <div className="sl-progress__bar" aria-hidden="true">
            <span style={{ width: `${Math.round((cart.length / total) * 100)}%` }} />
          </div>
          <span className="sl-progress__text">
            {cart.length} of {total} in the cart
          </span>
        </div>
      )}

      {canAdd && (
        <Form onSubmit={handleAdd} className="sl-add">
          <Form.Control
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Add an item"
            aria-label="Add something to the shopping list"
            className="sl-add__name"
          />
          <Form.Control
            type="number"
            min="0"
            step="any"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            placeholder="qty"
            aria-label="How many (optional)"
            className="sl-add__qty"
          />
          <Form.Control
            value={unit}
            onChange={(event) => setUnit(event.target.value)}
            placeholder="unit"
            aria-label="Unit"
            className="sl-add__unit"
          />
          {byStores && stores.length > 0 && (
            <Form.Select
              value={newStore}
              onChange={(event) => setNewStore(event.target.value)}
              aria-label="Store for the new item"
              className="sl-add__store"
            >
              <option value="">Usual store</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Form.Select>
          )}
          <Button
            type="submit"
            variant="primary"
            className="sl-add__btn"
            disabled={!name.trim() || adding}
          >
            {adding ? <Spinner animation="border" size="sm" /> : <Plus size={16} />}
            Add
          </Button>
        </Form>
      )}

      {byStores && (
        <StoreBar
          stores={stores}
          groupBy={groupBy}
          onGroupBy={setGroupBy}
          storeFilter={storeFilter}
          onStoreFilter={setStoreFilter}
          onAddStore={onAddStore}
          onRemoveStore={onRemoveStore}
        />
      )}

      {isEmpty ? (
        <p className="sl-empty">
          {canAdd
            ? 'Add meals to the week and everything they need shows up here, or type anything else you need above.'
            : 'Add meals to the week and everything they need shows up here.'}
        </p>
      ) : (
        <>
          {outstanding === 0 ? (
            <p className="sl-empty">
              {items.length > 0 && covered.length === items.length
                ? 'Your kitchen already has everything this week needs.'
                : 'Nothing left to buy.'}
            </p>
          ) : (
            <div className="sl-aisles">
              {aisles.map((aisle) => (
                <section
                  key={aisle.key}
                  className="sl-aisle"
                  aria-labelledby={`aisle-${aisle.key}`}
                >
                  <Sub id={`aisle-${aisle.key}`} className="sl-aisle__title">
                    {aisle.label}
                  </Sub>
                  <ul className="sl-rows">
                    {aisle.items.map((item) =>
                      manualIds.has(item.id) ? (
                        <ManualRow
                          key={rowKey(item)}
                          item={item}
                          duplicate={duplicateNames.has(
                            ingredientKey(item.normalized || item.name)
                          )}
                          busy={busyItemId === item.id}
                          onToggleBought={onToggleBought}
                          onRemove={onRemoveItem}
                          onEdit={onEditItem}
                          storeControl={storeControl(item)}
                        />
                      ) : (
                        <DerivedRow
                          key={rowKey(item)}
                          item={item}
                          busy={busyDerivedKey === item.key}
                          onToggle={toggleDerived}
                          storeControl={storeControl(item)}
                        />
                      )
                    )}
                  </ul>
                </section>
              ))}
            </div>
          )}

          {cart.length > 0 && (
            <section className="sl-cart" aria-labelledby="sl-cart-title">
              <div className="sl-cart__head">
                <Sub id="sl-cart-title" className="sl-cart__title">
                  Cart <span className="sl-cart__count">{cart.length}</span>
                </Sub>
                {boughtManual.length > 0 && onClearBought && (
                  // Takes typed items off without adding them anywhere. A
                  // ticked meal line stays until it is added or the week ends.
                  <Button variant="link" size="sm" className="sl-link" onClick={onClearBought}>
                    Clear
                  </Button>
                )}
                {putAway && (
                  <Button
                    size="sm"
                    variant="primary"
                    className="sl-cart__all"
                    disabled={putAway.puttingAway}
                    onClick={() => putAway.putAway(cart)}
                  >
                    {putAway.puttingAway ? (
                      <Spinner animation="border" size="sm" />
                    ) : (
                      <PackagePlus size={15} aria-hidden="true" />
                    )}
                    {cart.length === 1 ? 'Add to kitchen' : 'Add all to kitchen'}
                  </Button>
                )}
              </div>
              {putAway && (
                <p className="sl-cart__hint">
                  Home with the shopping? Add it to your kitchen and it leaves the list.
                </p>
              )}
              <ul className="sl-rows">
                {cart.map((line) => (
                  <CartRow
                    key={rowKey(line.row)}
                    line={line}
                    putAway={putAway}
                    busy={busyLine(line)}
                    onPutBack={() => putBack(line)}
                    onAdd={(draft) => putAway.putAway([{ ...line, draft }])}
                  />
                ))}
              </ul>
            </section>
          )}

          {covered.length > 0 && (
            <details className="sl-have">
              <summary className="sl-have__summary">
                <ChevronDown size={16} aria-hidden="true" className="sl-have__chevron" />
                Already in your kitchen
                <span className="sl-have__count">{covered.length}</span>
              </summary>
              <ul className="sl-have__list">
                {covered.map((item) => (
                  <li key={rowKey(item)} className="sl-have__item">
                    <Check size={14} aria-hidden="true" />
                    <span>{item.name}</span>
                    {item.makeFrom?.length > 0 && (
                      <span data-testid="make-from">· make from {item.makeFrom.join(' + ')}</span>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
};

export default ShoppingList;
