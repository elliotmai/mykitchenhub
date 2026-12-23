// src/cookbook/RecipePages.jsx
// The two pages a recipe takes in its book: what goes in, and what to do.
//
// The first marks what the kitchen already has (exactly, or a kind of it),
// what it could make (buttermilk, from milk and a lemon), and what could stand
// in for the rest, and offers to put what is missing on the shopping list. The
// second is the steps with what each one uses and its timer, then the
// household's own note in the margin and where the recipe came from.

import React, { useMemo, useState } from 'react';
import { Check, UtensilsCrossed } from 'lucide-react';

import ScaleControl from '../components/Recipes/ScaleControl';
import StepNeeds from '../components/Recipes/StepNeeds';
import { ingredientParts } from '../components/Recipes/cookPlan';
import { OurNotes, RecipeTitle } from '../components/Recipes/RecipePersonal';
import StepTimer from '../timers/StepTimer';
import { minutesLabel } from '../utils/minutes';
import { instructionSteps, normalizeName, SOURCE_LABELS, totalTime } from '../hooks/useRecipes';
import { fractionText, recipeAmount, stepText } from '../utils/amounts';
import { describeMakeFrom, makeFrom, stockKeys } from '../utils/homemade';
import { ingredientKey } from '../utils/ingredientMeasure';
import {
  describeStandIn,
  ingredientRole,
  satisfies,
  standInFor,
} from '../utils/ingredientOntology';
import { recipeKind, scaleRecipe } from '../utils/recipeScale';
import { tagLabel } from '../utils/tags';

/** "https://www.example.com/x" → "example.com", or null for anything that isn't http(s). */
export const hostOf = (url) => {
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) ? parsed.hostname.replace(/^www\./, '') : null;
  } catch {
    return null;
  }
};

export const scansOf = (recipe) =>
  (Array.isArray(recipe?.scans) ? recipe.scans : [])
    .filter((x) => x && typeof x.url === 'string')
    .sort((a, b) => (a.page ?? 0) - (b.page ?? 0));

/** "Pico de gallo: 2 tomatoes", how a recipe in parts is written down. */
const GROUPED = /^([A-Z][^:,\d]{2,34}):\s+(\S.*)$/;

/** A picture for a list: its photo, else the card it was written on. */
export const recipePhoto = (recipe) => recipe?.imageUrl || scansOf(recipe)[0]?.url || null;

/**
 * Every ingredient line as the page shows it, and whether the kitchen has it.
 *
 * @returns {Array<{ key, amount, name, extra, note, have, made, swap, ingredient }>}
 */
export const ingredientRows = (recipe, { factor = 1, items = [], names = [] } = {}) => {
  const ingredients = Array.isArray(recipe?.ingredients) ? recipe.ingredients : [];
  const scaled = scaleRecipe(recipe, { factor });
  const { baking } = recipeKind(recipe);
  const have = new Set(names.map(normalizeName));
  const stock = stockKeys(items);
  const stockList = [...stock];
  // Exactly, or a kind of it: heavy cream in the fridge is cream for a recipe.
  const inStock = (key) => stock.has(key) || stockList.some((h) => satisfies(h, key));

  return ingredients.map((ingredient, index) => {
    const name = ingredient.normalized || ingredient.name || ingredient.text || '';
    const key = normalizeName(name);
    const inKitchen = have.has(key) || inStock(ingredientKey(name));
    const made = inKitchen ? null : makeFrom(name, inStock, (k) => stock.has(k));
    // Nothing to make it from: something else that does the job, judged by
    // what this ingredient does in this recipe.
    const swap =
      inKitchen || made
        ? null
        : standInFor(name, inStock, {
            baking,
            role: ingredientRole(name, { baking, dishName: recipe.name }),
          });
    const line = factor === 1 ? null : scaled.lines[index];
    let parts = line ? { amount: line.amount, name: line.name } : ingredientParts(ingredient);
    // "Sauce: 2 cups milk" belongs under a "Sauce" heading.
    const [, group, rest] = parts.amount ? [] : GROUPED.exec(parts.name || '') || [];
    if (rest) parts = ingredientParts(rest);
    return {
      group: group || null,
      key: `${key}-${index}`,
      ingredient,
      amount: recipeAmount(parts.amount),
      name: fractionText(String(parts.name ?? '').replace(/^units? /i, '')),
      extra: line?.grams || null,
      note:
        line?.note || (line?.adjusted ? 'Scaled back a little. Taste and add more.' : null) || null,
      have: inKitchen,
      made,
      swap,
    };
  });
};

