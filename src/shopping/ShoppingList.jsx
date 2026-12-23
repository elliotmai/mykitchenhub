// src/shopping/ShoppingList.jsx
// The list, store by store. Two kinds of line share it, and are deliberately
// not merged (see lines.js): what someone typed in, and what the week's meals
// still need. A tick keeps a line where it is, struck through, and puts it in
// the cart at the bottom, which goes into the kitchen all at once.

import React, { useMemo, useState } from 'react';
import { Button } from 'react-bootstrap';
import { ChevronDown, ChevronUp, HelpCircle, Pencil, Refrigerator, Store } from 'lucide-react';

import { groupByStoreSection } from '../config/storeSections';
import { andList, inSentence } from '../food/foodWords';
import { NO_STORE, groupByStore } from '../stores/storeLogic';
import { parseIngredientLine } from '../utils/recipeImport';
import ChangeLineSheet from './ChangeLineSheet';
import PutAwaySheet from './PutAwaySheet';
import ShopLine from './ShopLine';
import StoresSheet from './StoresSheet';
import flyToCart from './flyToCart';
import { lineAmount, mealLine, typedLine } from './lines';
import useStoreDrag from './useStoreDrag';
import './Shopping.css';

const SORT_KEY = 'mkh.shopping.sort';
const savedSort = () => {
  try {
    return window.localStorage.getItem(SORT_KEY);
  } catch {
    return null;
  }
};

/** Past this many, what has no store is laid out by aisle instead. */
const MANY = 12;

const left = (lines) => lines.filter((line) => !line.got).length;
const toGet = (lines) => (left(lines) ? `${left(lines)} to get` : 'All done');

/** "2 lb ground beef" → a name, an amount and a unit. "eggs" is just eggs. */
const readTyped = (text) => {
  const clean = text.trim();
  if (!/^[\d½¼¾⅓⅔⅛]/.test(clean)) return { name: clean };
  const { name, quantity, unit } = parseIngredientLine(clean) || { name: clean };
  return { name: name[0].toUpperCase() + name.slice(1), quantity, unit };
};

const byName = (a, b) => a.name.localeCompare(b.name);

