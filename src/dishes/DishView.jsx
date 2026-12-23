// src/dishes/DishView.jsx
// A dish and all of its recipes. Each recipe keeps its own ingredients,
// steps, notes and photo; from here a cook picks the favorite, moves a
// recipe to another dish (or a new one), renames the dish or merges it into
// another.

import React, { useState } from 'react';
import { Alert, Button, Form, InputGroup } from 'react-bootstrap';
import { ArrowLeft, MoreHorizontal, Pencil, Star } from 'lucide-react';

import CoverPlaceholder from '../components/Common/CoverPlaceholder';
import Sheet from '../components/Common/Sheet';
import { recipePhoto } from '../cookbook/RecipePages';
import RecipeMenuSheet from '../cookbook/RecipeMenuSheet';
import { minutesLabel } from '../utils/minutes';
import { canDeleteRecipe, totalTime } from '../hooks/useRecipes';
import DishPlate from './DishPlate';
import './Dishes.css';

/** Rename it, choose its cover, or put it together with another dish. */
const ChangeDish = ({ dish, dishes, actions, onHide, onMerged, onProblem }) => {
  const [name, setName] = useState(dish.name);
  const [mergeTarget, setMergeTarget] = useState('');
  const photos = dish.recipes.filter((r) => r.imageUrl);

  const finish = (result, then) => {
    if (result?.success === false) onProblem(result.error);
    else then?.(result);
    onHide();
  };

  return (
    <Sheet show onHide={onHide} title={dish.name}>
      <Form
        onSubmit={async (e) => {
          e.preventDefault();
          finish(await actions.renameDish(dish.id, name));
        }}
      >
        <Form.Label htmlFor="dish-name" className="sheet__label">
          Name
        </Form.Label>
        <InputGroup>
          <Form.Control id="dish-name" value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" disabled={!name.trim() || name.trim() === dish.name}>
            Save name
          </Button>
        </InputGroup>
      </Form>

      {photos.length > 0 && (
        <>
          <h3>Cover photo</h3>
          <div className="dish-covers">
            {photos.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={dish.coverRecipeId === r.id}
                aria-label={`Use the photo of ${r.name}`}
                onClick={async () => finish(await actions.setCover(dish.id, r.imageUrl, r.id))}
              >
                <img src={r.imageUrl} alt="" loading="lazy" />
              </button>
            ))}
          </div>
          {dish.coverUrl && (
            <Button
              variant="link"
              className="px-0"
              onClick={async () => finish(await actions.setCover(dish.id, null))}
            >
              Go back to the favorite’s photo
            </Button>
          )}
        </>
      )}

      <Form
        onSubmit={async (e) => {
          e.preventDefault();
          finish(await actions.mergeDish(dish.id, mergeTarget), (result) =>
            onMerged(mergeTarget, result)
          );
        }}
      >
        <Form.Label htmlFor="dish-merge" className="sheet__label">
          Same food as another dish? Put them together
        </Form.Label>
        <InputGroup>
          <Form.Select
            id="dish-merge"
            value={mergeTarget}
            onChange={(e) => setMergeTarget(e.target.value)}
          >
            <option value="">Choose a dish</option>
            {dishes
              .filter((d) => d.id !== dish.id)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </Form.Select>
          <Button type="submit" variant="outline-secondary" disabled={!mergeTarget}>
            Merge
          </Button>
        </InputGroup>
      </Form>
    </Sheet>
  );
};

/** What to say under a recipe's name. */
const factsOf = (recipe, kitchen) => {
  const minutes = totalTime(recipe);
  return [
    recipe.sourceName,
    minutes !== null && minutesLabel(minutes),
    kitchen && recipe.timesCooked > 0 && `cooked ${recipe.timesCooked}×`,
  ]
    .filter(Boolean)
    .join(', ');
};

/**
 * @param {function} [onMerged] - (intoId, result) => void, once it has joined another dish
 */
