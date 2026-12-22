/*
 * POST /api/eventTheme { eventName, style, dishes: [{ name, about }] }
 *   → { theme, dishes: [{ fun, course }] }   (netlify/lib/eventTheme.mjs)
 * For a signed-in person with a kitchen.
 */
import { callable } from '../lib/kitchen.mjs';
import { themeForEvent } from '../lib/eventTheme.mjs';

export default callable(({ data }) => themeForEvent(data));

export const config = { path: '/api/eventTheme' };
