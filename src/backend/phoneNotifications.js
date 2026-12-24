// src/backend/phoneNotifications.js
// Phone notifications are Hive's (through ntfy). KitchenHub only asks Hive for
// this person's private subscribe address, a test, and the switch for
// KitchenHub's own notifications, so nobody has to open Hive to set them up.

import { supabase, HIVE_ORIGIN } from './supabase';

const HIVE_DEV = 'https://dev--fridge-board-7u23.netlify.app';
const onBranchDeploy =
  typeof window !== 'undefined' && /^(dev|sandbox)--/.test(window.location.hostname);
const HIVE = onBranchDeploy ? HIVE_DEV : HIVE_ORIGIN;

async function hive(path, body) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(`${HIVE}${path}`, {
    method: body ? 'POST' : 'GET',
    keepalive: Boolean(body),
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${data.session?.access_token}`,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || 'Notifications are unavailable right now.');
  return out;
}

/** { topic, server, web, app }: where this person's phone subscribes. */
export const mySubscription = () => hive('/api/notify/me');
export const sendTest = () => hive('/api/notify/test', {});
/** { prefs: { apps_off, quiet_start, quiet_end, time_zone } } */
export const myPrefs = () => hive('/api/notify/prefs');
export const savePrefs = (prefs) => hive('/api/notify/prefs', prefs);

export const kitchenOn = (prefs) => !(prefs?.apps_off || []).includes('kitchenhub');
export const withKitchen = (prefs, on) => ({
  ...prefs,
  apps_off: on
    ? (prefs.apps_off || []).filter((a) => a !== 'kitchenhub')
    : [...new Set([...(prefs.apps_off || []), 'kitchenhub'])],
});

/**
 * A notification to everyone else in this person's household, from KitchenHub.
 * Hive holds the quiet hours and the switch, so someone who turned KitchenHub
 * off gets nothing.
 */
export const sendToHousehold = ({ title, message, tags }) =>
  hive('/api/notify', {
    to: 'household',
    app: 'kitchenhub',
    title,
    message,
    click: 'https://kitchen.flyingdoublemranch.com/events',
    tags,
  });
