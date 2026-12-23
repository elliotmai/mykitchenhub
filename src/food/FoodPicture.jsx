// src/food/FoodPicture.jsx
// The small picture beside a food's name. Decoration: the name says it all.

import React, { useMemo } from 'react';

import { foodPicture } from './drawFood';
import { foodKind } from './foodKind';

const FoodPicture = ({ item }) => {
  const quantity = Number(item.quantity) || 0;
  const url = useMemo(() => foodPicture(foodKind(item), quantity), [item, quantity]);
  if (!url) return <span className="food-pic" aria-hidden="true" />;
  return <img className={`food-pic${quantity > 0 ? '' : ' is-out'}`} src={url} alt="" />;
};

export default FoodPicture;
