// src/components/Settings/MealPlanSettings.jsx
// Settings → Meal planning: the defaults "Plan my week" starts from.
//
// Saved on the profile as preferences.mealPlan (see src/config/mealPlanOptions.js).
// Until the cook changes anything: 2 servings, no restrictions, any kind of
// food, no skipped days, AI off.

import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Form, Spinner } from 'react-bootstrap';
import { Link } from 'react-router-dom';

import {
  FOOD_KIND_OPTIONS,
  MEAL_PLAN_DEFAULTS,
  RESTRICTION_OPTIONS,
  WEEKDAY_LABELS,
  parseAvoid,
} from '../../config/mealPlanOptions';
import useMealPlanPrefs from '../../hooks/useMealPlanPrefs';
import ChoiceChips from '../MealPlan/ChoiceChips';
import ServingsStepper from '../MealPlan/ServingsStepper';
import SettingsRow from './SettingsRow';

// Monday first, the way the meal plan board shows a week.
const WEEKDAY_OPTIONS = [1, 2, 3, 4, 5, 6, 0].map((day) => ({
  id: String(day),
  label: WEEKDAY_LABELS[day].slice(0, 3),
}));

const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

const MealPlanSettings = () => {
  const { prefs, savePrefs } = useMealPlanPrefs();
  const [draft, setDraft] = useState(prefs);
  const [avoidText, setAvoidText] = useState(prefs.avoid.join(', '));
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);

  // A save elsewhere (another device, another tab) reseeds the form.
  useEffect(() => {
    setDraft(prefs);
    setAvoidText(prefs.avoid.join(', '));
  }, [prefs]);

  const set = (patch) => {
    setStatus(null);
    setDraft((current) => ({ ...current, ...patch }));
  };

  const next = useMemo(() => ({ ...draft, avoid: parseAvoid(avoidText) }), [draft, avoidText]);
  const dirty =
    next.defaultServings !== prefs.defaultServings ||
    next.useAI !== prefs.useAI ||
    !sameList(next.restrictions, prefs.restrictions) ||
    !sameList(next.kinds, prefs.kinds) ||
    !sameList(next.avoid, prefs.avoid) ||
    !sameList(next.skipWeekdays, prefs.skipWeekdays);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    const result = await savePrefs(next);
    setSaving(false);
    setStatus(
      result?.success
        ? { variant: 'success', text: 'Saved. “Plan my week” will start from these.' }
        : { variant: 'danger', text: result?.error || 'Could not save. Try again.' }
    );
  };

  const reset = () => {
    setStatus(null);
    setDraft({ ...MEAL_PLAN_DEFAULTS });
    setAvoidText('');
  };

  return (
    <Form onSubmit={save} data-testid="meal-plan-settings">
      <SettingsRow
        title="Servings per day"
        hint="How many people dinner feeds. You can still change any day when you plan."
        control={
          <ServingsStepper
            value={draft.defaultServings}
            onChange={(defaultServings) => set({ defaultServings })}
            label="Default servings"
          />
        }
      />

      <SettingsRow
        title="Restrictions"
        hint="Every planned meal follows all of these. They use the meat and allergen labels on your recipes."
        stacked
      >
        <ChoiceChips
          options={RESTRICTION_OPTIONS}
          selected={draft.restrictions}
          onChange={(restrictions) => set({ restrictions })}
          label="Default restrictions"
          idPrefix="settings-restriction"
        />
      </SettingsRow>

      <SettingsRow
        title="Ingredients to leave out"
        hint="Separate with commas. Recipes that use any of them are skipped."
        stacked
      >
        <Form.Control
          aria-label="Ingredients to leave out"
          value={avoidText}
          onChange={(e) => {
            setStatus(null);
            setAvoidText(e.target.value);
          }}
          placeholder="mushrooms, olives"
        />
      </SettingsRow>

      <SettingsRow
        title="Favourite kinds of food"
        hint="Picked for you each time. Leave them all off for a bit of everything."
        stacked
      >
        <ChoiceChips
          options={FOOD_KIND_OPTIONS}
          selected={draft.kinds}
          onChange={(kinds) => set({ kinds })}
          label="Favourite kinds of food"
          idPrefix="settings-kind"
        />
      </SettingsRow>

      <SettingsRow
        title="Days you usually skip"
        hint="Eating out on Fridays? These start switched off. You can turn any back on when you plan."
        stacked
      >
        <ChoiceChips
          options={WEEKDAY_OPTIONS}
          selected={draft.skipWeekdays.map(String)}
          onChange={(ids) => set({ skipWeekdays: ids.map(Number).sort() })}
          label="Days you usually skip"
          idPrefix="settings-skip"
        />
      </SettingsRow>

      <SettingsRow
        title="Find new recipes with AI"
        hint="Start with the AI box ticked, so a few new dinners are mixed in with yours each week."
        control={
          <Form.Check
            type="switch"
            id="settings-meal-ai"
            aria-label="Find new recipes with AI by default"
            checked={draft.useAI}
            onChange={(e) => set({ useAI: e.target.checked })}
          />
        }
      />

      {status && (
        <Alert variant={status.variant} className="py-2 mt-3 mb-0" role="status">
          {status.text}
        </Alert>
      )}

      <div className="settings-actions">
        <Button type="submit" variant="primary" disabled={saving || !dirty}>
          {saving ? (
            <>
              <Spinner size="sm" className="me-2" />
              Saving…
            </>
          ) : (
            'Save meal planning'
          )}
        </Button>
        <Button variant="link" className="text-muted" onClick={reset} disabled={saving}>
          Reset to defaults
        </Button>
        <Link to="/meal-plan" className="ms-auto small align-self-center">
          Go to the meal plan
        </Link>
      </div>
    </Form>
  );
};

export default MealPlanSettings;
