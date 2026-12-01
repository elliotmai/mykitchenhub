// src/components/Dashboard/TonightCard.jsx
// The first thing Home shows: what is for dinner tonight.
//
// The dashboard used to open on four count tiles, which answered "how many"
// before "what now". The question a cook brings to the app on the way past the
// fridge is what they are making today, so that leads, with one way into the
// plan to cook it.

import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, ChevronRight } from 'lucide-react';

const MEAL_ORDER = ['breakfast', 'lunch', 'dinner', 'snack'];

/**
 * Today's planned meals, in the order they are eaten.
 *
 * @param {Array} weekDays - `{ key, isToday }` rows from useMealPlan
 * @param {object} entriesByDay - day key → scheduled entries
 */
export const todaysMeals = (weekDays = [], entriesByDay = {}) => {
  const today = weekDays.find((d) => d?.isToday);
  if (!today) return [];
  const entries = Array.isArray(entriesByDay?.[today.key]) ? entriesByDay[today.key] : [];
  return entries
    .filter((e) => typeof e?.recipeName === 'string' && e.recipeName.trim())
    .slice()
    .sort((a, b) => MEAL_ORDER.indexOf(a.mealType) - MEAL_ORDER.indexOf(b.mealType));
};

const mealLine = (entry) => {
  const parts = [];
  if (entry.mealType) parts.push(entry.mealType[0].toUpperCase() + entry.mealType.slice(1));
  if (entry.servings)
    parts.push(`${entry.servings} ${entry.servings === 1 ? 'serving' : 'servings'}`);
  if (entry.status === 'cooked') parts.push('cooked');
  return parts.join(', ');
};

/**
 * TonightCard
 *
 * @param {Array} weekDays
 * @param {object} entriesByDay
 * @param {boolean} loading
 */
const TonightCard = ({ weekDays = [], entriesByDay = {}, loading = false }) => {
  const meals = todaysMeals(weekDays, entriesByDay);
  const [main, ...rest] = meals;

  return (
    <section className="tonight-card" aria-labelledby="tonight-heading">
      <p className="tonight-card__kicker" id="tonight-heading">
        Today
      </p>

      {loading ? (
        <p className="tonight-card__title tonight-card__title--quiet">Checking the plan…</p>
      ) : main ? (
        <>
          <h2 className="tonight-card__title">{main.recipeName}</h2>
          <p className="tonight-card__meta">{mealLine(main)}</p>
          {rest.length > 0 ? (
            <ul className="tonight-card__also">
              {rest.map((entry) => (
                <li key={entry.id || entry.recipeName}>
                  <span>{entry.recipeName}</span>
                  <span className="tonight-card__also-meta">{mealLine(entry)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <Link to="/meal-plan" className="tonight-card__cta">
            Open today in the plan
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        </>
      ) : (
        <>
          <h2 className="tonight-card__title tonight-card__title--quiet">Nothing planned yet</h2>
          <p className="tonight-card__meta">
            Pick something now and its shopping lands on your list.
          </p>
          <Link to="/meal-plan" className="tonight-card__cta">
            <CalendarPlus size={18} aria-hidden="true" />
            Plan a meal
          </Link>
        </>
      )}
    </section>
  );
};

export default TonightCard;
