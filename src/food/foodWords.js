// src/food/foodWords.js
// How a food's date and place are said on screen.

import { getDaysUntilExpiration, isStaple, toDate } from '../hooks/useInventory';

/** "today", "tomorrow", "Friday" within the week, "Jan 8" after that. */
export const dayWord = (value) => {
  const date = toDate(value);
  if (!date) return '';
  const days = getDaysUntilExpiration(date);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days > 1 && days < 7) return date.toLocaleDateString('en-US', { weekday: 'long' });
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

/** The line under a name when it has to be eaten soon, else null. */
export const soonLine = (item, within = 5) => {
  if (isStaple(item) || !(Number(item?.quantity) > 0)) return null;
  const days = getDaysUntilExpiration(item?.expiresAt);
  if (days === null || days > within) return null;
  if (days < 0) return `Past its date, ${dayWord(item.expiresAt)}`;
  if (days === 0) return 'Use it today';
  return `Use by ${dayWord(item.expiresAt)}`;
};

/** By when, on its own in a list: "Today", "Friday", "Past its date". */
export const eatBy = (item) => {
  const days = getDaysUntilExpiration(item?.expiresAt);
  if (days === null) return '';
  if (days < 0) return 'Past its date';
  const word = dayWord(item.expiresAt);
  return word[0].toUpperCase() + word.slice(1);
};

/** "carrots, milk and parsley" */
export const andList = (names) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** Food names sit mid-sentence, so "Red bell pepper" is "red bell pepper". */
export const inSentence = (name) => {
  const text = String(name ?? '').trim();
  return /^[A-Z][a-z]/.test(text) && !/^[A-Z][a-z]+(?:'s)?\s[A-Z]/.test(text)
    ? text[0].toLowerCase() + text.slice(1)
    : text;
};

/** "Eggs are", "Milk is" */
export const isAre = (name) => (/[^s]s$/i.test(String(name ?? '').trim()) ? 'are' : 'is');
