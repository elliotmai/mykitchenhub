// src/pages/Kiosk.jsx
// The fridge-door board.
//
// Read from across the kitchen, by someone holding a pan: the week as plates,
// what needs eating, and the shopping list, all on one screen, with nothing to
// press to see them. The two lists scroll inside their panels, because a list
// cut short sends you to another device to read the rest, and the shopping
// list takes new lines, because noticing you are out of milk happens here.
//
// Nothing here can lose anything: adding is the only change it makes. Ticking
// off and removing happen in the shop, on the phone in your hand; on a display
// anyone walks past, a delete button is a thing an elbow can press.
//
// It reuses the same hooks as the rest of the app, so it is live for free and
// can never disagree with the pages it sums up.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowLeft, Check, PartyPopper, Plus, Timer, Utensils } from 'lucide-react';

import useWasteAlerts from '../hooks/useWasteAlerts';
import useMealPlan from '../hooks/useMealPlan';
import useShoppingList, { combineShoppingList } from '../hooks/useShoppingList';
import { useShoppingListActions } from '../components/MealPlan/useShoppingListActions';
import { useRecipeLibrary } from '../components/MealPlan/recipeLibrary';
import { mealTypeLabel } from '../components/MealPlan/mealDisplay';
import CoverPlaceholder from '../components/Common/CoverPlaceholder';
import { recipePhoto } from '../cookbook/RecipePages';
import { sortedDays } from '../events/eventLogic';
import useEvents from '../events/useEvents';
import FoodPicture from '../food/FoodPicture';
import { dayWord } from '../food/foodWords';
import { leftoverTrails, weekdayOf } from '../utils/leftovers';
import useWakeLock from '../hooks/useWakeLock';
import { getDaysUntilExpiration } from '../hooks/useInventory';
import { useOptionalTimers } from '../timers/TimersProvider';

import './Kiosk.css';

const MEAL_ORDER = ['breakfast', 'lunch', 'dinner', 'snack'];

const upperFirst = (text) => text && text[0].toUpperCase() + text.slice(1);

/** From across a kitchen "Pork bulgogi bowls" is enough, without its "with carrots, …". */
const shortDish = (name) => {
  const text = String(name || '');
  return text.length > 30 ? text.replace(/\s+with\s.*$/i, '') : text;
};

/** "Today", "Friday", or "Past its date". */
const eatBy = (item) =>
  getDaysUntilExpiration(item.expiresAt) < 0
    ? 'Past its date'
    : upperFirst(dayWord(item.expiresAt));

/**
 * Type something onto the list without leaving the fridge.
 *
 * One field and no quantity box. Standing at the fridge the thought is "milk",
 * not "a gallon of milk"; the amount can be set later on a phone.
 */
const KioskAddItem = ({ onAdd }) => {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);

  const submit = async (event) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || saving) return;

    setSaving(true);
    const result = await onAdd({ name: trimmed });
    setSaving(false);

    if (result?.success) {
      setName('');
      // Focus is kept so a second item can be typed straight away: at a fridge
      // things are remembered in threes.
      inputRef.current?.focus();
    }
  };

  return (
    <form className="kiosk__add" onSubmit={submit}>
      <input
        ref={inputRef}
        type="text"
        className="kiosk__add-input"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="We need…"
        aria-label="Add an item to the shopping list"
        enterKeyHint="done"
        autoComplete="off"
      />
      <button
        type="submit"
        className="kiosk__add-button"
        disabled={!name.trim() || saving}
        aria-label="Add to the shopping list"
      >
        <Plus size={22} aria-hidden="true" />
        Add
      </button>
    </form>
  );
};

/** A ticking clock, because a dark screen and a stopped clock look identical. */
const useClock = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // No seconds are shown, so there is no need to redraw for each one.
    const id = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(id);
  }, []);
  return now;
};

/**
 * A list that scrolls inside its panel and says how many lines are out of
 * sight: a scrollbar on a wall, seen from two meters, tells nobody anything.
 */
const ScrollList = ({ count, testId, className = '', children }) => {
  const ref = useRef(null);
  const [below, setBelow] = useState(0);

  const measure = useCallback(() => {
    const list = ref.current;
    if (!list) return;
    const edge = list.getBoundingClientRect().bottom + 2;
    setBelow([...list.children].filter((li) => li.getBoundingClientRect().bottom > edge).length);
  }, []);

  useLayoutEffect(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [measure, count]);

  return (
    <>
      <ul
        ref={ref}
        className={`kiosk__items kiosk__scroller ${className}`}
        data-testid={testId}
        onScroll={measure}
      >
        {children}
      </ul>
      {below > 0 && (
        <button
          type="button"
          className="kiosk__more"
          onClick={() =>
            ref.current.scrollBy({ top: ref.current.clientHeight * 0.8, behavior: 'smooth' })
          }
        >
          <ArrowDown size={18} aria-hidden="true" />
          {below} more
        </button>
      )}
    </>
  );
};

