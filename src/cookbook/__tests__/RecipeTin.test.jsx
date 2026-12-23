import React from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import RecipeTin from '../RecipeTin';
import TinCard from '../TinCard';
import { allowMotion, fakeClock, pointerEvent, restoreMotion } from '../../test-utils/motionStage';

const names = ['Apple cake', 'Biscuits', 'Biscotti', 'Chess pie', 'Date bars', '7-layer dip'];
const tin = { id: 'tin', recipes: names.map((name, i) => ({ id: `r${i}`, name })) };

const drum = () => document.querySelector('.cb-drum');
const send = (type, x, y, more = {}, on = drum()) =>
  act(() => {
    on.dispatchEvent(pointerEvent(type, x, y, more));
  });
const onTop = () => screen.getByText(/, card \d+ of 6$/).textContent;

describe('RecipeTin', () => {
  const onOpen = jest.fn();
  beforeEach(() => onOpen.mockClear());
  afterEach(() => {
    delete document.elementFromPoint;
  });

  it('steps through the cards and pulls the one in front', async () => {
    const onSettle = jest.fn();
    render(<RecipeTin tin={tin} onOpen={onOpen} onSettle={onSettle} />);
    expect(onTop()).toBe('Apple cake, card 1 of 6');
    expect(screen.getByRole('button', { name: 'Card before' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Next card' }));
    expect(onTop()).toBe('Biscuits, card 2 of 6');
    expect(onSettle).toHaveBeenLastCalledWith(1);
    await userEvent.click(screen.getByRole('button', { name: 'Card before' }));
    await userEvent.click(screen.getByRole('button', { name: 'Pull this card' }));
    expect(onOpen).toHaveBeenCalledWith(tin.recipes[0]);
  });

  it('jumps to a letter', async () => {
    render(<RecipeTin tin={tin} onOpen={onOpen} startAt={2} />);
    expect(onTop()).toMatch(/^Biscotti/);
    await userEvent.click(screen.getByRole('button', { name: 'D' }));
    expect(onTop()).toMatch(/^Date bars/);
    await userEvent.click(screen.getByRole('button', { name: '#' }));
    expect(screen.getByRole('button', { name: 'Next card' })).toBeDisabled();
  });

  it('opens the front card on a tap, and brings another one forward', () => {
    render(<RecipeTin tin={tin} onOpen={onOpen} />);
    const cards = document.querySelectorAll('.cb-card');
    const tap = (card) => {
      document.elementFromPoint = () => card;
      send('pointerdown', 100, 100);
      send('pointerup', 100, 100);
    };
    tap(cards[2]);
    expect(onOpen).not.toHaveBeenCalled();
    expect(onTop()).toMatch(/^Biscotti/);
    tap(cards[2]);
    expect(onOpen).toHaveBeenCalledWith(tin.recipes[2]);
    tap(null);
    expect(onTop()).toMatch(/^Biscotti/);
  });

  it('spins with a drag, sideways or by its knob', () => {
    const clock = fakeClock();
    render(<RecipeTin tin={tin} onOpen={onOpen} />);
    send('pointerdown', 300, 100);
    send('pointermove', 298, 100);
    clock.skip(400);
    send('pointermove', 176, 100);
    clock.skip(400);
    send('pointermove', 176, 100);
    send('pointerup', 176, 100);
    expect(onTop()).toMatch(/card 3 of 6$/);

    const knob = document.querySelector('.cb-knob');
    send('pointerdown', 10, 200, {}, knob);
    clock.skip(400);
    send('pointermove', 10, 174, {}, knob);
    send('pointerup', 10, 174, {}, knob);
    expect(onTop()).toMatch(/card 4 of 6$/);

    // A finger moving down the page is scrolling it.
    send('pointerdown', 300, 100, { pointerType: 'touch' });
    send('pointermove', 300, 160, { pointerType: 'touch' });
    send('pointermove', 100, 160, { pointerType: 'touch' });
    send('pointerup', 100, 160, { pointerType: 'touch' });
    expect(onTop()).toMatch(/card 4 of 6$/);
    expect(onOpen).not.toHaveBeenCalled();
    clock.restore();
  });

  it('glides to the card when motion is wanted', async () => {
    allowMotion();
    const clock = fakeClock();
    render(<RecipeTin tin={tin} onOpen={onOpen} />);
    act(() => screen.getByRole('button', { name: 'D' }).click());
    await act(() => clock.run(2));
    expect(onTop()).not.toMatch(/^Date bars/);
    await act(() => clock.run(120));
    expect(onTop()).toMatch(/^Date bars/);
    clock.restore();
    restoreMotion();
  });

  it('shows nothing for an empty tin', () => {
    const { container } = render(<RecipeTin tin={{ recipes: [] }} onOpen={onOpen} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('TinCard', () => {
  const words = { ingredients: <p>1 cup flour</p>, method: <p>Bake it.</p> };

  it('shows the handwriting, with the recipe typed on the back', () => {
    const recipe = { id: 'r1', name: 'Chess pie', imageUrl: 'https://x.test/card.jpg' };
    const { rerender } = render(<TinCard recipe={recipe} {...words} />);
    const scan = screen.getByAltText('Handwritten card for Chess pie');
    Object.defineProperties(scan, { naturalWidth: { value: 200 }, naturalHeight: { value: 100 } });
    act(() => {
      scan.dispatchEvent(new Event('load'));
    });
    expect(document.querySelector('.cb-pulled').style.getPropertyValue('--ratio')).toBe('0.5');
    rerender(<TinCard recipe={recipe} turned {...words} />);
    expect(document.querySelector('.is-back')).not.toHaveAttribute('inert');
    expect(document.querySelector('.is-back')).toHaveTextContent('1 cup flourBake it.');
  });

  it('puts the ingredients on the front when there is no scan', () => {
    render(<TinCard recipe={{ id: 'r1', name: 'Chess pie' }} {...words} />);
    expect(document.querySelector('.cb-pulled__face')).toHaveTextContent('1 cup flour');
  });
});
