// src/components/Settings/PhoneNotificationsRow.jsx
// Settings → Prep reminders → "Get them on your phone": subscribe in the free
// ntfy app from right here, send a test, and switch KitchenHub's pings on or
// off. Hive sends them; nothing here needs a Hive visit.

import { useEffect, useState } from 'react';
import { Alert, Button, Form } from 'react-bootstrap';

import {
  kitchenOn,
  myPrefs,
  mySubscription,
  savePrefs,
  sendTest,
  withKitchen,
} from '../../backend/phoneNotifications';
import SettingsRow from './SettingsRow';

const PhoneNotificationsRow = () => {
  const [sub, setSub] = useState(null);
  const [prefs, setPrefs] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([mySubscription(), myPrefs()])
      .then(([s, p]) => {
        if (live) {
          setSub(s);
          setPrefs(p.prefs);
        }
      })
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, []);

  const flip = async () => {
    setBusy(true);
    try {
      setPrefs((await savePrefs(withKitchen(prefs, !kitchenOn(prefs)))).prefs);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const test = async () => {
    setBusy(true);
    setNote('');
    try {
      const r = await sendTest();
      setNote(
        r.sent ? 'Test sent. Check your phone.' : 'Could not reach your phone. Open in ntfy first.'
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sub.web);
      setNote('Link copied. Keep it private.');
    } catch {
      setNote('Could not copy.');
    }
  };

  return (
    <>
      <SettingsRow
        title="Get them on your phone"
        hint="Uses the free ntfy app, so you don't need to open Hive. Open it once on your phone, then send a test."
        control={
          sub ? (
            <div className="d-flex gap-2 flex-wrap">
              <Button as="a" href={sub.app} size="sm" variant="primary">
                Open in ntfy
              </Button>
              <Button size="sm" variant="outline-secondary" onClick={copy}>
                Copy link
              </Button>
              <Button size="sm" variant="outline-secondary" onClick={test} disabled={busy}>
                Send a test
              </Button>
            </div>
          ) : (
            <span className="text-muted small">{error ? '' : 'Loading…'}</span>
          )
        }
      />
      {prefs && (
        <SettingsRow
          title="Send me KitchenHub notifications"
          hint="Turns every KitchenHub phone notification on or off."
          control={
            <Form.Check
              type="switch"
              id="settings-kitchen-phone"
              aria-label="Send me KitchenHub notifications"
              checked={kitchenOn(prefs)}
              disabled={busy}
              onChange={flip}
            />
          }
        />
      )}
      {(error || note) && (
        <Alert variant={error ? 'danger' : 'success'} className="py-2 mt-2 mb-0" role="status">
          {error || note}
        </Alert>
      )}
    </>
  );
};

export default PhoneNotificationsRow;
