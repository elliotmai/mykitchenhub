// src/cookbook/TinCard.jsx
// One card out of the recipe tin: the handwriting on one side, the recipe
// typed out on the other. A card with no scan has its ingredients on the
// front and the method on the back, like any index card.

import React, { useEffect, useRef, useState } from 'react';

import { still } from './motion';
import { cardImage } from './RecipeTin';

/**
 * @param {boolean} turned  - showing the back
 * @param {node}    ingredients
 * @param {node}    method
 */
const TinCard = ({ recipe, turned, ingredients, method }) => {
  const image = cardImage(recipe);
  const ref = useRef(null);
  const [ratio, setRatio] = useState(0.64);

  useEffect(() => {
    if (still()) return;
    ref.current?.animate?.(
      [
        { transform: 'translateY(120px) rotateX(-50deg) scale(.7)', opacity: 0.2 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' }
    );
  }, [recipe.id]);

  return (
    <div className="cb-pulled" ref={ref} style={{ '--ratio': ratio }}>
      <div className={`cb-pulled__card${turned ? ' is-turned' : ''}`}>
        <div className="cb-pulled__face" inert={turned ? '' : undefined}>
          {image ? (
            <a href={image} target="_blank" rel="noopener noreferrer">
              <img
                src={image}
                alt={`Handwritten card for ${recipe.name}`}
                draggable="false"
                onLoad={(e) => {
                  const { naturalWidth, naturalHeight } = e.currentTarget;
                  if (naturalWidth) setRatio(naturalHeight / naturalWidth);
                }}
              />
            </a>
          ) : (
            ingredients
          )}
        </div>
        <div className="cb-pulled__face is-back" inert={turned ? undefined : ''}>
          {image ? (
            <div className="cb-pin cb-pin--typed">
              {ingredients}
              {method}
            </div>
          ) : (
            method
          )}
        </div>
      </div>
    </div>
  );
};

export default TinCard;
