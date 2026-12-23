// Moving a line to another store with a hand on it, and the hop into the cart.

import React from 'react';
import { act, render, screen, within } from '@testing-library/react';

import useStoreDrag from '../useStoreDrag';
import flyToCart from '../flyToCart';
import { lineAmount, stockNote } from '../lines';
import { allowMotion, pointerEvent, restoreMotion } from '../../test-utils/motionStage';

const onDrop = jest.fn();
const onTap = jest.fn();

const Lists = () => {
  const drag = useStoreDrag(onDrop);
  return (
    <>
      <div className="shop-stores">
        <button data-store="walmart">Walmart</button>
      </div>
      <ul data-store="costco">
        <li data-line="milk" {...drag}>
          <button onClick={onTap}>Milk</button>
        </li>
      </ul>
    </>
  );
};

const row = () => document.querySelector('ul [data-line="milk"]');
const name = () => within(row()).getByText('Milk');
const send = (type, x, y, more) => {
  const event = pointerEvent(type, x, y, more);
  act(() => {
    row().dispatchEvent(event);
  });
  return event;
};
const touch = { pointerType: 'touch' };
const ghost = () => document.querySelector('.shop-line--ghost');

beforeEach(() => {
  jest.useFakeTimers();
  onDrop.mockClear();
  onTap.mockClear();
  document.elementFromPoint = (x) => (x > 100 ? screen.getByText('Walmart') : row());
});
afterEach(() => {
  delete document.elementFromPoint;
  jest.useRealTimers();
});

const show = () => render(<Lists />);

describe('dragging a line to a store', () => {
  it('lifts at once with a mouse, and drops where it is let go', () => {
    show();
    send('pointerdown', 10, 10);
    send('pointermove', 13, 10);
    expect(ghost()).toBeNull();
    send('pointermove', 40, 10);
    expect(ghost()).toBeInTheDocument();
    send('pointermove', 200, 0);
    expect(screen.getByText('Walmart')).toHaveClass('is-over');
    send('pointerup', 200, 0);
    expect(ghost()).toBeNull();
    expect(screen.getByText('Walmart')).not.toHaveClass('is-over');
    expect(onDrop).toHaveBeenCalledWith('milk', 'walmart');

    // The click that ends the drag does not tick the line.
    act(() => name().click());
    expect(onTap).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(100);
    });
    act(() => name().click());
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('waits for a finger to hold, and lets a moving one scroll', () => {
    show();
    send('pointerdown', 10, 10, touch);
    send('pointermove', 10, 40, touch);
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(ghost()).toBeNull();

    send('pointerdown', 10, 10, touch);
    expect(send('contextmenu', 10, 10).defaultPrevented).toBe(true);
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(ghost()).toBeInTheDocument();
    const scroll = new Event('touchmove', { bubbles: true, cancelable: true });
    document.dispatchEvent(scroll);
    expect(scroll.defaultPrevented).toBe(true);
    send('pointercancel', 200, 0, touch);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it('is called off with Escape', () => {
    show();
    send('pointerdown', 10, 10);
    send('pointermove', 200, 0);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    send('pointerup', 200, 0);
    expect(ghost()).toBeNull();
    expect(onDrop).not.toHaveBeenCalled();
  });
});

describe('the hop into the cart', () => {
  afterEach(() => {
    restoreMotion();
    delete Element.prototype.animate;
    document.querySelector('.shop-cart')?.remove();
  });

  it('goes from the tick to the cart and cleans up after itself', () => {
    show();
    const hops = [];
    Element.prototype.animate = jest.fn(() => {
      const hop = {};
      hops.push(hop);
      return hop;
    });
    allowMotion();
    flyToCart(row());
    act(() => {
      jest.advanceTimersByTime(70);
    });
    expect(document.querySelector('.shop-hop')).toBeNull(); // no cart to go to

    document.body.insertAdjacentHTML(
      'beforeend',
      '<div class="shop-cart"><a class="btn"></a></div>'
    );
    flyToCart(row());
    act(() => {
      jest.advanceTimersByTime(70);
    });
    expect(document.querySelector('.shop-hop')).toBeInTheDocument();
    hops[0].onfinish();
    expect(document.querySelector('.shop-hop')).toBeNull();
    expect(hops).toHaveLength(2); // the cart gives a little
  });

  it('stays put with reduced motion', () => {
    show();
    Element.prototype.animate = jest.fn();
    flyToCart(row());
    jest.advanceTimersByTime(100);
    expect(Element.prototype.animate).not.toHaveBeenCalled();
  });
});

describe('the words on a line', () => {
  it('leaves "one of it" unsaid', () => {
    expect(lineAmount(1, '')).toBe('');
    expect(lineAmount(1.5, 'lb')).toBe('1½ lb');
    expect(lineAmount(0, 'bag')).toBe('bag');
  });

  it('says what there is of something still to buy', () => {
    expect(stockNote({ onHand: 1, quantity: 3, unit: 'can' })).toBe(
      'You have 1 can of the 3 cans it takes'
    );
    expect(stockNote({ quantity: 1, otherUnits: [{ quantity: 2, unit: 'bag' }] })).toBe(
      'You have 2 bags, if that is enough'
    );
    expect(stockNote({ quantity: 1 })).toBe('');
  });
});
