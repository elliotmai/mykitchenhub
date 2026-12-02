// src/components/Settings/PrepReminderSettings.jsx
// Settings → Prep reminders: phone pings when a planned dinner needs
// something done ahead (thaw, marinate, make ahead) and when to start
// cooking. Sent through Hive's phone notifications
// (netlify/lib/prepReminders.mjs).
//
// Saved on the profile as preferences.prepReminders { enabled, dinnerTime }.
// Until the cook changes anything: on, eating at 6:30.

import { useEffect, useState } from 'react';
import { Alert, Button, Form, Spinner } from 'react-bootstrap';
import { ExternalLink } from 'lucide-react';

import { useAuth } from '../../hooks/useAuth';
import { HIVE_ORIGIN } from '../../backend/supabase';
import { PREP_REMINDER_DEFAULTS, readPrepReminderPrefs } from '../../utils/prepReminders';
import SettingsRow from './SettingsRow';

const PrepReminderSettings = () => {
  const { userProfile, updateUserProfile } = useAuth();
  const prefs = readPrepReminderPrefs(userProfile);
  const [draft, setDraft] = useState(prefs);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);

  // A save elsewhere (another device, another tab) reseeds the form.
  useEffect(() => {
    setDraft(prefs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.enabled, prefs.dinnerTime]);

  const set = (patch) => {
    setStatus(null);
    setDraft((current) => ({ ...current, ...patch }));
  };
  const dirty = draft.enabled !== prefs.enabled || draft.dinnerTime !== prefs.dinnerTime;

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    const result = await updateUserProfile({
      preferences: {
        ...(userProfile?.preferences || {}),
        prepReminders: {
          enabled: draft.enabled,
          dinnerTime: draft.dinnerTime || PREP_REMINDER_DEFAULTS.dinnerTime,
        },
      },
    });
    setSaving(false);
    setStatus(
      result?.success
        ? { variant: 'success', text: 'Saved.' }
        : { variant: 'danger', text: result?.error || 'Could not save. Try again.' }
    );
  };

  return (
    <Form onSubmit={save} data-testid="prep-reminder-settings">
      <SettingsRow
        title="Remind me about dinner prep"
        hint="A ping the evening before to thaw, marinate or soak, on the day a make-ahead job fits, and when it is time to start cooking."
        control={
          <Form.Check
            type="switch"
            id="settings-prep-reminders"
            aria-label="Remind me about dinner prep"
            checked={draft.enabled}
            onChange={(e) => set({ enabled: e.target.checked })}
          />
        }
      />

      <SettingsRow
        title="Dinner time"
        hint="When you usually eat. The start-cooking reminder counts back from it."
        control={
          <Form.Control
            type="time"
            aria-label="Dinner time"
            value={draft.dinnerTime}
            disabled={!draft.enabled}
            onChange={(e) => set({ dinnerTime: e.target.value })}
            className="settings-time"
          />
        }
      />

      <SettingsRow
        title="Get them on your phone"
        hint="They come through Hive's phone notifications. Set those up once in Hive: Settings, then Phone notifications."
        control={
          <Button
            as="a"
            href={`${HIVE_ORIGIN}/`}
            target="_blank"
            rel="noreferrer"
            variant="outline-secondary"
            size="sm"
          >
            Open Hive
            <ExternalLink size={14} className="ms-1" aria-hidden="true" />
          </Button>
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
            'Save prep reminders'
          )}
        </Button>
      </div>
    </Form>
  );
};

export default PrepReminderSettings;
