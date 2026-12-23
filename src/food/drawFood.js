// src/food/drawFood.js
// Food drawn on a canvas: one egg, one carrot, one can. The tub is filled with
// these, and each row of the list shows a small still one.

import { clamp } from '../cookbook/motion';

/** Lighter for k > 0, darker for k < 0. */
export const shade = (color, k) => {
  const n = parseInt(color.slice(1), 16);
  const part = (v) => clamp(Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k), 0, 255);
  return `rgb(${part(n >> 16)},${part((n >> 8) & 255)},${part(n & 255)})`;
};

const STEM = '#4f8f3c';
const TAU = Math.PI * 2;

const oval = (x, cx, cy, rx, ry, turn = 0) => {
  x.beginPath();
  x.ellipse(cx, cy, rx, ry, turn, 0, TAU);
  x.fill();
};

/** `roundRect` is missing from Safari before 16. */
export const roundRect = (x, left, top, w, h, r) => {
  const q = Math.min(r, w / 2, h / 2);
  x.moveTo(left + q, top);
  x.arcTo(left + w, top, left + w, top + h, q);
  x.arcTo(left + w, top + h, left, top + h, q);
  x.arcTo(left, top + h, left, top, q);
  x.arcTo(left, top, left + w, top, q);
  x.closePath();
};

const box = (x, w, h, r) => {
  x.beginPath();
  roundRect(x, -w, -h, w * 2, h * 2, r);
  x.fill();
  x.stroke();
};

const shine = (x, r, angle) => {
  x.rotate(-angle);
  x.fillStyle = 'rgba(255,255,255,.45)';
  oval(x, -r * 0.32, -r * 0.38, r * 0.26, r * 0.17, -0.6);
};

const DRAW = {
  egg(x, r, color, seed, angle) {
    if (seed < 0.3) x.fillStyle = '#f6e6d6';
    else if (seed > 0.65) x.fillStyle = '#cf9a72';
    oval(x, 0, 0, r * 1.06, r * 0.86);
    x.stroke();
    shine(x, r, angle);
  },
  round(x, r, color, seed, angle) {
    oval(x, 0, 0, r, r * 0.95);
    x.stroke();
    x.strokeStyle = '#5b3420';
    x.lineWidth = Math.max(1.6, r * 0.1);
    x.beginPath();
    x.moveTo(0, -r * 0.72);
    x.lineTo(r * 0.12, -r * 1.12);
    x.stroke();
    x.fillStyle = STEM;
    oval(x, r * 0.36, -r * 1.02, r * 0.27, r * 0.13, -0.4);
    shine(x, r, angle);
  },
  citrus(x, r, color, seed, angle) {
    oval(x, 0, 0, r * 1.1, r * 0.84);
    x.stroke();
    x.fillStyle = color;
    oval(x, r * 1.05, 0, r * 0.2, r * 0.15);
    shine(x, r, angle);
  },
  pepper(x, r, color, seed, angle) {
    x.beginPath();
    x.moveTo(-r * 0.8, -r * 0.5);
    x.bezierCurveTo(-r * 0.6, -r * 1.05, -r * 0.1, -r * 0.8, 0, -r * 0.72);
    x.bezierCurveTo(r * 0.1, -r * 0.8, r * 0.6, -r * 1.05, r * 0.8, -r * 0.5);
    x.bezierCurveTo(r * 1.05, r * 0.3, r * 0.55, r * 1.05, r * 0.28, r * 0.95);
    x.quadraticCurveTo(0, r * 0.75, -r * 0.28, r * 0.95);
    x.bezierCurveTo(-r * 0.55, r * 1.05, -r * 1.05, r * 0.3, -r * 0.8, -r * 0.5);
    x.fill();
    x.stroke();
    x.fillStyle = STEM;
    x.beginPath();
    roundRect(x, -r * 0.12, -r * 1.2, r * 0.24, r * 0.5, 3);
    x.fill();
    shine(x, r, angle);
  },
  carrot(x, r) {
    x.beginPath();
    x.moveTo(-r * 1.2, -r * 0.42);
    x.quadraticCurveTo(-r * 1.35, 0, -r * 1.2, r * 0.42);
    x.quadraticCurveTo(r * 0.4, r * 0.36, r * 1.4, 0);
    x.quadraticCurveTo(r * 0.4, -r * 0.36, -r * 1.2, -r * 0.42);
    x.fill();
    x.stroke();
    x.fillStyle = STEM;
    oval(x, -r * 1.36, 0, r * 0.3, r * 0.2);
  },
  leaf(x, r, color, seed) {
    x.fillStyle = seed < 0.5 ? color : shade(color, -0.14);
    x.beginPath();
    x.moveTo(-r * 1.2, 0);
    x.quadraticCurveTo(-r * 0.1, -r * 1.1, r * 1.2, 0);
    x.quadraticCurveTo(-r * 0.1, r * 1.1, -r * 1.2, 0);
    x.fill();
    x.strokeStyle = 'rgba(255,255,255,.4)';
    x.beginPath();
    x.moveTo(-r * 0.9, 0);
    x.lineTo(r * 0.9, 0);
    x.stroke();
  },
  block(x, r) {
    box(x, r * 1.05, r * 0.66, 4);
    x.fillStyle = 'rgba(255,255,255,.6)';
    x.fillRect(-r * 0.45, -r * 0.66, r * 0.9, r * 1.32);
  },
  box(x, r) {
    box(x, r * 1.1, r * 0.72, 3);
    x.fillStyle = '#fff';
    oval(x, 0, 0, r * 0.6, r * 0.4);
    x.strokeStyle = '#d9a868';
    for (let i = -2; i < 3; i += 1) {
      x.beginPath();
      x.moveTo(-r * 0.4, i * r * 0.1);
      x.lineTo(r * 0.4, i * r * 0.1);
      x.stroke();
    }
  },
  can(x, r, color) {
    x.fillStyle = '#ccd6d0';
    box(x, r * 0.78, r * 0.98, 4);
    x.fillStyle = color;
    x.fillRect(-r * 0.78, -r * 0.66, r * 1.56, r * 1.32);
    x.fillStyle = 'rgba(255,255,255,.85)';
    x.beginPath();
    roundRect(x, -r * 0.5, -r * 0.24, r, r * 0.48, 3);
    x.fill();
  },
  pack(x, r, color) {
    x.fillStyle = '#fff';
    box(x, r * 1.08, r * 0.76, 6);
    x.fillStyle = color;
    oval(x, 0, 0, r * 0.82, r * 0.5, 0.1);
    x.fillStyle = 'rgba(255,255,255,.35)';
    oval(x, -r * 0.2, -r * 0.16, r * 0.4, r * 0.12, -0.2);
  },
  roll(x, r, color) {
    box(x, r * 1.15, r * 0.6, r * 0.5);
    x.fillStyle = shade(color, -0.25);
    [-0.5, 0.1, 0.6].forEach((k, i) =>
      oval(x, k * r, (i % 2 ? 0.15 : -0.15) * r, r * 0.17, r * 0.1)
    );
  },
  grain(x, r, color) {
    x.lineWidth = 0.8;
    x.strokeStyle = shade(color, -0.17);
    oval(x, 0, 0, r, r * 0.74);
    x.stroke();
  },
  ball(x, r, color, seed, angle) {
    oval(x, 0, 0, r, r);
    x.stroke();
    if (r > 5) shine(x, r, angle);
  },
};

