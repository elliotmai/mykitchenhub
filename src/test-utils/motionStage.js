// src/test-utils/motionStage.js
// A stage for testing things that move: a canvas that writes down what was
// drawn on it, and a clock that only ticks when the test says so.

const realMatchMedia = window.matchMedia;

/** Turns motion back on (setupTests.js asks for reduced motion). */
export const allowMotion = () => {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  });
};

export const restoreMotion = () => {
  window.matchMedia = realMatchMedia;
};

/** A 2D context that records the calls made on it, by name. */
export const fakeContext = () => {
  const calls = [];
  const gradient = { addColorStop: () => {} };
  const state = {};
  const context = new Proxy(state, {
    get: (target, name) => {
      if (name in target) return target[name];
      if (typeof name === 'symbol') return undefined;
      return (...args) => {
        const bad = args.find((arg) => typeof arg === 'number' && !Number.isFinite(arg));
        if (bad !== undefined) throw new Error(`${name} was given ${bad}`);
        calls.push([name, ...args]);
        return /Gradient$/.test(name) ? gradient : undefined;
      };
    },
    set: (target, name, value) => {
      target[name] = value;
      return true;
    },
  });
  return { context, calls, count: (name) => calls.filter(([n]) => n === name).length };
};

/** Every canvas made from here on draws on one shared fake context. */
export const fakeCanvas = () => {
  const fake = fakeContext();
  const { getContext, toDataURL } = HTMLCanvasElement.prototype;
  HTMLCanvasElement.prototype.getContext = () => fake.context;
  HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AAAA';
  return {
    ...fake,
    restore: () => Object.assign(HTMLCanvasElement.prototype, { getContext, toDataURL }),
  };
};

/**
 * Takes over requestAnimationFrame and performance.now.
 * `run(n)` plays n frames, letting promises settle between them.
 */
export const fakeClock = () => {
  let now = 1000;
  let nextId = 1;
  let queue = new Map();
  const raf = window.requestAnimationFrame;
  const caf = window.cancelAnimationFrame;
  const clock = jest.spyOn(performance, 'now').mockImplementation(() => now);
  const request = (callback) => {
    queue.set(nextId, callback);
    nextId += 1;
    return nextId - 1;
  };
  const cancel = (id) => queue.delete(id);
  window.requestAnimationFrame = request;
  window.cancelAnimationFrame = cancel;

  return {
    waiting: () => queue.size,
    /** Time passes with nothing drawn. */
    skip: (ms) => {
      now += ms;
    },
    run: async (frames) => {
      for (let i = 0; i < frames && queue.size; i += 1) {
        now += 16.67;
        const due = [...queue.values()];
        queue = new Map();
        const time = now;
        due.forEach((callback) => callback(time));
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
      }
      await Promise.resolve();
      await Promise.resolve();
    },
    restore: () => {
      window.requestAnimationFrame = raf;
      window.cancelAnimationFrame = caf;
      clock.mockRestore();
    },
  };
};

/** A pointer event with its coordinates: jsdom has no PointerEvent of its own. */
export const pointerEvent = (type, x, y, more = {}) =>
  Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    button: 0,
    pointerId: 1,
    pointerType: 'mouse',
    clientX: x,
    clientY: y,
    ...more,
  });
