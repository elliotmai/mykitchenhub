// src/events/PrintCards.jsx
// "Print & cards" for one event day: tent place cards (three across on
// landscape paper, folded into little tents) or a menu page. Cards start from
// the day's menu and the guest list and can be edited or added to; a look
// (colors and a font, optionally themed dish names) comes from the AI.
// The preview and the printout are the same markup. See ./printables.js.

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Alert, Button, Form, Modal, Spinner } from 'react-bootstrap';
import { Plus, Printer, Sparkles, Trash2 } from 'lucide-react';

import { themeForEvent } from '../services/eventTheme';
import {
  DEFAULT_THEME,
  FONT_STACKS,
  applyTexts,
  cardsFor,
  cleanTheme,
  makeCard,
  pages,
} from './printables';
import './printCards.css';

const themeVars = (theme) => ({
  '--pc-bg': theme.bg,
  '--pc-ink': theme.ink,
  '--pc-accent': theme.accent,
  '--pc-font': FONT_STACKS[theme.font],
});

const Face = ({ card, back }) => (
  <div className={`pc-face${back ? ' pc-back' : ''}`}>
    <div className={`pc-title${card.title.length > 22 ? ' is-long' : ''}`}>{card.title}</div>
    {card.description && <div className="pc-desc">{card.description}</div>}
    {card.contains && <div className="pc-contains">Contains: {card.contains}</div>}
  </div>
);

const Tents = ({ cards, theme }) =>
  pages(cards).map((page, p) => (
    <div className="pc-page" key={p} style={themeVars(theme)}>
      {page.map((card) => (
        <div className="pc-tent" key={card.id}>
          <Face card={card} back />
          <Face card={card} />
          <div className="pc-tab">Glue tab</div>
        </div>
      ))}
    </div>
  ));

const MenuPage = ({ title, dateLabel, cards, theme }) => (
  <div className="pc-menu" style={themeVars(theme)}>
    <h1>{title}</h1>
    {dateLabel && <div className="pc-date">{dateLabel}</div>}
    {cards.map((c) => (
      <div key={c.id}>
        <div className="pc-item">{c.title}</div>
        {c.description && <div className="pc-item-desc">{c.description}</div>}
      </div>
    ))}
  </div>
);

const Sheet = ({ mode, cards, theme, event, day, dateLabel }) =>
  mode === 'menu' ? (
    <MenuPage title={day.name || event.name} dateLabel={dateLabel} cards={cards} theme={theme} />
  ) : (
    <Tents cards={cards} theme={theme} />
  );

