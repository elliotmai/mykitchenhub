// src/cookbook/flight.js
// A book leaving the shelf, or going back to it: the spine tips out, turns to
// show its cover, and crosses to the table. It is a picture made for the trip
// (spine and front cover joined at the hinge) and removed when it lands.

import { easeInOutCubic, easeOutCubic, tween } from './motion';
import { pictureOf } from './leaf';

/**
 * @param {object} trip
 * @param {HTMLElement} trip.spine - the spine on the shelf (or a copy of it)
 * @param {DOMRect}     trip.from  - where the spine stands
 * @param {HTMLElement} trip.cover - the closed book's front cover
 * @param {object}      trip.table - { left, top, width, height } of the closed book
 * @param {'out'|'back'} trip.way
 * @param {function}    done
 * @returns {{ finish: function }}
 */
export const fly = ({ spine, from, cover, table, way }, done) => {
  const spineWidth = (from.width * table.height) / from.height;
  const box = document.createElement('div');
  box.className = 'cb-fly__box';
  box.style.width = `${spineWidth}px`;
  box.style.height = `${table.height}px`;

  const side = document.createElement('div');
  side.className = 'cb-fly__spine';
  side.style.width = `${spineWidth}px`;
  const label = pictureOf(spine);
  label.classList.remove('is-leaning');
  label.style.cssText += `;position:absolute;inset:0 auto auto 0;margin:0;width:${from.width}px;height:${from.height}px;transform-origin:0 0;transform:scale(${table.height / from.height});transition:none`;
  side.append(label);

  const front = document.createElement('div');
  front.className = 'cb-fly__cover';
  front.style.left = `${spineWidth}px`;
  front.style.width = `${table.width}px`;
  const face = pictureOf(cover);
  face.style.left = '0';
  face.style.width = `${table.width}px`;
  front.append(face);
  box.append(side, front);

  const wrap = document.createElement('div');
  wrap.className = 'cb-fly';
  wrap.setAttribute('aria-hidden', 'true');
  wrap.append(box);
  document.body.append(wrap);

  const start = from.height / table.height;
  const lift = Math.min(90, from.height * 0.42);

  // t: 0 in the shelf, 1 on the table.
  const pose = (t) => {
    const tip = Math.min(1, t / 0.3);
    const q = easeInOutCubic(Math.max(0, (t - 0.24) / 0.76));
    const up = easeOutCubic(tip) * lift * (1 - q);
    const size = start + (1 - start) * q + 0.05 * Math.sin(Math.PI * q);
    const wobble = -5 * Math.sin(Math.PI * tip) * (1 - q);
    const x = from.left + (table.left - from.left) * q - spineWidth * q * size;
    const y = from.top - up + (table.top - from.top) * q - 30 * Math.sin(Math.PI * q);
    wrap.style.transform = `translate(${x}px, ${y}px) scale(${size})`;
    box.style.transform = `rotate(${wobble}deg) rotateY(${-90 * q}deg)`;
  };

  return tween(
    way === 'out' ? 940 : 720,
    (p) => pose(way === 'out' ? p : 1 - p),
    () => {
      wrap.remove();
      done?.();
    }
  );
};