/** A meal with a recipe opens it; one typed straight onto the plan has nothing to open. */
const MealLink = ({ meal, className, children }) =>
  meal.to ? (
    <Link to={meal.to} className={`${className} kiosk__meal-link`}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );

const DayColumn = ({ day, main, others }) => (
  <li
    className={[
      'kiosk__day',
      day.isToday ? 'kiosk__day--today' : '',
      day.isPast ? 'kiosk__day--past' : '',
    ]
      .filter(Boolean)
      .join(' ')}
    aria-current={day.isToday ? 'date' : undefined}
  >
    <h3 className="kiosk__day-when">
      <span className="kiosk__day-name">{weekdayOf(day.key)}</span>
      <span className="kiosk__day-number">{day.dayOfMonth}</span>
    </h3>
    {main ? (
      <MealLink meal={main} className="kiosk__plate">
        <span className="kiosk__photo">
          {main.photo ? (
            <img src={main.photo} alt="" />
          ) : main.event ? (
            <PartyPopper aria-hidden="true" />
          ) : (
            <CoverPlaceholder name={main.name} />
          )}
        </span>
        <span className="kiosk__day-meal">{main.name}</span>
        {main.leftovers && <small className="kiosk__again">Leftovers</small>}
      </MealLink>
    ) : (
      <p className="kiosk__none">
        <Utensils aria-hidden="true" />
        {others.length ? 'No dinner planned' : 'Nothing planned'}
      </p>
    )}
    {others.length > 0 && (
      <div className="kiosk__others">
        {others.map((meal) => (
          <MealLink key={meal.id} meal={meal} className="kiosk__other">
            <small>
              {mealTypeLabel(meal.type)}
              {meal.leftovers && ', leftovers'}
            </small>
            {meal.name}
          </MealLink>
        ))}
      </div>
    )}
  </li>
);

