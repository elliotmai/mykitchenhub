/*
 * POST /api/eventTheme { eventName, style, renameDishes, cards }
 *   → { theme, cards } a look for an event's printed cards (netlify/lib/eventTheme.mjs).
 * Needs a signed-in cook.
 */
import { callable } from '../lib/kitchen.mjs';
import { themeForEvent } from '../lib/eventTheme.mjs';

export default async (req) =>
  callable(({ data }) => themeForEvent(data || {}), { needsKitchen: false })(req);

export const config = { path: '/api/eventTheme' };
