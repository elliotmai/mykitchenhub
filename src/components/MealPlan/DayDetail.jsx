// src/components/MealPlan/DayDetail.jsx
// One day, under the week board: the meal in focus with its photo and what to
// do about it, the day's other meals, and the notes that go with the day
// (leftovers to eat, work to do sooner, a line of your own).

import React, { useEffect, useMemo, useState } from 'react';
import { Button, Spinner } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Check,
  ChefHat,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  MoreHorizontal,
  PartyPopper,
  PencilLine,
  Plus,
  Timer,
} from 'lucide-react';

import DishPicker from '../../dishes/DishPicker';
import { instructionSteps } from '../../hooks/useRecipes';
import { buildTimeline } from '../../utils/cookingTimeline';
import { addDays, leftoverLife, weekdayOf } from '../../utils/leftovers';
import { glyphs, knownServings, scaleRecipe } from '../../utils/recipeScale';
import CookMode from '../Recipes/CookMode';
import { ingredientLine } from '../Recipes/cookPlan';
import { serveDate } from './CookingTimeline';
import DayNotes from './DayNotes';
import LeftoversPanel from './LeftoversPanel';
import { MealTypeIcon, entrySourceNote, mealTypeLabel } from './mealDisplay';

const SITTINGS = ['breakfast', 'lunch', 'dinner', 'snack'];
/** Dinner first, because that is the meal people open a plan to see. */
const FOCUS_ORDER = ['dinner', 'lunch', 'breakfast', 'snack'];

