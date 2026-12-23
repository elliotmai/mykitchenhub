// src/events/EventView.jsx
// One event, open: a day's menu as a card with who is making what, and beside
// it everything around the meal: guests, notes, shopping, the cooking by the
// clock, and printing.

import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'react-bootstrap';
import {
  AlarmClock,
  ArrowLeft,
  Eye,
  MoreHorizontal,
  Printer,
  Share2,
  ShoppingBasket,
  UserPlus,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import Sheet from '../components/Common/Sheet';
import { useToast } from '../components/Common';
import CookingTimeline from '../components/MealPlan/CookingTimeline';
import ShareControls from '../sharing/ShareControls';
import AddDishSheet from './AddDishSheet';
import { ChangeEventSheet } from './EventSheets';
import GuestsSheet from './GuestsSheet';
import MenuCard from './MenuCard';
import MenuLineSheet from './MenuLineSheet';
import {
  EVENT_STATUSES,
  addToMenu,
  menuRecipes,
  removeFromMenu,
  restoreToMenu,
  setBringing,
  setCourse,
  snapshotDishRecipes,
  sortedDays,
  updateDay,
} from './eventLogic';
import {
  bringingText,
  claimName,
  guestList,
  longDate,
  peopleText,
  whenText,
  withGuests,
} from './eventWords';

// Its fonts and decorations load only when someone opens it.
const PrintPanel = lazy(() => import('./print/PrintPanel'));

const inSentence = (status) => status.charAt(0) + status.slice(1).toLowerCase();

/** The day to open on: the next one still ahead, else the first. */
const openingDay = (event, today) => {
  const days = sortedDays(event);
  return (days.find((day) => !day.date || day.date >= today) || days[0])?.id ?? null;
};

/**
 * The event as shown, a step ahead of what is stored: two dishes added in a
 * row must both stay, though the first is still on its way to the server.
 */
const useDraft = (stored, store) => {
  const [draft, setDraft] = useState(stored);
  const latest = useRef(stored);
  const kept = useRef(stored);
  const waiting = useRef(0);

  useEffect(() => {
    kept.current = stored;
    if (waiting.current > 0) return;
    latest.current = stored;
    setDraft(stored);
  }, [stored]);

  const commit = async (change) => {
    const next = typeof change === 'function' ? change(latest.current) : change;
    latest.current = next;
    setDraft(next);
    waiting.current += 1;
    const result = await store(next);
    waiting.current -= 1;
    if (!result?.success && waiting.current === 0) {
      latest.current = kept.current;
      setDraft(kept.current);
    }
    return result;
  };
  return [draft, commit, latest];
};

/**
 * @param {object}   stored   - the event as saved
 * @param {object}   viewer   - { partner, me, household }
 * @param {boolean}  canEdit, canShare
 * @param {function} onSave   - (event) => Promise<{success}>
 * @param {function} toBuy    - (days) => how many things the list still lacks
 * @param {function} onShop   - (event, days) => Promise
 * @param {function} [onReuse], [onDelete] - (event) => void
 */
const EventView = ({
  event: stored,
  today,
  dishes,
  recipesById,
  viewer,
  canEdit,
  canShare,
  onSave,
  toBuy,
  onShop,
  onReuse,
  onDelete,
}) => {
  // Dish lines keep their recipes as they stand, for guests (snapshotDishRecipes).
  const [event, commit, latest] = useDraft(stored, (next) =>
    onSave({ ...snapshotDishRecipes(next, dishes), id: stored.id })
  );
  const [dayId, setDayId] = useState(() => openingDay(stored, today));
  const [open, setOpen] = useState(null); // 'share' | 'change' | 'guests' | 'add' | 'clock' | 'print'
  const [lineAt, setLineAt] = useState(null);
  const [shopping, setShopping] = useState(false);
  const { addToast } = useToast();

  const days = sortedDays(event);
  const day = days.find((d) => d.id === dayId) || days[0];
  const rows = useMemo(
    () => (day ? menuRecipes(day, dishes, recipesById) : []),
    [day, dishes, recipesById]
  );
  const close = () => setOpen(null);
  const { people } = guestList(event);
  const cookable = rows.map((row) => row.recipe).filter((r) => r?.instructions?.length);
  const missing = day ? toBuy(event, [day]) : 0;
  const line = lineAt === null ? null : rows[lineAt];
  const isDayEvent = days.length === 1;

  /** Do it now, say so, and let it be taken back. */
  const change = async (next, message, undo) => {
    const before = latest.current;
    const result = await commit(next);
    if (result?.success && message)
      addToast({
        variant: 'success',
        topic: 'event',
        message,
        action: { label: 'Undo', onClick: () => commit(undo || before) },
      });
  };

  const give = (row, who) =>
    change(
      (now) => setBringing(now, day.id, row.index, who),
      who ? `${row.label}: ${bringingText(who, viewer)}.` : `${row.label} is up for grabs again.`,
      (now) => setBringing(now, day.id, row.index, row.line.bringing || '')
    );

  const shop = async (which) => {
    setShopping(true);
    await onShop(event, which);
    setShopping(false);
  };

  return (
    <>
      <Link to="/events" className="page-back">
        <ArrowLeft size={18} aria-hidden="true" /> All events
      </Link>
      <div className="page-top event-top">
        <h1>{event.name}</h1>
        {canShare && (
          <Button variant="outline-secondary" onClick={() => setOpen('share')}>
            <Share2 size={18} aria-hidden="true" /> Share
          </Button>
        )}
        {canEdit && (
          <button
            type="button"
            className="menu-row__more"
            aria-label="Change this event"
            onClick={() => setOpen('change')}
          >
            <MoreHorizontal size={24} aria-hidden="true" />
          </button>
        )}
      </div>
      <p className="event-when">
        {[whenText(event), peopleText(event)].filter(Boolean).join(', ')}
      </p>
      {!canEdit && (
        <p className="event-look">
          <Eye size={20} aria-hidden="true" /> You can look at this one, but not change it.
        </p>
      )}
      {days.length > 1 && (
        <div className="chips" role="group" aria-label="Which day">
          {days.map((d) => (
            <button
              key={d.id}
              type="button"
              className="chip"
              aria-pressed={d.id === day.id}
              onClick={() => setDayId(d.id)}
            >
              {d.name}
            </button>
          ))}
        </div>
      )}
      {day && canEdit && (
        <div className="seg event-status" role="group" aria-label="How far along">
          {EVENT_STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={day.status === status}
              onClick={() => commit((now) => updateDay(now, day.id, { status }))}
            >
              {inSentence(status)}
            </button>
          ))}
        </div>
      )}
      {day && !canEdit && day.status !== 'Not Started' && (
        <p className="event-when">{inSentence(day.status)}</p>
      )}

      <div className="event-body">
        {day && (
          <MenuCard
            key={day.id}
            day={day}
            title={isDayEvent ? '' : day.name}
            rows={rows}
            viewer={viewer}
            canEdit={canEdit}
            onClaim={(row) => give(row, claimName(viewer))}
            onMore={(row) => setLineAt(row.index)}
            onAdd={() => setOpen('add')}
          />
        )}

        <aside className="event-aside">
          <section>
            <h2>Who’s coming</h2>
            {people.length > 0 ? (
              <ul className="event-people">
                {people.map(({ name, answer }) => (
                  <li key={name}>
                    <span className="event-people__face" aria-hidden="true">
                      {name.charAt(0).toUpperCase()}
                    </span>
                    <span>{name}</span>
                    <small>{answer}</small>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{peopleText(event) || 'No one added yet.'}</p>
            )}
            {canEdit && (
              <Button variant="outline-secondary" onClick={() => setOpen('guests')}>
                <UserPlus size={18} aria-hidden="true" /> Guests
              </Button>
            )}
          </section>

          <section>
            <h2>Notes</h2>
            {canEdit ? (
              <textarea
                key={stored.notes}
                className="form-control event-notes"
                aria-label={`Notes for ${event.name}`}
                placeholder="Allergies, who has the big pan, what time to be there"
                maxLength={2000}
                rows={4}
                defaultValue={event.notes || ''}
                onBlur={(blur) => {
                  const notes = blur.target.value.trim();
                  if (notes !== (event.notes || '')) commit((now) => ({ ...now, notes }));
                }}
              />
            ) : (
              <p className="event-notes__read">{event.notes || 'None yet.'}</p>
            )}
          </section>

          <section>
            <h2>To buy</h2>
            <p>
              {!rows.some((row) => row.recipe)
                ? 'Put a recipe on the menu and its ingredients can go on the shopping list.'
                : missing === 0
                  ? 'Everything on this menu is on the shopping list.'
                  : missing === 1
                    ? 'One thing on this menu is not on the shopping list yet.'
                    : `${missing} things on this menu are not on the shopping list yet.`}
            </p>
            <div className="event-acts">
              {missing > 0 && (
                <Button variant="outline-secondary" disabled={shopping} onClick={() => shop([day])}>
                  <ShoppingBasket size={18} aria-hidden="true" />{' '}
                  {shopping ? 'Adding…' : 'Shop for this menu'}
                </Button>
              )}
              {days.length > 1 && toBuy(event, days) > missing && (
                <Button variant="outline-secondary" disabled={shopping} onClick={() => shop(days)}>
                  Shop for every day
                </Button>
              )}
              <Link to="/shopping-list" className="event-link">
                Open the list
              </Link>
            </div>
          </section>

          {cookable.length > 0 && (
            <section>
              <h2>Cooking</h2>
              {day.date ? (
                <>
                  <p>What to start when, worked back from the time you eat.</p>
                  <Button variant="outline-secondary" onClick={() => setOpen('clock')}>
                    <AlarmClock size={18} aria-hidden="true" /> {longDate(day.date).split(',')[0]}{' '}
                    by the clock
                  </Button>
                  <CookingTimeline
                    show={open === 'clock'}
                    onHide={close}
                    dayKey={day.date}
                    dayLabel={day.name}
                    recipes={cookable}
                  />
                </>
              ) : (
                <p data-testid="timeline-needs-date">
                  Give {isDayEvent ? 'it' : day.name} a date to plan the cooking.
                </p>
              )}
            </section>
          )}

          {rows.length > 0 && (
            <section>
              <h2>Print</h2>
              <p>Folding tent cards for the table and a menu page, in a look you pick.</p>
              <Button variant="outline-secondary" onClick={() => setOpen('print')}>
                <Printer size={18} aria-hidden="true" /> Cards and menu
              </Button>
            </section>
          )}
        </aside>
      </div>

      {open === 'share' && (
        <Sheet show onHide={close} title={`Share ${event.name}`}>
          <ShareControls
            kind="event"
            eventId={event.id}
            what={`plan ${event.name} with you: its days, menu, who’s bringing what and its shopping`}
          />
        </Sheet>
      )}
      {open === 'change' && (
        <ChangeEventSheet
          event={event}
          onSave={(next, said) => change(next, said)}
          onReuse={onReuse && (() => onReuse(event))}
          onDelete={
            onDelete &&
            (() => {
              close();
              onDelete(event);
            })
          }
          onHide={close}
        />
      )}
      {open === 'guests' && (
        <GuestsSheet
          event={event}
          onSave={(guests) => commit((now) => withGuests(now, guests))}
          onHide={close}
        />
      )}
      {open === 'add' && (
        <AddDishSheet
          day={day}
          dishes={dishes}
          onAdd={(dish) => commit((now) => addToMenu(now, day.id, dish))}
          onHide={close}
        />
      )}
      {line && (
        <MenuLineSheet
          row={{ ...line, index: lineAt }}
          people={people}
          viewer={viewer}
          onWho={(who) => give({ ...line, index: lineAt }, who)}
          onCourse={(course) => commit((now) => setCourse(now, day.id, lineAt, course))}
          onRemove={() =>
            change(
              (now) => removeFromMenu(now, day.id, lineAt),
              `${line.label} is off the menu.`,
              (now) => restoreToMenu(now, day.id, lineAt, line.line)
            )
          }
          onHide={() => setLineAt(null)}
        />
      )}
      {open === 'print' && (
        <Suspense fallback={null}>
          <PrintPanel
            event={event}
            day={day}
            menu={rows}
            otherMenus={days
              .filter((d) => d.id !== day.id)
              .map((d) => ({ day: d, menu: menuRecipes(d, dishes, recipesById) }))}
            canEdit={canEdit}
            onSave={(next) => commit(next)}
            onHide={close}
          />
        </Suspense>
      )}
    </>
  );
};

export default EventView;
