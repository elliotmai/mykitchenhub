// The moving side of the week board: plates that glide, leftovers that follow
// their trail, steam over tonight's dinner, and a plate held under a finger.

import React from 'react';
import { act, render, screen } from '@testing-library/react';

import WeekBoard from '../WeekBoard';
import { layoutBoard, nearestSlot, platePlace, pointAlong, trailPath } from '../boardLayout';
import {
  allowMotion,
  fakeCanvas,
  fakeClock,
  pointerEvent,
  restoreMotion,
} from '../../../../test-utils/motionStage';

const days = Array.from({ length: 7 }, (_, i) => ({
  key: `2026-08-${10 + i}`,
  label: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i],
  dayOfMonth: 10 + i,
  monthLabel: 'Aug',
  isToday: i === 2,
  isPast: i < 2,
}));

const plates = [
  { id: 'chili', date: '2026-08-12', mealType: 'dinner', name: 'Chili', image: 'https://x/a.jpg' },
  { id: 'corn', date: '2026-08-12', mealType: 'dinner', name: 'Corn bread' },
  { id: 'left', date: '2026-08-14', mealType: 'lunch', name: 'Chili', leftover: true, extra: 2 },
  { id: 'later', date: '2026-08-15', mealType: 'dinner', name: 'Chili', leftover: true },
  { id: 'done', date: '2026-08-10', mealType: 'breakfast', name: 'Eggs', done: true },
  { id: 'cold', date: '2026-08-13', mealType: 'dinner', name: 'Soup', frozen: true },
  { id: 'party', date: '2026-08-16', mealType: 'dinner', name: 'The party', event: 'e1' },
  { id: 'snack', date: '2026-08-13', mealType: 'snack', name: 'Popcorn' },
];
const trails = [
  { from: 'chili', to: 'left', servings: 2 },
  { from: 'chili', to: 'later', servings: 3 },
  { from: 'chili', to: 'gone', servings: 1 },
  { from: 'done', to: 'cold', servings: 1, done: true },
];

let paper;
let clock;
const onMove = jest.fn();
const onSelect = jest.fn();

const board = (props) => (
  <WeekBoard
    days={days}
    plates={plates}
    trails={trails}
    selectedDay="2026-08-12"
    onMove={onMove}
    onSelect={onSelect}
    {...props}
  />
);
const plate = (id) => screen.getByTestId(`meal-entry-${id}`);
const send = (id, type, x, y, more) =>
  act(() => {
    plate(id).dispatchEvent(pointerEvent(type, x, y, more));
  });
const xOf = (id) => Number(/translate3d\(([-\d.]+)px/.exec(plate(id).style.transform)?.[1]);

beforeEach(() => {
  jest.useFakeTimers();
  onMove.mockClear();
  onSelect.mockClear();
  paper = fakeCanvas();
  clock = fakeClock();
});
afterEach(() => {
  clock.restore();
  paper.restore();
  restoreMotion();
  jest.useRealTimers();
});

describe('the board with motion', () => {
  beforeEach(allowMotion);

  it('keeps leftovers moving along their trail and steam rising', async () => {
    render(board());
    await clock.run(5);
    const drawn = paper.calls.length;
    expect(paper.count('lineTo')).toBeGreaterThan(20);
    await clock.run(5);
    expect(paper.calls.length).toBeGreaterThan(drawn);
  });

  it('glides a plate to its new day instead of jumping there', async () => {
    const { rerender } = render(board());
    await clock.run(5);
    const before = xOf('cold');
    rerender(
      board({
        selectedDay: '2026-08-16',
        plates: plates.map((p) => (p.id === 'cold' ? { ...p, date: '2026-08-11' } : p)),
      })
    );
    await clock.run(3);
    const between = xOf('cold');
    await clock.run(90);
    const after = xOf('cold');
    expect(after).toBeLessThan(before);
    expect(between).toBeLessThan(before);
    expect(between).toBeGreaterThan(after);
  });

  it('sets a new plate down from above, and takes one away', async () => {
    const { rerender } = render(board());
    await clock.run(5);
    rerender(
      board({
        plates: [
          ...plates.slice(1),
          { id: 'new', date: '2026-08-11', mealType: 'dinner', name: 'A new one' },
          { id: 'new2', date: '2026-08-11', mealType: 'lunch', name: 'Another' },
        ],
      })
    );
    expect(screen.queryByTestId('meal-entry-chili')).not.toBeInTheDocument();
    await clock.run(2);
    expect(plate('new2').style.opacity).toBe('0');
    await clock.run(120);
    expect(plate('new2').style.opacity).toBe('');
  });

  it('lifts a plate for a finger that holds still, and marks where it would land', async () => {
    render(board());
    await clock.run(3);
    const { x } = platePlace(layoutBoard(1000), 3, 'dinner');
    send('cold', 'pointerdown', x, 300, { pointerType: 'touch' });
    expect(plate('cold')).not.toHaveClass('is-lifted');
    act(() => {
      jest.advanceTimersByTime(260);
    });
    expect(plate('cold')).toHaveClass('is-lifted');
    const scroll = new Event('touchmove', { cancelable: true });
    window.dispatchEvent(scroll);
    expect(scroll.defaultPrevented).toBe(true);

    send('cold', 'pointermove', platePlace(layoutBoard(1000), 5, 'dinner').x, 300, {
      pointerType: 'touch',
    });
    await clock.run(3);
    expect(paper.count('setLineDash')).toBeGreaterThan(0);
    send('cold', 'pointerup', 0, 0, { pointerType: 'touch' });
    expect(onMove).toHaveBeenCalledWith('cold', '2026-08-15', 'dinner');
  });

  it('puts it back when the drag is called off', async () => {
    render(board());
    await clock.run(3);
    send('cold', 'pointerdown', 600, 300);
    send('cold', 'pointermove', 200, 300);
    send('cold', 'pointercancel', 200, 300);
    expect(onMove).not.toHaveBeenCalled();
    // The click that ends a drag is not a tap on the plate.
    act(() => plate('cold').click());
    expect(onSelect).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(80);
    });
    act(() => plate('cold').click());
    expect(onSelect).toHaveBeenCalledWith('2026-08-13', 'cold');
  });

  it('does not lift an event: it is moved from its own page', () => {
    render(board());
    send('party', 'pointerdown', 900, 300);
    send('party', 'pointermove', 300, 300);
    send('party', 'pointerup', 300, 300);
    expect(onMove).not.toHaveBeenCalled();
  });
});