const clock = (date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** "35 min", "1 hr 10 min", or null. */
export const minutesLabel = (minutes) => {
  const total = Math.round(Number(minutes) || 0);
  if (total <= 0) return null;
  if (total < 60) return `${total} min`;
  const m = total % 60;
  return `${Math.floor(total / 60)} hr${m ? ` ${m} min` : ''}`;
};

export const recipeMinutes = (recipe) =>
  (Number(recipe?.prepTime) || 0) + (Number(recipe?.cookTime) || 0);

/** The meal a day opens on. */
export const focusMeal = (entries = [], id = null) =>
  entries.find((e) => e.id === id) ||
  FOCUS_ORDER.map((type) => entries.find((e) => e.mealType === type)).find(Boolean) ||
  null;

/** When to start so it is on the table by `dinnerTime`; null when unknown or past. */
const startTime = (recipe, dayKey, dinnerTime) => {
  const serve = serveDate(dayKey, dinnerTime);
  if (!recipe || !serve) return null;
  const plan = buildTimeline([recipe], serve);
  let start = plan.startAt;
  if (!start && recipeMinutes(recipe)) {
    start = new Date(serve.getTime() - recipeMinutes(recipe) * 60000);
  }
  if (!start) return null;
  return {
    start,
    serve,
    earlier: start.toDateString() !== serve.toDateString(),
  };
};

/** Who eats what one cooking makes, one plate per portion. */
const Portions = ({ image, groups }) => (
  <div className="meal-portions" data-testid="meal-portions">
    {groups.map((group) => {
      const body = (
        <>
          <span className="meal-portions__dots" aria-hidden="true">
            {Array.from({ length: Math.min(6, Math.max(1, Math.round(group.count))) }, (_, i) =>
              group.open || !image ? (
                <i key={i} className={group.open ? 'is-open' : ''} />
              ) : (
                <img key={i} src={image} alt="" />
              )
            )}
          </span>
          {group.label}
        </>
      );
      return group.onClick ? (
        <button
          key={group.key}
          type="button"
          className="meal-portions__group"
          onClick={group.onClick}
        >
          {body}
        </button>
      ) : (
        <span key={group.key} className="meal-portions__group">
          {body}
        </span>
      );
    })}
  </div>
);

const Hero = ({
  entry,
  recipe,
  loadingRecipe,
  dayKey,
  dinnerTime,
  source,
  shares,
  extra,
  leftoverItem,
  leftoverSuggested,
  busy,
  onCook,
  onChange,
  onPlace,
  onSaveLeftovers,
  onFinishLeftovers,
}) => {
  const [cooking, setCooking] = useState(false);
  const cooked = entry.status === 'cooked';
  const skipped = entry.status === 'skipped';
  const settled = cooked || skipped;
  const image = recipe?.imageUrl;
  const own = Number(entry.servings) || 0;
  // Cooked once for every plate it fills: tonight's and the days after.
  const total = own + shares.reduce((sum, s) => sum + s.servings, 0);
  const written = recipe ? knownServings(recipe) : null;
  const factor = written ? total / written : 1;
  const hasSteps = recipe ? instructionSteps(recipe.instructions).length > 0 : false;
  const timing = useMemo(
    () =>
      settled || source || entry.mealType !== 'dinner'
        ? null
        : startTime(recipe, dayKey, dinnerTime),
    [settled, source, entry.mealType, recipe, dayKey, dinnerTime]
  );
  const lines = useMemo(() => {
    if (!recipe) return (entry.usesIngredients || []).map(ingredientLine).filter(Boolean);
    if (Math.abs(factor - 1) < 1e-6) {
      return (recipe.ingredients || []).map(ingredientLine).filter(Boolean);
    }
    return scaleRecipe(recipe, { factor })
      .lines.map((line) => line?.line)
      .filter(Boolean);
  }, [recipe, factor, entry.usesIngredients]);

  if (cooking && recipe) {
    return (
      <CookMode
        recipe={recipe}
        initialFactor={factor}
        onClose={() => setCooking(false)}
        onCooked={() => onCook(entry)}
      />
    );
  }

  const time = minutesLabel(recipeMinutes(recipe));
  const note = entrySourceNote(entry);
  const forWhom = `${mealTypeLabel(entry.mealType)} for ${glyphs(own)}`;
  const life = leftoverLife(entry.recipeName, { servings: total });

  return (
    <article className="week-meal" data-testid="week-meal">
      {image ? (
        <img className="week-meal__photo" src={image} alt="" />
      ) : (
        <span className="week-meal__photo week-meal__photo--none" aria-hidden="true">
          <MealTypeIcon type={entry.mealType} size={46} />
        </span>
      )}
      <div className="week-meal__body">
        <h3 className="week-meal__name">{entry.recipeName}</h3>
        {source ? (
          <p className="week-meal__sub">
            Leftovers from {weekdayOf(source.date)}, {entry.mealType} for {glyphs(own)}. Good until{' '}
            {weekdayOf(addDays(source.date, life.days))}.
          </p>
        ) : (
          <p className="week-meal__sub">
            {forWhom}
            {time ? `, ${time}` : ''}
          </p>
        )}
        {timing && (
          <p className="week-meal__when">
            <Clock size={18} aria-hidden="true" />
            Start {timing.earlier ? `${weekdayOf(addDays(dayKey, -1))} ` : ''}at{' '}
            {clock(timing.start)} to eat at {clock(timing.serve)}
          </p>
        )}
        {cooked && (
          <p className="week-meal__done">
            <Check size={18} aria-hidden="true" /> {source ? 'Eaten' : 'Cooked'}
          </p>
        )}
        {skipped && <p className="week-meal__sub">Skipped</p>}
        {note && <p className="week-meal__sub">{note}</p>}
        {entry.notes && <p className="week-meal__note">{entry.notes}</p>}

        {!source && (shares.length > 0 || extra > 0) && (
          <Portions
            image={image}
            groups={[
              { key: 'now', count: own - extra, label: weekdayOf(dayKey) },
              ...shares.map((s) => ({
                key: s.id,
                count: s.servings,
                label: `${weekdayOf(s.date)} ${s.mealType}`,
              })),
              ...(extra > 0
                ? [
                    {
                      key: 'extra',
                      count: extra,
                      open: true,
                      label: `Place ${glyphs(extra)} more`,
                      onClick: () => onPlace(entry),
                    },
                  ]
                : []),
            ]}
          />
        )}

        {!settled && entry.dishId && !entry.recipeId && <DishPicker entry={entry} />}

        <div className="week-meal__acts">
          {source ? (
            !settled && (
              <Button
                variant="primary"
                className="week-meal__main"
                disabled={busy}
                onClick={() => onCook(entry)}
              >
                <Check size={18} aria-hidden="true" /> We ate it
              </Button>
            )
          ) : (
            <>
              {hasSteps && (
                <Button
                  variant={cooked ? 'light' : 'primary'}
                  className="week-meal__main"
                  onClick={() => setCooking(true)}
                >
                  <ChefHat size={18} aria-hidden="true" /> Cook
                </Button>
              )}
              {!settled && (
                <Button
                  variant={hasSteps ? 'light' : 'primary'}
                  disabled={busy}
                  aria-label={`Mark ${entry.recipeName} cooked`}
                  onClick={() => onCook(entry)}
                >
                  {busy ? (
                    <Spinner animation="border" size="sm" />
                  ) : (
                    <Check size={18} aria-hidden="true" />
                  )}{' '}
                  Cooked
                </Button>
              )}
            </>
          )}
          {recipe && (
            <Link
              className="btn btn-light week-meal__icon"
              aria-label={`Open the recipe for ${entry.recipeName}`}
              title="Recipe"
              to={`/recipes?recipe=${encodeURIComponent(recipe.id)}&servings=${total}&from=week`}
            >
              <BookOpen size={20} aria-hidden="true" />
            </Link>
          )}
          <Button
            variant="light"
            className="week-meal__icon"
            aria-label={`Change ${entry.recipeName}`}
            title="Move, change or remove"
            onClick={() => onChange(entry)}
          >
            <MoreHorizontal size={20} aria-hidden="true" />
          </Button>
        </div>

        {loadingRecipe && entry.recipeId && !recipe && (
          <p className="week-meal__sub">
            <Spinner as="span" size="sm" animation="border" /> Loading the recipe…
          </p>
        )}

        {lines.length > 0 && !source && (
          <details className="week-meal__in">
            <summary>
              <ChevronDown size={18} aria-hidden="true" />
              {recipe
                ? `${lines.length} ingredients for ${glyphs(total || 1)}`
                : 'Shopping for this meal'}
            </summary>
            <ul>
              {lines.map((line, i) => (
                <li key={`${line}-${i}`}>{line}</li>
              ))}
            </ul>
          </details>
        )}

        {cooked && !source && (
          <LeftoversPanel
            key={entry.id}
            entry={entry}
            item={leftoverItem}
            suggested={leftoverSuggested}
            onSave={onSaveLeftovers}
            onFinish={onFinishLeftovers}
          />
        )}
      </div>
    </article>
  );
};

/** A line of your own about the day, saved when you leave the field. */
const DayNoteField = ({ dayKey, label, value, onSave }) => {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value, dayKey]);
  const save = () => {
    if (text.trim() !== value) onSave(dayKey, text);
  };
  return (
    <label className="day-line">
      <PencilLine size={19} aria-hidden="true" />
      <input
        type="text"
        value={text}
        maxLength={200}
        placeholder={`Note for ${label}`}
        aria-label={`Note for ${label}`}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </label>
  );
};

