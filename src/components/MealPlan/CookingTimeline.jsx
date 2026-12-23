// src/components/MealPlan/CookingTimeline.jsx
// "What do I start when?" for a day's cooking, worked back from when you eat.
//
// The plan comes from src/utils/cookingTimeline.js: every step of every
// recipe placed as late as it can go, one pair of hands, one oven
// temperature at a time. This only shows it, by phase, with the longest wait
// first because it is the one people miss, and an honest line about which
// times are guesses.

import React, { useMemo, useState } from 'react';
import { Form, Modal } from 'react-bootstrap';
import { AlertTriangle, Flame, Hand, Hourglass, Timer } from 'lucide-react';

import { buildTimeline, durationLabel } from '../../utils/cookingTimeline';
import { fromDayKey } from '../../hooks/useMealPlan';
import './CookingTimeline.css';

const DEFAULT_SERVE = '18:30';

const FIRST_WARNINGS = 2;

/** What to watch for. A big menu has one for nearly every dish, so most wait. */
const Warnings = ({ list }) => {
  const [all, setAll] = useState(false);
  const more = list.length - FIRST_WARNINGS;
  return (
    <>
      <ul className="cook-timeline__warnings">
        {(all ? list : list.slice(0, FIRST_WARNINGS)).map((warning) => (
          <li key={warning}>
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{warning}</span>
          </li>
        ))}
      </ul>
      {more > 0 && !all && (
        <button type="button" className="cook-timeline__more" onClick={() => setAll(true)}>
          {more === 1 ? 'Show one more' : `Show ${more} more`}
        </button>
      )}
    </>
  );
};

const ATTENTION = {
  'hands-on': { label: 'Hands-on', Icon: Hand },
  check: { label: 'Check now and then', Icon: Timer },
  'walk-away': { label: 'Walk away', Icon: Hourglass },
};

/** "18:30" on a YYYY-MM-DD local day → a Date, or null. */
export const serveDate = (dayKey, time) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(time ?? ''));
  if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(String(dayKey ?? ''))) return null;
  const date = fromDayKey(dayKey);
  date.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return date;
};

const clock = (date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** The time, with the weekday when it is not the day of the meal. */
const when = (date, serve) =>
  date.toDateString() === serve.toDateString()
    ? clock(date)
    : `${date.toLocaleDateString([], { weekday: 'short' })} ${clock(date)}`;

/**
 * @param {boolean}  show
 * @param {function} onHide
 * @param {string}   dayKey   - YYYY-MM-DD, a local day
 * @param {string}   dayLabel - "Saturday", "Christmas Day"
 * @param {Array}    recipes  - the recipe documents being cooked that day
 * @param {object}   [makeAhead] - the day's overload and what can be done sooner
 *                                 (src/utils/makeAhead.js overloadedDays)
 */
const CookingTimeline = ({ show, onHide, dayKey, dayLabel, recipes = [], makeAhead = null }) => {
  const [time, setTime] = useState(DEFAULT_SERVE);
  const serveMs = serveDate(dayKey, time)?.getTime() ?? null;
  const plan = useMemo(
    () => (!show || serveMs === null ? null : buildTimeline(recipes, new Date(serveMs))),
    [show, recipes, serveMs]
  );

  return (
    <Modal show={show} onHide={onHide} fullscreen="sm-down" scrollable centered>
      <Modal.Header closeButton>
        <Modal.Title as="h2" className="h5">
          Timeline for {dayLabel}
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className="cook-timeline">
        <Form.Group controlId="cook-timeline-serve" className="cook-timeline__serve">
          <Form.Label>Eat at</Form.Label>
          <Form.Control
            type="time"
            value={time}
            step={300}
            onChange={(e) => setTime(e.target.value)}
          />
        </Form.Group>

        {makeAhead?.tips?.length > 0 && (
          <section className="cook-timeline__ahead" data-testid="timeline-make-ahead">
            <h3>Lighten the day</h3>
            <p>
              About {durationLabel(makeAhead.handsOn)} of this is hands-on. These can be done
              sooner:
            </p>
            <ul>
              {makeAhead.tips.map((tip) => (
                <li key={tip.id}>
                  <strong>
                    {tip.title} {tip.when}
                  </strong>
                  {tip.title.includes(tip.recipeName) ? '' : ` (${tip.recipeName})`}. {tip.detail}
                </li>
              ))}
            </ul>
          </section>
        )}

        {!plan || plan.tasks.length === 0 ? (
          <p className="cook-timeline__empty">
            None of these meals have steps saved. Add steps to a recipe to plan it here.
          </p>
        ) : (
          <>
            <p className="cook-timeline__summary" aria-live="polite">
              Start at <strong>{when(plan.startAt, plan.serveAt)}</strong> to eat at{' '}
              {clock(plan.serveAt)}.
            </p>

            {plan.firstWait && (
              <p className="cook-timeline__first" data-testid="timeline-first-wait">
                <Hourglass size={18} aria-hidden="true" />
                <span>
                  Start this first, by <strong>{when(plan.firstWait.start, plan.serveAt)}</strong>:{' '}
                  {plan.firstWait.text.replace(/\.$/, '')} ({plan.firstWait.recipeName}).
                </span>
              </p>
            )}

            {plan.warnings.length > 0 && <Warnings list={plan.warnings} />}

            {plan.phases.map((phase) => (
              <section key={phase.key} className="cook-timeline__phase">
                <h3>{phase.label}</h3>
                <ol className="cook-timeline__steps">
                  {phase.tasks.map((task, n) => {
                    const { label, Icon } = ATTENTION[task.attention];
                    return (
                      <li key={`${task.start.getTime()}-${n}`} className="cook-timeline__step">
                        <time dateTime={task.start.toISOString()}>
                          {when(task.start, plan.serveAt)}
                        </time>
                        <div>
                          <p className="cook-timeline__what">{task.text}</p>
                          <p className="cook-timeline__meta">
                            {[task.recipeName, durationLabel(task.minutes, task.estimate)]
                              .filter(Boolean)
                              .join(', ')}
                            <span className={`cook-timeline__tag is-${task.attention}`}>
                              <Icon size={14} aria-hidden="true" />
                              {label}
                            </span>
                            {task.where && (
                              <span className="cook-timeline__tag">
                                <Flame size={14} aria-hidden="true" />
                                {task.where}
                              </span>
                            )}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}

            {plan.estimated && (
              <p className="cook-timeline__note">
                Times marked “about” are guesses from how the step is worded. Go by look and
                temperature, not the clock, and leave a little spare.
              </p>
            )}
          </>
        )}
      </Modal.Body>
    </Modal>
  );
};

export default CookingTimeline;
