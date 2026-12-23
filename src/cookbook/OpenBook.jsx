// src/cookbook/OpenBook.jsx
// A cookbook on the table.
//
// Wide screens show it open flat, two pages at a time; a phone shows one page.
// Pages turn by dragging, with the arrows, or from the contents. A jump turns
// a handful of pages one after another, the way you flick to a recipe.
//
// React owns the pages. A turn renders the pages it is going to beside the
// ones on show, then a leaf (./leaf.js) carries a picture of the sheet across
// while the real ones wait underneath. Arriving from the shelf, the book flies
// in first (./flight.js). A tap skips any of it, and with reduced motion
// everything is simply there.

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import Cover from './Cover';
import { pagesOf } from './books';
import { blankPage, buildLeaf } from './leaf';
import { fly } from './flight';
import { clamp, easeInOut, still, tween } from './motion';

const WIDE = 860;
const PAPER = '#ffffff';

/** Page size for the screen: the whole book fits between the bars. */
export const bookSize = (screenW, screenH) => {
  const two = screenW >= WIDE;
  if (two) {
    const height = clamp(screenH - 200, 500, 800);
    return { two, height, width: Math.min(height * 0.76, (screenW - 90) / 2) };
  }
  const height = clamp(screenH - 262, 400, 860);
  return { two, height, width: Math.min(screenW - 28, height * 0.78, 620) };
};

/** The first page of the opening that shows page `i`. */
const opening = (i, two) => {
  if (two) return i % 2 ? i : Math.max(0, i - 1);
  return i === 1 ? 2 : i;
};
const step = (i, dir, two) => {
  if (two) {
    if (dir > 0) return i === 0 ? 1 : i + 2;
    return i <= 1 ? 0 : i - 2;
  }
  if (dir > 0) return i === 0 ? 2 : i + 1;
  return i === 2 ? 0 : i - 1;
};

/** Shrinks a page's words a little to fit; past that the page scrolls. */
const fitPage = (page) => {
  const pin = page?.querySelector('.cb-pin');
  if (!pin) return;
  const fits = () => pin.scrollHeight <= pin.clientHeight + 1;
  pin.classList.remove('is-long', 'is-more');
  for (const tight of [false, true]) {
    pin.classList.toggle('is-long', tight);
    for (let size = 17; size >= 15; size -= 0.5) {
      pin.style.setProperty('--fs', `${size}px`);
      if (fits()) return;
    }
  }
  pin.classList.add('is-more');
};

const Page = ({ page, side, size, hidden, number, bookmarked, dep, children }) => {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    fitPage(el);
    const pin = el?.querySelector('.cb-pin');
    if (!pin) return undefined;
    const onScroll = () =>
      pin.classList.toggle('is-more', pin.scrollTop + pin.clientHeight < pin.scrollHeight - 6);
    pin.addEventListener('scroll', onScroll, { passive: true });
    return () => pin.removeEventListener('scroll', onScroll);
  }, [size.width, size.height, dep]);

  return (
    <div
      ref={ref}
      data-page={page.key}
      className={`cb-page cb-page--${side} cb-page--${page.type}`}
      style={{
        width: size.width,
        left: side === 'right' && size.two ? size.width : 0,
        visibility: hidden ? 'hidden' : undefined,
      }}
    >
      {children}
      {bookmarked && <i className="cb-ribbon" aria-hidden="true" />}
      {number > 0 && (
        <span className="cb-page__number" aria-hidden="true">
          {number}
        </span>
      )}
      <i className="cb-page__gutter" aria-hidden="true" />
      <i className="cb-page__dim" aria-hidden="true" />
    </div>
  );
};

/**
 * @param {object}   book
 * @param {string}   [recipeId]   - open at this recipe; null is the contents
 * @param {function} renderPage   - (page, { two }) => node, the inside of a page
 * @param {function} onShow       - (recipeId | null) => void, after a turn lands
 * @param {string}   [pageVersion] - changes when a page's words do, to fit them again
 * @param {object}   [arrival]    - ref: { book, spine, from, ghost } when it comes off the shelf
 * @param {function} [top]        - the same, over the book
 * @param {function} children     - ({ at, first, last, turn, contents }) => node, under it
 */