/**
 * @param {object}   day          - from buildWeekDays()
 * @param {Array}    entries      - the day's meals
 * @param {string}   [selectedId] - the plate in focus
 * @param {Array}    weekEntries  - every meal this week, for where leftovers go
 * @param {Array}    trails       - leftoverTrails(weekEntries)
 * @param {Array}    events       - [{ id, name, dayName }] happening this day
 */
const DayDetail = ({
  day,
  entries = [],
  selectedId = null,
  weekEntries = [],
  trails = [],
  events = [],
  recipesById,
  loadingRecipes = false,
  dinnerTime,
  extraFor,
  leftovers = [],
  makeAhead = null,
  dayNote = '',
  busyEntryId = null,
  busyItemId = null,
  leftoverItemFor,
  leftoverSuggested = 1,
  onSelect,
  onStep,
  onAdd,
  onCook,
  onChange,
  onPlace,
  onTimeline,
  onSaveNote,
  onSaveLeftovers,
  onFinishLeftovers,
}) => {
  if (!day) return null;
  const main = focusMeal(entries, selectedId);
  const others = entries.filter((e) => e.id !== main?.id);
  const recipeOf = (entry) => (entry?.recipeId ? recipesById.get(entry.recipeId) : null);
  const byId = new Map(weekEntries.map((e) => [e.id, e]));
  const sourceOf = (entry) => {
    const trail = trails.find((t) => t.to === entry.id);
    return trail ? byId.get(trail.from) : null;
  };
  const sharesOf = (entry) =>
    trails
      .filter((t) => t.from === entry.id && byId.has(t.to))
      .map((t) => {
        const later = byId.get(t.to);
        return {
          id: later.id,
          date: later.date,
          mealType: later.mealType,
          servings: Number(later.servings) || 1,
        };
      });
  const missing = SITTINGS.filter((type) => !entries.some((e) => e.mealType === type));
  const toCook = entries.filter((e) => e.status === 'planned' && !sourceOf(e));
  const cookable = toCook.map(recipeOf).filter(Boolean);
  const mainSource = main ? sourceOf(main) : null;

  return (
    <section className="week-day" aria-labelledby="week-day-title" data-testid="day-detail">
      <header className="week-day__head">
        <h2 id="week-day-title">
          {day.isToday ? 'Today' : day.fullLabel || day.label}
          <small>
            {day.isToday ? `${day.fullLabel || day.label}, ` : ''}
            {day.monthLabel} {day.dayOfMonth}
          </small>
        </h2>
        <button type="button" aria-label="Day before" onClick={() => onStep(-1)}>
          <ChevronLeft size={22} />
        </button>
        <button type="button" aria-label="Day after" onClick={() => onStep(1)}>
          <ChevronRight size={22} />
        </button>
      </header>

      {events.map((event) => (
        <Link key={event.id} className="week-event" to={`/events?event=${event.id}`}>
          <PartyPopper size={22} aria-hidden="true" />
          <span>
            <b>{event.name}</b>
            {event.dayName && event.dayName !== event.name ? `, ${event.dayName}` : ''}
            <small>Open the menu</small>
          </span>
          <ChevronRight size={20} aria-hidden="true" />
        </Link>
      ))}

      {main ? (
        <Hero
          key={main.id}
          entry={main}
          recipe={recipeOf(main)}
          loadingRecipe={loadingRecipes}
          dayKey={day.key}
          dinnerTime={dinnerTime}
          source={mainSource}
          shares={mainSource ? [] : sharesOf(main)}
          extra={extraFor(main)}
          leftoverItem={leftoverItemFor(main)}
          leftoverSuggested={leftoverSuggested}
          busy={busyEntryId === main.id}
          onCook={onCook}
          onChange={onChange}
          onPlace={onPlace}
          onSaveLeftovers={onSaveLeftovers}
          onFinishLeftovers={onFinishLeftovers}
        />
      ) : (
        !events.length && (
          <p className="week-day__empty">
            {day.isPast ? 'Nothing was planned.' : 'Nothing planned yet.'}
          </p>
        )
      )}

      <DayNotes
        leftovers={leftovers.filter((n) => n.kind !== 'planned')}
        makeAhead={makeAhead}
        onFinishLeftover={onFinishLeftovers}
        busyItemId={busyItemId}
      />

      <ul className="week-rows">
        {others.map((entry) => {
          const recipe = recipeOf(entry);
          const source = sourceOf(entry);
          const done = entry.status === 'cooked';
          return (
            <li key={entry.id} className={done ? 'is-done' : ''}>
              <button
                type="button"
                className="week-rows__open"
                onClick={() => onSelect(day.key, entry.id)}
              >
                {recipe?.imageUrl ? (
                  <img src={recipe.imageUrl} alt="" loading="lazy" />
                ) : (
                  <span className="week-rows__pic" aria-hidden="true">
                    <MealTypeIcon type={entry.mealType} size={20} />
                  </span>
                )}
                <span>
                  <b>{entry.recipeName}</b>
                  <small>
                    {mealTypeLabel(entry.mealType)}
                    {source
                      ? `, leftovers from ${weekdayOf(source.date)}`
                      : ` for ${glyphs(Number(entry.servings) || 1)}`}
                  </small>
                </span>
              </button>
              {entry.status === 'skipped' ? (
                <small className="week-rows__state">Skipped</small>
              ) : (
                <button
                  type="button"
                  className="week-tick"
                  aria-pressed={done}
                  aria-label={
                    done
                      ? `${entry.recipeName} is done`
                      : `Mark ${entry.recipeName} ${source ? 'eaten' : 'cooked'}`
                  }
                  disabled={done || busyEntryId === entry.id}
                  onClick={() => onCook(entry)}
                >
                  <i>
                    <Check size={17} aria-hidden="true" />
                  </i>
                </button>
              )}
            </li>
          );
        })}
        {!day.isPast &&
          missing.map((type) => (
            <li key={type}>
              <button
                type="button"
                className="week-rows__open is-add"
                onClick={() => onAdd(day.key, type)}
              >
                <span className="week-rows__pic" aria-hidden="true">
                  <Plus size={20} />
                </span>
                <span>Add {type === 'snack' ? 'a snack' : type}</span>
              </button>
            </li>
          ))}
        {cookable.length > 0 && (
          <li>
            <button
              type="button"
              className="week-rows__open"
              onClick={() => onTimeline(day, cookable)}
            >
              <span className="week-rows__pic" aria-hidden="true">
                <Timer size={20} />
              </span>
              <span>
                <b>{day.isToday ? 'Today' : day.fullLabel || day.label} by the clock</b>
                <small>What to start when, worked back from when you eat</small>
              </span>
              <ChevronRight size={20} aria-hidden="true" className="week-rows__go" />
            </button>
          </li>
        )}
      </ul>

      <DayNoteField
        dayKey={day.key}
        label={day.isToday ? 'today' : day.fullLabel || day.label}
        value={dayNote}
        onSave={onSaveNote}
      />
    </section>
  );
};

export default DayDetail;
