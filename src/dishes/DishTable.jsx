// src/dishes/DishTable.jsx
// Every dish the household cooks, as plates on a table. Dragging a plate onto
// another puts their recipes together (hold first on a touchscreen, so the
// page still scrolls); the same thing is under "Change this dish" for anyone
// not dragging.

import React, { useEffect, useRef } from 'react';
import { Button } from 'react-bootstrap';

import DishPlate from './DishPlate';
import './Dishes.css';

const HOLD = 300;

const useDragPlates = (onMerge) => {
  const table = useRef(null);
  const merge = useRef(onMerge);
  merge.current = onMerge;
  const dropped = useRef(-Infinity);

  useEffect(() => {
    const el = table.current;
    if (!el) return undefined;
    let g = null;

    const plateAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('[data-dish]') || null;
    const place = () => {
      g.copy.style.transform = `translate(${g.nowX - g.x}px, ${g.nowY - g.y}px) scale(1.06)`;
      const under = plateAt(g.nowX, g.nowY);
      const target = under && under !== g.plate ? under : null;
      if (target !== g.target) {
        g.target?.classList.remove('is-over');
        target?.classList.add('is-over');
        g.target = target;
      }
      // Near an edge of the screen the page comes along.
      if (g.nowY < 100) window.scrollBy(0, -9);
      if (g.nowY > window.innerHeight - 110) window.scrollBy(0, 9);
    };
    const lift = () => {
      if (!g) return;
      const china = g.plate.querySelector('.dish-plate');
      const box = china.getBoundingClientRect();
      g.copy = china.cloneNode(true);
      g.copy.classList.add('dish-plate--held');
      Object.assign(g.copy.style, {
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      });
      document.body.append(g.copy);
      g.plate.classList.add('is-held');
      try {
        g.plate.setPointerCapture(g.id);
      } catch {
        // Already let go.
      }
      place();
    };
    const end = (e) => {
      if (!g) return;
      clearTimeout(g.wait);
      const held = g;
      g = null;
      if (!held.copy) return;
      held.copy.remove();
      held.plate.classList.remove('is-held');
      held.target?.classList.remove('is-over');
      dropped.current = performance.now();
      if (e.type === 'pointerup' && held.target)
        merge.current(held.plate.dataset.dish, held.target.dataset.dish);
    };
    const down = (e) => {
      const plate = e.target.closest('[data-dish]');
      if (e.button || !plate || !merge.current) return;
      g = {
        plate,
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        nowX: e.clientX,
        nowY: e.clientY,
        mouse: e.pointerType === 'mouse',
      };
      if (!g.mouse) g.wait = setTimeout(lift, HOLD);
    };
    const move = (e) => {
      if (!g) return;
      g.nowX = e.clientX;
      g.nowY = e.clientY;
      if (g.copy) {
        place();
        return;
      }
      const far = Math.hypot(g.nowX - g.x, g.nowY - g.y);
      if (g.mouse && far > 6) lift();
      else if (!g.mouse && far > 9) {
        clearTimeout(g.wait);
        g = null;
      }
    };
    const stay = (e) => {
      if (g?.copy) e.preventDefault();
    };
    const noMenu = (e) => {
      if (g) e.preventDefault();
    };

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('touchmove', stay, { passive: false });
    el.addEventListener('contextmenu', noMenu);
    return () => {
      clearTimeout(g?.wait);
      g?.copy?.remove();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      el.removeEventListener('touchmove', stay);
      el.removeEventListener('contextmenu', noMenu);
    };
  }, []);

  return { table, justDropped: () => performance.now() - dropped.current < 140 };
};

const countOf = (dish) =>
  `${dish.recipes.length} ${dish.recipes.length === 1 ? 'recipe' : 'recipes'}`;

/**
 * @param {Array}    dishes
 * @param {function} onOpen    - (dish) => void
 * @param {function} [onMerge] - (fromId, intoId) => void; leave out to not allow it
 * @param {string}   [landed]  - the id of a dish something was just put on
 */
const DishTable = ({ dishes, onOpen, onMerge, landed = null, showAll = false, onShowAll }) => {
  const { table, justDropped } = useDragPlates(onMerge);
  const wide = (window.innerWidth || 1024) >= 860;
  const stacks = dishes.filter((d) => d.recipes.length > 1);
  const singles = dishes.filter((d) => d.recipes.length === 1);
  const few = wide ? 14 : 9;
  const shown = showAll ? singles : singles.slice(0, few);

  const plate = (dish) => (
    <button
      key={dish.id}
      type="button"
      className={`dish-on-table${landed === dish.id ? ' has-landed' : ''}`}
      data-dish={dish.id}
      onClick={() => !justDropped() && onOpen(dish)}
    >
      <DishPlate dish={dish} />
      <b>{dish.name}</b>
      <small>{countOf(dish)}</small>
    </button>
  );

  return (
    <section className="dish-table" aria-label="Your dishes" ref={table}>
      <div className="page-wrap">
        <p className="dish-table__hint">
          Every recipe for the same food sits on one plate.
          {onMerge &&
            ` ${wide ? 'Drag' : 'Hold and drag'} a plate onto another to put them together.`}
        </p>
        {stacks.length > 0 && <div className="dish-grid">{stacks.map(plate)}</div>}
        {singles.length > 0 && (
          <>
            {stacks.length > 0 && <h2>One recipe so far</h2>}
            <div className="dish-grid">{shown.map(plate)}</div>
          </>
        )}
        {singles.length > few && (
          <div className="dish-table__more">
            <Button variant="light" onClick={() => onShowAll?.(!showAll)}>
              {showAll ? 'Show fewer' : `Show all ${singles.length}`}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
};

export default DishTable;
