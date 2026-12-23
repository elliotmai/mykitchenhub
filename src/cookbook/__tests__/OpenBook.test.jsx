// An open cookbook: where it opens, how its pages turn (by arrow, key, drag
// and contents), and coming off the shelf and going back. Everything ends on
// the right page whether or not the motion was watched to the end.

import React, { createRef } from 'react';
import { act, render, screen } from '@testing-library/react';

import OpenBook, { bookSize } from '../OpenBook';
import { fly } from '../flight';
import { allowMotion, fakeClock, pointerEvent, restoreMotion } from '../../test-utils/motionStage';

const book = {
  id: 'ours',
  title: 'Our recipes',
  cover: '#2f5d46',
  accent: '#cfe58a',
  recipes: ['Chili', 'Pancakes', 'Salmon', 'Tacos', 'Udon', 'Waffles', 'Yakitori'].map((name) => ({
    id: name.toLowerCase(),
    name,
  })),
};

let controls;
let clock;
const onShow = jest.fn();

const setWidth = (width, height = 800) => {
  window.innerWidth = width;
  window.innerHeight = height;
};

const show = (props = {}) => {
  const ref = createRef();
  const ui = (more = {}) => (
    <OpenBook
      ref={ref}
      book={book}
      onShow={onShow}
      isBookmarked={(id) => id === 'chili'}
      renderPage={(page) => (
        <div className="cb-pin">{page.id ? `${page.id} ${page.type}` : page.type}</div>
      )}
      {...props}
      {...more}
    >
      {(c) => {
        controls = c;
        return null;
      }}
    </OpenBook>
  );
  const { rerender, unmount } = render(ui());
  return { ref, unmount, again: (more) => rerender(ui(more)) };
};

const stage = () => screen.getByRole('region', { name: 'Our recipes' });
/** The pages facing up, by their words. */
const facing = () =>
  [...stage().querySelectorAll('.cb-page[data-page]')]
    .filter((page) => !page.closest('.cb-leaf') && page.style.visibility !== 'hidden')
    .map((page) => page.dataset.page);
const leaves = () => stage().querySelectorAll('.cb-leaf').length;
const send = (type, x, y, more) =>
  act(() => {
    stage().dispatchEvent(pointerEvent(type, x, y, more));
  });
const play = (frames) => act(() => clock.run(frames));

beforeEach(() => {
  onShow.mockClear();
  setWidth(1280);
});

afterAll(() => setWidth(1024, 768));

describe('the size of a book', () => {
  it('is two pages on a wide screen and one on a phone, and always fits', () => {
    expect(bookSize(1280, 800).two).toBe(true);
    expect(bookSize(1280, 800).width * 2).toBeLessThan(1280);
    expect(bookSize(360, 700).two).toBe(false);
    expect(bookSize(360, 700).width).toBeLessThanOrEqual(360);
  });
});

describe('with reduced motion', () => {
  it('opens at the contents, or at the recipe that was asked for', () => {
    const { unmount } = show();
    expect(facing()).toEqual(['title', 'contents']);
    expect(controls.first).toBe(false);
    unmount();
    show({ recipeId: 'salmon' });
    expect(facing()).toEqual(['salmon:a', 'salmon:b']);
    expect(controls.at).toBe('salmon');
  });

  it('turns by hand, by key and from the contents, and says where it is', () => {
    show();
    act(() => controls.turn(1));
    expect(facing()).toEqual(['chili:a', 'chili:b']);
    expect(onShow).toHaveBeenLastCalledWith('chili');

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    });
    expect(controls.at).toBe('pancakes');
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true }));
    });
    expect(controls.at).toBe('chili');

    send('pointerdown', 900, 300);
    send('pointermove', 850, 300);
    expect(controls.at).toBe('pancakes');

    act(() => controls.contents());
    expect(facing()).toEqual(['title', 'contents']);
  });

  it('stops at both ends', () => {
    show({ recipeId: 'yakitori' });
    expect(controls.last).toBe(true);
    let turned;
    act(() => {
      turned = controls.turn(1);
    });
    expect(turned).toBe(false);
  });

  it('shows one page at a time on a phone', () => {
    setWidth(390, 780);
    show({ recipeId: 'chili' });
    expect(facing()).toEqual(['chili:a']);
    act(() => controls.turn(1));
    expect(facing()).toEqual(['chili:b']);
    act(() => controls.turn(-1));
    act(() => controls.turn(-1));
    expect(facing()).toEqual(['contents']);
    act(() => controls.turn(-1));
    expect(facing()).toEqual(['cover']);
  });

  it('keeps the page when the screen turns', () => {
    show({ recipeId: 'salmon' });
    setWidth(390, 780);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(facing()).toEqual(['salmon:a']);
  });

  it('follows the address', () => {
    const { again } = show({ recipeId: 'chili' });
    again({ recipeId: 'tacos' });
    expect(controls.at).toBe('tacos');
  });

  it('has nothing to fly home with', async () => {
    const { ref } = show();
    await expect(ref.current.close()).resolves.toBeNull();
  });
});

