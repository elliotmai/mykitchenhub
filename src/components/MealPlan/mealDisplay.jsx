// src/components/MealPlan/mealDisplay.jsx
// Small shared bits for showing a planned meal: its sitting's name and icon,
// and a line on where it came from.

import React from 'react';
import { Apple, Coffee, Sandwich, UtensilsCrossed } from 'lucide-react';

const ICONS = { breakfast: Coffee, lunch: Sandwich, dinner: UtensilsCrossed, snack: Apple };

/** "breakfast" → "Breakfast". */
export const mealTypeLabel = (type) => {
  const t = String(type || 'dinner');
  return t[0].toUpperCase() + t.slice(1);
};

export const MealTypeIcon = ({ type, size = 18 }) => {
  const Icon = ICONS[type] || UtensilsCrossed;
  return <Icon size={size} aria-hidden="true" />;
};

/** Why a meal is on the plan, when it was not put there by hand. */
export const entrySourceNote = (entry) => {
  switch (entry?.source) {
    case 'ai':
      return 'Suggested by the planner';
    case 'hellofresh':
      return 'From your HelloFresh box';
    case 'waste-prevention':
      return 'Uses something about to expire';
    case 'lets-eat':
      return `From Let's Eat${entry.letsEat?.dayName ? `: ${entry.letsEat.dayName}` : ''}`;
    default:
      return null;
  }
};
