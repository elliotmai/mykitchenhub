// src/pages/Events.jsx
// Meals planned around an event (Thanksgiving, a birthday, game night): the
// list of them, or one of them open (?event=<id>). See src/events/eventLogic.js.

import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Spinner } from 'react-bootstrap';
import { ArrowLeft, ChevronRight, Plus } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import useRecipes from '../hooks/useRecipes';
import useShoppingList from '../hooks/useShoppingList';
import { useAuth } from '../hooks/useAuth';
import useDishes from '../dishes/useDishes';
import useStores from '../stores/useStores';
import useEvents from '../events/useEvents';
import { NewEventSheet } from '../events/EventSheets';
import EventTile from '../events/EventTile';
import EventView from '../events/EventView';
import { reuseEvent, shoppingLines, sortEvents, sortedDays } from '../events/eventLogic';
import { peopleText, whenText } from '../events/eventWords';
import ConfirmModal from '../components/Common/ConfirmModal';
import { useToast } from '../components/Common';
import { useKitchen } from '../components/Auth/HouseholdGate';
import './Events.css';

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const things = (n) => (n === 1 ? 'One thing' : `${n} things`);

const Events = () => {
  const { events, loading, error, create, save, remove } = useEvents();
  const { recipes } = useRecipes();
  const { dishes } = useDishes(recipes);
  const { items, addItem, removeItem } = useShoppingList();
  const { usualStore } = useStores();
  const { user } = useAuth();
  const { addToast, showError, showSuccess } = useToast();
  // In someone else's kitchen: partners plan every event, guests their one.
  const { active } = useKitchen();
  const canEdit = !active || active.can_edit !== false;
  const canCreate = !active || (active.kind === 'partner' && canEdit);
  const viewer = {
    partner: Boolean(active),
    me: (user?.displayName || user?.email?.split('@')[0] || 'Me').split(' ')[0],
    household: active?.household || '',
  };

  const [params] = useSearchParams();
  const navigate = useNavigate();
  const openId = params.get('event');
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(null);

  const recipesById = useMemo(() => Object.fromEntries(recipes.map((r) => [r.id, r])), [recipes]);
  const { upcoming, past } = useMemo(() => sortEvents(events, todayKey()), [events]);
  const dated = upcoming.filter((event) => event.days?.some((day) => day.date));
  const undated = upcoming.filter((event) => !event.days?.some((day) => day.date));
  const event = openId && events.find((e) => e.id === openId);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [openId]);

  const report = (result) => {
    if (result && !result.success) showError(result.error);
    return result;
  };

  const start = async (input) => {
    const result = await create(input);
    if (result.success) {
      setAdding(false);
      navigate(`/events?event=${result.id}`);
    }
    return result;
  };

  const reuse = async (old) => {
    const result = report(await create(reuseEvent(old)));
    if (!result?.success) return;
    navigate(`/events?event=${result.id}`);
    showSuccess(`The ${old.name} menu is copied. Give it a new date.`);
  };

  const linesFor = (from, days) => shoppingLines(days, dishes, recipesById, items, from.id);

  const shop = async (from, days) => {
    const lines = linesFor(from, days);
    const added = [];
    for (const line of lines) {
      const store = usualStore(line.name);
      const result = await addItem({ ...line, ...(store ? { store } : {}) });
      if (result.success) added.push(result.id);
    }
    if (added.length < lines.length) {
      showError(`Added ${added.length} of ${lines.length}. The rest did not save.`);
      return;
    }
    addToast({
      variant: 'success',
      topic: 'event',
      message: `${things(added.length)} added to the shopping list.`,
      action: {
        label: 'Undo',
        onClick: () => Promise.all(added.filter(Boolean).map((id) => removeItem(id))),
      },
    });
  };

  const list = (
    <>
      <div className="page-top">
        <h1>Events</h1>
        {canCreate && (
          <Button onClick={() => setAdding(true)}>
            <Plus size={20} aria-hidden="true" /> New event
          </Button>
        )}
      </div>
      {active && <p className="event-when">Planning with {active.household}</p>}
      {upcoming.length === 0 && past.length === 0 ? (
        <div className="cb-none">
          <h2>No events yet</h2>
          <p>
            {canCreate
              ? 'Start one for a holiday or a get-together: plan the menu, see who is bringing what, and shop for it in one go.'
              : 'When you are asked along to one, it shows up here.'}
          </p>
        </div>
      ) : (
        <>
          {dated.length > 0 && (
            <div className="event-tiles">
              {dated.map((e, i) => (
                <EventTile key={e.id} event={e} next={i === 0} />
              ))}
            </div>
          )}
          {undated.length > 0 && (
            <>
              <h2 className="event-heading">No date yet</h2>
              <div className="event-tiles">
                {undated.map((e) => (
                  <EventTile key={e.id} event={e} />
                ))}
              </div>
            </>
          )}
          {upcoming.length === 0 && <p>Nothing coming up.</p>}
          {past.length > 0 && (
            <>
              <h2 className="event-heading">Past events</h2>
              <ul className="event-past">
                {past.map((e) => (
                  <li key={e.id}>
                    <Link to={`/events?event=${e.id}`}>
                      <span>
                        {e.name}
                        <small>{[whenText(e), peopleText(e)].filter(Boolean).join(', ')}</small>
                      </span>
                      <ChevronRight size={20} aria-hidden="true" />
                    </Link>
                    {canCreate && sortedDays(e).some((day) => day.menu?.length > 0) && (
                      <Button variant="outline-secondary" onClick={() => reuse(e)}>
                        Use this menu again
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </>
  );

  return (
    <div className="app-bleed events-page">
      <div className="page-wrap">
        {error && (
          <Alert variant="danger" className="mt-3">
            {error}
          </Alert>
        )}
        {loading ? (
          <div className="event-wait" role="status">
            <Spinner size="sm" aria-hidden="true" /> Getting your events
          </div>
        ) : event ? (
          <EventView
            key={event.id}
            event={event}
            today={todayKey()}
            dishes={dishes}
            recipesById={recipesById}
            viewer={viewer}
            canEdit={canEdit}
            canShare={!active}
            onSave={(next) => save(next).then(report)}
            toBuy={(from, days) => linesFor(from, days).length}
            onShop={shop}
            onReuse={canCreate ? reuse : undefined}
            onDelete={canCreate ? setDeleting : undefined}
          />
        ) : openId ? (
          <div className="cb-none">
            <h2>That event is gone</h2>
            <p>It may have been deleted, or it is not shared with you anymore.</p>
            <Link to="/events" className="page-back">
              <ArrowLeft size={18} aria-hidden="true" /> All events
            </Link>
          </div>
        ) : (
          list
        )}
      </div>

      {adding && <NewEventSheet onCreate={start} onHide={() => setAdding(false)} />}
      <ConfirmModal
        show={Boolean(deleting)}
        onHide={() => setDeleting(null)}
        onConfirm={async () => {
          const result = report(await remove(deleting.id));
          setDeleting(null);
          if (result?.success) navigate('/events', { replace: true });
        }}
        variant="danger"
        title="Delete event"
        message={
          deleting ? `Delete ${deleting.name} and its menu? The recipes stay in your library.` : ''
        }
        confirmText="Delete"
      />
    </div>
  );
};

export default Events;
