// src/events/print/PrintSheets.jsx
// The paper: tent cards (three across on landscape Letter, each strip an
// upside-down face, a face, a base and a glue tab), the same cards standing
// on a table, and a one-page menu. Everything is sized in --in, one printed
// inch: a real inch on paper, a share of the preview's width on screen.

import React, { useLayoutEffect, useRef } from 'react';
import { Diamond } from 'lucide-react';

import MOTIF_PATHS from './motifs.json';
import { BODY_FONTS, DISPLAY_FONTS } from './printTheme';
import { byCourse, cardName, chunk, hasAlcohol } from './printCards';

const themeVars = (t, alternate = false) => ({
  '--b': alternate ? t.bg2 : t.bg,
  '--t': t.ink,
  '--h': t.title,
  '--a': t.accent,
  '--f': t.frame,
  '--s': t.stripColor,
  '--df': DISPLAY_FONTS[t.displayFont].stack,
  '--dw': DISPLAY_FONTS[t.displayFont].weight,
  '--bf': BODY_FONTS[t.bodyFont],
});

/** One decoration, placed in inches. */
const Motif = ({ name, x, y, size, turn = 0, color }) => (
  <svg
    className="ep-motif"
    viewBox="0 0 512 512"
    aria-hidden="true"
    style={{
      left: `calc(${x} * var(--in))`,
      top: `calc(${y} * var(--in))`,
      width: `calc(${size} * var(--in))`,
      height: `calc(${size} * var(--in))`,
      transform: turn ? `rotate(${turn}deg)` : undefined,
      color,
    }}
  >
    <path fill="currentColor" d={MOTIF_PATHS[name]} />
  </svg>
);

// Things that look right at any angle; the rest stand up straight.
const TURNS = /leaf|snowflake|acorn|wheat|feather|fern|ball$|bat$|flower|butterfly|shell/;
const turned = (name, deg) => (TURNS.test(name) ? deg : 0);

// Card corners, then two small ones on the sides: [x, y, size, turn].
const SPOTS = [
  [0.16, 0.16, 0.4, -22],
  [2.84, 0.16, 0.4, 22],
  [0.16, 0, 0.4, 14],
  [2.84, 0, 0.4, -14],
  [0.26, 0.66, 0.19, 18],
  [2.95, 0.66, 0.19, -18],
];

const CardMotifs = ({ theme }) => {
  const bottom = theme.strip === 'none' ? 1.33 : 1.09;
  return theme.motifs.map((name, i) => {
    const [x, y, size, turn] = SPOTS[i];
    return (
      <Motif
        key={i}
        name={name}
        x={x}
        y={i === 2 || i === 3 ? bottom : y}
        size={size}
        turn={turned(name, turn)}
        color={theme.motifColors[i % 3]}
      />
    );
  });
};

const Divider = () => (
  <div className="ep-divider">
    <Diamond fill="currentColor" aria-hidden="true" />
  </div>
);

const Face = ({ card, index, theme, fun, showCourse, back }) => {
  const jersey = theme.layout === 'jersey';
  const contains = card.contains.trim();
  const lines = (
    <>
      {card.description && <div className="ep-about">{card.description}</div>}
      {contains && <div className="ep-contains">Contains: {contains}</div>}
    </>
  );
  return (
    <div
      className={`ep-face ep-${theme.layout} ep-strip-${theme.strip}${back ? ' ep-back' : ''}`}
      style={themeVars(theme, jersey && index % 2 === 1)}
      data-size={DISPLAY_FONTS[theme.displayFont].size}
    >
      {jersey ? (
        <>
          <i className="ep-collar" />
          <i className="ep-stripe" />
          <i className="ep-stripe ep-right" />
          <div className="ep-text">
            <div className="ep-name">{cardName(card, fun)}</div>
            <div className="ep-number">{String(index + 1).padStart(2, '0')}</div>
            {(card.description || contains) && <div className="ep-panel">{lines}</div>}
          </div>
        </>
      ) : (
        <>
          <i className="ep-line" />
          <i className="ep-line ep-inner" />
          {theme.strip !== 'none' && <i className="ep-band" />}
          <CardMotifs theme={theme} />
          <div className="ep-text">
            {showCourse && card.course && <div className="ep-course">{card.course}</div>}
            <div className="ep-name">{cardName(card, fun)}</div>
            {(card.description || contains) && <Divider />}
            {lines}
          </div>
        </>
      )}
    </div>
  );
};