const DishView = ({
  dish,
  dishes = [],
  kitchen = true,
  onBack,
  onView,
  onEdit,
  onDelete,
  onCook,
  onMerged,
  currentUid,
  actions,
}) => {
  const [changing, setChanging] = useState(false);
  const [menuFor, setMenuFor] = useState(null);
  const [problem, setProblem] = useState('');

  if (!dish) {
    return (
      <div className="cb-gone">
        <Button variant="link" className="px-0 mb-3" onClick={onBack}>
          <ArrowLeft size={18} aria-hidden="true" /> All dishes
        </Button>
        <Alert variant="warning">That dish has no recipes any more.</Alert>
      </div>
    );
  }

  const report = (result) => {
    setProblem(result?.success === false ? result.error : '');
    return result;
  };
  const count = dish.recipes.length;
  const favorite = dish.recipes.find((r) => r.id === dish.favoriteId);
  const menuRecipe = dish.recipes.find((r) => r.id === menuFor);

  return (
    <div className="dish-view">
      <header className="dish-head">
        <div className="cookbook__wrap">
          <Button variant="link" className="dish-head__back" onClick={onBack}>
            <ArrowLeft size={18} aria-hidden="true" /> All dishes
          </Button>
          <div className="dish-head__top">
            <DishPlate dish={dish} large />
            <div>
              <h1>{dish.name}</h1>
              <p>
                {count === 1 ? 'One recipe so far.' : `${count} ways to make it.`}
                {favorite && count > 1 && ` Your favorite is ${favorite.name}.`}
              </p>
              <Button variant="light" onClick={() => setChanging(true)}>
                <Pencil size={16} aria-hidden="true" /> Change this dish
              </Button>
            </div>
          </div>
        </div>
      </header>

      <div className="cookbook__wrap">
        {problem && (
          <Alert variant="warning" dismissible onClose={() => setProblem('')} className="mt-3">
            {problem}
          </Alert>
        )}
        <div className="dish-recipes">
          {dish.recipes.map((recipe) => {
            const isFavorite = dish.favoriteId === recipe.id;
            return (
              <article className="dish-recipe" key={recipe.id}>
                <button type="button" className="dish-recipe__open" onClick={() => onView(recipe)}>
                  {recipePhoto(recipe) ? (
                    <img src={recipePhoto(recipe)} alt="" loading="lazy" decoding="async" />
                  ) : (
                    <CoverPlaceholder name={recipe.name} />
                  )}
                  <b>{recipe.name}</b>
                  <small>{factsOf(recipe, kitchen)}</small>
                </button>
                <div className="dish-recipe__acts">
                  <Button
                    variant="light"
                    aria-pressed={isFavorite}
                    onClick={() =>
                      actions.setFavorite(dish.id, isFavorite ? null : recipe.id).then(report)
                    }
                  >
                    <Star
                      size={18}
                      aria-hidden="true"
                      fill={isFavorite ? 'currentColor' : 'none'}
                    />
                    {isFavorite ? 'Favorite' : 'Make favorite'}
                  </Button>
                  <Button
                    variant="light"
                    className="cb-round"
                    aria-label={`More for ${recipe.name}`}
                    onClick={() => setMenuFor(recipe.id)}
                  >
                    <MoreHorizontal size={20} aria-hidden="true" />
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {changing && (
        <ChangeDish
          dish={dish}
          dishes={dishes}
          actions={actions}
          onHide={() => setChanging(false)}
          onProblem={setProblem}
          onMerged={(into, result) => (onMerged ? onMerged(into, result) : onBack())}
        />
      )}

      {menuRecipe && (
        <RecipeMenuSheet
          recipe={menuRecipe}
          dish={dish}
          dishes={dishes}
          kitchen={kitchen}
          mayEdit={menuRecipe.source === 'user-created'}
          mayDelete={canDeleteRecipe(menuRecipe, currentUid)}
          onHide={() => setMenuFor(null)}
          onCook={onCook}
          onEdit={onEdit}
          onDelete={onDelete}
          onMoveDish={(r, to) => actions.moveRecipe(r.id, to).then(report)}
          onMoveNewDish={(r, n) => actions.moveToNewDish(r.id, n).then(report)}
          onUseAsCover={(d, r) => actions.setCover(d.id, r.imageUrl, r.id).then(report)}
        />
      )}
    </div>
  );
};

export default DishView;
