// src/components/Inventory/AddItemModal.jsx
// Modal for adding or editing an inventory item.
// Validates input and calculates expiresAt from locationType + shelfLifeDays.

import React, { useState, useEffect, useRef } from 'react';
import { Modal, Form, Button, Row, Col, Alert } from 'react-bootstrap';
import { Trash2 } from 'lucide-react';
import { resolveShelfLifeDays, isCustomShelfLife, cleanAlsoCovers } from '../../hooks/useInventory';
import { parseAmount } from '../../utils/recipeImport';
import { asDate, itemBatches } from '../../utils/stockBatches';

/** A Date as the YYYY-MM-DD a date field holds, in local time. */
export const toDateField = (value) => {
  const date = asDate(value);
  if (!date) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** A date field's YYYY-MM-DD as midday local time, so no time zone moves the day. */
export const fromDateField = (text) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text ?? ''));
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12) : null;
};

const boughtLabel = (value) => {
  const date = asDate(value);
  return date
    ? `Bought ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
    : 'Bought earlier';
};

const UNIT_OPTIONS = [
  '',
  'lbs',
  'oz',
  'cups',
  'pints',
  'quarts',
  'gallons',
  'fl oz',
  'bags',
  'bottles',
  'boxes',
  'bunches',
  'cans',
  'cartons',
  'heads',
  'jars',
  'loaves',
  'packs',
  'pieces',
  'slices',
  'sticks',
  'tubs',
  'bushels',
  'kg',
  'g',
  'L',
  'ml',
];

/**
 * "2", "1.5", "1,5", "½", "1 1/2" → a number, or NaN. The quantity and price
 * fields are text boxes with a decimal keypad rather than type="number", which
 * on iOS opened the full keyboard, rejected a comma and let a scroll change it.
 */
export const parseNumberField = (raw) => {
  const text = String(raw ?? '')
    .trim()
    .replace(/^\$/, '')
    .replace(/(\d),(\d)/g, '$1.$2');
  if (!text) return NaN;
  if (/^\d*\.?\d+$|^\d+\.$/.test(text)) return parseFloat(text);
  return parseAmount(text) ?? NaN;
};

/**
 * The fields a cook types into are not a name, an address or a company,
 * whatever their labels look like to the phone. These keep iOS and password
 * managers from offering contacts and saved cards in them.
 */
const NO_AUTOFILL = {
  autoComplete: 'off',
  'data-1p-ignore': true,
  'data-lpignore': 'true',
  'data-form-type': 'other',
};

/**
 * Autofocus only where there is a mouse. On a phone, focusing the name field
 * the moment the dialog opens throws the keyboard up mid-animation and the
 * page lurches to make room for it, before the cook has touched anything.
 */
const prefersAutoFocus = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  !window.matchMedia('(pointer: coarse)').matches;

const EMPTY_FORM = {
  name: '',
  quantity: '',
  unit: '',
  locationId: '',
  locationType: '',
  shelfLifeDays: '',
  notes: '',
  price: '',
  store: '',
  alwaysHave: false,
  alsoCovers: '',
};

/**
 * AddItemModal
 *
 * @param {boolean}  show          - Controls visibility
 * @param {function} onHide        - Close callback
 * @param {function} onSave        - async (data) => { success, error }
 * @param {array}    locations     - Array of storageLocation objects from useStorageLocations
 * @param {object}   editItem      - If provided, pre-fills form for editing
 * @param {object}   start         - What a new item starts with, like { alwaysHave: true }
 * @param {function} onRemove      - async (item) => result, offered while editing
 * @param {function} onImport      - () => void, offered while adding
 */
const AddItemModal = ({
  show,
  onHide,
  onSave,
  onRemove,
  onImport,
  locations = [],
  editItem = null,
  start = null,
}) => {
  const isEditing = Boolean(editItem);

  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Whether the shelf life on screen is the cook's number or ours. An
  // untouched field follows the ingredient + location lookup as they type;
  // a touched one is left exactly as they set it.
  const [shelfLifeTouched, setShelfLifeTouched] = useState(false);

  // An item bought more than once: each purchase's amount and use-by date,
  // editable on their own (src/utils/stockBatches.js). Empty otherwise.
  const [purchases, setPurchases] = useState([]);

  const bodyRef = useRef(null);
  const [autoFocusName] = useState(prefersAutoFocus);

  // An error is shown at the top of the form, which is off screen once the
  // cook has scrolled down to Save. Bring it into view.
  useEffect(() => {
    if (error && bodyRef.current?.scrollTo)
      bodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
  }, [error]);

  // Pre-fill when editing or reset on open
  useEffect(() => {
    if (!show) return;

    if (editItem) {
      setForm({
        name: editItem.name ?? '',
        quantity: editItem.quantity ?? '',
        unit: editItem.unit ?? '',
        locationId: editItem.locationId ?? '',
        locationType: editItem.locationType ?? '',
        shelfLifeDays: editItem.shelfLifeDays ?? '',
        notes: editItem.notes ?? '',
        price: '',
        store: '',
        alwaysHave: editItem.alwaysHave === true,
        alsoCovers: (editItem.alsoCovers || []).join(', '),
      });
      setShelfLifeTouched(isCustomShelfLife(editItem));
      const batches = editItem.alwaysHave === true ? [] : itemBatches(editItem);
      setPurchases(
        batches.length > 1
          ? batches.map((b) => ({
              quantity: String(b.quantity),
              date: toDateField(b.expiresAt),
              addedAt: b.addedAt,
            }))
          : []
      );
    } else {
      setForm({ ...EMPTY_FORM, ...start });
      setShelfLifeTouched(false);
      setPurchases([]);
    }
    setError('');
  }, [show, editItem, start]);

  // When the selected location changes, update locationType + default shelfLifeDays
  const handleLocationChange = (locationId) => {
    const loc = locations.find((l) => l.id === locationId);
    const lt = loc?.type ?? '';
    setForm((prev) => ({
      ...prev,
      locationId: locationId,
      locationType: lt,
      shelfLifeDays: shelfLifeTouched
        ? prev.shelfLifeDays
        : String(lt ? resolveShelfLifeDays(prev.name, lt) : ''),
    }));
  };

  // Renaming an item can change which shelf-life entry applies ("milk" keeps
  // for a week, "rice" for two years), so an untouched field follows along.
  const handleNameChange = (e) => {
    const name = e.target.value;
    setForm((prev) => ({
      ...prev,
      name,
      shelfLifeDays:
        shelfLifeTouched || !prev.locationType
          ? prev.shelfLifeDays
          : String(resolveShelfLifeDays(name, prev.locationType)),
    }));
  };

  const handleShelfLifeChange = (e) => {
    const value = e.target.value;
    // Clearing the field hands control back to the lookup.
    setShelfLifeTouched(value !== '');
    setForm((prev) => ({ ...prev, shelfLifeDays: value }));
  };

  const handlePurchase = (index, field) => (e) => {
    const value = e.target.value;
    setPurchases((prev) => prev.map((p, i) => (i === index ? { ...p, [field]: value } : p)));
  };

  const removePurchase = (index) => setPurchases((prev) => prev.filter((_, i) => i !== index));

  const purchaseTotal = purchases.reduce((sum, p) => sum + (parseNumberField(p.quantity) || 0), 0);

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  // Return in a one-line field moves on to the next field, as the keyboard's
  // "Next" key promises, instead of submitting a half-filled form and
  // throwing an error up. In the last field it submits.
  const handleKeyDown = (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.type === 'checkbox') return;
    if (e.nativeEvent?.isComposing) return;
    e.preventDefault();
    // Fields that do not apply (a staple's shelf life) are not rendered at all,
    // so every enabled one is a stop.
    const fields = [
      ...e.currentTarget.querySelectorAll('input:not([type=checkbox]), select, textarea'),
    ].filter((el) => !el.disabled);
    const next = fields[fields.indexOf(e.target) + 1];
    if (next) next.focus();
    else e.currentTarget.requestSubmit?.();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Validation
    if (!form.name.trim()) {
      setError('Give it a name.');
      return;
    }
    // A staple's amount is not tracked, so a blank quantity is fine: it is
    // stored as 1 (the rules want something positive) and never decremented.
    // Purchases kept apart: each one is checked, and the total is their sum.
    let batches;
    if (purchases.length && !form.alwaysHave) {
      const bad = purchases.find((p) => {
        const n = parseNumberField(p.quantity);
        return Number.isNaN(n) || n < 0;
      });
      if (bad) {
        setError('Each purchase needs an amount, like 1 or 0.5.');
        return;
      }
      batches = purchases
        .map((p) => ({
          quantity: parseNumberField(p.quantity),
          addedAt: p.addedAt ?? null,
          expiresAt: fromDateField(p.date),
        }))
        .filter((b) => b.quantity > 0);
      if (!batches.length) {
        setError('That leaves none. Remove the item instead if it is all used up.');
        return;
      }
    }
    const qty = batches
      ? Math.round(batches.reduce((sum, b) => sum + b.quantity, 0) * 100) / 100
      : form.alwaysHave && !String(form.quantity).trim()
        ? 1
        : parseNumberField(form.quantity);
    if (isNaN(qty) || qty <= 0) {
      setError('Enter how much there is, like 2 or ½.');
      return;
    }
    if (!form.locationId) {
      setError('Pick where it is kept.');
      return;
    }
    const shelfLife =
      shelfLifeTouched && String(form.shelfLifeDays).trim()
        ? Number(String(form.shelfLifeDays).trim())
        : undefined;
    if (shelfLife !== undefined && !(Number.isInteger(shelfLife) && shelfLife > 0)) {
      setError('Enter how long it keeps as a whole number of days.');
      return;
    }
    const price = String(form.price).trim() ? parseNumberField(form.price) : null;
    if (price !== null && (isNaN(price) || price < 0)) {
      setError('Price must be a number, like 8.99.');
      return;
    }

    setSaving(true);
    const payload = {
      name: form.name.trim(),
      quantity: qty,
      unit: form.unit,
      locationId: form.locationId,
      locationType: form.locationType,
      // Only send a shelf life the cook actually chose. Left alone, the hook
      // works it out from the ingredient and the location — which is what lets
      // moving something to the freezer extend how long it keeps.
      shelfLifeDays: shelfLife,
      notes: form.notes.trim(),
      price,
      store: form.store.trim(),
      alwaysHave: form.alwaysHave,
      alsoCovers: form.alwaysHave ? cleanAlsoCovers(form.alsoCovers) : [],
      ...(batches ? { batches } : {}),
    };

    const result = await onSave(payload);
    setSaving(false);

    if (result?.success) {
      onHide();
    } else {
      setError(result?.error || 'Something went wrong. Please try again.');
    }
  };

  // Computed shelf-life preview label
  const typedDays = parseInt(form.shelfLifeDays, 10);
  const previewDays =
    typedDays > 0
      ? typedDays
      : form.locationType
        ? resolveShelfLifeDays(form.name, form.locationType)
        : null;

  // Saving an edit that leaves the name, place and days alone keeps the date
  // the item already has, so that is the date to show.
  const keepsItsDate =
    editItem?.expiresAt &&
    !shelfLifeTouched &&
    form.name.trim() === editItem.name &&
    form.locationId === editItem.locationId;
  const previewDate = (() => {
    if (!previewDays) return null;
    const date = keepsItsDate ? asDate(editItem.expiresAt) : new Date();
    if (!keepsItsDate) date.setDate(date.getDate() + previewDays);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  })();

  return (
    <Modal show={show} onHide={onHide} centered size="md" scrollable>
      <Modal.Header closeButton className="border-0 pb-0">
        <Modal.Title>{isEditing ? `Edit ${editItem.name}` : 'Add food'}</Modal.Title>
      </Modal.Header>

      <Form onSubmit={handleSubmit} onKeyDown={handleKeyDown} noValidate autoComplete="off">
        <Modal.Body className="pt-3" ref={bodyRef}>
          {error && (
            <Alert variant="danger" className="py-2">
              {error}
            </Alert>
          )}

          {/* Name */}
          <Form.Group className="mb-3" controlId="item-name">
            <Form.Label className="fw-semibold">
              Name <span className="text-danger">*</span>
            </Form.Label>
            <Form.Control
              type="text"
              name="kitchen-item"
              placeholder='e.g. "Chicken Breast" or "Whole Milk"'
              value={form.name}
              onChange={handleNameChange}
              autoFocus={autoFocusName}
              maxLength={80}
              {...NO_AUTOFILL}
              autoCorrect="off"
              autoCapitalize="words"
              spellCheck={false}
              enterKeyHint="next"
            />
          </Form.Group>

          {/* Staple */}
          <Form.Group className="mb-3" controlId="item-always-have">
            <Form.Check
              type="switch"
              label="I always have this"
              checked={form.alwaysHave}
              onChange={(e) => setForm((prev) => ({ ...prev, alwaysHave: e.target.checked }))}
            />
            <Form.Text className="text-muted">
              For salt, spices, bouillon and the like. It never goes on the shopping list, cooking
              doesn&rsquo;t use it up, and it has no expiry date.
            </Form.Text>
            {form.alwaysHave && (
              <Form.Control
                className="mt-2"
                type="text"
                placeholder='Also counts as, e.g. "chicken broth, chicken stock"'
                aria-label="Also counts as"
                name="kitchen-also-covers"
                value={form.alsoCovers}
                onChange={handleChange('alsoCovers')}
                maxLength={300}
                {...NO_AUTOFILL}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="next"
              />
            )}
          </Form.Group>

          {/* Quantity + Unit */}
          <Row className="mb-3">
            <Col xs={5}>
              <Form.Group controlId="item-quantity">
                <Form.Label className="fw-semibold">
                  Amount {!form.alwaysHave && <span className="text-danger">*</span>}
                </Form.Label>
                <Form.Control
                  type="text"
                  inputMode="decimal"
                  name="kitchen-quantity"
                  placeholder={form.alwaysHave ? 'optional' : 'e.g. 2'}
                  value={
                    purchases.length && !form.alwaysHave
                      ? String(Math.round(purchaseTotal * 100) / 100)
                      : form.quantity
                  }
                  onChange={handleChange('quantity')}
                  readOnly={purchases.length > 0 && !form.alwaysHave}
                  maxLength={12}
                  {...NO_AUTOFILL}
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                />
              </Form.Group>
            </Col>
            <Col xs={7}>
              <Form.Group controlId="item-unit">
                <Form.Label className="fw-semibold">Counted in</Form.Label>
                <Form.Select value={form.unit} onChange={handleChange('unit')}>
                  {(UNIT_OPTIONS.includes(form.unit)
                    ? UNIT_OPTIONS
                    : [form.unit, ...UNIT_OPTIONS]
                  ).map((u) => (
                    <option key={u} value={u}>
                      {u || 'each'}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>
            </Col>
          </Row>

          {purchases.length > 0 && !form.alwaysHave ? (
            <fieldset className="mb-3" data-testid="purchase-editor">
              <legend className="fw-semibold fs-6 mb-1">Purchases</legend>
              <Form.Text className="d-block mb-2">
                Each one keeps its own use-by date. The amount above adds them up.
              </Form.Text>
              {purchases.map((purchase, index) => (
                <div
                  key={index}
                  className="d-flex align-items-end gap-2 mb-2"
                  role="group"
                  aria-label={boughtLabel(purchase.addedAt)}
                >
                  <Form.Group controlId={`purchase-${index}-amount`} style={{ width: '6.5rem' }}>
                    <Form.Label className="small mb-1">{boughtLabel(purchase.addedAt)}</Form.Label>
                    <Form.Control
                      type="text"
                      inputMode="decimal"
                      aria-label={`Amount, ${boughtLabel(purchase.addedAt).toLowerCase()}`}
                      value={purchase.quantity}
                      onChange={handlePurchase(index, 'quantity')}
                      maxLength={12}
                      {...NO_AUTOFILL}
                    />
                  </Form.Group>
                  <Form.Group controlId={`purchase-${index}-date`} className="flex-grow-1">
                    <Form.Label className="small mb-1">Use by</Form.Label>
                    <Form.Control
                      type="date"
                      value={purchase.date}
                      onChange={handlePurchase(index, 'date')}
                    />
                  </Form.Group>
                  <Button
                    variant="light"
                    aria-label={`Remove the purchase ${boughtLabel(purchase.addedAt).toLowerCase()}`}
                    onClick={() => removePurchase(index)}
                    style={{ color: 'var(--mkh-danger-text)' }}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </fieldset>
          ) : null}

          {/* Storage Location */}
          <Form.Group className="mb-3" controlId="item-location">
            <Form.Label className="fw-semibold">
              Kept in <span className="text-danger">*</span>
            </Form.Label>
            {locations.length === 0 ? (
              <Alert variant="warning" className="py-2 mb-0">
                You have no place to keep food yet. Add one in Settings first.
              </Alert>
            ) : (
              <Form.Select
                value={form.locationId}
                onChange={(e) => handleLocationChange(e.target.value)}
              >
                <option value="">Pick a place</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.label}
                  </option>
                ))}
              </Form.Select>
            )}
          </Form.Group>

          {/* Shelf Life Override — a staple has no expiry date */}
          {!form.alwaysHave && (
            <Form.Group className="mb-1" controlId="item-shelf-life">
              <Form.Label className="fw-semibold">Keeps for, in days</Form.Label>
              <Form.Control
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                name="kitchen-shelf-life"
                placeholder={
                  form.locationType
                    ? `Default: ${resolveShelfLifeDays(form.name, form.locationType)}`
                    : 'Pick a place first'
                }
                value={form.shelfLifeDays}
                onChange={handleShelfLifeChange}
                maxLength={5}
                disabled={!form.locationType}
                {...NO_AUTOFILL}
                enterKeyHint="next"
              />
              {/* Always one line tall, so the form below does not jump when the
                  date first appears. */}
              <Form.Text className="text-muted d-block" style={{ minHeight: '1.5em' }}>
                {previewDate ? (
                  <>
                    Use by <strong>{previewDate}</strong>
                  </>
                ) : (
                  'Pick a place and the use-by date is worked out for you.'
                )}
              </Form.Text>
            </Form.Group>
          )}

          <hr style={{ borderColor: 'var(--mkh-border-light)' }} />

          {/* Notes */}
          <Form.Group className="mb-3" controlId="item-notes">
            <Form.Label className="fw-semibold">Notes</Form.Label>
            <Form.Control
              as="textarea"
              rows={2}
              name="kitchen-notes"
              {...NO_AUTOFILL}
              autoCapitalize="sentences"
              placeholder='e.g. "Organic, from Costco"'
              value={form.notes}
              onChange={handleChange('notes')}
              maxLength={200}
            />
          </Form.Group>

          {/* Price + Store (optional, for purchase history) */}
          {!isEditing && (
            <Row className="mb-1">
              <Col xs={5}>
                <Form.Group controlId="item-price">
                  <Form.Label className="fw-semibold">Price ($)</Form.Label>
                  <Form.Control
                    type="text"
                    inputMode="decimal"
                    name="kitchen-price"
                    placeholder="e.g. 8.99"
                    value={form.price}
                    onChange={handleChange('price')}
                    maxLength={10}
                    {...NO_AUTOFILL}
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="next"
                  />
                </Form.Group>
              </Col>
              <Col xs={7}>
                <Form.Group controlId="item-store">
                  <Form.Label className="fw-semibold">Store</Form.Label>
                  <Form.Control
                    type="text"
                    name="kitchen-store"
                    placeholder='e.g. "Costco"'
                    value={form.store}
                    onChange={handleChange('store')}
                    maxLength={50}
                    {...NO_AUTOFILL}
                    autoCorrect="off"
                    autoCapitalize="words"
                    spellCheck={false}
                    enterKeyHint="go"
                  />
                </Form.Group>
              </Col>
            </Row>
          )}
          {!isEditing && onImport && (
            <Button variant="link" className="px-0 mt-2" onClick={onImport} disabled={saving}>
              Import a spreadsheet instead
            </Button>
          )}
        </Modal.Body>

        <Modal.Footer className="border-0 pt-0">
          {isEditing && onRemove && (
            <Button
              variant="link"
              className="me-auto text-danger px-0"
              onClick={async () => {
                const result = await onRemove(editItem);
                if (result?.success === false) setError(result.error);
              }}
              disabled={saving}
            >
              Take it off
            </Button>
          )}
          <Button variant="light" onClick={onHide} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={saving || locations.length === 0}>
            {saving ? 'Saving…' : isEditing ? 'Save' : 'Add it'}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default AddItemModal;
