// src/events/AddDishSheet.jsx
// Put things on a day's menu: search the recipes and dishes by any part of
// the name, or just write what it is ("Rolls") when there is no recipe. Stays
// open, so a whole menu goes on in one visit.

import React, { useMemo, useState } from 'react';
import { Button } from 'react-bootstrap';
import { Check, Layers, PenLine, Plus, Search, Utensils, X } from 'lucide-react';

import { recipeLabel } from '../components/MealPlan/ScheduleMealModal';
import { recipePhoto } from '../cookbook/RecipePages';
import Sheet from '../components/Common/Sheet';
import { searchMenuOptions } from './eventLogic';

const SHOWN = 40;

const AddDishSheet = ({ day, dishes, onAdd, onHide }) => {
  const [query, setQuery] = useState('');
  const words = query.trim();
  const found = useMemo(() => searchMenuOptions(dishes, query, recipeLabel), [dishes, query]);
  const recipes = useMemo(
    () => new Map(dishes.flatMap((dish) => dish.recipes).map((recipe) => [recipe.id, recipe])),
    [dishes]
  );
  const byId = useMemo(() => new Map(dishes.map((dish) => [dish.id, dish])), [dishes]);

  const menu = day.menu || [];
  const isOn = ({ kind, id }) =>
    menu.some((line) =>
      kind === 'dish' ? line.dishId === id && !line.recipeId : line.recipeId === id
    );
  const wordsOn = menu.some(
    (line) => !line.recipeId && !line.dishId && line.label?.toLowerCase() === words.toLowerCase()
  );

  const add = (option) => {
    if (option.kind === 'dish') {
      const dish = byId.get(option.id);
      onAdd({
        dishId: option.id,
        label: dish.name,
        recipeIds: dish.recipes.map((recipe) => recipe.id),
      });
    } else onAdd({ recipeId: option.id, label: recipeLabel(recipes.get(option.id)) });
  };

  return (
    <Sheet
      show
      onHide={onHide}
      title="Add a dish"
      footer={<Button onClick={onHide}>{menu.length ? 'Done' : 'Close'}</Button>}
    >
      <div className="find-box add-dish__find">
        <div>
          <Search size={20} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search recipes and dishes"
            placeholder="Search, or write what it is"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button
              type="button"
              className="find-box__clear"
              aria-label="Clear the search"
              onClick={() => setQuery('')}
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      <div className="rows add-dish">
        {words && !wordsOn && (
          <button type="button" onClick={() => onAdd({ label: words })}>
            <span className="menu-row__none" aria-hidden="true">
              <PenLine size={20} />
            </span>
            <span>
              Just write “{words}”<small>No recipe needed</small>
            </span>
            <Plus size={20} aria-hidden="true" />
          </button>
        )}
        {found.slice(0, SHOWN).map((option) => {
          const on = isOn(option);
          const dish = option.kind === 'dish' ? byId.get(option.id) : null;
          const photo = recipePhoto(dish ? dish.favorite : recipes.get(option.id));
          return (
            <button
              key={`${option.kind}:${option.id}`}
              type="button"
              aria-disabled={on || undefined}
              onClick={() => !on && add(option)}
            >
              {photo ? (
                <img src={photo} alt="" loading="lazy" />
              ) : (
                <span className="menu-row__none" aria-hidden="true">
                  {dish ? <Layers size={20} /> : <Utensils size={20} />}
                </span>
              )}
              <span>
                {dish ? dish.name : option.label}
                {dish && <small>Any of your {dish.recipes.length} recipes</small>}
                {on ? (
                  <small>Already on the menu</small>
                ) : (
                  option.dishName && <small>{option.dishName}</small>
                )}
              </span>
              {on ? (
                <Check size={20} role="img" aria-label="On the menu" />
              ) : (
                <Plus size={20} aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
      {found.length > SHOWN && (
        <p className="add-dish__more">{found.length - SHOWN} more. Keep typing to find them.</p>
      )}
    </Sheet>
  );
};

export default AddDishSheet;
