// src/cookbook/motion.js
// Small timing helpers for the cookbook's moving parts.

/** Reduced motion, or somewhere with no way to ask (a test): show the end state. */
export const still = () => {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? true;
  } catch {
    return true;
  }
};

export const easeInOut = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
export const easeInOutCubic = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
export const easeOutCubic = (p) => 1 - (1 - p) ** 3;
export const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));

/**
 * Calls `step(p)` every frame with p from 0 to 1 over `ms`, then `done()`.
 * Returns { stop, finish }: `stop` leaves things where they are, `finish`
 * jumps to the end.
 */
export const tween = (ms, step, done) => {
  let raf = 0;
  let over = false;
  const start = performance.now();
  const end = () => {
    if (over) return;
    over = true;
    cancelAnimationFrame(raf);
    step(1);
    done?.();
  };
  const frame = (now) => {
    if (over) return;
    const p = clamp((now - start) / ms);
    if (p >= 1) {
      end();
      return;
    }
    step(p);
    raf = requestAnimationFrame(frame);
  };
  step(0);
  raf = requestAnimationFrame(frame);
  return {
    stop: () => {
      over = true;
      cancelAnimationFrame(raf);
    },
    finish: end,
  };
};