const Tick = ({ row }) => {
  if (row.have)
    return (
      <i className="cb-tick is-have">
        <Check size={13} strokeWidth={3} aria-hidden="true" />
        <span className="visually-hidden">In your kitchen</span>
      </i>
    );
  if (row.made)
    return (
      <i className="cb-tick is-made">
        <Check size={13} strokeWidth={3} aria-hidden="true" />
        <span className="visually-hidden">You can make it</span>
      </i>
    );
  return <i className="cb-tick" aria-hidden="true" />;
};

const IngredientLine = ({ row, kitchen }) => {
  const [open, setOpen] = useState(false);
  return (
    <li className={open ? 'is-open' : undefined}>
      {kitchen && <Tick row={row} />}
      {row.amount && <b className="cb-ing__amount">{row.amount}</b>}
      <span className="cb-ing__name">
        {row.name}
        {row.extra && <small>{row.extra}</small>}
        {row.note && <small>{row.note}</small>}
        {kitchen && row.made && (
          <small data-testid="make-from">
            Make it: {describeMakeFrom(row.made)}. {row.made.how}
          </small>
        )}
        {kitchen && row.swap && open && (
          <small data-testid="stand-in">
            Use your {describeStandIn(row.swap)}. {row.swap.badge}.
            {row.swap.note ? ` ${row.swap.note}` : ''}
          </small>
        )}
      </span>
      {kitchen && row.swap && (
        <button
          type="button"
          className="cb-ing__swap"
          aria-expanded={open}
          aria-label={`Swap for ${row.name}`}
          onClick={() => setOpen((v) => !v)}
        >
          Swap
        </button>
      )}
    </li>
  );
};

/**
 * @param {object}   recipe
 * @param {boolean}  two       - the method is on the facing page
 * @param {boolean}  [kitchen] - show what is in the kitchen (not for event partners)
 * @param {function} [onAddMissing] - (rows) => Promise, puts them on the shopping list
 * @param {function} [onRename]
 */
