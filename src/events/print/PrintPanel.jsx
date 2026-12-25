// src/events/print/PrintPanel.jsx
// "Print tents and menu" for one event day. A look comes from a ready-made
// list or from the person's own words (AI); the cards come from the day's
// menu and can be reworded, left out or added to. Loaded only when opened
// (EventView.jsx): the fonts and decorations are its weight, not the app's.

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Alert, Button, Form, Modal, Spinner } from 'react-bootstrap';
import { Plus, Printer, Sparkles } from 'lucide-react';

import '@fontsource/unifrakturcook/latin-700.css';
import '@fontsource/graduate/latin-400.css';
import '@fontsource/bodoni-moda/latin-500.css';
import '@fontsource/bodoni-moda/latin-600.css';
import '@fontsource/mountains-of-christmas/latin-700.css';
import '@fontsource/great-vibes/latin-400.css';
import '@fontsource/bangers/latin-400.css';
import '@fontsource/rye/latin-400.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/cinzel/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';

import { makeEventTheme } from '../../services/eventTheme';
import MOTIF_PATHS from './motifs.json';
import { COURSES, PRESETS, cleanTheme } from './printTheme';
import {
  applyNames,
  cardName,
  mergeCards,
  needsCheck,
  newCard,
  openPrintables,
} from './printCards';
import PrintSheets, { fontsReady } from './PrintSheets';
import './print.css';

const VIEWS = [
  ['tents', 'Tent cards'],
  ['table', 'On the table'],
  ['menu', 'Menu'],
];

const HINTS = {
  tents:
    'Letter paper, landscape. Cut out each strip, fold on the lines between the panels, and glue the tab inside. The top half is upside down so the card reads from both sides.',
  table: 'How the cards look folded and standing. Printing gives you the flat tent cards.',
  menu: 'Letter paper, portrait. Dishes are grouped by the course set on each card.',
};

const Look = ({ theme, chosen, onPick }) => (
  <button type="button" className="ep-look" aria-pressed={chosen} onClick={onPick}>
    <span style={{ background: theme.bg, color: theme.motifColors[0] }}>
      <svg viewBox="0 0 512 512" aria-hidden="true">
        <path fill="currentColor" d={MOTIF_PATHS[theme.motifs[0] || 'fern']} />
      </svg>
    </span>
    <span>{theme.name}</span>
  </button>
);

