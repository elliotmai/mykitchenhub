// src/events/EventTile.jsx
// One event on the Events page: its date, who is coming and what its menu
// still needs. The next one up is the loud one.

import React from 'react';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';

import { dateTile, peopleText, standing, whenText } from './eventWords';

const EventTile = ({ event, next = false }) => {
  const tile = dateTile(event);
  const about = [whenText(event), peopleText(event)].filter(Boolean).join(', ');
  return (
    <Link to={`/events?event=${event.id}`} className={`event-tile${next ? ' is-next' : ''}`}>
      <span className="event-tile__date" aria-hidden="true">
        {tile ? (
          <>
            {tile.month}
            <b>{tile.day}</b>
          </>
        ) : (
          <CalendarDays size={28} />
        )}
      </span>
      <span className="event-tile__words">
        <strong>{event.name}</strong>
        <span>{about}</span>
        <span className="event-tile__need">{standing(event)}</span>
      </span>
      <ChevronRight size={22} aria-hidden="true" />
    </Link>
  );
};

export default EventTile;
