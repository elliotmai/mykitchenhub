// src/food/CookToUse.jsx
// The recipes that would use up what is close to its date, best match first.

import React, { useState } from 'react';
import { Button, Spinner } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { CalendarPlus } from 'lucide-react';

import CoverPlaceholder from '../components/Common/CoverPlaceholder';
import { recipePhoto } from '../cookbook/RecipePages';
import { andList, inSentence } from './foodWords';

/** How many to show before asking for more. */
const FIRST = 9;

/**
 * @param {array}    suggestions - from useRecipeSuggestions
 * @param {function} onPlan      - (recipe) => void
 */
const CookToUse = ({ suggestions = [], loading, onPlan }) => {
  const [all, setAll] = useState(false);
  return (
    <section aria-labelledby="cook-to-use">
      <h2 id="cook-to-use">Cook these to use them</h2>
      {loading ? (
        <div>
          <Spinner size="sm" /> Finding recipes…
        </div>
      ) : suggestions.length === 0 ? (
        <p>
          None of your recipes use what is close to its date.{' '}
          <Link to="/recipes">Look for one</Link>
        </p>
      ) : (
        <ul className="cook-to-use">
          {(all ? suggestions : suggestions.slice(0, FIRST)).map(
            ({ recipe, title, usesItems, makes = [] }) => {
              const photo = recipePhoto(recipe);
              return (
                <li key={recipe.id} data-testid="recipe-suggestion">
                  <Link to={`/recipes?recipe=${recipe.id}`}>
                    {photo ? (
                      <img src={photo} alt="" loading="lazy" decoding="async" />
                    ) : (
                      <CoverPlaceholder name={title} />
                    )}
                    <b>{title}</b>
                  </Link>
                  <p>Uses the {andList(usesItems.map((item) => inSentence(item.name)))}</p>
                  {makes.map((made) => (
                    <p key={made.makes} data-testid="make-from">
                      Make the {inSentence(made.makes)} from {andList(made.uses.map(inSentence))}
                    </p>
                  ))}
                  <Button variant="link" onClick={() => onPlan(recipe)}>
                    <CalendarPlus size={18} aria-hidden="true" /> Put on a day
                  </Button>
                </li>
              );
            }
          )}
        </ul>
      )}
      {!all && suggestions.length > FIRST && (
        <Button variant="outline-secondary" className="mt-3" onClick={() => setAll(true)}>
          Show all {suggestions.length}
        </Button>
      )}
    </section>
  );
};

export default CookToUse;