/** Landscape pages of three tents. */
const Tents = ({ cards, ...look }) =>
  chunk(cards).map((three, p) => (
    <div className="ep-paper ep-landscape" key={p}>
      <div className="ep-page">
        <div className="ep-row">
          {three.map((card, i) => (
            <div className="ep-tent" key={card.key}>
              <Face card={card} index={p * 3 + i} back {...look} />
              <div className="ep-fold" />
              <Face card={card} index={p * 3 + i} {...look} />
              <div className="ep-base">Base, sits on table</div>
              <div className="ep-tab">Glue tab</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  ));

/** The same cards folded and standing. Screen only. */
const Standing = ({ cards, ...look }) =>
  chunk(cards).map((three, p) => (
    <div className="ep-paper ep-table" key={p}>
      <div className="ep-scene">
        {three.map((card, i) => (
          <div className="ep-standing" key={card.key}>
            <Face card={card} index={p * 3 + i} {...look} />
          </div>
        ))}
      </div>
    </div>
  ));

const MenuMotifs = ({ theme }) =>
  theme.motifs.length === 0
    ? null
    : Array.from({ length: 12 }, (_, i) => {
        const left = i < 6;
        const row = i % 6;
        const name = theme.motifs[(row + (left ? 0 : 1)) % theme.motifs.length];
        const inset = (row % 2) * 0.22;
        return (
          <Motif
            key={i}
            name={name}
            x={left ? 0.42 + inset : 7.22 - inset}
            y={0.72 + row * 1.6}
            size={0.86}
            turn={turned(name, (left ? -1 : 1) * (row % 2 ? 14 : -20))}
            color={theme.motifColors[(i + (left ? 0 : 1)) % 3]}
          />
        );
      });

/** One portrait page: the day's dishes by course. */
const Menu = ({ title, cards, theme, fun, showCourse }) => (
  <div className="ep-paper ep-portrait">
    <div className="ep-page">
      <div className={`ep-menu ep-strip-${theme.strip}`} style={themeVars(theme)}>
        <i className="ep-line" />
        <i className="ep-line ep-inner" />
        {theme.strip !== 'none' && <i className="ep-band" />}
        <MenuMotifs theme={theme} />
        <div className="ep-list">
          <div className="ep-heading">{title}</div>
          <Divider />
          {(showCourse ? byCourse(cards) : [{ course: '', cards }]).map((g) => (
            <div key={g.course || 'rest'} className="ep-group">
              {g.course && <div className="ep-group-name">{g.course}</div>}
              {g.cards.map((c) => (
                <div key={c.key} className="ep-item">
                  {cardName(c, fun)}
                  {hasAlcohol(c) && <small>Contains alcohol</small>}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>
);

/** The largest size from `min` to `max`, within `step`, at which `fits` is true. */
const shrink = (max, min, step, apply, fits) => {
  apply(max);
  if (fits()) return true;
  let low = 0; // Steps up from min known to fit (or min itself).
  let high = Math.ceil((max - min) / step);
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    apply(min + mid * step);
    if (fits()) low = mid;
    else high = mid;
  }
  apply(min + low * step);
  return fits();
};

/**
 * Size the words. Every card of an event is one set: one name size and one
 * small-print size, the largest at which the longest of them still fits, so
 * nothing on the table looks more important than its neighbor. Menus shrink
 * to their page.
 */
export function fitText(root) {
  const faces = [...root.querySelectorAll('.ep-face')];
  if (faces.length) {
    const max = Number(faces[0].dataset.size);
    const parts = faces.map((face) => [
      face.querySelector('.ep-text'),
      face.querySelector('.ep-name'),
    ]);
    const set = (k) => (v) => faces.forEach((face) => face.style.setProperty(k, v));
    const fits = () =>
      parts.every(
        ([box, name]) =>
          box.scrollHeight <= box.clientHeight + 1 &&
          box.scrollWidth <= box.clientWidth + 1 &&
          name.scrollWidth <= box.clientWidth + 1
      );
    set('--small')(1);
    if (!shrink(max, 0.24, 0.01, set('--fs'), fits)) {
      set('--small')(0.85);
      if (!shrink(max, 0.17, 0.01, set('--fs'), fits))
        shrink(0.85, 0.6, 0.05, set('--small'), fits);
    }
  }
  root.querySelectorAll('.ep-list').forEach((list) => {
    shrink(
      1,
      0.35,
      0.03,
      (v) => list.style.setProperty('--scale', v),
      () => list.scrollHeight <= list.clientHeight + 1 && list.scrollWidth <= list.clientWidth + 1
    );
  });
}

/** Every font a sheet may use, loaded before it is measured or printed. */
export const fontsReady = (theme) =>
  document.fonts?.load
    ? Promise.all([
        document.fonts.load(
          `${DISPLAY_FONTS[theme.displayFont].weight} 40px ${DISPLAY_FONTS[theme.displayFont].stack}`
        ),
        ...[500, 600].map((w) => document.fonts.load(`${w} 16px ${BODY_FONTS[theme.bodyFont]}`)),
      ]).catch(() => {})
    : Promise.resolve();

/** The event's other days, laid out unseen so their cards count when sizing. */
const Unseen = ({ cards, ...look }) => (
  <div className="ep-unseen" aria-hidden="true">
    <div className="ep-paper ep-landscape">
      <div className="ep-page">
        {cards.map((card, i) => (
          <Face key={i} card={card} index={i} {...look} />
        ))}
      </div>
    </div>
  </div>
);

const PrintSheets = ({
  view,
  title,
  cards,
  otherCards = [],
  theme,
  fun,
  showCourse,
  className = '',
  ...rest
}) => {
  const ref = useRef(null);
  // Measuring is the slow part: only when something on the paper has changed.
  const onPaper = JSON.stringify([view, title, cards, otherCards, theme, fun, showCourse]);
  useLayoutEffect(() => {
    const root = ref.current;
    let live = true;
    let width = root.clientWidth;
    fitText(root);
    fontsReady(theme).then(() => live && fitText(root));
    const watcher =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            if (root.clientWidth === width) return;
            width = root.clientWidth;
            fitText(root);
          });
    watcher?.observe(root);
    return () => {
      live = false;
      watcher?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onPaper holds the theme
  }, [onPaper]);
  const look = { cards, theme, fun, showCourse };
  return (
    <div ref={ref} className={`ep-sheets ${className}`} {...rest}>
      {view !== 'menu' && otherCards.length > 0 && <Unseen {...look} cards={otherCards} />}
      {view === 'menu' && <Menu title={title} {...look} />}
      {view === 'table' && <Standing {...look} />}
      {view === 'tents' && <Tents {...look} />}
    </div>
  );
};

export default PrintSheets;
