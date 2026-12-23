// src/cookbook/RecipeMenuSheet.jsx
// Everything else you can do with a recipe, behind the three dots.

import React, { useState } from 'react';
import {
  ChefHat,
  ExternalLink,
  Image,
  Layers,
  Pencil,
  Share2,
  Soup,
  Sparkles,
  Trash2,
} from 'lucide-react';

import Sheet from '../components/Common/Sheet';
import MoveToDish from '../dishes/MoveToDish';
import { hostOf } from './RecipePages';
import { shareRecipe } from './shareRecipe';

const RecipeMenuSheet = ({
  recipe,
  dish,
  dishes = [],
  kitchen = true,
  mayEdit,
  mayDelete = mayEdit,
  onHide,
  onCook,
  onEdit,
  onDelete,
  onOpenDish,
  onMoveDish,
  onMoveNewDish,
  onUseAsCover,
  onAsk,
}) => {
  const host = hostOf(recipe.sourceUrl);
  const cooked = Number(recipe.timesCooked) || 0;
  const [shareNote, setShareNote] = useState('');
  const share = async () => {
    setShareNote('Making the PDF…');
    try {
      const result = await shareRecipe(recipe);
      setShareNote(
        result === 'saved'
          ? 'PDF saved. The link is copied too.'
          : result === 'shared'
            ? 'Shared.'
            : ''
      );
    } catch {
      setShareNote('Could not make the PDF. Try again.');
    }
  };
  const then = (work) => () => {
    onHide();
    work();
  };
  return (
    <Sheet show onHide={onHide} title={recipe.name}>
      <div className="rows">
        {kitchen && onCook && (
          <button type="button" onClick={then(() => onCook(recipe))}>
            <ChefHat size={20} aria-hidden="true" />
            <span>
              I cooked this
              <small>
                {cooked ? `${cooked} ${cooked === 1 ? 'time' : 'times'} so far` : 'Not yet'}
              </small>
            </span>
          </button>
        )}
        <button type="button" onClick={share} data-testid="share-recipe">
          <Share2 size={20} aria-hidden="true" />
          <span>
            Share
            <small>{shareNote || 'A PDF and a link to it in KitchenHub'}</small>
          </span>
        </button>
        {mayEdit && onEdit && (
          <button type="button" onClick={then(() => onEdit(recipe))}>
            <Pencil size={20} aria-hidden="true" />
            <span>
              Edit
              <small>Ingredients, steps, photo, tags</small>
            </span>
          </button>
        )}
        {dish && onOpenDish && (
          <button type="button" onClick={then(() => onOpenDish(dish))}>
            <Soup size={20} aria-hidden="true" />
            <span>
              {dish.recipes.length > 1
                ? `One of ${dish.recipes.length} ${dish.name} recipes`
                : `Dish: ${dish.name}`}
              <small>
                {dish.recipes.length > 1 ? 'See them side by side' : 'The only one so far'}
              </small>
            </span>
          </button>
        )}
        {recipe.imageUrl && dish && onUseAsCover && dish.coverRecipeId !== recipe.id && (
          <button type="button" onClick={then(() => onUseAsCover(dish, recipe))}>
            <Image size={20} aria-hidden="true" />
            <span>Use as dish cover</span>
          </button>
        )}
        {onAsk && (
          <button type="button" onClick={then(onAsk)}>
            <Sparkles size={20} aria-hidden="true" />
            <span>
              Ask KitchenHub
              <small>Plan a dinner, add groceries, use things up</small>
            </span>
          </button>
        )}
        {host && (
          <a href={recipe.sourceUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={20} aria-hidden="true" />
            <span>
              Open the original
              <small>{host}</small>
            </span>
          </a>
        )}
      </div>
      {onMoveDish && dishes.length > 0 && (
        <>
          <h3>
            <Layers size={16} aria-hidden="true" /> Belongs with another dish?
          </h3>
          <MoveToDish
            recipe={recipe}
            dish={dish}
            dishes={dishes}
            onMove={(r, to) => {
              onHide();
              return onMoveDish(r, to);
            }}
            onMoveNew={(r, name) => {
              onHide();
              return onMoveNewDish(r, name);
            }}
          />
        </>
      )}
      {mayDelete && onDelete && (
        <div className="rows rows--last">
          <button type="button" className="is-danger" onClick={then(() => onDelete(recipe))}>
            <Trash2 size={20} aria-hidden="true" />
            <span>Delete</span>
          </button>
        </div>
      )}
    </Sheet>
  );
};

export default RecipeMenuSheet;
