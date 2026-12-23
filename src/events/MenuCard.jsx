// src/events/MenuCard.jsx
// A day's menu, set out like the card on the table: each part of the meal in
// the order it is served, every dish with who is making it. A dish nobody has
// yet is lit up, with one button to take it on.

import React from 'react';
import { Button } from 'react-bootstrap';
import { MoreVertical, Plus, Utensils } from 'lucide-react';
import { Link } from 'react-router-dom';

import { recipePhoto } from '../cookbook/RecipePages';
import { containsOf, hasAlcohol } from './print/printCards';
import { bringingText, longDate, menuByCourse } from './eventWords';

/** What to know about a row besides its name and who has it. */
const rowNote = ({ dish, line, recipe }) => {
  if (dish?.recipes.length > 1 && !line.recipeId)
    return `One of your ${dish.recipes.length} recipes for ${dish.name}`;
  if (hasAlcohol({ contains: containsOf(recipe) })) return 'Contains alcohol';
  if (!recipe && (line.recipeId || line.dishId)) return 'Its recipe is gone from your library';
  return '';
};

const MenuRow = ({ row, viewer, canEdit, onClaim, onMore }) => {
  const { label, line, recipe } = row;
  const photo = recipePhoto(recipe);
  const who = bringingText(line.bringing, viewer);
  const note = rowNote(row);
  const open = !who;
  const inside = (
    <>
      {photo ? (
        <img src={photo} alt="" loading="lazy" />
      ) : (
        <span className="menu-row__none" aria-hidden="true">
          <Utensils size={20} />
        </span>
      )}
      <span className="menu-row__name">
        {label}
        {note && <small>{note}</small>}
        {open && <small>Nobody yet</small>}
      </span>
    </>
  );
  return (
    <li className={`menu-row${open ? ' is-open' : ''}`}>
      {recipe ? (
        <Link to={`/recipes?recipe=${recipe.id}`} className="menu-row__dish">
          {inside}
        </Link>
      ) : (
        <div className="menu-row__dish">{inside}</div>
      )}
      {canEdit && open ? (
        <Button className="menu-row__who" onClick={() => onClaim(row)}>
          {viewer.partner ? 'I’ll bring it' : 'We’ll make it'}
        </Button>
      ) : canEdit ? (
        <button
          type="button"
          className="menu-row__who"
          aria-label={`${label}: ${who}. Change who has it`}
          onClick={() => onMore(row)}
        >
          {who}
        </button>
      ) : (
        <span className="menu-row__who">{who}</span>
      )}
      {canEdit && (
        <button
          type="button"
          className="menu-row__more"
          aria-label={`More for ${label}`}
          onClick={() => onMore(row)}
        >
          <MoreVertical size={20} aria-hidden="true" />
        </button>
      )}
    </li>
  );
};

/**
 * @param {object}   day
 * @param {string}   title    - the day's own name, when the event has several
 * @param {array}    rows     - menuRecipes(day, …)
 * @param {object}   viewer   - { partner, me, household }
 * @param {function} onClaim, onMore - (row) => void
 * @param {function} onAdd
 */
const MenuCard = ({ day, title, rows, viewer, canEdit, onClaim, onMore, onAdd }) => (
  <section className="menu-card" aria-label={title || 'The menu'}>
    <h2>{title || 'The menu'}</h2>
    <p className="menu-card__when">{day.date ? longDate(day.date) : 'No date yet'}</p>
    {rows.length === 0 && (
      <p className="menu-card__none">
        {canEdit ? 'Nothing on the menu yet. What are we eating?' : 'Nothing on the menu yet.'}
      </p>
    )}
    {menuByCourse(rows).map((group) => (
      <div key={group.name || 'all'} className="menu-card__course">
        {group.name && <h3>{group.name}</h3>}
        <ul>
          {group.rows.map((row) => (
            <MenuRow
              key={`${row.line.recipeId || row.line.dishId || row.label}-${row.index}`}
              row={row}
              viewer={viewer}
              canEdit={canEdit}
              onClaim={onClaim}
              onMore={onMore}
            />
          ))}
        </ul>
      </div>
    ))}
    {canEdit && (
      <Button
        variant={rows.length ? 'outline-secondary' : 'primary'}
        className="menu-card__add"
        onClick={onAdd}
      >
        <Plus size={20} aria-hidden="true" /> Add a dish
      </Button>
    )}
  </section>
);

export default MenuCard;