export const IngredientsPage = ({
  recipe,
  kitchen = true,
  items,
  names,
  factor = 1,
  onFactor,
  onAddMissing,
  onRename,
  photo = true,
}) => {
  const rows = useMemo(
    () => ingredientRows(recipe, { factor, items, names }),
    [recipe, factor, items, names]
  );
  const scaled = useMemo(() => scaleRecipe(recipe, { factor }), [recipe, factor]);
  const [adding, setAdding] = useState(false);
  const minutes = totalTime(recipe);
  const missing = rows.filter((r) => !r.have && !r.made);
  const got = rows.length - missing.length;
  const facts = [
    minutes !== null && minutesLabel(minutes),
    recipe.difficulty && tagLabel(recipe.difficulty),
    recipe.servingsText && recipe.servingsText !== `Serves ${recipe.servings}`
      ? recipe.servingsText
      : null,
    kitchen && recipe.timesCooked > 0 && `Cooked ${recipe.timesCooked}×`,
  ].filter(Boolean);

  const addMissing = async () => {
    setAdding(true);
    await onAddMissing(missing, recipe, factor);
    setAdding(false);
  };

  return (
    <div className="cb-pin cb-pin--ingredients">
      {photo && recipe.imageUrl && (
        <div className="cb-pin__photo">
          <img src={recipe.imageUrl} alt={recipe.name} draggable="false" />
        </div>
      )}
      <RecipeTitle recipe={recipe} onRename={onRename} />
      {(facts.length > 0 || rows.length > 0) && (
        <p className="cb-facts">
          <span className="cb-facts__serves">
            Serves {fractionText(String(Math.round(scaled.baseServings * factor * 100) / 100))}
          </span>
          {facts.map((f) => (
            <span key={f}>{f}</span>
          ))}
        </p>
      )}
      {recipe.description && <p className="cb-pin__about">{recipe.description}</p>}
      {rows.length === 0 ? (
        <p className="cb-pin__none">No ingredients written down.</p>
      ) : (
        <>
          <ScaleControl
            baseServings={scaled.baseServings}
            factor={factor}
            onChange={onFactor}
            notes={scaled.notes}
            compact
          />
          {kitchen && (
            <p className="cb-have">
              <span>
                {missing.length === 0
                  ? 'You have everything.'
                  : `You have ${got} of ${rows.length}.`}
              </span>
              {missing.length > 0 && onAddMissing && (
                <button type="button" onClick={addMissing} disabled={adding}>
                  {adding ? 'Adding…' : `Add ${missing.length} to the shopping list`}
                </button>
              )}
            </p>
          )}
          <ul className="cb-ing" data-testid="recipe-ingredients" aria-label="Ingredients">
            {rows.map((row, i) => (
              <React.Fragment key={row.key}>
                {row.group && row.group !== rows[i - 1]?.group && (
                  <li className="cb-ing__group">{row.group}</li>
                )}
                <IngredientLine row={row} kitchen={kitchen} />
              </React.Fragment>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

export const MethodPage = ({ recipe, factor = 1, kitchen = true, onSaveNotes, heading = true }) => {
  const steps = instructionSteps(recipe.instructions);
  const scaled = useMemo(() => scaleRecipe(recipe, { factor }), [recipe, factor]);
  const host = hostOf(recipe.sourceUrl);
  const scans = scansOf(recipe);
  const tags = Array.isArray(recipe.tags) ? recipe.tags : [];
  const times = Object.entries(recipe.timesAsWritten || {});
  const from = recipe.sourceName || SOURCE_LABELS[recipe.source] || recipe.source;

  return (
    <div className="cb-pin cb-pin--method">
      {heading && <h2 className="cb-pin__running">{recipe.name}</h2>}
      {steps.length === 0 ? (
        <p className="cb-pin__none">
          <UtensilsCrossed size={16} aria-hidden="true" /> No instructions yet. Edit the recipe to
          write them in.
        </p>
      ) : (
        <ol className="cb-steps" aria-label="Method">
          {steps.map((text, index) => (
            <li key={`step-${index}`}>
              {stepText(text)}
              <StepNeeds
                step={text}
                recipe={recipe}
                index={index}
                factor={factor}
                lines={scaled.lines}
              />
              <StepTimer recipeId={recipe.id} recipeName={recipe.name} index={index} text={text} />
            </li>
          ))}
        </ol>
      )}

      {times.length > 0 && (
        <p className="cb-pin__small">As written: {times.map(([k, v]) => `${k} ${v}`).join(', ')}</p>
      )}

      {kitchen && <OurNotes recipe={recipe} onSave={onSaveNotes} />}

      {recipe.notes && (
        <section>
          <h3>Notes</h3>
          <p className="cb-pin__notes">{recipe.notes}</p>
        </section>
      )}

      <p className="cb-pin__small cb-pin__from">
        From {from}
        {recipe.importedFrom === 'pestle' && ', imported from Pestle'}
        {host && (
          <>
            {', '}
            <a href={recipe.sourceUrl} target="_blank" rel="noopener noreferrer">
              {host}
            </a>
          </>
        )}
      </p>

      {tags.length > 0 && (
        <p className="cb-tags">
          {tags.map((t) => (
            <span key={t}>{tagLabel(t)}</span>
          ))}
        </p>
      )}

      {scans.length > 0 && (
        <section aria-label="Original scan">
          <h3>Original scan</h3>
          {scans.map((scan, i) => (
            <a
              key={scan.url}
              href={scan.url}
              target="_blank"
              rel="noopener noreferrer"
              className="cb-scan"
            >
              <img
                src={scan.url}
                alt={
                  scans.length > 1
                    ? `${recipe.name}, page ${i + 1} of ${scans.length} of the original`
                    : `${recipe.name}, the original`
                }
                loading="lazy"
                decoding="async"
              />
            </a>
          ))}
        </section>
      )}
    </div>
  );
};

export const TitlePage = ({ book }) => (
  <div className="cb-pin cb-pin--title">
    <h2>{book.title}</h2>
    {book.byline && <p>{book.byline}</p>}
    <p className="cb-pin__small">
      {book.count} {book.count === 1 ? 'recipe' : 'recipes'}
    </p>
  </div>
);

/** The contents, with a line to find a recipe in a thick book. */
export const ContentsPage = ({ book, onPick }) => {
  const [find, setFind] = useState('');
  const q = normalizeName(find);
  const list = book.recipes
    .map((recipe, i) => ({ recipe, page: i * 2 + 1 }))
    .filter(({ recipe }) => !q || normalizeName(recipe.name).includes(q));
  return (
    <div className="cb-pin cb-pin--contents">
      <h1 className="cb-pin__heading">Contents</h1>
      {book.count > 16 && (
        <input
          type="search"
          className="cb-find"
          placeholder={`Find in these ${book.count}`}
          aria-label={`Find a recipe in ${book.title}`}
          value={find}
          onChange={(e) => setFind(e.target.value)}
        />
      )}
      <ul className="cb-contents">
        {list.map(({ recipe, page }) => (
          <li key={recipe.id}>
            <button type="button" onClick={() => onPick(recipe.id)}>
              {recipe.imageUrl && (
                <img src={recipe.imageUrl} alt="" loading="lazy" decoding="async" />
              )}
              <span>{recipe.name}</span>
              <i>{page}</i>
            </button>
          </li>
        ))}
      </ul>
      {list.length === 0 && <p className="cb-pin__none">Nothing by that name in this one.</p>}
    </div>
  );
};
