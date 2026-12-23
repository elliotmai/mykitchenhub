// src/food/placeIcons.js
// The picture for a place food is kept.
//
// A place stores an emoji in `icon` (older builds showed it as it is, and
// other apps still may), so each choice keeps its stored character and is
// drawn here with a real icon.

import {
  Beef,
  CakeSlice,
  Car,
  Croissant,
  MapPin,
  Milk,
  Package,
  Refrigerator,
  Snowflake,
  Soup,
} from 'lucide-react';

export const PLACE_ICONS = { fridge: Refrigerator, freezer: Snowflake, pantry: Package };

export const PLACE_ICON_CHOICES = [
  { value: '🧊', label: 'Fridge', Icon: Refrigerator },
  { value: '❄️', label: 'Snowflake', Icon: Snowflake },
  { value: '📦', label: 'Box', Icon: Package },
  { value: '🏺', label: 'Pot', Icon: Soup },
  { value: '🍞', label: 'Bread', Icon: Croissant },
  { value: '🥩', label: 'Meat', Icon: Beef },
  { value: '🧁', label: 'Baking', Icon: CakeSlice },
  { value: '🫙', label: 'Bottles', Icon: Milk },
  { value: '🚗', label: 'Garage', Icon: Car },
  { value: '📍', label: 'Pin', Icon: MapPin },
];

/** The icon chosen for a place, or the one for its kind. */
export const placeIcon = (location) =>
  PLACE_ICON_CHOICES.find((choice) => choice.value === location?.icon)?.Icon ||
  PLACE_ICONS[location?.type] ||
  Package;
