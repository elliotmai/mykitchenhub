// src/cookbook/RecipeTin.jsx
// The recipe tin: handwritten cards on a wheel. Drag sideways, spin the knob,
// use the arrows, or jump to a letter; tap the front card to pull it out.
//
// The wheel is moved by hand every frame, so the cards' positions are set on
// the elements directly rather than through React.

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'react-bootstrap';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { clamp, easeOutCubic, still, tween } from './motion';
import { scansOf } from './RecipePages';

const PHONE = 760;
/** The picture on a card: its scan, else its photo. */
export const cardImage = (recipe) => scansOf(recipe)[0]?.url || recipe?.imageUrl || null;

const letterOf = (recipe) => {
  const c =
    String(recipe?.name ?? '')
      .trim()[0]
      ?.toUpperCase() ?? '#';
  return /[A-Z]/.test(c) ? c : '#';
};

const RecipeTin = ({ tin, onOpen, startAt = 0, onSettle }) => {
  const cards = tin.recipes;
  const box = useRef(null);
  const drum = useRef(null);
  const wheel = useRef({ pos: 0, to: 0, run: null, height: 260 });
  const [width, setWidth] = useState(() => window.innerWidth || 1024);
  const [front, setFront] = useState(() => clamp(startAt, 0, cards.length - 1));

  const narrow = width < PHONE;
  const side = narrow ? 74 : 150;
  const w = Math.max(220, Math.min(width - side, 470));
  const h = w * 0.64;
  const top = 34 + h * 0.2;

  useLayoutEffect(() => {
    const measure = () => setWidth(box.current?.clientWidth || window.innerWidth || 1024);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const draw = useCallback(() => {
    const el = drum.current;
    if (!el) return;
    const { pos } = wheel.current;
    el.querySelectorAll('.cb-card').forEach((card, i) => {
      const o = i - pos;
      const hidden = o > 6.2 || o < -3.2;
      card.style.display = hidden ? 'none' : '';
      if (hidden) return;
      let angle;
      let rise = 0;
      let z;
      let shade;
      if (o >= 0) {
        // Waiting behind the front card.
        angle = Math.min(o, 6) * 2.2;
        rise = -Math.min(o, 6) * (h * 0.045);
        z = 40 - Math.round(o * 2);
        shade = Math.min(0.5, o * 0.085);
      } else if (o > -1) {
        // Falling forward.
        angle = o * 114;
        z = 50;
        shade = Math.min(0.2, -o * 0.4);
      } else {
        // Already over.
        angle = -114 - (-o - 1) * 5;
        z = 30 + Math.round(o);
        shade = 0.2 + (-o - 1) * 0.1;
      }
      card.style.zIndex = String(z);
      card.style.transform = `translateY(${rise}px) rotateX(${angle.toFixed(2)}deg)`;
      card.style.opacity = o > 5.2 ? String(6.2 - o) : '1';
      card.lastElementChild.style.opacity = shade.toFixed(3);
    });
    el.querySelectorAll('.cb-knob i').forEach((k) =>
      k.style.setProperty('--turn', `${-pos * 26}px`)
    );
    const now = clamp(Math.round(pos), 0, cards.length - 1);
    setFront((f) => (f === now ? f : now));
  }, [cards.length, h]);

  const spinTo = useCallback(
    (target) => {
      const at = wheel.current;
      const to = clamp(Math.round(target), 0, cards.length - 1);
      at.run?.stop();
      at.to = to;
      onSettle?.(to);
      if (still()) {
        at.pos = to;
        draw();
        return;
      }
      const from = at.pos;
      at.run = tween(Math.min(1300, 300 + Math.abs(to - from) * 110), (p) => {
        at.pos = from + (to - from) * easeOutCubic(p);
        draw();
      });
    },
    [cards.length, draw, onSettle]
  );

  useLayoutEffect(() => {
    const at = wheel.current;
    if (!at.placed) {
      at.placed = true;
      at.pos = clamp(startAt, 0, cards.length - 1);
      at.to = at.pos;
    }
    at.pos = Math.min(at.pos, cards.length - 1);
    draw();
  }, [draw, cards.length, startAt]);
  useEffect(() => {
    const at = wheel.current;
    return () => at.run?.stop();
  }, []);

  // ── Hands ──
  const hold = useRef(null);
  const onPointerDown = (e) => {
    if (e.button) return;
    wheel.current.run?.stop();
    const knob = Boolean(e.target.closest('.cb-knob'));
    hold.current = {
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      from: wheel.current.pos,
      knob,
      on: knob,
      time: performance.now(),
      moved: 0,
      speed: 0,
    };
    if (knob) drum.current.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    const g = hold.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    const mouse = e.pointerType === 'mouse';
    if (!g.on) {
      if (Math.hypot(dx, dy) < 7) return;
      if (!mouse && Math.abs(dy) > Math.abs(dx)) {
        hold.current = null; // The page is scrolling.
        return;
      }
      g.on = true;
      g.upright = mouse && Math.abs(dy) > Math.abs(dx);
      drum.current.setPointerCapture?.(g.id);
    }
    const moved = g.knob ? -dy / 26 : g.upright ? dy / 46 : -dx / 62;
    const now = performance.now();
    g.speed = 0.7 * g.speed + (0.3 * (moved - g.moved)) / Math.max(1, now - g.time);
    g.moved = moved;
    g.time = now;
    wheel.current.pos = clamp(g.from + moved, -0.3, cards.length - 0.7);
    draw();
  };
  const onPointerUp = (e) => {
    const g = hold.current;
    hold.current = null;
    if (!g) return;
    if (g.on) {
      spinTo(wheel.current.pos + g.speed * 170);
      return;
    }
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('.cb-card');
    if (e.type !== 'pointerup' || !hit) {
      spinTo(wheel.current.pos);
      return;
    }
    const i = Number(hit.dataset.i);
    if (i === Math.round(wheel.current.pos)) onOpen(cards[i]);
    else spinTo(i);
  };

  const letters = useMemo(() => [...new Set(cards.map(letterOf))], [cards]);
  const current = cards[Math.min(front, cards.length - 1)];
  if (!current) return null;

  return (
    <section className="cb-tin" aria-label="Handwritten cards" ref={box}>
      <h2>Handwritten cards</h2>
      <div
        ref={drum}
        className="cb-drum"
        style={{ height: top + h + Math.max(84, h * 0.8), width: w + side }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDragStart={(e) => e.preventDefault()}
      >
        {cards.map((recipe, i) => {
          const near = Math.abs(i - front) < 9;
          const image = near ? cardImage(recipe) : null;
          return (
            <div
              key={recipe.id}
              className="cb-card"
              data-i={i}
              aria-hidden="true"
              style={{ width: w, height: h, marginLeft: -w / 2, top }}
            >
              <span className="cb-card__tab" style={{ left: 8 + (i % 3) * (w * 0.31) }}>
                {String(recipe.name ?? '').replace(/ \(.*/, '')}
              </span>
              <div className="cb-card__front">
                {image ? (
                  <img src={image} alt="" draggable="false" decoding="async" />
                ) : (
                  <p>{recipe.name}</p>
                )}
              </div>
              <div className="cb-card__back" />
              <i className="cb-card__shade" />
            </div>
          );
        })}
        <div className="cb-axle" style={{ top: top + h - 8 }} />
        <div className="cb-knob" style={{ left: 0, top: top + h - 44 }}>
          <i />
        </div>
        <div className="cb-knob" style={{ right: 0, top: top + h - 44 }}>
          <i />
        </div>
      </div>

      <div className="cb-tin__nav">
        <Button
          variant="light"
          className="round-btn"
          aria-label="Card before"
          disabled={front === 0}
          onClick={() => spinTo(wheel.current.to - 1)}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </Button>
        <Button variant="primary" onClick={() => onOpen(current)}>
          Pull this card
        </Button>
        <Button
          variant="light"
          className="round-btn"
          aria-label="Next card"
          disabled={front >= cards.length - 1}
          onClick={() => spinTo(wheel.current.to + 1)}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </Button>
      </div>
      <p className="cb-tin__name" aria-live="polite">
        {current.name}, card {front + 1} of {cards.length}
      </p>
      {letters.length > 2 && (
        <div className="cb-letters" role="group" aria-label="Jump to a letter">
          {letters.map((c) => (
            <button
              key={c}
              type="button"
              aria-current={letterOf(current) === c ? 'true' : undefined}
              onClick={() => spinTo(cards.findIndex((r) => letterOf(r) === c))}
            >
              {c}
            </button>
          ))}
        </div>
      )}
    </section>
  );
};

export default RecipeTin;
