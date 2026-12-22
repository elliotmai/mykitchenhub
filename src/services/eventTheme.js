// src/services/eventTheme.js
// An AI look for an event's printed tents and menu (netlify/functions/event-theme.mjs).

import { getFunctions, httpsCallable } from '../backend/functions';

/** { theme, dishes: [{ fun, course }] }, one per dish sent, in order. */
export const makeEventTheme = async ({ eventName, style, dishes }) =>
  (await httpsCallable(getFunctions(), 'eventTheme')({ eventName, style, dishes })).data;
