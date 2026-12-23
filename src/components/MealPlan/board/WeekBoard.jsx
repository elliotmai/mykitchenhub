// src/components/MealPlan/board/WeekBoard.jsx
// The week as a table laid for seven days: every meal a plate you can pick up
// and put on another day.
//
// The plates are real buttons (React owns them), moved every frame by a small
// spring so they glide rather than jump. Behind them a canvas draws the chosen
// day and the trails leftovers follow from the night they were cooked to the
// day they are eaten; in front, a little steam over tonight's dinner.
//
// Dragging is pointer events: at once with a mouse, after a short hold on a
// touch screen so the page still scrolls. "Move" in the meal's own menu does
// the same without dragging. With reduced motion nothing drifts: plates go
// straight to their place and the canvas draws only when something changes.

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cookie,
  EggFried,
  PartyPopper,
  Plus,
  Sandwich,
  Snowflake,
  Utensils,
} from 'lucide-react';

import {
  BOARD_ROWS,
  columnX,
  layoutBoard,
  nearestSlot,
  platePlace,
  pointAlong,
  trailPath,
} from './boardLayout';
import './WeekBoard.css';

const ROW_ICONS = { breakfast: EggFried, lunch: Sandwich, dinner: Utensils };
const ROW_LABELS = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };
const HOLD_MS = 240;

const reducedMotion = () => {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
  } catch {
    return false;
  }
};

const context2d = (canvas) => {
  try {
    return canvas?.getContext?.('2d') || null;
  } catch {
    return null;
  }
};

const useBoardWidth = (ref) => {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setWidth(el.clientWidth || 1000);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
};

/** A small round copy of a dish's photo, for the portions riding a trail. */
const makeSprite = (url, radius, dpr, onReady) => {
  const sprite = { canvas: null };
  if (!url || typeof Image === 'undefined') return sprite;
  const img = new Image();
  img.onload = () => {
    const size = Math.round(radius * 2 * dpr);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const c = context2d(canvas);
    if (!c) return;
    const half = size / 2;
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(half, half, half, 0, 7);
    c.fill();
    c.beginPath();
    c.arc(half, half, half * 0.8, 0, 7);
    c.clip();
    const s = Math.min(img.width, img.height) * 0.72;
    c.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
    sprite.canvas = canvas;
    onReady();
  };
  img.src = url;
  return sprite;
};

/**
 * @param {Array}    days        - buildWeekDays(): the seven days on show
 * @param {Array}    plates      - { id, date, mealType, name, image, done, skipped,
 *                                  extra, frozen, event } one per meal (or event dinner)
 * @param {Array}    trails      - leftoverTrails(): { from, to, servings, done }
 * @param {string}   selectedDay - YYYY-MM-DD
 * @param {string}   [selectedId] - the plate in focus
 * @param {function} onSelect    - (dayKey, plateId|null) => void
 * @param {function} onAdd       - (dayKey, mealType) => void
 * @param {function} onMove      - (plateId, dayKey, mealType) => void
 */
