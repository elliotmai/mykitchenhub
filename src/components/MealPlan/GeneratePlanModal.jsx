// src/components/MealPlan/GeneratePlanModal.jsx
// "Plan my week": what kinds of food, any restrictions, how many people eat
// each day, which days to skip, and whether to look for new recipes with AI.
//
// Every choice starts from the cook's defaults in Settings → Meal planning
// (2 servings and no restrictions until they change it). The plan itself is
// built by useMealPlan().generatePlan, from the household's recipes and
// kitchen, staples included.

import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Form, Modal, Spinner } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { Plus, Settings as SettingsIcon, Sparkles } from 'lucide-react';

import {
  FOOD_KIND_OPTIONS,
  RESTRICTION_OPTIONS,
  clampServings,
  parseAvoid,
} from '../../config/mealPlanOptions';
import { fromDayKey } from '../../hooks/useMealPlan';
import ChoiceChips from './ChoiceChips';
import ServingsStepper from './ServingsStepper';
import './GeneratePlanModal.css';

/** The dinner already on a day that a new plan would leave alone, if any. */
const keptDinner = (entries = []) =>
  entries.find(
    (entry) => entry.mealType === 'dinner' && entry.status !== 'skipped' && entry.source !== 'ai'
  ) || null;

/** An earlier generated dinner that planning this day again would replace. */
const replacedDinner = (entries = []) =>
  entries.find(
    (entry) => entry.mealType === 'dinner' && entry.source === 'ai' && entry.status !== 'cooked'
  ) || null;

const seedDays = (weekDays, entriesByDay, prefs) =>
  Object.fromEntries(
    weekDays.map((day) => {
      const weekday = fromDayKey(day.key).getDay();
      const kept = keptDinner(entriesByDay[day.key]);
      return [
        day.key,
        {
          servings: prefs.defaultServings,
          restrictions: [],
          cook: !kept && !day.isPast && !prefs.skipWeekdays.includes(weekday),
        },
      ];
    })
  );

/**
 * A day's own restrictions, on top of the week's: "+ Restriction" until one is
 * picked, then what was picked. Opens a row of chips under the day.
 */
