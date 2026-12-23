// src/shopping/useStoreDrag.js
// Drag a line onto a store: its column, or its button along the top. A mouse
// lifts it at once; a finger holds for a moment first, so the page still
// scrolls. Everything a drag does, the store button on the line does too.

import { useCallback, useEffect, useRef } from 'react';

const HOLD_MS = 300;
const EDGE = 46;

/** @param {function} onDrop - (lineId, storeId) => void */
const useStoreDrag = (onDrop) => {
  const held = useRef(null);
  const drop = useRef(onDrop);
  drop.current = onDrop;
  const justDropped = useRef(false);

  const finish = useCallback((dropped) => {
    const g = held.current;
    held.current = null;
    if (!g) return;
    clearTimeout(g.timer);
    if (!g.ghost) return;
    g.ghost.remove();
    g.over?.classList.remove('is-over');
    g.row.classList.remove('is-lifted');
    document.body.classList.remove('is-dragging-line');
    justDropped.current = true;
    setTimeout(() => {
      justDropped.current = false;
    }, 80);
    if (dropped && g.over) drop.current(g.row.dataset.line, g.over.dataset.store);
  }, []);

  const follow = useCallback(() => {
    const g = held.current;
    g.ghost.style.transform = `translate(${g.nowX - g.x}px, ${g.nowY - g.y}px) rotate(-1.5deg)`;
    const over = document.elementFromPoint(g.nowX, g.nowY)?.closest('[data-store]') || null;
    if (over !== g.over) {
      g.over?.classList.remove('is-over');
      over?.classList.add('is-over');
      g.over = over;
    }
    // Near either end of the store buttons, bring the rest of them along.
    const bar = document.querySelector('.shop-stores');
    const box = bar?.getBoundingClientRect();
    if (box && g.nowY > box.top - 10 && g.nowY < box.bottom + 10) {
      if (g.nowX > box.right - EDGE) bar.scrollLeft += 9;
      if (g.nowX < box.left + EDGE) bar.scrollLeft -= 9;
    }
  }, []);

  const lift = useCallback(() => {
    const g = held.current;
    if (!g || g.ghost) return;
    const box = g.row.getBoundingClientRect();
    const width = Math.min(box.width, 340);
    const ghost = g.row.cloneNode(true);
    ghost.className = 'shop-line shop-line--ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.cssText = `left:${Math.max(box.left, Math.min(g.x - 60, box.right - width))}px;top:${box.top}px;width:${width}px`;
    document.body.append(ghost);
    g.ghost = ghost;
    g.row.classList.add('is-lifted');
    document.body.classList.add('is-dragging-line');
    try {
      g.row.setPointerCapture(g.pointer);
    } catch {
      // The finger already left: the pointerup ends it.
    }
    follow();
  }, [follow]);

  useEffect(() => {
    // Once a line is up, the page must not scroll under it. Only a listener
    // that is not passive can say so.
    const hold = (event) => {
      if (held.current?.ghost) event.preventDefault();
    };
    const escape = (event) => {
      if (event.key === 'Escape') finish(false);
    };
    document.addEventListener('touchmove', hold, { passive: false });
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('touchmove', hold);
      document.removeEventListener('keydown', escape);
      finish(false);
    };
  }, [finish]);

  return {
    onPointerDown: (event) => {
      if (event.button) return;
      held.current = {
        row: event.currentTarget,
        pointer: event.pointerId,
        mouse: event.pointerType === 'mouse',
        x: event.clientX,
        y: event.clientY,
        nowX: event.clientX,
        nowY: event.clientY,
        over: null,
      };
      if (!held.current.mouse) held.current.timer = setTimeout(lift, HOLD_MS);
    },
    onPointerMove: (event) => {
      const g = held.current;
      if (!g) return;
      g.nowX = event.clientX;
      g.nowY = event.clientY;
      if (g.ghost) {
        follow();
        return;
      }
      const moved = Math.hypot(g.nowX - g.x, g.nowY - g.y);
      if (g.mouse && moved > 6) lift();
      else if (!g.mouse && moved > 9) finish(false); // it is a scroll
    },
    onPointerUp: () => finish(true),
    onPointerCancel: () => finish(false),
    onContextMenu: (event) => {
      if (held.current && !held.current.mouse) event.preventDefault();
    },
    // The click that ends a drag is not a tap on the line.
    onClickCapture: (event) => {
      if (!justDropped.current) return;
      event.preventDefault();
      event.stopPropagation();
    },
  };
};

export default useStoreDrag;