describe('the board with reduced motion', () => {
  it('draws once and then rests, with plates straight in place', async () => {
    const { rerender } = render(board());
    await clock.run(4);
    const drawn = paper.calls.length;
    await clock.run(10);
    expect(paper.calls).toHaveLength(drawn);
    rerender(
      board({ plates: plates.map((p) => (p.id === 'cold' ? { ...p, date: '2026-08-11' } : p)) })
    );
    await clock.run(2);
    expect(xOf('cold')).toBeCloseTo(platePlace(layoutBoard(1000), 1, 'dinner').x, 1);
  });

  it('works without a canvas', async () => {
    paper.restore();
    HTMLCanvasElement.prototype.getContext = () => null;
    render(board());
    await clock.run(4);
    expect(plate('chili')).toBeInTheDocument();
  });

  it('says each plate and each free place in words', () => {
    render(board());
    expect(plate('left')).toHaveAccessibleName('Fri lunch: leftover Chili');
    expect(plate('left')).toHaveTextContent('+2');
    expect(plate('done')).toHaveAccessibleName('Mon breakfast: Eggs, done');
    expect(screen.getByRole('button', { name: 'Add lunch on Wed 12' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add .* Mon 10/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Snack planned')).toBeInTheDocument();
    // A plate without a photo wears its first letter, never "T" for "The".
    expect(plate('party')).toHaveTextContent('P');
  });
});

describe('boardLayout', () => {
  it.each([280, 360, 390, 759, 760, 1000, 1400])('fits seven days across %spx', (width) => {
    const L = layoutBoard(width);
    const last = platePlace(L, 6, 'dinner');
    expect(last.x + last.r).toBeLessThanOrEqual(L.W);
    expect(L.y.breakfast + L.r.breakfast).toBeLessThanOrEqual(L.y.lunch - L.r.lunch + 1);
    expect(L.y.dinner + L.r.dinner).toBeLessThan(L.H);
  });

  it('lands a plate on the nearest day and sitting, and never off the board', () => {
    const L = layoutBoard(1000);
    const { x, y } = platePlace(L, 4, 'lunch');
    expect(nearestSlot(L, x + 9, y - 6)).toEqual({ day: 4, row: 'lunch' });
    expect(nearestSlot(L, -500, -500)).toEqual({ day: 0, row: 'breakfast' });
    expect(nearestSlot(L, 5000, 5000)).toEqual({ day: 6, row: 'dinner' });
  });

  it('sets side plates around the first one', () => {
    const L = layoutBoard(1000);
    const places = [0, 1, 2, 3, 4].map((nth) => platePlace(L, 2, 'dinner', nth, 5));
    expect(new Set(places.slice(0, 4).map((p) => `${p.x},${p.y}`)).size).toBe(4);
    expect(places[1].r).toBeLessThan(places[0].r);
  });

  it.each([390, 1000])('draws a trail from one plate to the other at %spx', (width) => {
    const L = layoutBoard(width);
    const from = platePlace(L, 1, 'dinner');
    [platePlace(L, 4, 'dinner'), platePlace(L, 3, 'lunch'), platePlace(L, 0, 'dinner')].forEach(
      (to) => {
        const path = trailPath(L, from, to, 0.5, 1);
        expect(path.pts[path.pts.length - 1][0]).toBeCloseTo(to.x);
        expect(path.pts.flat().every(Number.isFinite)).toBe(true);
        expect(pointAlong(path, 0)).toEqual(path.pts[0]);
        expect(pointAlong(path, path.length * 2)).toEqual(path.pts[path.pts.length - 1]);
      }
    );
  });
});