describe('with motion', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    allowMotion();
    clock = fakeClock();
  });
  afterEach(() => {
    clock.restore();
    restoreMotion();
    jest.useRealTimers();
  });

  /** Set down closed, then open at its page. */
  const opened = async (props) => {
    const view = show(props);
    expect(facing()).toEqual(['cover']);
    act(() => {
      jest.advanceTimersByTime(320);
    });
    await play(120);
    return view;
  };

  it('is set down closed, then flicks to the recipe', async () => {
    show({ recipeId: 'tacos' });
    expect(facing()).toEqual(['cover']);
    act(() => {
      jest.advanceTimersByTime(320);
    });
    expect(leaves()).toBeGreaterThan(1);
    await play(120);
    expect(leaves()).toBe(0);
    expect(facing()).toEqual(['tacos:a', 'tacos:b']);
  });

  it('turns one sheet, and leaves nothing behind', async () => {
    await opened({ recipeId: 'chili' });
    act(() => controls.turn(1));
    expect(leaves()).toBe(1);
    // Another press while it turns waits its turn.
    act(() => controls.turn(1));
    expect(leaves()).toBe(1);
    await play(60);
    expect(leaves()).toBe(0);
    expect(controls.at).toBe('pancakes');
    act(() => controls.turn(-1));
    await play(60);
    expect(controls.at).toBe('chili');
  });

  it('is finished at once by a tap', async () => {
    await opened({ recipeId: 'chili' });
    act(() => controls.turn(1));
    await play(3);
    send('pointerdown', 500, 300);
    expect(leaves()).toBe(0);
    expect(controls.at).toBe('pancakes');
    act(() => {
      jest.advanceTimersByTime(100);
    });
  });

  it.each([
    ['turns when dragged far enough', 500, 'pancakes'],
    ['falls back when let go early', 880, 'chili'],
  ])('%s', async (_, to, at) => {
    await opened({ recipeId: 'chili' });
    send('pointerdown', 900, 300);
    send('pointermove', 885, 300);
    send('pointermove', to, 300);
    send('pointermove', to, 300);
    send('pointermove', to, 300);
    expect(leaves()).toBe(1);
    send('pointerup', to, 300);
    await play(60);
    expect(leaves()).toBe(0);
    expect(controls.at).toBe(at);
  });

  it('turns back when dragged the other way, and lets the page scroll', async () => {
    await opened({ recipeId: 'pancakes' });
    send('pointerdown', 200, 300);
    send('pointermove', 205, 340);
    send('pointermove', 700, 340);
    expect(leaves()).toBe(0);
    send('pointerup', 700, 340);

    send('pointerdown', 200, 300);
    send('pointermove', 215, 300);
    send('pointermove', 800, 300);
    send('pointerup', 800, 300);
    await play(60);
    expect(controls.at).toBe('chili');
  });

  it('shuts itself before it goes back on the shelf', async () => {
    const { ref } = await opened({ recipeId: 'chili' });
    let home;
    act(() => {
      ref.current.close().then((result) => {
        home = result;
      });
    });
    await play(120);
    expect(facing()).toEqual(['cover']);
    expect(home.cover.dataset.page).toBe('cover');
    expect(home.table).toHaveProperty('width');
    // Going back to the shelf is not a page to remember.
    expect(onShow).not.toHaveBeenCalledWith(null);
  });

  const spineOnShelf = () => {
    const spine = document.createElement('button');
    spine.id = 'spine';
    spine.textContent = 'Our recipes';
    return spine;
  };

  it('flies in from the shelf, then opens', async () => {
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    const arrival = {
      current: {
        book: 'ours',
        spine: spineOnShelf(),
        from: { left: 40, top: 200, width: 34, height: 210 },
        ghost,
      },
    };
    show({ recipeId: 'chili', arrival });
    expect(document.querySelectorAll('.cb-fly')).toHaveLength(1);
    // A picture of the spine, with nothing in it to clash or to focus.
    expect(document.querySelector('.cb-fly #spine')).toBeNull();
    expect(document.querySelector('.ghost')).toBeInTheDocument();
    await play(70);
    expect(document.querySelector('.cb-fly')).toBeNull();
    expect(document.querySelector('.ghost')).toBeNull();
    expect(arrival.current).toBeNull();
    await play(120);
    expect(controls.at).toBe('chili');
  });

  it('cleans up when it is closed on the way', () => {
    const arrival = {
      current: {
        book: 'ours',
        spine: spineOnShelf(),
        from: { left: 40, top: 200, width: 34, height: 210 },
      },
    };
    const { unmount } = show({ arrival });
    unmount();
    expect(document.querySelector('.cb-fly')).toBeNull();
  });

  it('flies back to its place on the shelf', async () => {
    const done = jest.fn();
    fly(
      {
        spine: spineOnShelf(),
        from: { left: 40, top: 200, width: 34, height: 210 },
        cover: document.createElement('div'),
        table: { left: 300, top: 90, width: 400, height: 560 },
        way: 'back',
      },
      done
    );
    await clock.run(60);
    expect(done).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.cb-fly')).toBeNull();
  });
});