const CardFields = ({ card, fun, onChange, onRemove }) => {
  const named = fun && card.fun;
  const id = `ep-${card.key}`;
  return (
    <details className={`ep-card${card.hidden ? ' is-off' : ''}`}>
      <summary>
        <span>{cardName(card, fun) || 'No name'}</span>
        {needsCheck(card) && !card.hidden && <span className="ep-check">Check allergens</span>}
      </summary>
      <div className="ep-fields">
        <Form.Group controlId={`${id}-name`}>
          <Form.Label>Name</Form.Label>
          <Form.Control
            value={named ? card.fun : card.title}
            maxLength={80}
            onChange={(e) => onChange({ [named ? 'fun' : 'title']: e.target.value })}
          />
        </Form.Group>
        <Form.Group controlId={`${id}-about`}>
          <Form.Label>Description</Form.Label>
          <Form.Control
            value={card.description}
            maxLength={160}
            onChange={(e) => onChange({ description: e.target.value })}
          />
        </Form.Group>
        <Form.Group controlId={`${id}-contains`}>
          <Form.Label>Contains</Form.Label>
          <Form.Control
            value={card.contains}
            maxLength={100}
            placeholder="dairy, egg"
            aria-describedby={needsCheck(card) ? `${id}-check` : undefined}
            onChange={(e) => onChange({ contains: e.target.value })}
          />
          {needsCheck(card) && (
            <Form.Text id={`${id}-check`} className="ep-check" style={{ whiteSpace: 'normal' }}>
              Nothing was recognized in the recipe, so the card says nothing about allergens. Check
              the dish and type what it contains, or “none”.
            </Form.Text>
          )}
        </Form.Group>
        <Form.Group controlId={`${id}-course`}>
          <Form.Label>Course</Form.Label>
          <Form.Select value={card.course} onChange={(e) => onChange({ course: e.target.value })}>
            <option value="">No course</option>
            {COURSES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Form.Select>
        </Form.Group>
        <Button
          variant="link"
          className="p-0 text-start"
          style={{ minHeight: 44 }}
          onClick={onRemove}
        >
          {card.custom
            ? 'Delete this card'
            : card.hidden
              ? 'Print this card'
              : 'Leave this card out'}
        </Button>
      </div>
    </details>
  );
};

/** @param {array} otherMenus - [{ day, menu }] for the event's other days */
const needsOwnTab = () => {
  try {
    if (window.self !== window.top) return true;
  } catch (e) {
    return true;
  }
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
};

const PrintPanel = ({ onHide, event, day, menu, otherMenus = [], canEdit, onSave }) => {
  const saved = event.printables?.[day.id];
  const [state, setState] = useState(() => openPrintables(saved, menu));
  const [view, setView] = useState('tents');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = useRef(false);
  const open = useRef(true);
  useEffect(
    () => () => {
      open.current = false;
    },
    []
  );

  const update = (patch) => {
    changed.current = true;
    setState((s) => ({ ...s, ...(typeof patch === 'function' ? patch(s) : patch) }));
  };
  const { theme, prompt, fun, showCourse } = state;
  // Today's menu, with the words set here: a dish can come or go while this is open.
  const cards = mergeCards(state.cards, menu);
  const printed = cards.filter((c) => !c.hidden);
  const unchecked = printed.filter(needsCheck).length;
  const title = event.days?.length > 1 && day.name !== event.name ? day.name : event.name;

  const setCard = (key, patch) =>
    update({ cards: cards.map((c) => (c.key === key ? { ...c, ...patch } : c)) });
  const removeCard = (card) =>
    card.custom
      ? update({ cards: cards.filter((c) => c.key !== card.key) })
      : setCard(card.key, { hidden: !card.hidden });

  const save = async () => {
    if (!canEdit || !changed.current) return;
    changed.current = false;
    const result = await onSave({
      ...event,
      printables: { ...(event.printables || {}), [day.id]: { ...state, cards } },
    });
    if (result && !result.success) changed.current = true;
  };

  const makeTheme = async (e) => {
    e.preventDefault();
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError('');
    const sent = printed;
    try {
      const out = await makeEventTheme({
        eventName: event.name,
        style: prompt.trim(),
        dishes: sent.map((c) => ({ name: c.title, about: c.description })),
      });
      if (!open.current) return;
      update((s) => ({
        theme: cleanTheme(out.theme),
        cards: applyNames(mergeCards(s.cards, menu), sent, out.dishes),
      }));
    } catch (err) {
      if (open.current) setError(err?.message || 'Could not make that theme. Try again.');
    } finally {
      if (open.current) setBusy(false);
    }
  };

  const close = () => {
    save();
    onHide();
  };

  const print = async () => {
    const pageRule = `@page { size: letter ${view === 'menu' ? 'portrait' : 'landscape'}; margin: 0; }`;
    // Inside Hive's frame or on an iPhone, window.print() quietly does nothing.
    // Open the cards in their own tab instead, which can print (or Share > Print).
    if (needsOwnTab()) {
      const tab = window.open('', '_blank');
      await fontsReady(theme);
      const sheet = document.querySelector('body > .ep-print');
      if (tab && sheet) {
        const head = [...document.querySelectorAll('style, link[rel="stylesheet"]')]
          .map((n) => n.outerHTML)
          .join('');
        tab.document.open();
        tab.document.write(
          `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=0.4"><title>${String(title || 'Cards').replace(/[<>&]/g, '')}</title>${head}<style>${pageRule}
body{margin:0;background:#fff}.ep-print{position:static!important;visibility:visible!important;left:auto!important}
.ep-print .ep-paper{margin:0 auto 16px}@media print{.ep-print .ep-paper{margin:0}}</style></head>
<body>${sheet.outerHTML}</body></html>`
        );
        tab.document.close();
        setTimeout(() => {
          try {
            tab.focus();
            tab.print();
          } catch (e) {
            /* the tab stays open to print from its Share menu */
          }
        }, 1200);
        save();
        return;
      }
      tab?.close();
    }
    await fontsReady(theme);
    const page = document.createElement('style');
    page.textContent = pageRule;
    document.head.appendChild(page);
    document.body.classList.add('ep-printing');
    window.addEventListener(
      'afterprint',
      () => {
        document.body.classList.remove('ep-printing');
        page.remove();
      },
      { once: true }
    );
    window.print();
    save();
  };

  // Every card of the event is one size, so the other days' cards count too.
  const otherCards = otherMenus.flatMap((other) =>
    mergeCards(event.printables?.[other.day.id]?.cards, other.menu).filter((c) => !c.hidden)
  );
  const sheets = { title, cards: printed, otherCards, theme, fun, showCourse };
  const empty = printed.length === 0;

  return (
    <Modal show onHide={close} fullscreen="lg-down" size="xl" scrollable aria-labelledby="ep-title">
      <Modal.Header closeButton>
        <Modal.Title id="ep-title" as="h2" className="h5 mb-0">
          Cards and menu for {title}
        </Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <div className="ep-panel-grid">
          <div className="ep-controls">
            {canEdit && (
              <Form onSubmit={makeTheme}>
                <Form.Group controlId="ep-prompt">
                  <Form.Label>Describe the theme</Form.Label>
                  <Form.Control
                    as="textarea"
                    rows={2}
                    value={prompt}
                    maxLength={300}
                    placeholder="Spooky gothic Halloween with a picnic tablecloth"
                    onChange={(e) => update({ prompt: e.target.value })}
                  />
                </Form.Group>
                <Button
                  type="submit"
                  variant="outline-primary"
                  className="w-100 mt-2 d-flex align-items-center justify-content-center gap-2"
                  style={{ minHeight: 44 }}
                  disabled={busy || !prompt.trim()}
                  aria-describedby={prompt.trim() ? undefined : 'ep-prompt-why'}
                >
                  {busy ? (
                    <Spinner size="sm" animation="border" aria-hidden="true" />
                  ) : (
                    <Sparkles size={18} aria-hidden="true" />
                  )}
                  {busy ? 'Making the theme' : 'Make this theme'}
                </Button>
                {!prompt.trim() && (
                  <Form.Text id="ep-prompt-why">
                    Say what you want, and AI picks the colors, lettering, decorations and dish
                    names.
                  </Form.Text>
                )}
              </Form>
            )}
            {error && (
              <Alert variant="danger" className="py-2 mb-0">
                {error}
              </Alert>
            )}
            {canEdit && (
              <div role="group" aria-label="Ready-made themes">
                <div className="form-label">Or start with a ready-made one</div>
                <div className="ep-looks">
                  {PRESETS.map((p) => (
                    <Look
                      key={p.name}
                      theme={cleanTheme(p)}
                      chosen={theme.name === p.name && theme.bg === p.bg}
                      onPick={() => update({ theme: cleanTheme(p), prompt: p.prompt })}
                    />
                  ))}
                </div>
              </div>
            )}
            <div>
              <Form.Check
                type="switch"
                id="ep-fun"
                className="py-2"
                label="Fun dish names to match"
                checked={fun}
                onChange={(e) => update({ fun: e.target.checked })}
              />
              {fun && !cards.some((c) => c.fun) && (
                <Form.Text>The fun names come with “Make this theme”.</Form.Text>
              )}
              <Form.Check
                type="switch"
                id="ep-course"
                className="py-2"
                label="Show the course"
                checked={showCourse}
                onChange={(e) => update({ showCourse: e.target.checked })}
              />
            </div>
            {canEdit && (
              <div>
                <div className="form-label mb-0">Cards</div>
                {cards.map((c) => (
                  <CardFields
                    key={c.key}
                    card={c}
                    fun={fun}
                    onChange={(patch) => setCard(c.key, patch)}
                    onRemove={() => removeCard(c)}
                  />
                ))}
                <Button
                  variant="link"
                  className="p-0 d-flex align-items-center gap-1"
                  style={{ minHeight: 44 }}
                  onClick={() => update({ cards: [...cards, newCard()] })}
                >
                  <Plus size={16} aria-hidden="true" /> Add a card
                </Button>
              </div>
            )}
          </div>

          <div className="ep-preview">
            <div className="ep-toolbar">
              {VIEWS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className="ep-view"
                  aria-pressed={view === id}
                  onClick={() => setView(id)}
                >
                  {label}
                </button>
              ))}
              <Button
                className="ms-auto d-flex align-items-center gap-2"
                onClick={print}
                disabled={empty}
              >
                <Printer size={18} aria-hidden="true" />
                {view === 'menu' ? 'Print menu' : 'Print cards'}
              </Button>
            </div>
            {empty ? (
              <p className="ep-hint">Every card is left out. Print one again, or add a card.</p>
            ) : (
              <>
                <div className="ep-desk">
                  <PrintSheets view={view} {...sheets} data-testid="ep-preview" />
                </div>
                <p className="ep-hint">{HINTS[view]}</p>
                {view !== 'menu' && (
                  <p className="ep-hint">
                    {unchecked > 0 && (
                      <strong className="ep-check" style={{ whiteSpace: 'normal' }}>
                        {unchecked === 1 ? '1 card has' : `${unchecked} cards have`} no allergens
                        listed.{' '}
                      </strong>
                    )}
                    “Contains” is read from ingredient names and can miss things. Check it before
                    guests rely on it.
                  </p>
                )}
              </>
            )}
            <p className="ep-hint" style={{ fontSize: 'var(--mkh-font-size-tiny)' }}>
              Decorations from{' '}
              <a href="https://game-icons.net" target="_blank" rel="noreferrer">
                Game-icons.net
              </a>{' '}
              (CC BY 3.0).
            </p>
          </div>
        </div>
      </Modal.Body>
      {!empty &&
        createPortal(
          <PrintSheets
            view={view === 'menu' ? 'menu' : 'tents'}
            {...sheets}
            className="ep-print"
            aria-hidden="true"
          />,
          document.body
        )}
    </Modal>
  );
};

export default PrintPanel;