/** One piece of food at { x, y, r (radius), g (turn), s (0..1, its own variation) }. */
export const drawPiece = (x, piece, food) => {
  x.save();
  x.translate(piece.x, piece.y);
  x.rotate(piece.g);
  x.lineWidth = 1.3;
  x.strokeStyle = shade(food.color, -0.3);
  x.fillStyle = food.color;
  (DRAW[food.kind] || DRAW.ball)(x, piece.r, food.color, piece.s, piece.g);
  x.restore();
};

const drawJar = (x, food, level) => {
  const bottle = food.kind === 'liquid';
  const outline = () => {
    x.beginPath();
    if (!bottle) {
      roundRect(x, 6, 9, 24, 24, 5);
      return;
    }
    x.moveTo(13, 4);
    x.lineTo(23, 4);
    x.lineTo(23, 9);
    x.quadraticCurveTo(29, 13, 29, 18);
    x.lineTo(29, 30);
    x.quadraticCurveTo(29, 33, 26, 33);
    x.lineTo(10, 33);
    x.quadraticCurveTo(7, 33, 7, 30);
    x.lineTo(7, 18);
    x.quadraticCurveTo(7, 13, 13, 9);
    x.closePath();
  };
  outline();
  x.fillStyle = '#fff';
  x.fill();
  x.save();
  outline();
  x.clip();
  x.fillStyle = shade(food.color, -0.04);
  const top = 33 - (bottle ? 26 : 22) * level;
  x.fillRect(0, top, 36, 40);
  if (level > 0 && level < 1) {
    x.fillStyle = 'rgba(28,60,44,.3)';
    x.fillRect(0, top, 36, 1.2);
  }
  x.restore();
  outline();
  x.strokeStyle = '#5f8471';
  x.lineWidth = 1.8;
  x.stroke();
  x.fillStyle = '#2f5d46';
  x.beginPath();
  if (bottle) roundRect(x, 12, 2, 12, 4, 1.5);
  else roundRect(x, 5, 4, 26, 5, 2);
  x.fill();
};

const pictures = new Map();
const TILT = { roll: -0.4, egg: -0.5 };

/**
 * A small picture of the food as a data URL, null where there is no canvas.
 * Jars and bottles show how full they are; the rest show the food itself.
 */
export const foodPicture = (food, quantity) => {
  const jar = food.kind === 'liquid' || food.kind === 'grain';
  const level = jar ? clamp(Math.round((quantity / food.full) * 20) / 20) : 1;
  const key = `${food.kind}${food.color}${level}`;
  if (pictures.has(key)) return pictures.get(key);

  let url = null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 108;
    canvas.height = 108;
    const x = canvas.getContext('2d');
    if (!x) return null;
    x.scale(3, 3);
    x.lineJoin = 'round';
    const at = (cx, cy, r, g) =>
      drawPiece(x, { x: cx, y: cy, r, g, s: ((cx * 7) % 10) / 10 }, food);
    if (jar) drawJar(x, food, level);
    else if (food.kind === 'ball') {
      at(12, 22, 6.5, 0);
      at(24, 22, 6.5, 0);
      at(18, 12, 6.5, 0);
    } else if (food.kind === 'leaf') {
      at(13, 20, 10, -1.1);
      at(23, 20, 10, -2);
      at(18, 18, 11, -1.57);
    } else if (food.kind === 'carrot') {
      at(19, 13, 10, 0.5);
      at(19, 23, 10, 0.35);
    } else at(18, 19, 13, TILT[food.kind] || 0);
    url = canvas.toDataURL();
  } catch {
    url = null;
  }
  pictures.set(key, url);
  return url;
};
