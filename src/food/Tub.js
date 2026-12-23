// src/food/Tub.js
// The tub: what is left of one food, as something you can handle. Liquid sits
// at a level that can be dragged; everything else is loose pieces that pile
// up, can be pulled out one at a time, and tumble when the tub is tipped.
//
// Plain canvas and a small particle solver, no React. The panel around it says
// what happened ("use", "refill", "replace", "toss") and the tub acts it out.
// It sleeps when nothing moves, so an open row costs nothing.

import { clamp } from '../cookbook/motion';
import { drawPiece, roundRect, shade } from './drawFood';
import { glyphs } from '../utils/recipeScale';

const FLOOR = 16; // the tub stands this far above the canvas's bottom edge
const TUB_H = 132;
const WAVES = 26;
const FILL = 0.9; // a full tub is filled this far up
const MOST = 140; // pieces, however many there really are
const smooth = (k) => k * k * (3 - 2 * k);
const between = (t, from, over) => clamp((t - from) / over);

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} options
 *   food      from foodKind(item)
 *   quantity  how much is in it now
 *   cold      it is in a freezer
 *   calm      reduced motion: settle out of sight, act nothing out
 *   onLevel   (quantity, done) while the level is dragged, then once let go
 *   onPullOut () a piece was pulled out of the tub
 */