const DayRestrictions = ({
  day,
  selected,
  weekRestrictions,
  open,
  onToggle,
  onChange,
  disabled,
}) => {
  const options = RESTRICTION_OPTIONS.filter((o) => !weekRestrictions.includes(o.id));
  if (!options.length) return null;
  const labels = RESTRICTION_OPTIONS.filter((o) => selected.includes(o.id)).map((o) => o.label);
  const panelId = `plan-day-${day.key}-restrictions`;
  return (
    <div className="plan-day__more">
      <button
        type="button"
        className={`plan-day__more-btn${labels.length ? ' plan-day__more-btn--set' : ''}`}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Restrictions for ${day.label}${labels.length ? `: ${labels.join(', ')}` : ''}`}
        onClick={onToggle}
        disabled={disabled}
      >
        {labels.length ? (
          labels.join(', ')
        ) : (
          <>
            <Plus size={14} aria-hidden="true" /> Restriction
          </>
        )}
      </button>
      {open && (
        <div id={panelId} className="plan-day__more-panel">
          <p className="plan-section__hint mb-2">Just for {day.label}, on top of the week’s.</p>
          <ChoiceChips
            options={options}
            selected={selected}
            onChange={onChange}
            label={`Restrictions on ${day.label}`}
            idPrefix={`plan-day-${day.key}-restriction`}
          />
        </div>
      )}
    </div>
  );
};

const GeneratePlanModal = ({ show, onHide, onGenerate, weekDays, entriesByDay, prefs }) => {
  const [days, setDays] = useState({});
  const [kinds, setKinds] = useState([]);
  const [restrictions, setRestrictions] = useState([]);
  // The day whose own restrictions are showing, if any. One at a time keeps
  // the list short on a phone.
  const [openDay, setOpenDay] = useState(null);
  const [avoid, setAvoid] = useState('');
  const [useAI, setUseAI] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');

  // Seeded each time the dialog opens, so it always starts from the defaults
  // and from the week actually on screen.
  useEffect(() => {
    if (!show) return;
    setDays(seedDays(weekDays, entriesByDay, prefs));
    setKinds(prefs.kinds);
    setRestrictions(prefs.restrictions);
    setAvoid(prefs.avoid.join(', '));
    setUseAI(prefs.useAI);
    setOpenDay(null);
    setProgress('');
    setError('');
    // entriesByDay changes as meals land; reseeding mid-edit would undo the
    // cook's choices, so only the week and the dialog opening count.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, weekDays, prefs]);

  const cookingDays = useMemo(
    () => weekDays.filter((day) => days[day.key]?.cook && !keptDinner(entriesByDay[day.key])),
    [weekDays, days, entriesByDay]
  );

  const setDay = (key, patch) =>
    setDays((current) => ({ ...current, [key]: { ...current[key], ...patch } }));

  const setAllServings = (servings) =>
    setDays((current) =>
      Object.fromEntries(
        Object.entries(current).map(([key, value]) => [key, { ...value, servings }])
      )
    );

  const allServings = useMemo(() => {
    const values = cookingDays.map((day) => days[day.key]?.servings);
    return values.length && values.every((v) => v === values[0]) ? values[0] : null;
  }, [cookingDays, days]);

  const submit = async (event) => {
    event.preventDefault();
    if (busy || !cookingDays.length) return;
    setBusy(true);
    setError('');
    const choices = {
      days: Object.fromEntries(
        weekDays.map((day) => [
          day.key,
          {
            servings: clampServings(days[day.key]?.servings, prefs.defaultServings),
            skip: !days[day.key]?.cook,
            // Only what the day adds; the week's restrictions apply anyway.
            restrictions: (days[day.key]?.restrictions || []).filter(
              (id) => !restrictions.includes(id)
            ),
          },
        ])
      ),
      kinds,
      restrictions,
      avoid: parseAvoid(avoid),
      defaultServings: prefs.defaultServings,
      useAI,
    };
    const result = await onGenerate(choices, { onProgress: setProgress });
    setBusy(false);
    setProgress('');
    if (!result?.success) {
      setError(result?.error || 'Could not plan the week. Try again.');
      return;
    }
    onHide(result);
  };

  return (
    <Modal
      show={show}
      onHide={() => !busy && onHide(null)}
      centered
      scrollable
      size="lg"
      className="plan-modal"
      aria-labelledby="plan-modal-title"
    >
      <Form onSubmit={submit}>
        <Modal.Header closeButton={!busy}>
          <Modal.Title id="plan-modal-title" style={{ fontSize: 'var(--mkh-font-size-lg)' }}>
            Plan my week
          </Modal.Title>
        </Modal.Header>

        <Modal.Body className="d-flex flex-column gap-4">
          <section aria-labelledby="plan-days-heading">
            <div className="plan-section__head">
              <h3 id="plan-days-heading" className="plan-section__title">
                Days and servings
              </h3>
              <div className="plan-section__aside">
                <span className="text-muted small">Every day</span>
                <ServingsStepper
                  value={allServings ?? prefs.defaultServings}
                  onChange={setAllServings}
                  disabled={busy || !cookingDays.length}
                  label="Servings every day"
                />
              </div>
            </div>

            <ul className="plan-days">
              {weekDays.map((day) => {
                const state = days[day.key] || { servings: prefs.defaultServings, cook: false };
                const kept = keptDinner(entriesByDay[day.key]);
                const replaced = !kept && state.cook ? replacedDinner(entriesByDay[day.key]) : null;
                const id = `plan-day-${day.key}`;
                return (
                  <li
                    key={day.key}
                    className={`plan-day${state.cook && !kept ? '' : ' plan-day--off'}`}
                  >
                    <Form.Check
                      type="switch"
                      id={id}
                      className="plan-day__toggle"
                      checked={Boolean(state.cook && !kept)}
                      disabled={busy || Boolean(kept)}
                      onChange={(e) => setDay(day.key, { cook: e.target.checked })}
                      label={
                        <span className="plan-day__label">
                          <strong>{day.label}</strong>{' '}
                          <span className="text-muted">
                            {day.dayOfMonth} {day.monthLabel}
                          </span>
                        </span>
                      }
                    />
                    <span className="plan-day__status small">
                      {kept
                        ? `Already planned: ${kept.recipeName}`
                        : !state.cook
                          ? 'Skip'
                          : replaced
                            ? `Replaces ${replaced.recipeName}`
                            : ''}
                    </span>
                    {state.cook && !kept && (
                      <ServingsStepper
                        value={state.servings}
                        onChange={(servings) => setDay(day.key, { servings })}
                        disabled={busy}
                        label={`Servings on ${day.label}`}
                      />
                    )}
                    {state.cook && !kept && (
                      <DayRestrictions
                        day={day}
                        selected={(state.restrictions || []).filter(
                          (r) => !restrictions.includes(r)
                        )}
                        weekRestrictions={restrictions}
                        open={openDay === day.key}
                        onToggle={() => setOpenDay(openDay === day.key ? null : day.key)}
                        onChange={(list) => setDay(day.key, { restrictions: list })}
                        disabled={busy}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="plan-kinds-heading">
            <h3 id="plan-kinds-heading" className="plan-section__title">
              What kinds of food?
            </h3>
            <p className="plan-section__hint">Pick any, or none for a bit of everything.</p>
            <ChoiceChips
              options={FOOD_KIND_OPTIONS}
              selected={kinds}
              onChange={setKinds}
              label="Kinds of food"
              idPrefix="plan-kind"
            />
          </section>

          <section aria-labelledby="plan-restrictions-heading">
            <h3 id="plan-restrictions-heading" className="plan-section__title">
              Restrictions
            </h3>
            <p className="plan-section__hint">
              Uses the meat and allergen labels on your recipes. Every meal will follow all of them.
              For a guest on one night, use “Restriction” on that day instead.
            </p>
            <ChoiceChips
              options={RESTRICTION_OPTIONS}
              selected={restrictions}
              onChange={setRestrictions}
              label="Restrictions"
              idPrefix="plan-restriction"
            />
            <Form.Group controlId="plan-avoid" className="mt-3">
              <Form.Label className="small mb-1">Leave out these ingredients</Form.Label>
              <Form.Control
                value={avoid}
                onChange={(e) => setAvoid(e.target.value)}
                placeholder="mushrooms, olives"
                disabled={busy}
              />
            </Form.Group>
          </section>

          <section className="plan-ai">
            <Form.Check
              type="checkbox"
              id="plan-use-ai"
              checked={useAI}
              disabled={busy}
              onChange={(e) => setUseAI(e.target.checked)}
              label={
                <span>
                  <strong className="d-inline-flex align-items-center gap-1">
                    <Sparkles size={16} aria-hidden="true" /> Find new recipes with AI
                  </strong>
                  <span className="d-block small text-muted">
                    Mixes a few new dinners in with yours and saves them to your recipes, tagged “ai
                    suggested”. Takes a minute or two.
                  </span>
                </span>
              }
            />
          </section>

          {progress && (
            <Alert variant="info" className="mb-0 d-flex align-items-center gap-2" role="status">
              <Spinner animation="border" size="sm" /> {progress}
            </Alert>
          )}
          {error && (
            <Alert variant="danger" className="mb-0">
              {error}
            </Alert>
          )}
        </Modal.Body>

        <Modal.Footer className="plan-modal__footer">
          <Link
            to="/settings#meal-planning"
            className="plan-modal__defaults small"
            onClick={() => !busy && onHide(null)}
          >
            <SettingsIcon size={14} aria-hidden="true" /> Change defaults
          </Link>
          <div className="d-flex gap-2">
            <Button variant="light" onClick={() => onHide(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={busy || !cookingDays.length}>
              {busy ? (
                <>
                  <Spinner animation="border" size="sm" className="me-2" />
                  Planning…
                </>
              ) : (
                `Plan ${cookingDays.length} ${cookingDays.length === 1 ? 'dinner' : 'dinners'}`
              )}
            </Button>
          </div>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default GeneratePlanModal;
