// src/components/Recipes/RecipeCard.jsx
// One recipe in a list: its picture, name, how long it takes, the star, and
// everything else behind the dots.

import React from 'react';
import { Dropdown } from 'react-bootstrap';
import { MoreHorizontal } from 'lucide-react';

import CoverPlaceholder from '../Common/CoverPlaceholder';
import { minutesLabel } from '../../utils/minutes';
import { recipePhoto } from '../../cookbook/RecipePages';
import { FavoriteButton } from './RecipePersonal';
import { totalTime, canDeleteRecipe } from '../../hooks/useRecipes';

/**
 * @param {object}   recipe   - recipes/{id} document
 * @param {function} onView   - (recipe) => void, open the full view
 * @param {function} [onEdit]
 * @param {function} [onDelete]
 * @param {function} [onCook] - bumps Times Cooked
 * @param {string}   currentUid - the signed-in cook's uid, for the delete guard
 * @param {function} [onToggleFavorite] - the star
 */
const RecipeCard = ({ recipe, onView, onEdit, onDelete, onCook, currentUid, onToggleFavorite }) => {
  if (!recipe) return null;

  const minutes = totalTime(recipe);
  const photo = recipePhoto(recipe);
  const cooked = Number(recipe.timesCooked) || 0;
  // Editing is open to everyone signed in: `recipes` is a shared library, and
  // the rules allow any cook to fix a typo or record a cook on a recipe they
  // did not add. Deleting is not: it needs the cook who actually added it, and
  // the rules refuse anything else. Offering a button that always fails would
  // be worse than offering none.
  const mayEdit = recipe.source === 'user-created' && Boolean(onEdit);
  const mayDelete = canDeleteRecipe(recipe, currentUid) && Boolean(onDelete);
  const facts = [
    minutes !== null && minutesLabel(minutes),
    onCook && cooked > 0 && `Cooked ${cooked}×`,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <article
      className="recipe-card"
      // The whole card opens the recipe (its name is the button, for
      // keyboards); taps on any other button keep their own job.
      onClick={(e) => {
        if (!e.target.closest('button, a, .dropdown-menu')) onView?.(recipe);
      }}
    >
      <div className="recipe-card__pic">
        {photo ? (
          <img src={photo} alt={recipe.name} loading="lazy" decoding="async" />
        ) : (
          <CoverPlaceholder name={recipe.name} />
        )}
        <FavoriteButton recipe={recipe} onToggle={onToggleFavorite} />
      </div>
      <button type="button" className="recipe-card__name" onClick={() => onView?.(recipe)}>
        {recipe.name}
      </button>
      <div className="recipe-card__line">
        <span>{facts}</span>
        {(onCook || mayEdit || mayDelete) && (
          <Dropdown align="end">
            <Dropdown.Toggle
              variant="link"
              bsPrefix="btn"
              aria-label={`More for ${recipe.name}`}
              id={`recipe-more-${recipe.id}`}
            >
              <MoreHorizontal size={20} aria-hidden="true" />
            </Dropdown.Toggle>
            <Dropdown.Menu>
              {onCook && (
                <Dropdown.Item as="button" type="button" onClick={() => onCook(recipe)}>
                  I cooked this
                </Dropdown.Item>
              )}
              {mayEdit && (
                <Dropdown.Item as="button" type="button" onClick={() => onEdit(recipe)}>
                  Edit
                </Dropdown.Item>
              )}
              {mayDelete && (
                <Dropdown.Item
                  as="button"
                  type="button"
                  className="text-danger"
                  onClick={() => onDelete(recipe)}
                >
                  Delete
                </Dropdown.Item>
              )}
            </Dropdown.Menu>
          </Dropdown>
        )}
      </div>
    </article>
  );
};

export default RecipeCard;