const createTub = (canvas, { food, quantity, cold = false, calm = false, onLevel, onPullOut }) => {
  const x = canvas.getContext?.('2d');
  if (!x) return null;

  const W = canvas.clientWidth || 340;
  const H = canvas.clientHeight || 210;
  const ratio = clamp(window.devicePixelRatio || 1, 2, 2.5);
  canvas.width = W * ratio;
  canvas.height = H * ratio;

  const liquid = food.kind === 'liquid';
  const w = Math.min(190, W * 0.5);
  const h = TUB_H;
  const home = { x: W / 2, y: H - 20 };
  const pieceCount = (q) =>
    Math.min(MOST, q > 0 ? Math.max(1, Math.round(Math.min(q, food.full * 1.3) * food.per)) : 0);
  const pieceSize = () => {
    const most = Math.max(1, Math.min(MOST, food.full * food.per));
    const packed = food.kind === 'grain' || food.kind === 'ball' ? 0.6 : 0.5;
    return clamp(
      Math.sqrt((w * h * packed) / (Math.PI * most)),
      3.4,
      food.kind === 'pack' ? 25 : 23
    );
  };

  const t = {
    x: home.x,
    y: home.y,
    turn: 0,
    pieces: [],
    drops: [],
    r: liquid ? 0 : pieceSize(),
    level: clamp(quantity / food.full, 0, 1.08),
    levelTo: clamp(quantity / food.full, 0, 1.08),
    levelSpeed: 0.09,
    waves: Array.from({ length: WAVES }, () => [0, 0]),
    zoom: 1,
    zoomTo: 1,
    bin: 0,
    binTo: 0,
    lid: 0,
    squash: 0,
    stamp: 0,
    act: null,
    held: null,
    busy: false,
    quantity,
    still: 0,
    last: 0,
    raf: 0,
    gone: false,
  };

  /* ---------- pieces ---------- */
  const piece = (px, py, vx = 0, vy = 0) => ({
    x: px,
    y: py,
    ox: px - vx,
    oy: py - vy,
    r: t.r * (0.93 + Math.random() * 0.12),
    g: Math.random() * 6.28,
    s: Math.random(),
  });
  const stack = (count) => {
    const across = Math.max(1, Math.floor((w - 10) / (t.r * 2)));
    for (let i = 0; i < count; i += 1) {
      const row = Math.floor(i / across);
      const px =
        t.x -
        w / 2 +
        6 +
        t.r +
        (i % across) * (t.r * 2) +
        (row % 2 ? t.r * 0.3 : 0) +
        Math.random();
      t.pieces.push(piece(px, t.y - 5 - t.r - row * t.r * 1.85));
    }
  };

  /* ---------- geometry ---------- */
  // The tub tips about its bottom right corner.
  const point = (lx, ly) => {
    const c = Math.cos(t.turn);
    const s = Math.sin(t.turn);
    const from = lx - w / 2;
    return [t.x + w / 2 + from * c - ly * s, t.y + from * s + ly * c];
  };
  const rightEdge = () => W / 2 + W / 2 / t.zoom;
  const binWidth = Math.min(104, W * 0.29);
  const walls = () => {
    const a = point(-w / 2, -h);
    const b = point(-w / 2, 0);
    const c = point(w / 2, 0);
    const d = point(w / 2, -h);
    const list = [
      [a, b],
      [b, c],
      [c, d],
    ];
    if (t.bin > 0.6) {
      const left = rightEdge() - binWidth - 44;
      const y = H - FLOOR;
      list.push(
        [
          [left, y - 78],
          [left + 5, y],
        ],
        [
          [left + 5, y],
          [left + binWidth - 5, y],
        ],
        [
          [left + binWidth - 5, y],
          [left + binWidth, y - 78],
        ]
      );
    }
    return list;
  };

  /* ---------- movement ---------- */
  const apart = () => {
    const grid = new Map();
    const cell = t.r * 2.2;
    t.pieces.forEach((b) => {
      const gx = Math.floor(b.x / cell);
      const gy = Math.floor(b.y / cell);
      for (let i = -1; i <= 1; i += 1) {
        for (let j = -1; j <= 1; j += 1) {
          (grid.get(`${gx + i},${gy + j}`) || []).forEach((c) => {
            const dx = b.x - c.x;
            const dy = b.y - c.y;
            const d = Math.hypot(dx, dy) || 0.01;
            const gap = b.r + c.r;
            if (d >= gap) return;
            const push = ((gap - d) / d) * 0.5;
            if (!b.held) {
              b.x += dx * push;
              b.y += dy * push;
            }
            if (!c.held) {
              c.x -= dx * push;
              c.y -= dy * push;
            }
          });
        }
      }
      const key = `${gx},${gy}`;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(b);
    });
  };
  const inside = (list) =>
    t.pieces.forEach((b) => {
      if (b.held || b.out) return;
      list.forEach(([p, q]) => {
        const ex = q[0] - p[0];
        const ey = q[1] - p[1];
        const along = clamp(((b.x - p[0]) * ex + (b.y - p[1]) * ey) / (ex * ex + ey * ey));
        const dx = b.x - p[0] - ex * along;
        const dy = b.y - p[1] - ey * along;
        const d = Math.hypot(dx, dy) || 0.01;
        const gap = b.r + 2;
        if (d >= gap) return;
        const push = (gap - d) / d;
        b.x += dx * push;
        b.y += dy * push;
        b.ox += (b.x - b.ox) * 0.12;
        b.oy += (b.y - b.oy) * 0.12;
      });
    });
  const movePieces = () => {
    for (let k = 0; k < 2; k += 1) {
      const list = walls();
      t.pieces.forEach((b) => {
        if (b.held) {
          b.x += (t.held.x - b.x) * 0.5;
          b.y += (t.held.y - b.y) * 0.5;
          b.ox = b.x - t.held.vx * 0.4;
          b.oy = b.y - t.held.vy * 0.4;
          return;
        }
        let vx = (b.x - b.ox) * 0.992;
        let vy = (b.y - b.oy) * 0.992;
        const speed = Math.hypot(vx, vy);
        if (speed > 11) {
          vx *= 11 / speed;
          vy *= 11 / speed;
        }
        b.ox = b.x;
        b.oy = b.y;
        b.x += vx;
        b.y += vy + 0.16;
        b.g += (vx / b.r) * 0.6;
      });
      for (let i = 0; i < 3; i += 1) {
        apart();
        inside(list);
      }
    }
    t.pieces = t.pieces.filter((b) => b.y < H + 60 && b.x > -90 && b.x < W + 90);
    return t.pieces.reduce((sum, b) => sum + Math.hypot(b.x - b.ox, b.y - b.oy), 0);
  };
  const ripple = (px, power) => {
    const i = Math.round(((px - (t.x - w / 2)) / w) * (WAVES - 1));
    for (let k = -2; k <= 2; k += 1) {
      if (t.waves[i + k]) t.waves[i + k][1] += power * (1 - Math.abs(k) * 0.3);
    }
  };
  const moveLiquid = (dt) => {
    t.level += (t.levelTo - t.level) * t.levelSpeed * dt;
    t.waves.forEach((v, i) => {
      const left = t.waves[i - 1] || v;
      const right = t.waves[i + 1] || v;
      v[1] += ((left[0] + right[0] - 2 * v[0]) * 0.24 - v[0] * 0.018) * dt;
      v[1] *= 0.965 ** dt;
    });
    let moving = Math.abs(t.levelTo - t.level) * 50;
    t.waves.forEach((v) => {
      v[0] += v[1] * dt;
      moving += Math.abs(v[1]) * 0.3;
    });
    return moving;
  };
  const moveDrops = (dt) => {
    t.drops.forEach((d) => {
      d.vy += 0.3 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.to && d.y > d.to) {
        ripple(d.x, 1.1);
        d.y = H + 99;
      }
    });
    t.drops = t.drops.filter((d) => d.y < H + 20);
  };

  /* ---------- drawing ---------- */
  const outline = () => {
    const r = 16;
    x.moveTo(...point(-w / 2, -h));
    x.lineTo(...point(-w / 2, -r));
    x.quadraticCurveTo(...point(-w / 2, 0), ...point(-w / 2 + r, 0));
    x.lineTo(...point(w / 2 - r, 0));
    x.quadraticCurveTo(...point(w / 2, 0), ...point(w / 2, -r));
    x.lineTo(...point(w / 2, -h));
  };
  const surface = () => {
    if (!t.turn) return t.y - t.level * h * FILL;
    const tilt = Math.min(1, Math.abs(t.turn) / 1.2);
    const middle = point(0, -h / 2)[1];
    return middle + (h / 2) * (1 - tilt * 0.35) - t.level * h * FILL * (1 - tilt * 0.2) - tilt * 8;
  };
  const drawLiquid = () => {
    const y = surface();
    const from = t.x - w * 1.4;
    const to = t.x + w * 1.9;
    x.beginPath();
    x.moveTo(from, H + 90);
    x.lineTo(from, y);
    if (!t.turn) t.waves.forEach((v, i) => x.lineTo(t.x - w / 2 + (i / (WAVES - 1)) * w, y - v[0]));
    x.lineTo(to, y);
    x.lineTo(to, H + 90);
    x.closePath();
    const wash = x.createLinearGradient(0, y, 0, t.y);
    wash.addColorStop(0, shade(food.color, 0.1));
    wash.addColorStop(0.5, shade(food.color, 0.02));
    wash.addColorStop(1, shade(food.color, -0.05));
    x.fillStyle = wash;
    x.fill();
    x.strokeStyle = shade(food.color, -0.2);
    x.lineWidth = 2;
    x.stroke();
  };
  const drawMarks = () => {
    x.strokeStyle = 'rgba(28,60,44,.45)';
    x.fillStyle = '#33493d';
    x.font = "600 13px 'Hanken Grotesk Variable', sans-serif";
    x.textAlign = 'right';
    x.textBaseline = 'middle';
    x.lineWidth = 2;
    [0.25, 0.5, 0.75, 1].forEach((k) => {
      const y = t.y - k * h * FILL;
      x.beginPath();
      x.moveTo(t.x - w / 2, y);
      x.lineTo(t.x - w / 2 + (k === 0.5 || k === 1 ? 20 : 13), y);
      x.stroke();
      x.fillText(glyphs(food.full * k), t.x - w / 2 - 9, y);
    });
  };
  const drawHandle = () => {
    const y = t.y - t.level * h * FILL;
    x.fillStyle = '#2f5d46';
    x.beginPath();
    roundRect(x, t.x + w / 2 - 3, y - 13, 40, 26, 13);
    x.fill();
    x.strokeStyle = '#fff';
    x.lineWidth = 2;
    x.beginPath();
    [-3, 3].forEach((dy) => {
      x.moveTo(t.x + w / 2 + 11, y + dy);
      x.lineTo(t.x + w / 2 + 23, y + dy);
    });
    x.stroke();
  };
  const drawStamp = () => {
    x.save();
    x.globalAlpha = Math.min(1, t.stamp);
    x.translate(t.x, t.y - h / 2);
    x.rotate(-0.12);
    x.fillStyle = '#2c6e3f';
    x.beginPath();
    roundRect(x, -52, -17, 104, 34, 9);
    x.fill();
    x.fillStyle = '#fff';
    x.font = "600 16px 'Hanken Grotesk Variable', sans-serif";
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText('New today', 0, 1);
    x.restore();
  };
  const drawBin = () => {
    const y = H - FLOOR + (1 - t.bin) * 120;
    const bw = binWidth;
    x.save();
    x.translate(rightEdge() - 44 - bw / 2, y);
    x.scale(1 + t.squash * 0.05, 1 - t.squash * 0.07);
    x.fillStyle = '#16372a';
    x.beginPath();
    x.moveTo(-bw / 2, -78);
    x.lineTo(-bw / 2 + 5, -6);
    x.quadraticCurveTo(-bw / 2 + 6, 0, -bw / 2 + 12, 0);
    x.lineTo(bw / 2 - 12, 0);
    x.quadraticCurveTo(bw / 2 - 6, 0, bw / 2 - 5, -6);
    x.lineTo(bw / 2, -78);
    x.closePath();
    x.fill();
    x.strokeStyle = 'rgba(255,255,255,.2)';
    x.lineWidth = 3;
    x.lineCap = 'round';
    [-0.25, 0, 0.25].forEach((k) => {
      x.beginPath();
      x.moveTo(bw * k, -62);
      x.lineTo(bw * k * 0.92, -14);
      x.stroke();
    });
    x.translate(bw / 2 - 2, -80);
    x.rotate((1 - t.lid) * 1.85);
    x.fillStyle = '#2f5d46';
    x.beginPath();
    roundRect(x, -bw - 3, -9, bw + 8, 11, 5);
    x.fill();
    x.beginPath();
    roundRect(x, -bw / 2 - 12, -15, 24, 8, 4);
    x.fill();
    x.restore();
  };
  const paint = () => {
    x.setTransform(ratio, 0, 0, ratio, 0, 0);
    x.clearRect(0, 0, W, H);
    x.translate(W / 2, H - FLOOR);
    x.scale(t.zoom, t.zoom);
    x.translate(-W / 2, FLOOR - H);

    x.fillStyle = 'rgba(20,50,36,.1)';
    x.beginPath();
    x.ellipse(W / 2, H - 14, W * 0.46, 7, 0, 0, Math.PI * 2);
    x.fill();

    x.save();
    x.beginPath();
    outline();
    x.closePath();
    x.fillStyle = cold ? 'rgba(214,236,242,.75)' : 'rgba(255,255,255,.86)';
    x.fill();
    if (liquid && t.level > 0.004) {
      x.clip();
      drawLiquid();
    }
    x.restore();

    t.pieces.forEach((b) => b.held || drawPiece(x, b, food));
    t.drops.forEach((d) => {
      x.fillStyle = shade(food.color, -0.06);
      x.beginPath();
      x.ellipse(d.x, d.y, d.r, d.r * 1.35, 0, 0, Math.PI * 2);
      x.fill();
    });

    x.beginPath();
    outline();
    x.lineWidth = 3.5;
    x.lineJoin = 'round';
    x.lineCap = 'round';
    x.strokeStyle = cold ? '#7fb0bf' : '#7fa08e';
    x.stroke();
    x.lineWidth = 6;
    x.beginPath();
    x.moveTo(...point(-w / 2 - 5, -h));
    x.lineTo(...point(-w / 2 + 4, -h));
    x.moveTo(...point(w / 2 - 4, -h));
    x.lineTo(...point(w / 2 + 5, -h));
    x.stroke();
    x.strokeStyle = 'rgba(255,255,255,.75)';
    x.lineWidth = 5;
    x.beginPath();
    x.moveTo(...point(-w / 2 + 13, -h + 16));
    x.lineTo(...point(-w / 2 + 13, -34));
    x.stroke();

    if (liquid && !t.turn && !t.act) {
      drawMarks();
      drawHandle();
    }
    if (t.stamp > 0) drawStamp();
    t.pieces.forEach((b) => {
      if (!b.held) return;
      x.save();
      x.translate(b.x, b.y);
      x.scale(1.18, 1.18);
      x.translate(-b.x, -b.y);
      drawPiece(x, b, food);
      x.restore();
    });
    if (t.bin > 0.01) drawBin();
  };

  /* ---------- the clock ---------- */
  const frame = (now) => {
    t.raf = 0;
    if (t.gone) return;
    const dt = Math.min(2, (now - t.last) / 16.67);
    t.last = now;
    t.act?.(dt);
    if (t.stamp > 0) t.stamp -= 0.028 * dt;
    t.bin += (t.binTo - t.bin) * 0.16 * dt;
    t.zoom += (t.zoomTo - t.zoom) * 0.13 * dt;
    let moving = liquid ? moveLiquid(dt) : movePieces();
    moveDrops(dt);
    paint();
    const acting =
      t.act ||
      t.stamp > 0 ||
      t.drops.length ||
      t.held ||
      Math.abs(t.binTo - t.bin) > 0.01 ||
      Math.abs(t.zoomTo - t.zoom) > 0.004;
    moving /= t.pieces.length || 8;
    t.still = !acting && moving < 0.03 ? t.still + 1 : 0;
    if (t.still < 40) t.raf = requestAnimationFrame(frame);
  };
  const wake = () => {
    t.still = 0;
    if (t.raf || t.gone) return;
    t.last = performance.now();
    t.raf = requestAnimationFrame(frame);
  };
  /** Runs `step(dt)` every frame until it says it is finished. */
  const until = (step) =>
    new Promise((resolve) => {
      if (t.gone) {
        resolve();
        return;
      }
      t.act = (dt) => {
        if (!step(dt)) return;
        t.act = null;
        resolve();
      };
      t.cancel = resolve;
      wake();
    });
  const acting = async (work) => {
    if (t.busy || t.gone) return;
    t.busy = true;
    await work();
    t.busy = false;
    wake();
  };

  /* ---------- what can happen to it ---------- */
  const use = (next) =>
    acting(async () => {
      const before = t.quantity;
      t.quantity = next;
      if (liquid) {
        const to = clamp(next / food.full, 0, 1.08);
        let time = 0;
        t.zoomTo = 0.72;
        await until((dt) => {
          time += dt;
          const tip = smooth(between(time, 0, 20) - between(time, 62, 20));
          t.turn = 0.95 * tip;
          t.x = home.x - w * 0.3 * tip;
          t.y = home.y - 34 * tip;
          if (time > 62) t.zoomTo = 1;
          if (time > 16 && time < 60) {
            t.levelSpeed = 0.05;
            t.levelTo = to;
            const [px, py] = point(w / 2, -h);
            t.drops.push({
              x: px + Math.random() * 4,
              y: py + Math.random() * 4,
              vx: 1 + Math.random() * 0.5,
              vy: 0.2,
              r: 4.5 + Math.random() * 2,
            });
          }
          return time > 84;
        });
        Object.assign(t, { turn: 0, x: home.x, y: home.y, levelSpeed: 0.09 });
        t.waves.forEach((v, i) => {
          v[1] += Math.sin(i * 0.5) * 1.3;
        });
        return;
      }
      const count = Math.min(
        t.pieces.length,
        next <= 0
          ? t.pieces.length
          : Math.max(before > next ? 1 : 0, t.pieces.length - pieceCount(next))
      );
      const top = [...t.pieces].sort((a, b) => a.y - b.y).slice(0, count);
      const gap = count > 14 ? 1 : count > 4 ? 3 : 9;
      let time = 0;
      let i = 0;
      await until((dt) => {
        time += dt;
        while (i < top.length && time > i * gap) {
          const b = top[i];
          b.out = true;
          b.ox = b.x - (3.4 + Math.random());
          b.oy = b.y + 7.4 + Math.random();
          i += 1;
        }
        return i >= top.length && time > i * gap + 34;
      });
    });

  const refill = (next) =>
    acting(async () => {
      t.quantity = next;
      let time = 0;
      if (liquid) {
        const to = clamp(next / food.full, 0, 1.08);
        await until((dt) => {
          time += dt;
          if (time < 56) {
            t.levelSpeed = 0.045;
            t.levelTo = to;
            t.drops.push({
              x: t.x - 14 + Math.random() * 7,
              y: -6,
              vx: 0,
              vy: 5,
              r: 4 + Math.random() * 2,
              to: t.y - t.level * h * FILL,
            });
          }
          return time > 70;
        });
        t.levelSpeed = 0.09;
        return;
      }
      const count = Math.max(1, pieceCount(next) - t.pieces.length);
      const rate = Math.max(0.35, count / 70);
      let i = 0;
      await until((dt) => {
        time += dt;
        while (i < count && i < time * rate) {
          i += 1;
          const px = t.x + (Math.random() - 0.5) * Math.max(4, w - t.r * 2 - 20);
          t.pieces.push(piece(px, -t.r - Math.random() * 20, 0, 3));
        }
        return i >= count && time > 30;
      });
    });

  const replace = (next) =>
    acting(async () => {
      t.quantity = next;
      let speed = 0;
      await until((dt) => {
        speed += 0.55 * dt;
        const d = speed * dt;
        t.x -= d;
        t.pieces.forEach((b) => {
          b.x -= d;
          b.ox -= d;
        });
        return t.x < -w;
      });
      t.pieces = [];
      t.x = home.x;
      t.y = -20;
      t.level = clamp(next / food.full, 0, 1.08);
      t.levelTo = t.level;
      if (!liquid) stack(pieceCount(next));
      let fall = 2;
      let bounces = 0;
      await until((dt) => {
        fall += 0.75 * dt;
        const from = t.y;
        t.y = Math.min(home.y, t.y + fall * dt);
        const d = t.y - from;
        t.pieces.forEach((b) => {
          b.y += d;
          b.oy += d;
        });
        if (t.y < home.y) return false;
        bounces += 1;
        if (fall > 3) {
          t.waves.forEach((v, i) => {
            v[1] += Math.sin(i * 0.6) * fall * 0.32;
          });
          t.pieces.forEach((b) => {
            b.oy += fall * 0.1 * Math.random();
          });
        }
        fall *= -0.28;
        return Math.abs(fall) < 1 || bounces > 3;
      });
      t.stamp = 2.4;
    });

  /** Pieces in the tub move with it as it is lifted and tipped. */
  const carry = (from) => {
    const dx = t.x - from.x;
    const dy = t.y - from.y;
    const c = Math.cos(t.turn - from.turn);
    const s = Math.sin(t.turn - from.turn);
    const co = Math.cos(from.turn);
    const si = Math.sin(from.turn);
    t.pieces.forEach((b) => {
      const ux = b.x - (from.x + w / 2);
      const uy = b.y - from.y;
      const lx = ux * co + uy * si + w / 2;
      const ly = -ux * si + uy * co;
      if (Math.abs(lx) > w / 2 + 3 || ly > 3 || ly < -h - 4) return;
      const px = b.x + dx - (t.x + w / 2);
      const py = b.y + dy - t.y;
      const nx = t.x + w / 2 + px * c - py * s;
      const ny = t.y + px * s + py * c;
      b.ox += nx - b.x;
      b.oy += ny - b.y;
      b.x = nx;
      b.y = ny;
    });
  };
  const toss = () =>
    acting(async () => {
      t.quantity = 0;
      t.binTo = 1;
      t.zoomTo = 0.6;
      const to = {
        x: W / 2 + W / 2 / 0.6 - binWidth * 0.75 - 44 - 0.78 * h - 0.12 * w,
        y: H - 190,
      };
      let time = 0;
      await until((dt) => {
        time += dt;
        const move = smooth(between(time, 12, 34)); // smaller first, so it stays in view
        const from = { x: t.x, y: t.y, turn: t.turn };
        t.x = home.x + (to.x - w / 2 + w * 0.12 - home.x) * move;
        t.y = home.y + (to.y - home.y) * move;
        t.turn = smooth(between(time, 32, 54)) * 2.25;
        if (!liquid) carry(from);
        else if (time > 47 && t.level > 0.02) {
          t.levelTo = 0;
          t.levelSpeed = 0.055;
          const [px, py] = point(w / 2, -h * 0.98);
          for (let k = 0; k < 2; k += 1) {
            t.drops.push({
              x: px + Math.random() * 8 - 4,
              y: py + Math.random() * 6,
              vx: 0.3 * Math.random(),
              vy: 1.5,
              r: 4 + Math.random() * 3,
            });
          }
        }
        return time > 98;
      });
      t.pieces = [];
      time = 0;
      let shut = false;
      await until((dt) => {
        time += dt;
        t.x -= 9 * dt;
        t.turn *= 0.9;
        t.lid = Math.min(1, between(time, 4, 13) ** 2);
        if (t.lid >= 1 && !shut) {
          shut = true;
          t.squash = 1;
        }
        t.squash *= 0.86;
        return time > 40;
      });
    });

  /** Lets the pile come to rest before anyone sees it. */
  const settle = () => {
    if (!calm) return;
    t.level = t.levelTo;
    for (let i = 0; i < 120 && !liquid; i += 1) movePieces();
  };

  /** The amount changed somewhere else (typed in, undone, another phone). */
  const sync = (next) => {
    if (t.busy || Math.abs(next - t.quantity) < 0.005) return;
    t.quantity = next;
    t.levelTo = clamp(next / food.full, 0, 1.08);
    if (!liquid) {
      const count = pieceCount(next);
      if (count < t.pieces.length) t.pieces.length = count;
      else {
        for (let i = t.pieces.length; i < count; i += 1) {
          t.pieces.push(piece(t.x + (Math.random() - 0.5) * (w - t.r * 2 - 8), t.y - h * 0.8));
        }
      }
    }
    settle();
    wake();
  };

  /* ---------- hands ---------- */
  const at = (event) => {
    const b = canvas.getBoundingClientRect();
    const from = event.touches ? event.touches[0] : event;
    return [from.clientX - b.left, from.clientY - b.top];
  };
  const hit = (event) => {
    if (t.busy || t.gone) return null;
    const [px, py] = at(event);
    if (liquid) {
      const over =
        px > t.x - w / 2 - 10 && px < t.x + w / 2 + 46 && py > t.y - h - 14 && py < t.y + 8;
      return over ? 'level' : null;
    }
    let best = null;
    let nearest = 14;
    t.pieces.forEach((b) => {
      const d = Math.hypot(b.x - px, b.y - py) - b.r;
      if (d < nearest) {
        nearest = d;
        best = b;
      }
    });
    return best;
  };
  const down = (event) => {
    const target = hit(event);
    if (!target) return;
    const [px, py] = at(event);
    t.held = { target, x: px, y: py, vx: 0, vy: 0 };
    if (target !== 'level') target.held = true;
    canvas.setPointerCapture?.(event.pointerId);
    wake();
  };
  const move = (event) => {
    if (!t.held) {
      if (event.pointerType === 'mouse') canvas.style.cursor = hit(event) ? 'grab' : '';
      return;
    }
    const [px, py] = at(event);
    Object.assign(t.held, { vx: px - t.held.x, vy: py - t.held.y, x: px, y: py });
    if (t.held.target === 'level') {
      const share = clamp((t.y - py) / (h * FILL));
      t.level = share;
      t.levelTo = share;
      ripple(px, -t.held.vy * 0.25);
      // Half a step at a time, so the amount stays one a cook would say.
      const grain = food.step / 2;
      t.quantity = Math.round((share * food.full) / grain) * grain;
      onLevel?.(t.quantity, false);
    }
    wake();
  };
  const up = () => {
    if (!t.held) return;
    const { target } = t.held;
    t.held = null;
    if (target === 'level') {
      t.levelTo = t.quantity / food.full;
      onLevel?.(t.quantity, true);
    } else {
      target.held = false;
      const kept =
        target.x > t.x - w / 2 - 4 && target.x < t.x + w / 2 + 4 && target.y > t.y - h - 6;
      if (!kept) {
        target.out = true;
        target.ox = target.x - (target.x < t.x ? -3 : 3);
        target.oy = target.y + 3;
        onPullOut?.();
      }
    }
    wake();
  };
  // Only a touch that lands on the food stops the page from scrolling.
  const touch = (event) => {
    if (hit(event)) event.preventDefault();
  };
  canvas.addEventListener('touchstart', touch, { passive: false });
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  if (!liquid) stack(pieceCount(quantity));
  settle();
  wake();

  return {
    use,
    refill,
    replace,
    toss,
    sync,
    isBusy: () => t.busy,
    /** After a piece was pulled out by hand: take the rest of that helping too. */
    took: (next) => {
      t.quantity = next;
      const extra = t.pieces.filter((b) => !b.out).length - pieceCount(next);
      const top = t.pieces.filter((b) => !b.out).sort((a, b) => a.y - b.y);
      for (let i = 0; i < extra; i += 1) {
        const b = top[i];
        b.out = true;
        b.ox = b.x - (3 + Math.random());
        b.oy = b.y + 7;
      }
      wake();
    },
    destroy: () => {
      t.gone = true;
      cancelAnimationFrame(t.raf);
      t.cancel?.();
      canvas.removeEventListener('touchstart', touch);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
    },
  };
};

export default createTub;