export const Kiosk = () => {
  const { items, expiringItems, loading: alertsLoading } = useWasteAlerts();
  const { weekDays, entriesByDay, shoppingList, loading: planLoading } = useMealPlan();
  const { items: manualItems, loading: shoppingLoading } = useShoppingList();
  const { events = [] } = useEvents();
  const { byId } = useRecipeLibrary(true);
  const { onAddItem } = useShoppingListActions();
  const { active: screenHeld, supported: wakeLockSupported } = useWakeLock(true);
  const timers = useOptionalTimers();
  const now = useClock();

  const loading = alertsLoading || planLoading;

  /** Each day's dinner (a plate) and whatever else is planned on it (lines). */
  const days = useMemo(() => {
    const eventOn = new Map(
      events.flatMap((event) => sortedDays(event).map((d) => [d.date, { event, day: d }]))
    );
    const planned = weekDays.flatMap((day) => entriesByDay[day.key] ?? []);
    const secondTime = new Set(leftoverTrails(planned).map((trail) => trail.to));
    return weekDays.map((day) => {
      const meals = (entriesByDay[day.key] ?? [])
        .filter((entry) => entry.status !== 'skipped')
        .map((entry) => ({
          id: entry.id,
          type: entry.mealType || 'dinner',
          name: shortDish(entry.recipeName),
          leftovers: secondTime.has(entry.id),
          photo: recipePhoto(byId.get(entry.recipeId)),
          to: entry.recipeId ? `/recipes?recipe=${entry.recipeId}&from=board` : null,
        }))
        .sort((a, b) => MEAL_ORDER.indexOf(a.type) - MEAL_ORDER.indexOf(b.type));
      let main = meals.find((meal) => meal.type === 'dinner');
      const special = eventOn.get(day.key);
      if (!main && special) {
        const dish = (special.day.menu || [])
          .flatMap((line) => [line.recipeId, ...(line.recipeIds || [])])
          .map((id) => byId.get(id))
          .find(recipePhoto);
        main = {
          id: special.event.id,
          type: 'dinner',
          name: special.event.name,
          photo: recipePhoto(dish),
          to: `/events?event=${special.event.id}`,
          event: true,
        };
      }
      return { day, main, others: meals.filter((meal) => meal !== main) };
    });
  }, [weekDays, entriesByDay, events, byId]);

  // Both halves of the list, as one errand list: what the week's meals still
  // need, and what was typed in. Anything ticked off is no longer to buy.
  const toBuy = combineShoppingList(manualItems, shoppingList);

  return (
    <div className="kiosk">
      <header className="kiosk__header">
        <Link to="/meal-plan" className="kiosk__exit">
          <ArrowLeft size={20} aria-hidden="true" />
          Leave the display
        </Link>
        {timers?.available && (
          <button type="button" className="kiosk__exit" onClick={() => timers.setAdding(true)}>
            <Timer size={20} aria-hidden="true" />
            Timer
          </button>
        )}
        <div className="kiosk__clock">
          {now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
        </div>
        <div className="kiosk__date">
          {now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
        </div>
      </header>

      <main className="kiosk__body">
        <section
          className="kiosk__panel kiosk__panel--week"
          aria-labelledby="kiosk-meals"
          data-testid="kiosk-week-panel"
        >
          <h2 id="kiosk-meals" className="visually-hidden">
            This week
          </h2>
          {loading ? (
            <p className="kiosk__quiet">Checking the plan…</p>
          ) : (
            <ul className="kiosk__week">
              {days.map(({ day, main, others }) => (
                <DayColumn key={day.key} day={day} main={main} others={others} />
              ))}
            </ul>
          )}
        </section>

        <section
          className="kiosk__panel kiosk__panel--eat"
          aria-labelledby="kiosk-eat"
          data-testid="kiosk-eat-panel"
        >
          <h2 id="kiosk-eat" className="kiosk__panel-title">
            Eat these first
            {!loading && expiringItems.length > 0 && (
              <span className="kiosk__count" data-testid="kiosk-eat-count">
                {expiringItems.length}
              </span>
            )}
          </h2>

          {loading ? (
            <p className="kiosk__quiet">Checking the kitchen…</p>
          ) : expiringItems.length === 0 ? (
            <p className="kiosk__all-clear">
              <Check size={22} aria-hidden="true" />
              Nothing is about to go off.
            </p>
          ) : (
            <ScrollList count={expiringItems.length} testId="kiosk-eat-list">
              {expiringItems.map((item) => (
                <li key={item.id} className="kiosk__item">
                  <FoodPicture item={item} />
                  <span className="kiosk__item-name">{item.name}</span>
                  <span className="kiosk__item-when">{eatBy(item)}</span>
                </li>
              ))}
            </ScrollList>
          )}
        </section>

        <section
          className="kiosk__panel kiosk__panel--shopping"
          aria-labelledby="kiosk-shopping"
          data-testid="kiosk-shopping"
        >
          <h2 id="kiosk-shopping" className="kiosk__panel-title">
            Shopping list
            {!loading && !shoppingLoading && toBuy.length > 0 && (
              <span className="kiosk__count" data-testid="kiosk-shopping-count">
                {toBuy.length}
              </span>
            )}
          </h2>

          {loading || shoppingLoading ? (
            <p className="kiosk__quiet">Checking the list…</p>
          ) : (
            <>
              {/* Always here, empty list or not: putting something on the list
                  is the commonest reason to touch this panel. */}
              <KioskAddItem onAdd={onAddItem} />
              {toBuy.length === 0 ? (
                <p className="kiosk__all-clear">
                  <Check size={22} aria-hidden="true" />
                  Nothing to pick up.
                </p>
              ) : (
                <ScrollList
                  count={toBuy.length}
                  testId="kiosk-shopping-list"
                  className="kiosk__shopping"
                >
                  {toBuy.map((row) => (
                    <li key={row.key} className="kiosk__item kiosk__item--buy">
                      <span className="kiosk__item-name">{row.name}</span>
                      {row.amount && <span className="kiosk__item-when">{row.amount}</span>}
                    </li>
                  ))}
                </ScrollList>
              )}
            </>
          )}
        </section>
      </main>

      <footer className="kiosk__footer">
        <span>{items.length === 1 ? 'One item' : `${items.length} items`} in the kitchen</span>
        {/* Only worth saying when the screen is NOT being held: a board that
            goes dark and does not explain why looks like a broken tablet. */}
        {!screenHeld && (
          <span className="kiosk__warn">
            {wakeLockSupported
              ? 'The screen may sleep. Set this device’s display timeout to Never.'
              : 'This browser cannot keep the screen on. Set the display timeout to Never.'}
          </span>
        )}
      </footer>
    </div>
  );
};

export default Kiosk;