const PrintCards = ({ show, onHide, event, day, menu, canEdit, onSave }) => {
  const saved = event.printables?.[day.id];
  const [mode, setMode] = useState('cards');
  const [kind, setKind] = useState(saved?.kind || 'dishes');
  const [theme, setTheme] = useState(() => cleanTheme(saved?.theme || DEFAULT_THEME));
  const [cards, setCards] = useState(() => saved?.cards || null);
  const [style, setStyle] = useState(saved?.style || '');
  const [rename, setRename] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Cards start from the menu and guests until someone edits or saves them.
  const fresh = useMemo(
    () => cardsFor(kind, { guests: event.guests, menu }),
    [kind, event.guests, menu]
  );
  const shown = cards || fresh;
  const edit = (next) => setCards(next);

  const change = (id, patch) => edit(shown.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const makeLook = async () => {
    setBusy(true);
    setError('');
    try {
      const guestTitles = new Set(
        cardsFor('guests', { guests: event.guests, menu }).map((c) => c.title)
      );
      const out = await themeForEvent({
        eventName: event.name,
        style: style || event.name,
        renameDishes: rename,
        cards: shown.map((c) => ({
          title: c.title,
          description: c.description,
          isGuest: kind === 'guests' || (kind === 'both' && guestTitles.has(c.title)),
        })),
      });
      setTheme(cleanTheme(out.theme));
      if (rename) edit(applyTexts(shown, out.cards));
    } catch (err) {
      setError(err?.message || 'Could not make a look. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const persist = () =>
    onSave({
      ...event,
      printables: {
        ...(event.printables || {}),
        [day.id]: { theme, cards: shown, kind, style },
      },
    });

  const print = async () => {
    if (canEdit) await persist();
    const css = document.createElement('style');
    css.textContent = `@page { size: ${mode === 'menu' ? 'portrait' : 'landscape'}; margin: 0; }`;
    document.head.appendChild(css);
    document.body.classList.add('mkh-printing');
    const done = () => {
      document.body.classList.remove('mkh-printing');
      css.remove();
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    window.print();
  };

  const dateLabel = day.date
    ? new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      })
    : '';
  const sheet = (
    <Sheet mode={mode} cards={shown} theme={theme} event={event} day={day} dateLabel={dateLabel} />
  );
  const pageW = mode === 'menu' ? 8.5 : 11;

  return (
    <Modal show={show} onHide={onHide} size="xl" aria-labelledby="pc-title" scrollable>
      <Modal.Header closeButton>
        <Modal.Title id="pc-title" as="h2" style={{ fontSize: '1.1rem' }}>
          Print {day.name}
        </Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <div className="row g-3">
          <div className="col-lg-4 d-flex flex-column gap-2">
            <Form.Group>
              <Form.Label className="small mb-1">What to print</Form.Label>
              <Form.Select
                value={mode}
                onChange={(e) => setMode(e.target.value)}
                aria-label="What to print"
              >
                <option value="cards">Tent place cards (3 across, landscape)</option>
                <option value="menu">Menu page</option>
              </Form.Select>
            </Form.Group>
            {mode === 'cards' && (
              <Form.Group>
                <Form.Label className="small mb-1">Cards for</Form.Label>
                <Form.Select
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setCards(null);
                  }}
                  aria-label="Cards for"
                >
                  <option value="dishes">Dishes on the menu</option>
                  <option value="guests">Guests</option>
                  <option value="both">Both</option>
                </Form.Select>
              </Form.Group>
            )}
            {canEdit && (
              <Form.Group className="d-flex flex-column gap-1">
                <Form.Label className="small mb-0">Theme</Form.Label>
                <Form.Control
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  placeholder="Spooky Halloween, cozy harvest, game day…"
                  maxLength={300}
                  aria-label="Describe the theme"
                />
                {mode === 'cards' && kind !== 'guests' && (
                  <Form.Check
                    id="pc-rename"
                    type="switch"
                    label="Give dishes themed names"
                    checked={rename}
                    onChange={(e) => setRename(e.target.checked)}
                  />
                )}
                <Button
                  variant="outline-primary"
                  className="d-flex align-items-center justify-content-center gap-1"
                  onClick={makeLook}
                  disabled={busy || shown.length === 0}
                  style={{ minHeight: 44 }}
                >
                  {busy ? (
                    <Spinner size="sm" animation="border" />
                  ) : (
                    <Sparkles size={16} aria-hidden="true" />
                  )}{' '}
                  {busy ? 'Making a look…' : 'Make a look with AI'}
                </Button>
                <span className="text-muted" style={{ fontSize: 'var(--mkh-font-size-tiny)' }}>
                  Look: {theme.name}
                </span>
              </Form.Group>
            )}
            {error && (
              <Alert variant="danger" className="py-2 mb-0">
                {error}
              </Alert>
            )}

            {mode === 'cards' && (
              <div className="d-flex flex-column gap-2">
                <strong className="small">Cards ({shown.length})</strong>
                {shown.map((c) => (
                  <div key={c.id} className="d-flex flex-column gap-1 border rounded p-2">
                    <div className="d-flex gap-1">
                      <Form.Control
                        size="sm"
                        value={c.title}
                        aria-label="Card title"
                        disabled={!canEdit}
                        onChange={(e) => change(c.id, { title: e.target.value.slice(0, 80) })}
                      />
                      {canEdit && (
                        <Button
                          size="sm"
                          variant="link"
                          className="text-muted"
                          aria-label={`Remove the ${c.title} card`}
                          onClick={() => edit(shown.filter((x) => x.id !== c.id))}
                          style={{ minWidth: 44, minHeight: 44 }}
                        >
                          <Trash2 size={14} />
                        </Button>
                      )}
                    </div>
                    <Form.Control
                      size="sm"
                      value={c.description}
                      placeholder="A short line (optional)"
                      aria-label={`Line under ${c.title}`}
                      disabled={!canEdit}
                      onChange={(e) => change(c.id, { description: e.target.value.slice(0, 200) })}
                    />
                    {c.unchecked && !c.contains && (
                      <span className="text-warning-emphasis small" role="note">
                        No ingredients on file, so no Contains line. Check for allergens.
                      </span>
                    )}
                    <Form.Control
                      size="sm"
                      value={c.contains}
                      placeholder="Contains: dairy, eggs"
                      aria-label={`Contains on ${c.title}`}
                      disabled={!canEdit}
                      onChange={(e) => change(c.id, { contains: e.target.value.slice(0, 100) })}
                    />
                  </div>
                ))}
                {canEdit && (
                  <Button
                    size="sm"
                    variant="link"
                    className="p-0 align-self-start"
                    onClick={() => edit([...shown, makeCard({ title: 'New card' })])}
                  >
                    <Plus size={14} aria-hidden="true" /> Add a card
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="col-lg-8">
            <div className="pc-preview" aria-label="Preview">
              {shown.length === 0 ? (
                <span className="text-muted">
                  Nothing to print yet. Add dishes to {day.name}, or guests to the event.
                </span>
              ) : (
                <div
                  className="pc-preview-frame"
                  style={{ zoom: Math.min(0.6, 640 / (pageW * 96)) }}
                >
                  {sheet}
                </div>
              )}
            </div>
            <p className="text-muted mt-2 mb-0" style={{ fontSize: 'var(--mkh-font-size-tiny)' }}>
              Cut out each strip and fold on the dashed line so the back reads from the other side.
              Glue the tab inside to make a tent. Contains lines are guessed from ingredient names,
              so check them before guests rely on them.
            </p>
          </div>
        </div>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onHide} style={{ minHeight: 44 }}>
          Close
        </Button>
        <Button
          className="d-flex align-items-center gap-1"
          onClick={print}
          disabled={shown.length === 0}
          style={{ minHeight: 44 }}
        >
          <Printer size={16} aria-hidden="true" /> Print or save as PDF
        </Button>
      </Modal.Footer>
      {show && createPortal(<div className="pc-print-root">{sheet}</div>, document.body)}
    </Modal>
  );
};

export default PrintCards;
