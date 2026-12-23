// The tub acts out what happens to a food. What matters here: it always comes
// to rest, it ends up holding the amount it was told, a hand on it changes the
// amount, and it never draws nonsense.

import createTub from '../Tub';
import { foodKind } from '../foodKind';
import { fakeCanvas, fakeClock, pointerEvent } from '../../test-utils/motionStage';

let paper;
let clock;
let canvas;

beforeEach(() => {
  paper = fakeCanvas();
  clock = fakeClock();
  canvas = document.createElement('canvas');
  document.body.append(canvas);
});

afterEach(() => {
  clock.restore();
  paper.restore();
  canvas.remove();
});

const milk = foodKind({ name: 'Milk', quantity: 1, unit: 'gallon' });
const apples = foodKind({ name: 'Apples', quantity: 6, unit: '' });

const tubOf = (food, quantity, options = {}) => createTub(canvas, { food, quantity, ...options });

/** Plays until the work is done, however long it takes. */
const act = async (work, tub) => {
  for (let i = 0; i < 40 && tub.isBusy(); i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await clock.run(20);
  }
  await work;
};

/** How many round pieces the last picture had. */
const piecesDrawn = async () => {
  paper.calls.length = 0;
  await clock.run(1);
  return paper.count('fill');
};

describe('a tub with no canvas', () => {
  it('is no tub at all', () => {
    expect(createTub({ getContext: () => null }, { food: milk, quantity: 1 })).toBeNull();
  });
});

describe.each([
  ['a liquid', milk, 1, 0.5],
  ['pieces', apples, 6, 4],
])('%s', (_, food, full, less) => {
  it('comes to rest and stops drawing', async () => {
    const tub = tubOf(food, full);
    expect(clock.waiting()).toBe(1);
    await clock.run(600);
    expect(clock.waiting()).toBe(0);
    tub.destroy();
  });

  it.each([
    ['use', less],
    ['use', 0],
    ['refill', full],
    ['replace', full],
    ['toss', undefined],
  ])('acts out "%s" and is free again', async (what, next) => {
    const tub = tubOf(food, what === 'refill' ? less : full);
    await clock.run(30);
    const work = tub[what](next);
    expect(tub.isBusy()).toBe(true);
    // A second press while it is moving is not acted out on top.
    await tub.use(0);
    await act(work, tub);
    expect(tub.isBusy()).toBe(false);
    await clock.run(600);
    expect(clock.waiting()).toBe(0);
    tub.destroy();
  });

  it('follows an amount changed somewhere else', async () => {
    const tub = tubOf(food, full, { cold: true });
    await clock.run(600);
    tub.sync(full);
    expect(clock.waiting()).toBe(0); // the same amount moves nothing
    tub.sync(less);
    tub.sync(full);
    expect(clock.waiting()).toBe(1);
    tub.destroy();
  });

  it('lies still at once with reduced motion', async () => {
    const tub = tubOf(food, full, { calm: true });
    await clock.run(80);
    expect(clock.waiting()).toBe(0);
    tub.destroy();
  });

  it('stops for good when it is closed, even in the middle of something', async () => {
    const tub = tubOf(food, full);
    const work = tub.toss();
    await clock.run(10);
    tub.destroy();
    await work;
    await clock.run(5);
    expect(clock.waiting()).toBe(0);
    await tub.use(0);
    expect(clock.waiting()).toBe(0);
  });
});

describe('hands on a liquid', () => {
  it('sets the level where it is dragged, in amounts a cook would say', async () => {
    const onLevel = jest.fn();
    const tub = tubOf(milk, 1, { onLevel });
    await clock.run(10);
    // The canvas is 340 by 210; the tub stands in the middle, 132 tall.
    canvas.dispatchEvent(pointerEvent('pointerdown', 170, 80));
    canvas.dispatchEvent(pointerEvent('pointermove', 170, 131));
    expect(onLevel).toHaveBeenLastCalledWith(0.5, false);
    await clock.run(3);
    canvas.dispatchEvent(pointerEvent('pointerup', 170, 131));
    expect(onLevel).toHaveBeenLastCalledWith(0.5, true);
    tub.destroy();
  });

  it('leaves a touch beside the tub to scroll the page', () => {
    const tub = tubOf(milk, 1);
    const beside = pointerEvent('touchstart', 5, 5);
    const on = pointerEvent('touchstart', 0, 0, { touches: [{ clientX: 170, clientY: 120 }] });
    canvas.dispatchEvent(beside);
    canvas.dispatchEvent(on);
    expect(beside.defaultPrevented).toBe(false);
    expect(on.defaultPrevented).toBe(true);
    tub.destroy();
  });

  it('ignores a pointer that never took hold', () => {
    const onLevel = jest.fn();
    const tub = tubOf(milk, 1, { onLevel });
    canvas.dispatchEvent(pointerEvent('pointerdown', 2, 2));
    canvas.dispatchEvent(pointerEvent('pointermove', 170, 120));
    expect(canvas.style.cursor).toBe('grab');
    canvas.dispatchEvent(pointerEvent('pointermove', 2, 2));
    expect(canvas.style.cursor).toBe('');
    canvas.dispatchEvent(pointerEvent('pointerup', 2, 2));
    expect(onLevel).not.toHaveBeenCalled();
    tub.destroy();
  });
});

describe('hands on pieces', () => {
  const grab = async (to) => {
    const onPullOut = jest.fn();
    const tub = tubOf(apples, 6, { onPullOut });
    await clock.run(300);
    // Near the bottom of the tub there is always an apple.
    canvas.dispatchEvent(pointerEvent('pointerdown', 130, 170));
    canvas.dispatchEvent(pointerEvent('pointermove', ...to));
    await clock.run(20);
    canvas.dispatchEvent(pointerEvent('pointerup', ...to));
    return { tub, onPullOut };
  };

  it('takes one out when it is pulled clear of the tub', async () => {
    const { tub, onPullOut } = await grab([20, 60]);
    expect(onPullOut).toHaveBeenCalledTimes(1);
    tub.took(4);
    await clock.run(400);
    expect(clock.waiting()).toBe(0);
    tub.destroy();
  });

  it('puts it back when it is dropped inside', async () => {
    const { tub, onPullOut } = await grab([170, 150]);
    expect(onPullOut).not.toHaveBeenCalled();
    tub.destroy();
  });

  it('draws fewer once some are used', async () => {
    const tub = tubOf(apples, 6);
    await clock.run(20);
    const before = await piecesDrawn();
    await act(tub.use(1), tub);
    await clock.run(100);
    tub.sync(1.01); // wakes it for one more picture
    expect(await piecesDrawn()).toBeLessThan(before);
    tub.destroy();
  });
});
