// src/timers/TimerTray.jsx
// Running timers, and a way to start one. On pages with the top bar, its clock
// counts down the next one and opens the sheet here, which lists them all.
// Cook mode and the fridge display have no top bar, so there each timer is a
// chip of its own. Stopping one always asks first.

import React, { useState } from 'react';
import { Button, Form, InputGroup } from 'react-bootstrap';
import { Timer } from 'lucide-react';

import ConfirmModal from '../components/Common/ConfirmModal';
import Sheet from '../components/Common/Sheet';
import { useTimers } from './TimersProvider';
import { isDone, timerText } from './timerLogic';

const QUICK = [1, 5, 10, 15, 30, 60];

const TimerTray = () => {
  const { timers, now, start, stop, error, adding: open, setAdding: setOpen } = useTimers();
  const [minutes, setMinutes] = useState('');
  const [label, setLabel] = useState('');
  const [problem, setProblem] = useState(null);
  // The timer waiting on "stop it?", answered in an in-app dialog rather than
  // the browser's own confirm box, which froze the page and looked foreign.
  const [stopping, setStopping] = useState(null);

  const begin = async (mins, name = label) => {
    const result = await start({ minutes: mins, label: name });
    if (result.success) {
      setOpen(false);
      setMinutes('');
      setLabel('');
      setProblem(null);
    } else {
      setProblem(result.error);
    }
  };

  const submit = (event) => {
    event.preventDefault();
    begin(Number(minutes));
  };

  const cancel = (t) => {
    setOpen(false);
    setStopping(t);
  };
  const running = timers.filter((t) => !isDone(t, now)).sort((a, b) => a.endsAt - b.endsAt);

  return (
    <div className="kitchen-timer-tray" aria-label="Kitchen timers">
      <ConfirmModal
        show={Boolean(stopping)}
        onHide={() => setStopping(null)}
        onConfirm={() => {
          if (stopping) stop(stopping.id);
          setStopping(null);
        }}
        title={stopping ? `Stop the ${stopping.label} timer?` : 'Stop the timer?'}
        message="It stops on every screen in the house."
        confirmText="Stop timer"
        cancelText="Keep it running"
        variant="warning"
      />
      {running.map((t) => (
        <button
          key={t.id}
          type="button"
          className="kitchen-timer-chip"
          onClick={() => cancel(t)}
          aria-label={`${t.label}, ${timerText(t, now)} left. Tap to stop.`}
        >
          <Timer size={16} aria-hidden="true" />
          <span className="kitchen-timer-chip__label">{t.label}</span>
          <b>{timerText(t, now)}</b>
        </button>
      ))}

      <button
        type="button"
        className="kitchen-timer-add"
        onClick={() => setOpen(true)}
        aria-label="Start a timer"
        title="Start a timer"
      >
        <Timer size={22} aria-hidden="true" />
      </button>

      <Sheet
        show={open}
        onHide={() => setOpen(false)}
        title={running.length ? 'Timers' : 'New timer'}
      >
        {running.length > 0 && (
          <ul className="kitchen-timer-list">
            {running.map((t) => (
              <li key={t.id}>
                <span>{t.label}</span>
                <b>{timerText(t, now)}</b>
                <Button variant="light" onClick={() => cancel(t)} aria-label={`Stop ${t.label}`}>
                  Stop
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Form onSubmit={submit}>
          <Form.Label className="sheet__label" htmlFor="kitchen-timer-name">
            {running.length
              ? 'Another one for? You can leave this empty'
              : 'What for? You can leave this empty'}
          </Form.Label>
          <Form.Control
            id="kitchen-timer-name"
            placeholder="Like rice or eggs"
            value={label}
            maxLength={120}
            onChange={(e) => setLabel(e.target.value)}
            aria-label="Timer name"
          />
          <span className="sheet__label">How long?</span>
          <div className="kitchen-timer-quick">
            {QUICK.map((m) => (
              <Button key={m} variant="light" onClick={() => begin(m)}>
                {m} min
              </Button>
            ))}
          </div>
          <InputGroup>
            <Form.Control
              type="number"
              min="1"
              max="1440"
              inputMode="numeric"
              placeholder="Other minutes"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              aria-label="Minutes"
            />
            <Button type="submit" disabled={!Number(minutes)}>
              Start
            </Button>
          </InputGroup>
          {(problem || error) && <p className="text-danger mt-2 mb-0">{problem || error}</p>}
        </Form>
      </Sheet>
    </div>
  );
};

export default TimerTray;
