// src/services/eventTheme.js
// An AI look for an event's printed cards, made by netlify/functions/event-theme.mjs.

import { getFunctions, httpsCallable } from '../backend/functions';

/** { theme, cards: [{ title, description }] } for the cards, in order. */
export const themeForEvent = async ({ eventName, style, renameDishes, cards }) =>
  (await httpsCallable(getFunctions(), 'eventTheme')({ eventName, style, renameDishes, cards }))
    .data;
