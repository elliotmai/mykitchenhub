// src/components/Inventory/AddItemModal.jsx
// Modal for adding or editing an inventory item.
// Validates input and calculates expiresAt from locationType + shelfLifeDays.

import React, { useState, useEffect, useRef } from 'react';
import { Modal, Form, Button, Row, Col, Alert } from 'react-bootstrap';
import { Package } from 'lucide-react';
import { resolveShelfLifeDays, isCustomShelfLife, cleanAlsoCovers } from '../../hooks/useInventory';
import { parseAmount } from '../../utils/recipeImport';

const UNIT_OPTIONS = [
  '',
  'lbs',
  'oz',
  'kg',
  'g',
  'cups',
  'fl oz',
  'L',
  'ml',
  'gallons',
  'bushels',
  'pieces',
  'slices',
  'cans',
  'bags',
  'boxes',
  'jars',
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
 */
const AddItemModal = ({ show, onHide, onSave, locations = [], editItem = null }) => {
  const isEditing = Boolean(editItem);

  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Whether the shelf life on screen is the cook's number or ours. An
  // untouched field follows the ingredient + location lookup as they type;
  // a touched one is left exactly as they set it.
  const [shelfLifeTouched, setShelfLifeTouched] = useState(false);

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
    } else {
      setForm(EMPTY_FORM);
      setShelfLifeTouched(false);
    }
    setError('');
  }, [show, editItem]);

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
      setError('Item name is required.');
      return;
    }
    // A staple's amount is not tracked, so a blank quantity is fine: it is
    // stored as 1 (the rules want something positive) and never decremented.
    const qty =
      form.alwaysHave && !String(form.quantity).trim() ? 1 : parseNumberField(form.quantity);
    if (isNaN(qty) || qty <= 0) {
      setError('Quantity must be a number greater than 0.');
      return;
    }
    if (!form.locationId) {
      setError('Please select a storage location.');
      return;
    }
    const shelfLife =
      shelfLifeTouched && String(form.shelfLifeDays).trim()
        ? Number(String(form.shelfLifeDays).trim())
        : undefined;
    if (shelfLife !== undefined && !(Number.isInteger(shelfLife) && shelfLife > 0)) {
      setError('Shelf life must be a whole number of days.');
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

  const previewDate = previewDays
    ? (() => {
        const d = new Date();
        d.setDate(d.getDate() + previewDays);
        return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      })()
    : null;

  return (
    <Modal show={show} onHide={onHide} centered size="md" scrollable>
      <Modal.Header closeButton className="border-0 pb-0">
        <Modal.Title className="d-flex align-items-center gap-2">
          <Package size={20} className="text-primary" />
          {isEditing ? 'Edit Item' : 'Add Inventory Item'}
        </Modal.Title>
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
              Item Name <span className="text-danger">*</span>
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
                  Quantity {!form.alwaysHave && <span className="text-danger">*</span>}
                </Form.Label>
                <Form.Control
                  type="text"
                  inputMode="decimal"
                  name="kitchen-quantity"
                  placeholder={form.alwaysHave ? 'optional' : 'e.g. 2'}
                  value={form.quantity}
                  onChange={handleChange('quantity')}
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
                <Form.Label className="fw-semibold">Unit</Form.Label>
                <Form.Select value={form.unit} onChange={handleChange('unit')}>
                  {UNIT_OPTIONS.map((u) => (
                    <option key={u} value={u}>
                      {u || '— none —'}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>
            </Col>
          </Row>

          {/* Storage Location */}
          <Form.Group className="mb-3" controlId="item-location">
            <Form.Label className="fw-semibold">
              Storage Location <span className="text-danger">*</span>
            </Form.Label>
            {locations.length === 0 ? (
              <Alert variant="warning" className="py-2 mb-0">
                No storage locations found. Add one in Settings first.
              </Alert>
            ) : (
              <Form.Select
                value={form.locationId}
                onChange={(e) => handleLocationChange(e.target.value)}
              >
                <option value="">Select a location…</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.icon ? `${loc.icon} ` : ''}
                    {loc.label} ({loc.type})
                  </option>
                ))}
              </Form.Select>
            )}
          </Form.Group>

          {/* Shelf Life Override — a staple has no expiry date */}
          {!form.alwaysHave && (
            <Form.Group className="mb-1" controlId="item-shelf-life">
              <Form.Label className="fw-semibold">Shelf Life (days)</Form.Label>
              <Form.Control
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                name="kitchen-shelf-life"
                placeholder={
                  form.locationType
                    ? `Default: ${resolveShelfLifeDays(form.name, form.locationType)}`
                    : 'Select a location first'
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
                    📅 Estimated expiry: <strong>{previewDate}</strong>
                  </>
                ) : (
                  'Pick a location to estimate the expiry date.'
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
        </Modal.Body>

        <Modal.Footer className="border-0 pt-0">
          <Button variant="light" onClick={onHide} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={saving || locations.length === 0}>
            {saving ? 'Saving…' : isEditing ? 'Save Changes' : 'Add Item'}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default AddItemModal;
