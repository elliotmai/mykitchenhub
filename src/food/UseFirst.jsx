// src/food/UseFirst.jsx
// What will not last, said once at the top, with one recipe that uses it up.

import React from 'react';
import { Button } from 'react-bootstrap';
import { Link } from 'react-router-dom';

import CoverPlaceholder from '../components/Common/CoverPlaceholder';
import { recipePhoto } from '../cookbook/RecipePages';
import { andList, inSentence } from './foodWords';

const capital = (text) => text[0].toUpperCase() + text.slice(1);

/**
 * @param {array}    items  - what is going off, soonest first
 * @param {object}   [idea] - a match from useRecipeSuggestions
 * @param {function} onPlan - (recipe) => void
 */
const UseFirst = ({ items, idea, onPlan }) => {
  if (!items.length) return null;
  const names = items.slice(0, 3).map((i) => inSentence(i.name));
  const more = items.length - names.length;
  const photo = idea && recipePhoto(idea.recipe);
  return (
    <section className="use-first" aria-labelledby="use-first">
      {idea && (
        <Link
          to={`/recipes?recipe=${idea.recipe.id}`}
          className="use-first__photo"
          aria-label={`Open ${idea.title}`}
        >
          {photo ? <img src={photo} alt="" /> : <CoverPlaceholder name={idea.title} />}
        </Link>
      )}
      <div>
        <h2 id="use-first">Use these first</h2>
        <p>
          {capital(andList(more > 0 ? [...names, `${more} more`] : names))} won’t last the week.
          {idea &&
            ` ${idea.title} uses the ${andList(
              idea.usesItems.slice(0, 3).map((i) => inSentence(i.name))
            )}.`}
        </p>
      </div>
      <div className="use-first__acts">
        {idea && (
          <Button variant="primary" onClick={() => onPlan(idea.recipe)}>
            Cook it this week
          </Button>
        )}
        <Link to="/waste-alerts" className="btn btn-outline-secondary">
          {items.length === 1 ? 'See more' : `See all ${items.length}`}
        </Link>
      </div>
    </section>
  );
};

export default UseFirst;