/** What these meals need that nobody has to buy. */
const AlreadyHave = ({ items, onBuyAnyway }) => {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <section className="shop-have">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Refrigerator size={22} aria-hidden="true" />
        <span>
          Already in your kitchen
          <small>
            {items.length === 1 ? 'One thing' : `${items.length} things`} these meals need
          </small>
        </span>
        <Chevron size={20} aria-hidden="true" />
      </button>
      {open && (
        <ul>
          {items.map((row) => (
            <li key={row.key ?? row.normalized}>
              <span>
                <b>{row.name}</b>
                {row.makeFrom?.length > 0 ? (
                  <small data-testid="make-from">
                    Make it from {andList(row.makeFrom.map(inSentence))}
                  </small>
                ) : (
                  <small>
                    {row.alwaysHave
                      ? 'You always have it'
                      : [
                          Number(row.quantity) > 0 &&
                            `Needs ${lineAmount(row.quantity, row.unit) || 1}`,
                          row.onHand > 0 && `you have ${lineAmount(row.onHand, row.unit) || 1}`,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                  </small>
                )}
              </span>
              {onBuyAnyway && (
                <Button variant="outline-secondary" onClick={() => onBuyAnyway(row)}>
                  Buy anyway
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

/**
 * @param {array}    items        - from buildShoppingList(): what the week needs
 * @param {array}    manualItems  - from useShoppingList(): what was typed in
 * @param {Set}      duplicates   - names on both, from findDuplicateNames()
 * @param {Map}      meals        - from mealsByIngredient()
 * @param {function} photoOf      - (recipeId) => picture address or null
 * @param {string}   [busyId]     - a typed line being saved
 * @param {function} onAddItem, onToggleBought, onRemoveItem, onEditItem,
 *                   onClearBought, onToggleDerived - from useShoppingListActions()
 * @param {object}   [putAway]    - from usePutAway()
 * @param {object}   [stores]     - from useStores(); without it there are none
 * @param {function} [onSetStore] - (row, storeId) => Promise
 * @param {node}     [actions]    - beside the title
 * @param {node}     [children]   - between the title and the list
 */
const ShoppingList = ({
  items = [],
  manualItems = [],
  duplicates,
  meals,
  photoOf = () => null,
  busyId = null,
  onAddItem,
  onToggleBought,
  onRemoveItem,
  onEditItem,
  onClearBought,
  onToggleDerived,
  putAway = null,
  stores: storesApi = null,
  onSetStore,
  onBuyAnyway,
  week = 'this week',
  actions = null,
  children = null,
}) => {
  const stores = storesApi?.stores ?? [];
  const hasStores = stores.length > 0;
  const [sort, setSort] = useState(savedSort);
  const [only, setOnly] = useState('');
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(null);
  const [editStores, setEditStores] = useState(false);
  const [puttingAway, setPuttingAway] = useState(false);
  const [movedId, setMovedId] = useState(null);
  const [saving, setSaving] = useState(null);

  const byAisle = !hasStores || sort === 'aisle';
  // A store that was removed while it was showing.
  const showing = only === NO_STORE || stores.some((s) => s.id === only) ? only : '';

  const lines = useMemo(
    () =>
      [
        ...manualItems.map((row) => typedLine(row, duplicates)),
        ...items.filter((row) => row.haveInInventory !== true).map((row) => mealLine(row, meals)),
      ].sort(byName),
    [manualItems, items, duplicates, meals]
  );
  const covered = items.filter((row) => row.haveInInventory === true);
  const cart = lines.filter((line) => line.got);

  const storeOf = (line) => (hasStores ? storesApi.storeOf(line.row) : NO_STORE);
  const storeName = (id) => stores.find((s) => s.id === id)?.name;
  const at = (id) => lines.filter((line) => storeOf(line) === id);

  const setStore = (line, storeId) => {
    if (!line || storeOf(line) === storeId) return;
    setMovedId(line.id);
    onSetStore(line.row, storeId);
  };
  const drag = useStoreDrag((id, storeId) =>
    setStore(
      lines.find((line) => line.id === id),
      storeId
    )
  );

  const got = async (line, on, from) => {
    if (saving === line.id) return;
    if (on && putAway) flyToCart(from);
    setSaving(line.id);
    await (line.typed ? onToggleBought(line.row, on) : onToggleDerived?.(line.row, on));
    setSaving(null);
  };

  const add = async (event) => {
    event.preventDefault();
    if (!text.trim() || adding) return;
    const typed = readTyped(text);
    const store = (showing !== NO_STORE && showing) || storesApi?.usualStore(typed.name) || null;
    setAdding(true);
    const result = await onAddItem({ ...typed, ...(store ? { store } : {}) });
    setAdding(false);
    // Only emptied when it landed, so nobody types it twice.
    if (result?.success) {
      setText('');
      setMovedId(result.id);
    }
  };

  const aisles = (list) =>
    groupByStoreSection(list.map((line) => ({ ...line.row, name: line.name, line }))).map(
      (aisle) => ({ ...aisle, lines: aisle.items.map((item) => item.line) })
    );
  const draw = (list) => (
    <ul className="shop-lines">
      {list.map((line) => (
        <ShopLine
          key={line.id}
          line={line}
          store={storeName(storeOf(line))}
          stores={hasStores}
          photos={line.meals.map((m) => photoOf(m.recipeId)).filter(Boolean)}
          busy={busyId === line.id || saving === line.id}
          moved={movedId === line.id}
          onGot={got}
          onOpen={setOpen}
          drag={hasStores ? drag : undefined}
        />
      ))}
    </ul>
  );

  const drawAisles = (list) =>
    aisles(list).map((aisle) => (
      <div key={aisle.key}>
        <h3>{aisle.label}</h3>
        {draw(aisle.lines)}
      </div>
    ));

  const body = () => {
    if (!lines.length) {
      return (
        <div className="cb-none">
          <h2>{covered.length ? 'You have everything' : 'Nothing to buy yet'}</h2>
          <p>
            {covered.length
              ? `Your kitchen already has all that ${week}’s meals need.`
              : putAway
                ? 'Put meals on the week and what they need shows up here, or type in anything else.'
                : 'Type in what you need, or add an event’s menu from its page.'}
          </p>
        </div>
      );
    }
    if (showing) {
      const here = at(showing);
      return (
        <section className="shop-store shop-store--one" data-store={showing}>
          <h2>
            {showing === NO_STORE ? (
              <HelpCircle size={22} aria-hidden="true" />
            ) : (
              <Store size={22} aria-hidden="true" />
            )}
            {storeName(showing) || 'No store yet'}
            {here.length > 0 && <small>{toGet(here)}</small>}
          </h2>
          {here.length ? (
            drawAisles(here)
          ) : (
            <p className="shop-store__none">Nothing to get here right now.</p>
          )}
        </section>
      );
    }
    const groups = byAisle
      ? aisles(lines)
      : groupByStore(lines, stores, storeOf).map((group) => ({ ...group, lines: group.items }));
    return (
      <div className="shop-columns">
        {groups.map((group) => {
          const wide = !byAisle && group.key === NO_STORE && group.lines.length > MANY;
          return (
            <section
              key={group.key}
              className={`shop-store${wide ? ' shop-store--wide' : ''}`}
              aria-labelledby={`shop-${group.key}`}
              data-store={byAisle ? undefined : group.key}
            >
              <h2 id={`shop-${group.key}`}>
                {!byAisle &&
                  (group.key === NO_STORE ? (
                    <HelpCircle size={22} aria-hidden="true" />
                  ) : (
                    <Store size={22} aria-hidden="true" />
                  ))}
                {group.label}
                <small>{toGet(group.lines)}</small>
              </h2>
              {wide ? (
                <div className="shop-aisles">{drawAisles(group.lines)}</div>
              ) : (
                draw(group.lines)
              )}
            </section>
          );
        })}
      </div>
    );
  };

  const unsorted = left(at(NO_STORE));
  const setSorted = (next) => {
    setSort(next);
    setOnly('');
    try {
      window.localStorage.setItem(SORT_KEY, next);
    } catch {
      // Private mode: it goes back to stores next time.
    }
  };

  return (
    <div className="page-wrap shop">
      <header className="page-top">
        <h1>Shopping</h1>
        <div>
          {hasStores && (
            <Button
              variant="outline-secondary"
              onClick={() => setSorted(byAisle ? 'store' : 'aisle')}
            >
              {byAisle ? 'Sort by store' : 'Sort by aisle'}
            </Button>
          )}
          {actions}
        </div>
      </header>
      <p className="shop-count" aria-live="polite">
        {left(lines)
          ? `${left(lines)} left to get${putAway ? ` for ${week}` : ''}`
          : lines.length
            ? 'That is everything.'
            : ''}
      </p>
      {children}

      <form className="shop-add" onSubmit={add}>
        <input
          className="form-control"
          autoComplete="off"
          enterKeyHint="done"
          maxLength={120}
          placeholder={
            showing && showing !== NO_STORE
              ? `Add something at ${storeName(showing)}`
              : 'Add something, like 2 lb carrots'
          }
          aria-label="Add something to the shopping list"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" disabled={!text.trim() || adding}>
          Add
        </Button>
      </form>

      {storesApi && (
        <div className="chips shop-stores" role="group" aria-label="Show one store">
          {hasStores && (
            <button
              type="button"
              className="chip"
              aria-pressed={!showing}
              onClick={() => setOnly('')}
            >
              Every store
            </button>
          )}
          {stores.map((store) => {
            const count = left(at(store.id));
            return (
              <button
                key={store.id}
                type="button"
                className="chip"
                aria-pressed={showing === store.id}
                data-store={store.id}
                onClick={() => setOnly(showing === store.id ? '' : store.id)}
              >
                {store.name}
                {count > 0 && <em>{count}</em>}
              </button>
            );
          })}
          {hasStores && (unsorted > 0 || showing === NO_STORE) && (
            <button
              type="button"
              className="chip"
              aria-pressed={showing === NO_STORE}
              data-store={NO_STORE}
              onClick={() => setOnly(showing === NO_STORE ? '' : NO_STORE)}
            >
              No store yet
              {unsorted > 0 && <em>{unsorted}</em>}
            </button>
          )}
          <button type="button" className="chip" onClick={() => setEditStores(true)}>
            <Pencil size={16} aria-hidden="true" />
            {hasStores ? 'Edit stores' : 'Add your stores'}
          </button>
        </div>
      )}

      {body()}
      <AlreadyHave items={covered} onBuyAnyway={onBuyAnyway} />

      {cart.length > 0 && (
        <div className="shop-cart">
          <span>{cart.length} in the cart</span>
          {putAway ? (
            <Button onClick={() => setPuttingAway(true)}>
              <Refrigerator size={20} aria-hidden="true" /> Put it away
            </Button>
          ) : (
            <Button onClick={onClearBought}>Clear what we got</Button>
          )}
        </div>
      )}

      {open && (
        <ChangeLineSheet
          line={open}
          stores={hasStores ? stores : null}
          storeId={storeOf(open)}
          onStore={setStore}
          onSave={onEditItem}
          onRemove={onRemoveItem}
          onHide={() => setOpen(null)}
        />
      )}
      {editStores && (
        <StoresSheet
          stores={stores}
          onAdd={storesApi.addStore}
          onRemove={(store) => storesApi.removeStore(store.id)}
          onHide={() => setEditStores(false)}
        />
      )}
      {puttingAway && (
        <PutAwaySheet
          lines={cart}
          putAway={putAway}
          onClear={onClearBought}
          onHide={() => setPuttingAway(false)}
        />
      )}
    </div>
  );
};

export default ShoppingList;
