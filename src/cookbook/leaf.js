// src/cookbook/leaf.js
// A page in mid-air.
//
// While a page turns it is a picture of itself: copies of the two pages it
// carries (front and back) cut into upright strips, each hinged on the one
// before, so the sheet bends like paper instead of swinging like a door. Only
// transforms and opacity change per frame. The real pages underneath are
// React's; this is thrown away the moment the page lands.

const make = (className, style = {}) => {
  const el = document.createElement('div');
  el.className = className;
  Object.assign(el.style, style);
  return el;
};

/** A copy to look at, not to use: no ids to clash, nothing to focus. */
export const pictureOf = (node) => {
  const copy = node.cloneNode(true);
  copy.style.visibility = 'visible';
  copy.removeAttribute('id');
  copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  copy.setAttribute('aria-hidden', 'true');
  copy.setAttribute('inert', '');
  return copy;
};

/** A blank side (the back of a page on a phone, or one flicked past). */
export const blankPage = (color, lines = false) =>
  make(
    `cb-page cb-page--blank${lines ? ' cb-page--lines' : ''}`,
    color ? { background: color } : {}
  );

/**
 * @param {HTMLElement} front - what faces up before it turns
 * @param {HTMLElement} back  - what faces up after
 * @param {number} width
 * @param {object} [options]
 * @param {number} [options.strips]
 * @param {number} [options.left] - where the spine is, in px from the stage's left
 * @returns {{ el: HTMLElement, set: (t: number) => void }} t: 0 flat on the right, 1 on the left
 */
export const buildLeaf = (front, back, width, { strips = 9, left = 0 } = {}) => {
  const strip = width / strips;
  const el = make('cb-leaf', { left: `${left}px`, width: `${width}px` });
  el.setAttribute('aria-hidden', 'true');
  let parent = el;
  const parts = [];

  for (let i = 0; i < strips; i += 1) {
    const s = make('cb-strip', { left: `${i ? strip : 0}px`, width: `${strip}px` });
    const face = (source, isBack) => {
      const f = make(`cb-face${isBack ? ' cb-face--back' : ''}`, { width: `${strip + 0.7}px` });
      const window_ = make('cb-face__page', {
        width: `${width}px`,
        left: `${isBack ? -(width - (i + 1) * strip) : -i * strip}px`,
      });
      const copy = pictureOf(source);
      copy.style.left = '0';
      copy.style.width = `${width}px`;
      window_.append(copy);
      const shade = make('cb-face__shade');
      f.append(window_, shade);
      s.append(f);
      return { shade, copy };
    };
    const a = face(front, false);
    const b = face(back, true);
    parent.append(s);
    parent = s;
    parts.push({ s, front: a, back: b });
  }

  // A page read halfway down turns showing what was being read.
  const scrolled = [
    [front, 'front'],
    [back, 'back'],
  ].map(([source, side]) => [source.querySelector?.('.cb-pin')?.scrollTop || 0, side]);

  const set = (t) => {
    const curl = Math.sin(Math.PI * t) * 30;
    const base = -180 * t + curl;
    const bend = (-2 * curl) / Math.max(1, strips - 1);
    let angle = 0;
    parts.forEach((part, i) => {
      const turn = i ? bend : base;
      angle += turn;
      part.s.style.transform = `rotateY(${turn.toFixed(3)}deg)`;
      const k = Math.sin((Math.min(180, Math.max(0, -angle)) * Math.PI) / 180);
      part.front.shade.style.opacity = (k * 0.24).toFixed(3);
      part.back.shade.style.opacity = (k * 0.16).toFixed(3);
    });
  };

  const restoreScroll = () => {
    for (const [top, side] of scrolled) {
      if (top)
        parts.forEach((part) => {
          const pin = part[side].copy.querySelector('.cb-pin');
          if (pin) pin.scrollTop = top;
        });
    }
  };

  return { el, set, restoreScroll };
};
