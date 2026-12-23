// src/dishes/DishPlate.jsx
// A dish as what it is: a plate. One recipe is one plate; more of them make a
// stack, up to four high.

import React from 'react';
import { UtensilsCrossed } from 'lucide-react';

import { recipePhoto } from '../cookbook/RecipePages';
import { dishCover } from './dishLogic';

const DishPlate = ({ dish, large = false }) => {
  const url = dishCover(dish).images[0]?.url || dish.recipes.map(recipePhoto).find(Boolean);
  const high = Math.min(4, dish.recipes.length);
  return (
    <span className={`dish-plate dish-plate--${high}${large ? ' dish-plate--large' : ''}`}>
      {url ? (
        <img src={url} alt="" loading="lazy" decoding="async" draggable="false" />
      ) : (
        <span>
          <UtensilsCrossed size={large ? 44 : 30} strokeWidth={1.5} aria-hidden="true" />
        </span>
      )}
    </span>
  );
};

export default DishPlate;