const WeekBoard = ({
  days = [],
  plates = [],
  trails = [],
  selectedDay,
  selectedId = null,
  onSelect,
  onAdd,
  onMove,
}) => {
  const rootRef = useRef(null);
  const backRef = useRef(null);
  const frontRef = useRef(null);
  const width = useBoardWidth(rootRef);
  const layout = useMemo(() => layoutBoard(width || 1000), [width]);
  const [liftedId, setLiftedId] = useState(null);

  const dayIndex = useMemo(() => Object.fromEntries(days.map((d, i) => [d.key, i])), [days]);
  const todayIndex = days.findIndex((d) => d.isToday);

  // Every plate with a place on the board, side plates after the main one.
  const placed = useMemo(() => {
    const slots = new Map();
    plates.forEach((plate) => {
      if (dayIndex[plate.date] === undefined || !BOARD_ROWS.includes(plate.mealType)) return;
      const key = `${plate.date}|${plate.mealType}`;
      if (!slots.has(key)) slots.set(key, []);
      slots.get(key).push(plate);
    });
    const out = [];
    slots.forEach((list) => {
      list.forEach((plate, nth) => {
        out.push({
          ...plate,
          nth,
          ...platePlace(layout, dayIndex[plate.date], plate.mealType, nth, list.length),
        });
      });
    });
    return out;
  }, [plates, dayIndex, layout]);

  const taken = useMemo(() => new Set(placed.map((p) => `${p.date}|${p.mealType}`)), [placed]);
  const snackDays = useMemo(
    () => new Set(plates.filter((p) => p.mealType === 'snack').map((p) => p.date)),
    [plates]
  );

  // ── The moving parts, outside React: one body per plate, by id ───────────
  const scene = useRef({
    bodies: new Map(),
    sprites: new Map(),
    drag: null,
    dirty: true,
    clock: 0,
    first: true,
    dayX: null,
  });
  const live = useRef({});
  live.current = { layout, placed, trails, dayIndex, selectedDay, todayIndex };

  useLayoutEffect(() => {
    const s = scene.current;
    const calm = reducedMotion();
    const seen = new Set();
    let fresh = 0;
    placed.forEach((plate) => {
      seen.add(plate.id);
      let body = s.bodies.get(plate.id);
      if (!body) {
        // A new plate is set down from above; the first paint is already laid.
        const drop = !s.first && !calm;
        body = {
          x: plate.x,
          y: drop ? -70 : plate.y,
          vx: 0,
          vy: 0,
          wait: drop ? fresh * 7 : 0,
          el: null,
        };
        if (drop) fresh += 1;
        s.bodies.set(plate.id, body);
      }
      if (s.first || calm || s.width !== layout.W) {
        body.x = plate.x;
        body.y = plate.y;
      }
      Object.assign(body, { tx: plate.x, ty: plate.y, r: plate.r });
    });
    [...s.bodies.keys()].forEach((id) => {
      if (!seen.has(id)) s.bodies.delete(id);
    });
    if (placed.length || s.width === layout.W) s.first = false;
    s.width = layout.W;
    s.dirty = true;
  }, [placed, layout]);

  useEffect(() => {
    scene.current.dirty = true;
  }, [trails, selectedDay]);

  // ── Drawing ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const root = rootRef.current;
    const back = backRef.current;
    const front = frontRef.current;
    if (!root) return undefined;
    const s = scene.current;
    const calm = reducedMotion();
    const dpr = Math.min(2.5, Math.max(2, window.devicePixelRatio || 1));
    [back, front].forEach((canvas) => {
      if (!canvas) return;
      canvas.width = Math.round(layout.W * dpr);
      canvas.height = Math.round(layout.H * dpr);
    });
    s.sprites.clear();
    s.dirty = true;
    const b = context2d(back);
    const f = context2d(front);

    const placeEl = (id, body) => {
      const el = body.el || root.querySelector(`[data-plate="${CSS.escape(id)}"]`);
      if (!el) return;
      body.el = el;
      el.style.transform = `translate3d(${body.x.toFixed(2)}px, ${body.y.toFixed(2)}px, 0)`;
      el.style.opacity = body.wait > 0 ? '0' : '';
    };

    const spriteFor = (plate, radius) => {
      const key = plate.image || '';
      if (!s.sprites.has(key)) {
        s.sprites.set(
          key,
          makeSprite(key, radius, dpr, () => {
            s.dirty = true;
          })
        );
      }
      return s.sprites.get(key).canvas;
    };

    const drawBack = () => {
      const now = live.current;
      const L = now.layout;
      b.setTransform(dpr, 0, 0, dpr, 0, 0);
      b.clearRect(0, 0, L.W, L.H);

      const glow = b.createLinearGradient(0, 0, 0, L.H);
      glow.addColorStop(0, 'rgba(92,154,122,.62)');
      glow.addColorStop(0.55, 'rgba(78,136,106,.42)');
      glow.addColorStop(1, 'rgba(65,119,91,.12)');
      b.fillStyle = glow;
      b.beginPath();
      if (b.roundRect) b.roundRect(s.dayX + 2, 0, L.col - 4, L.H - 4, 14);
      else b.rect(s.dayX + 2, 0, L.col - 4, L.H - 4);
      b.fill();

      if (s.drag?.on && s.drag.slot) {
        const { day, row } = s.drag.slot;
        b.strokeStyle = '#cfe58a';
        b.lineWidth = 2.5;
        b.setLineDash([6, 5]);
        b.beginPath();
        b.arc(columnX(L, day), L.y[row], L.r[row] + 5, 0, 7);
        b.stroke();
        b.setLineDash([]);
      }

      const radius = L.phone ? 6 : 10;
      const byId = new Map(now.placed.map((p) => [p.id, p]));
      const sources = [...new Set(now.trails.map((t) => t.from))];
      sources.forEach((from, nth) => {
        const start = s.bodies.get(from);
        if (!start || start.wait > 0) return;
        const mine = now.trails
          .filter((t) => t.from === from && s.bodies.has(t.to))
          .sort((x, y) => (byId.get(x.to)?.x < byId.get(y.to)?.x ? 1 : -1));
        mine.forEach((trail, i) => {
          const end = s.bodies.get(trail.to);
          if (end.wait > 0) return;
          const path = trailPath(L, start, end, mine.length > 1 ? Math.min(i, 2) : 0.5, nth);
          const portions = Math.min(trail.servings, L.phone ? 4 : 6);
          b.lineJoin = 'round';
          b.lineCap = 'round';
          b.beginPath();
          path.pts.forEach((p, n) => (n ? b.lineTo(p[0], p[1]) : b.moveTo(p[0], p[1])));
          b.globalAlpha = trail.done ? 0.4 : 1;
          b.strokeStyle = 'rgba(20,50,36,.42)';
          b.lineWidth = portions * L.portionWidth + 4;
          b.stroke();
          b.strokeStyle = '#cfe58a';
          b.lineWidth = portions * L.portionWidth;
          b.stroke();
          if (!trail.done) {
            const picture = spriteFor(byId.get(from) || {}, radius);
            const loop = Math.max(path.length, L.phone ? 90 : 200);
            for (let n = 0; n < portions; n += 1) {
              const along = calm
                ? (path.length * (n + 1)) / (portions + 1)
                : (s.clock * (L.phone ? 0.42 : 0.8) + (n * loop) / portions) % loop;
              if (along <= path.length) {
                const [px, py] = pointAlong(path, along);
                b.globalAlpha = Math.max(0, Math.min(1, along / 14, (path.length - along) / 14));
                if (picture) {
                  b.drawImage(picture, px - radius, py - radius, radius * 2, radius * 2);
                } else {
                  b.fillStyle = '#fff';
                  b.beginPath();
                  b.arc(px, py, radius * 0.6, 0, 7);
                  b.fill();
                }
              }
            }
          }
          b.globalAlpha = 1;
        });
      });
    };

    const drawFront = () => {
      const now = live.current;
      const L = now.layout;
      f.setTransform(dpr, 0, 0, dpr, 0, 0);
      f.clearRect(0, 0, L.W, L.H);
      const tonight = now.placed.find(
        (p) =>
          now.dayIndex[p.date] === now.todayIndex &&
          p.mealType === 'dinner' &&
          p.nth === 0 &&
          !p.done &&
          !p.skipped
      );
      const body = tonight && s.bodies.get(tonight.id);
      if (!body || body.wait > 0) return;
      const k = L.phone ? 0.5 : 1.05;
      const h = 54 * k;
      f.lineCap = 'round';
      for (let n = 0; n < 3; n += 1) {
        const phase = ((calm ? 0.5 : s.clock * 0.0062) + n / 3) % 1;
        const x = body.x + (n - 1) * 13 * k;
        const y = body.y - 6 * k - phase * 30 * k;
        const fade = f.createLinearGradient(0, y, 0, y - h);
        fade.addColorStop(0, 'rgba(255,255,255,0)');
        fade.addColorStop(0.4, `rgba(255,255,255,${Math.sin(phase * Math.PI) * 0.5})`);
        fade.addColorStop(1, 'rgba(255,255,255,0)');
        f.strokeStyle = fade;
        f.lineWidth = 5.5 * k;
        f.beginPath();
        for (let q = 0; q <= 12; q += 1) {
          const yy = y - (h * q) / 12;
          const xx = x + Math.sin(q * 0.55 + s.clock * 0.035 + n * 2) * 4.5 * k * (0.4 + q / 12);
          if (q) f.lineTo(xx, yy);
          else f.moveTo(xx, yy);
        }
        f.stroke();
      }
    };

    let frame = 0;
    let last = performance.now();
    const step = (time) => {
      frame = requestAnimationFrame(step);
      if (document.hidden) return;
      const dt = Math.min(2.5, Math.max(0, (time - last) / 16.67));
      last = time;
      // Scrolled away: nothing to see, so nothing to draw.
      const box = root.getBoundingClientRect();
      if (box.bottom < -40 && !s.drag) return;
      s.clock += dt;
      let moved = false;

      s.bodies.forEach((body, id) => {
        if (body.wait > 0) {
          body.wait -= dt;
          placeEl(id, body);
          moved = true;
          return;
        }
        if (s.drag?.on && s.drag.id === id) {
          placeEl(id, body);
          moved = true;
          return;
        }
        const before = [body.x, body.y];
        if (calm) {
          body.x = body.tx;
          body.y = body.ty;
        } else {
          body.vx = (body.vx + (body.tx - body.x) * 0.11 * dt) * 0.68 ** dt;
          body.vy = (body.vy + (body.ty - body.y) * 0.11 * dt) * 0.68 ** dt;
          body.x += body.vx * dt;
          body.y += body.vy * dt;
          if (Math.abs(body.tx - body.x) + Math.abs(body.ty - body.y) < 0.05) {
            body.x = body.tx;
            body.y = body.ty;
          }
        }
        if (before[0] !== body.x || before[1] !== body.y || s.dirty || !body.el?.isConnected) {
          if (!body.el?.isConnected) body.el = null;
          placeEl(id, body);
          moved = true;
        }
      });

      const now = live.current;
      const dayTarget = now.layout.gutter + (now.dayIndex[now.selectedDay] ?? 0) * now.layout.col;
      if (s.dayX === null || calm) s.dayX = dayTarget;
      if (Math.abs(dayTarget - s.dayX) > 0.2) {
        s.dayX += (dayTarget - s.dayX) * Math.min(1, 0.2 * dt);
        moved = true;
      } else {
        s.dayX = dayTarget;
      }

      if (calm && !moved && !s.dirty) return;
      s.dirty = false;
      if (b) drawBack();
      if (f) drawFront();
    };
    // Placed before the first frame, so nothing flashes in the corner.
    s.bodies.forEach((body, id) => {
      body.el = null;
      placeEl(id, body);
    });
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [layout]);

  // ── Picking a plate up ───────────────────────────────────────────────────
  const lift = useCallback(() => {
    const { drag } = scene.current;
    if (!drag || drag.on) return;
    clearTimeout(drag.hold);
    drag.on = true;
    setLiftedId(drag.id);
    try {
      drag.el.setPointerCapture(drag.pointerId);
    } catch {
      // The pointer is already gone; the up event will clean up.
    }
  }, []);

  // A lifted plate owns the finger: the page must not scroll under it.
  useEffect(() => {
    const hold = (event) => {
      if (scene.current.drag?.on) event.preventDefault();
    };
    window.addEventListener('touchmove', hold, { passive: false });
    return () => window.removeEventListener('touchmove', hold);
  }, []);

  const pointerDown = (plate) => (event) => {
    if (event.button || plate.event) return;
    const body = scene.current.bodies.get(plate.id);
    if (!body) return;
    const box = rootRef.current.getBoundingClientRect();
    const touch = event.pointerType !== 'mouse';
    scene.current.drag = {
      id: plate.id,
      el: event.currentTarget,
      pointerId: event.pointerId,
      touch,
      x0: event.clientX,
      y0: event.clientY,
      ox: body.x - (event.clientX - box.left),
      oy: body.y - (event.clientY - box.top),
      hold: touch ? setTimeout(lift, HOLD_MS) : null,
    };
  };

  const pointerMove = (plate) => (event) => {
    const { drag } = scene.current;
    if (!drag || drag.id !== plate.id) return;
    const dx = event.clientX - drag.x0;
    const dy = event.clientY - drag.y0;
    if (!drag.on) {
      if (drag.touch) {
        if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx)) {
          clearTimeout(drag.hold);
          scene.current.drag = null;
          return;
        }
        if (Math.abs(dx) > 8) lift();
      } else if (Math.hypot(dx, dy) > 5) {
        lift();
      }
      if (!drag.on) return;
    }
    const box = rootRef.current.getBoundingClientRect();
    const body = scene.current.bodies.get(plate.id);
    if (!body) return;
    body.x = event.clientX - box.left + drag.ox;
    // On a touch screen the plate rides above the fingertip, where it shows.
    body.y = event.clientY - box.top + drag.oy - (drag.touch ? 14 : 0);
    drag.slot = nearestSlot(layout, body.x, body.y);
  };

  const pointerEnd = (plate) => (event) => {
    const { drag } = scene.current;
    if (!drag || drag.id !== plate.id) return;
    clearTimeout(drag.hold);
    scene.current.drag = null;
    scene.current.dirty = true;
    if (!drag.on) return;
    setLiftedId(null);
    const { el } = drag;
    el.dataset.dragged = '1';
    setTimeout(() => delete el.dataset.dragged, 60);
    if (event.type !== 'pointerup' || !drag.slot) return;
    const target = days[drag.slot.day]?.key;
    if (target && (target !== plate.date || drag.slot.row !== plate.mealType)) {
      onMove?.(plate.id, target, drag.slot.row);
    }
  };

  const plateClick = (plate) => (event) => {
    if (event.currentTarget.dataset.dragged) return;
    onSelect?.(plate.date, plate.id);
  };

  return (
    <div
      ref={rootRef}
      className={`week-board${layout.phone ? ' is-phone' : ''}`}
      style={{ height: layout.H, '--board-col': `${layout.col - 8}px` }}
      data-testid="week-board"
    >
      <canvas ref={backRef} className="week-board__canvas" aria-hidden="true" />
      <canvas
        ref={frontRef}
        className="week-board__canvas week-board__canvas--front"
        aria-hidden="true"
      />

      {days.map((day, i) => (
        <button
          key={day.key}
          type="button"
          className="week-board__day"
          style={{ left: layout.gutter + i * layout.col, width: layout.col }}
          aria-pressed={day.key === selectedDay}
          aria-label={`${day.fullLabel || day.label} ${day.dayOfMonth} ${day.monthLabel}${
            day.isToday ? ', today' : ''
          }`}
          onClick={() => onSelect?.(day.key, null)}
        >
          <span>{day.label}</span>
          <b>{day.dayOfMonth}</b>
          {day.isToday && <span className="week-board__today">Today</span>}
          {snackDays.has(day.key) && (
            <Cookie size={13} className="week-board__snack" aria-label="Snack planned" />
          )}
        </button>
      ))}

      {BOARD_ROWS.map((row) => {
        const Icon = ROW_ICONS[row];
        return (
          <div
            key={row}
            className="week-board__row"
            style={{ top: layout.y[row], left: layout.phone ? 6 : 16 }}
            aria-hidden="true"
          >
            <Icon size={layout.phone ? 16 : 19} />
            {!layout.phone && ROW_LABELS[row]}
          </div>
        );
      })}

      {days.map((day, i) =>
        BOARD_ROWS.map((row) => {
          if (day.isPast || taken.has(`${day.key}|${row}`)) return null;
          const dinner = row === 'dinner';
          const r = dinner ? layout.r.dinner : 22;
          return (
            <button
              key={`${day.key}-${row}`}
              type="button"
              className={`week-board__gap${dinner ? '' : ' is-quiet'}`}
              style={{
                left: columnX(layout, i) - r,
                top: layout.y[row] - r,
                width: r * 2,
                height: r * 2,
              }}
              aria-label={`Add ${row} on ${day.fullLabel || day.label} ${day.dayOfMonth}`}
              onClick={() => onAdd?.(day.key, row)}
            >
              <Plus size={dinner && !layout.phone ? 28 : dinner ? 20 : 16} aria-hidden="true" />
            </button>
          );
        })
      )}

      {placed.map((plate) => {
        const size = plate.r * 2;
        const day = days[dayIndex[plate.date]];
        const badge = plate.done ? (
          <span className="week-board__badge is-done">
            <Check size={13} aria-hidden="true" />
          </span>
        ) : plate.event ? (
          <span className="week-board__badge is-event">
            <PartyPopper size={13} aria-hidden="true" />
          </span>
        ) : plate.frozen ? (
          <span className="week-board__badge is-frozen">
            <Snowflake size={13} aria-hidden="true" />
          </span>
        ) : plate.extra > 0 ? (
          <span className="week-board__badge" title={`${plate.extra} portions to spare`}>
            +{plate.extra}
          </span>
        ) : null;
        return (
          <button
            key={plate.id}
            type="button"
            data-plate={plate.id}
            data-testid={`meal-entry-${plate.id}`}
            className={[
              'week-board__plate',
              plate.done && 'is-done',
              plate.skipped && 'is-skipped',
              plate.nth > 0 && 'is-side',
              plate.id === selectedId && 'is-selected',
              plate.id === liftedId && 'is-lifted',
            ]
              .filter(Boolean)
              .join(' ')}
            style={{ width: size, height: size, margin: `${-plate.r}px 0 0 ${-plate.r}px` }}
            aria-label={`${day?.fullLabel || day?.label} ${plate.mealType}: ${
              plate.leftover ? 'leftover ' : ''
            }${plate.name}${plate.done ? ', done' : plate.skipped ? ', skipped' : ''}`}
            onPointerDown={pointerDown(plate)}
            onPointerMove={pointerMove(plate)}
            onPointerUp={pointerEnd(plate)}
            onPointerCancel={pointerEnd(plate)}
            onContextMenu={(event) => event.preventDefault()}
            onClick={plateClick(plate)}
          >
            <span className="week-board__rim">
              {plate.image ? (
                <img src={plate.image} alt="" draggable="false" loading="lazy" />
              ) : (
                <span
                  className="week-board__nopic"
                  style={{ fontSize: Math.max(11, plate.r * 0.62) }}
                >
                  {String(plate.name || '?')
                    .replace(/^(the|a|an) /i, '')
                    .trim()
                    .charAt(0)
                    .toUpperCase()}
                </span>
              )}
            </span>
            {badge}
            {!layout.phone && plate.mealType === 'dinner' && plate.nth === 0 && (
              <span className="week-board__name">{plate.name}</span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export default WeekBoard;
