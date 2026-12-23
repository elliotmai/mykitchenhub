import React from 'react';
import { act, render, screen } from '@testing-library/react';

import DishTable from '../DishTable';
import { pointerEvent } from '../../test-utils/motionStage';

const dish = (id, recipes = 1) => ({
  id,
  name: id,
  recipes: Array.from({ length: recipes }, (_, i) => ({ id: `${id}${i}`, name: id })),
});
const dishes = [dish('Chili', 3), dish('Tacos'), dish('Soup')];

const plate = (name) => document.querySelector(`[data-dish="${name}"]`);
const send = (name, type, x, y, more) => {
  const event = pointerEvent(type, x, y, more);
  act(() => {
    plate(name).dispatchEvent(event);
  });
  return event;
};
const held = () => document.querySelector('.dish-plate--held');
const touch = { pointerType: 'touch' };

describe('DishTable', () => {
  const onOpen = jest.fn();
  const onMerge = jest.fn();
  beforeEach(() => {
    jest.useFakeTimers();
    onOpen.mockClear();
    onMerge.mockClear();
    window.scrollBy = jest.fn();
    document.elementFromPoint = (x) => (x > 100 ? plate('Chili') : plate('Tacos'));
  });
  afterEach(() => {
    delete document.elementFromPoint;
    jest.useRealTimers();
  });
  const show = (props) =>
    render(<DishTable dishes={dishes} onOpen={onOpen} onMerge={onMerge} {...props} />);

  it('says how many recipes sit on each plate, and opens one', () => {
    show();
    expect(plate('Chili')).toHaveTextContent('3 recipes');
    expect(plate('Tacos')).toHaveTextContent('1 recipe');
    expect(screen.getByText(/Drag a plate onto another/)).toBeInTheDocument();
    act(() => plate('Soup').click());
    expect(onOpen).toHaveBeenCalledWith(dishes[2]);
  });

  it('puts two dishes together when one is dropped on the other', () => {
    show();
    send('Tacos', 'pointerdown', 10, 300);
    send('Tacos', 'pointermove', 12, 300);
    expect(held()).toBeNull();
    send('Tacos', 'pointermove', 60, 300);
    expect(held()).toBeInTheDocument();
    send('Tacos', 'pointermove', 200, 50);
    expect(plate('Chili')).toHaveClass('is-over');
    expect(window.scrollBy).toHaveBeenCalledWith(0, -9); // near the top edge
    send('Tacos', 'pointermove', 200, 760);
    expect(window.scrollBy).toHaveBeenLastCalledWith(0, 9);
    send('Tacos', 'pointerup', 200, 300);
    expect(held()).toBeNull();
    expect(onMerge).toHaveBeenCalledWith('Tacos', 'Chili');
  });

  it('waits for a finger to hold still, and scrolls otherwise', () => {
    show();
    send('Tacos', 'pointerdown', 10, 300, touch);
    send('Tacos', 'pointermove', 10, 330, touch);
    act(() => {
      jest.advanceTimersByTime(600);
    });
    expect(held()).toBeNull();
    expect(send('Tacos', 'touchmove', 0, 0).defaultPrevented).toBe(false);

    send('Tacos', 'pointerdown', 10, 300, touch);
    act(() => {
      jest.advanceTimersByTime(600);
    });
    expect(held()).toBeInTheDocument();
    expect(send('Tacos', 'touchmove', 0, 0).defaultPrevented).toBe(true);
    expect(send('Tacos', 'contextmenu', 0, 0).defaultPrevented).toBe(true);
    send('Tacos', 'pointercancel', 200, 300, touch);
    expect(onMerge).not.toHaveBeenCalled();
  });

  it('cannot be rearranged by someone who may only look', () => {
    show({ onMerge: undefined });
    expect(screen.queryByText(/onto another/)).not.toBeInTheDocument();
    send('Tacos', 'pointerdown', 10, 300);
    send('Tacos', 'pointermove', 200, 300);
    expect(held()).toBeNull();
  });

  it('shows the first plates, then all of them when asked', () => {
    const many = Array.from({ length: 20 }, (_, i) => dish(`Dish ${i}`));
    const onShowAll = jest.fn();
    const { rerender } = show({ dishes: many, onShowAll });
    expect(document.querySelectorAll('[data-dish]')).toHaveLength(14);
    act(() => screen.getByRole('button', { name: 'Show all 20' }).click());
    expect(onShowAll).toHaveBeenCalledWith(true);
    rerender(<DishTable dishes={many} onOpen={onOpen} showAll onShowAll={onShowAll} />);
    expect(document.querySelectorAll('[data-dish]')).toHaveLength(20);
    expect(screen.getByRole('button', { name: 'Show fewer' })).toBeInTheDocument();
  });
});