const OpenBook = forwardRef(function OpenBook(
  {
    book,
    recipeId = null,
    renderPage,
    isBookmarked,
    onShow,
    pageVersion = '',
    arrival = null,
    top,
    children,
  },
  ref
) {
  const [screen, setScreen] = useState(() => [
    window.innerWidth || 1024,
    window.innerHeight || 768,
  ]);
  const size = useMemo(() => bookSize(...screen), [screen]);
  const { two } = size;
  const pages = useMemo(() => pagesOf(book), [book]);
  const pageFor = useCallback(
    (id) => {
      const i = id ? pages.findIndex((p) => p.id === id) : 2;
      return opening(i < 0 ? 2 : i, two);
    },
    [pages, two]
  );

  const [index, setIndex] = useState(() => (still() ? pageFor(recipeId) : 0));
  const [turn, setTurn] = useState(null);
  // How it got here: off the shelf a moment ago, or just opened.
  const trip = useRef(undefined);
  if (trip.current === undefined) {
    const t = arrival?.current;
    trip.current = t?.spine && t.book === book.id && !still() ? t : null;
  }
  const [flying, setFlying] = useState(() => Boolean(trip.current));
  const stage = useRef(null);
  const motion = useRef({ busy: false, run: null, hurry: false, drag: null });
  const alive = useRef(true);

  // The last opening there is.
  const end = opening(pages.length - 1, two);
  const at = pages[index]?.id ?? null;

  // ── Which pages are mounted, and on which side ──────────────────────────
  const spread = useCallback(
    (i) => {
      if (!two) return [[i, 'right']];
      if (i === 0) return [[0, 'right']];
      return [[i, 'left'], ...(pages[i + 1] ? [[i + 1, 'right']] : [])];
    },
    [two, pages]
  );

  const mounted = useMemo(() => {
    const now = spread(index);
    if (!turn) return now.map(([p, side]) => ({ p, side, hidden: false }));
    const next = spread(turn.to);
    const forward = turn.to > index;
    // Under a page going left, the new right-hand page is already there; the
    // old left-hand one is covered as it lands. Backwards is the mirror.
    const seen = (side, isNext) => {
      if (!two) return forward ? isNext : !isNext;
      return forward ? (side === 'right') === isNext : (side === 'left') === isNext;
    };
    return [
      ...now.map(([p, side]) => ({ p, side, hidden: !seen(side, false) })),
      ...next.map(([p, side]) => ({ p, side, hidden: !seen(side, true) })),
    ];
  }, [spread, index, turn, two]);

  // ── A turn ──────────────────────────────────────────────────────────────
  // The address follows the book, except back onto the cover.
  const tell = (to) => {
    const id = pages[to]?.id ?? null;
    if (to !== 0 && id !== recipeId) onShow?.(id);
  };
  const tellRef = useRef(tell);
  tellRef.current = tell;

  const land = useCallback((to, stay) => {
    motion.current.busy = false;
    motion.current.run = null;
    motion.current.drag = null;
    if (!alive.current) return;
    if (!stay) {
      setIndex(to);
      tellRef.current(to);
    }
    setTurn(null);
  }, []);

  useLayoutEffect(() => {
    if (!turn || !stage.current) return undefined;
    const el = stage.current;
    const { to } = turn;
    const forward = to > index;
    const [low, high] = forward ? [index, to] : [to, index];
    const find = (i) =>
      pages[i] ? el.querySelector(`[data-page="${CSS.escape(pages[i].key)}"]`) : null;
    const rightOf = (i) => (two && i > 0 ? find(i + 1) : find(i));
    const paper = low === 0 ? book.cover : PAPER;

    let openings = 0;
    for (let x = low; x < high && openings < 99; x = step(x, 1, two)) openings += 1;
    const count = turn.drag ? 1 : Math.min(openings, 6);

    const leaves = [];
    for (let k = 0; k < count; k += 1) {
      // k = 0 is the lowest sheet (nearest the cover).
      const first = k === 0;
      const final = k === count - 1;
      const front = first ? rightOf(low) : null;
      const back = final && two ? find(high) : null;
      const leaf = buildLeaf(
        front || blankPage(PAPER, true),
        back || blankPage(first && !two ? paper : PAPER, two || !first),
        size.width,
        { strips: first || final ? 9 : 3, left: two ? size.width : 0 }
      );
      el.append(leaf.el);
      leaf.restoreScroll();
      leaves.push(leaf);
    }

    const pose = (leaf, k, t) => {
      leaf.set(t);
      // On the right the lower sheet lies on top; once over, it is underneath.
      leaf.el.style.zIndex = String(t > 0.5 ? 30 + k : 60 - k);
    };
    const dims = [...el.querySelectorAll('.cb-page__dim')].filter(
      (d) => d.closest('.cb-leaf') === null
    );
    const shade = (t) => {
      const k = (Math.sin(Math.PI * t) * 0.13).toFixed(3);
      dims.forEach((d) => {
        d.style.opacity = k;
      });
    };

    const cleanup = () => {
      leaves.forEach((leaf) => leaf.el.remove());
      shade(0);
    };

    if (turn.drag) {
      const { drag } = turn;
      drag.set = (t) => {
        drag.t = t;
        pose(leaves[0], 0, forward ? t : 1 - t);
        shade(t);
      };
      drag.release = (go) => {
        const from = drag.t;
        const target = go ? 1 : 0;
        const ms = Math.max(110, 480 * Math.abs(target - from));
        motion.current.run = tween(
          ms,
          (p) => drag.set(from + (target - from) * easeInOut(p)),
          () => land(to, !go)
        );
      };
      drag.set(drag.t || 0);
      if (drag.over !== undefined) drag.release(drag.over);
      return cleanup;
    }

    const gap = 80;
    const each = count === 1 ? 600 : 500;
    const total = each + gap * (count - 1);
    motion.current.run = tween(
      total,
      (p) => {
        const now = p * total;
        leaves.forEach((leaf, k) => {
          // Going forward the lowest sheet leaves first; coming back, last.
          const order = forward ? k : count - 1 - k;
          const e = easeInOut(clamp((now - order * gap) / each));
          pose(leaf, k, forward ? e : 1 - e);
        });
        shade(p);
      },
      () => land(to)
    );
    if (motion.current.hurry) motion.current.run.finish();
    return cleanup;
    // The turn is a one-off: it reads the rest as it was when it began.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn]);

  const go = useCallback(
    (to, options = {}) => {
      const target = clamp(to, 0, end);
      if (motion.current.busy || target === index) return false;
      if (still()) {
        setIndex(target);
        tellRef.current(target);
        return true;
      }
      motion.current.busy = true;
      setTurn({ to: target, ...options });
      return true;
    },
    [end, index]
  );

  const turnBy = useCallback(
    (dir) => {
      const to = step(index, dir, two);
      if (to < 0 || to > end) return false;
      return go(to);
    },
    [go, index, two, end]
  );

  // ── Arriving: off the shelf, or simply set down and opened ──────────────
  const [arrived, setArrived] = useState(() => still());
  useLayoutEffect(() => {
    if (arrived || !stage.current) return undefined;
    const { current: from } = trip;
    if (!from) {
      const rise = [
        { transform: 'translateY(48px) scale(0.9)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ];
      stage.current.animate?.(rise, { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
      const wait = setTimeout(() => setArrived(true), 300);
      return () => clearTimeout(wait);
    }
    const cover = stage.current.querySelector('[data-page="cover"]');
    const { ghost } = from;
    if (ghost) {
      document.body.append(ghost);
      ghost.animate?.([{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], {
        duration: 860,
        fill: 'forwards',
      });
    }
    const trek = fly(
      {
        spine: from.spine,
        from: from.from,
        cover,
        way: 'out',
        table: cover.getBoundingClientRect(),
      },
      () => {
        ghost?.remove();
        if (arrival) arrival.current = null;
        if (!alive.current) return;
        setFlying(false);
        setArrived(true);
      }
    );
    motion.current.run = trek;
    return () => {
      trek.stop();
      ghost?.remove();
      document.querySelectorAll('.cb-fly').forEach((el) => el.remove());
    };
    // Once, when the book is first put down.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Then to the page that was asked for, now or whenever the address changes.
  const wanted = pageFor(recipeId);
  const lastWanted = useRef(null);
  useEffect(() => {
    if (!arrived) return;
    if (lastWanted.current === `${wanted}:${recipeId}`) return;
    if (at === recipeId && index !== 0) {
      lastWanted.current = `${wanted}:${recipeId}`;
      return;
    }
    if (index === wanted || go(wanted)) lastWanted.current = `${wanted}:${recipeId}`;
  }, [arrived, wanted, recipeId, go, index, at, turn]);

  useEffect(() => {
    alive.current = true;
    const held = motion.current;
    return () => {
      alive.current = false;
      held.run?.stop?.();
      held.busy = false;
    };
  }, []);

  // ── Resizing keeps the page ─────────────────────────────────────────────
  useEffect(() => {
    const onResize = () => setScreen([window.innerWidth, window.innerHeight]);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  useLayoutEffect(() => {
    setIndex((i) => opening(Math.min(i, pages.length - 1), two));
  }, [two, pages.length]);

  // ── Hands ───────────────────────────────────────────────────────────────
  const hurry = () => {
    if (!arrived || (motion.current.busy && !motion.current.drag)) {
      motion.current.hurry = true;
      motion.current.run?.finish?.();
      setTimeout(() => {
        motion.current.hurry = false;
      }, 60);
    }
  };

  const hold = useRef(null);
  const suppressClick = useRef(-Infinity);
  const onPointerDown = (e) => {
    hurry();
    if (e.button || motion.current.busy) return;
    if (e.target.closest('input, textarea, select, [contenteditable]')) return;
    hold.current = { x: e.clientX, y: e.clientY, id: e.pointerId, last: 0, speed: 0 };
  };
  const onPointerMove = (e) => {
    const h = hold.current;
    if (!h || h.id !== e.pointerId) return;
    const dx = e.clientX - h.x;
    const dy = e.clientY - h.y;
    if (!h.drag) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
        hold.current = null;
        return;
      }
      if (Math.abs(dx) < 9) return;
      const dir = dx < 0 ? 1 : -1;
      const to = step(index, dir, two);
      if (to < 0 || to > end || (index === 0 && dir < 0)) {
        hold.current = null;
        return;
      }
      if (still()) {
        hold.current = null;
        suppressClick.current = performance.now();
        go(to);
        return;
      }
      window.getSelection?.()?.removeAllRanges?.();
      h.dir = dir;
      h.drag = { t: 0 };
      motion.current.drag = h.drag;
      try {
        stage.current.setPointerCapture(h.id);
      } catch {
        // The pointer has already gone; the release below still runs.
      }
      go(to, { drag: h.drag });
    }
    const reach = size.width * (two ? 1.7 : 1.15);
    const t = clamp((h.dir > 0 ? -dx : dx) / reach);
    h.speed = dx - h.last;
    h.last = dx;
    h.drag.t = t;
    h.drag.set?.(t);
  };
  const onPointerUp = (e) => {
    const h = hold.current;
    hold.current = null;
    if (!h?.drag) return;
    suppressClick.current = performance.now();
    const flick = Math.abs(h.speed) > 6 && h.speed < 0 === h.dir > 0;
    const over = e.type === 'pointerup' && (h.drag.t > 0.3 || (flick && h.drag.t > 0.04));
    // Released before the sheet was even up: it finishes as soon as it is.
    if (h.drag.release) h.drag.release(over);
    else h.drag.over = over;
  };
  const onClickCapture = (e) => {
    if (performance.now() - suppressClick.current < 140) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target?.closest?.('input, textarea, select, [role="dialog"], [role="group"]')) return;
      if (e.key === 'ArrowRight') turnBy(1);
      if (e.key === 'ArrowLeft') turnBy(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [turnBy]);

  const onceShut = useRef(null);
  /** Shut it (one page over, onto the cover) and say where it lies, for the trip home. */
  useImperativeHandle(
    ref,
    () => ({
      close: () =>
        new Promise((resolve) => {
          const finish = () => {
            const el = stage.current;
            const cover = el?.querySelector('[data-page="cover"]');
            if (!cover) return resolve(null);
            return resolve({
              cover: cover.cloneNode(true),
              table: cover.getBoundingClientRect(),
            });
          };
          if (still() || !arrived || motion.current.busy) return resolve(null);
          if (index === 0) return finish();
          motion.current.busy = true;
          onceShut.current = finish;
          return setTurn({ to: 0 });
        }),
    }),
    [index, arrived]
  );
  useEffect(() => {
    if (index === 0 && !turn && onceShut.current) {
      const done = onceShut.current;
      onceShut.current = null;
      done();
    }
  }, [index, turn]);

  const shownIndex = turn ? turn.to : index;
  const closed = shownIndex === 0;

  const controls = {
    at,
    first: index === 0,
    last: index >= end,
    turn: turnBy,
    contents: () => go(pageFor(null)),
  };

  return (
    <>
      {top?.(controls)}
      <div
        ref={stage}
        className={`cb-stage${two ? ' is-flat' : ''}${closed ? ' is-closed' : ''}${flying ? ' is-flying' : ''}`}
        style={{
          width: two ? size.width * 2 : size.width,
          height: size.height,
          '--accent': book.accent,
          // Closed, the cover sits in the middle of where the open book will be.
          translate: two && closed ? `${-size.width / 2}px 0` : '0 0',
        }}
        role="region"
        aria-label={book.title}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={onClickCapture}
        onDragStart={(e) => e.preventDefault()}
      >
        <div
          className={`cb-block${two && index > 0 ? ' is-open' : ''}`}
          style={two && index === 0 ? { left: size.width } : undefined}
          aria-hidden="true"
        />
        {mounted.map(({ p, side, hidden }) => {
          const page = pages[p];
          if (!page) return null;
          return (
            <Page
              key={page.key}
              page={page}
              side={side}
              size={size}
              hidden={hidden}
              number={p > 2 ? p - 2 : 0}
              bookmarked={side === 'right' && Boolean(page.id) && Boolean(isBookmarked?.(page.id))}
              dep={`${page.key}:${pageVersion}`}
            >
              {page.type === 'cover' ? <Cover book={book} /> : renderPage(page, { two })}
            </Page>
          );
        })}
      </div>
      {children?.(controls)}
    </>
  );
});

export default OpenBook;
