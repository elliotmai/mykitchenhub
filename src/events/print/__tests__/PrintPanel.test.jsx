import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import PrintPanel from '../PrintPanel';
import { makeEventTheme } from '../../../services/eventTheme';

jest.mock('../../../services/eventTheme', () => ({ makeEventTheme: jest.fn() }));

const day = { id: 'd1', name: 'Halloween', date: null, menu: [] };
const event = { id: 'e1', name: 'Halloween', days: [day] };
const menu = [
  { line: { recipeId: 'r1' }, label: 'Pizza Rolls', recipe: { ingredients: ['Cheese'] } },
  { line: { recipeId: 'r2' }, label: 'Samosas', recipe: { ingredients: ['Potatoes'] } },
];

const onPaper = () => within(screen.getByTestId('ep-preview'));

const open = (props = {}) => {
  const onSave = jest.fn().mockResolvedValue({ success: true });
  const onHide = jest.fn();
  render(
    <PrintPanel
      event={event}
      day={day}
      menu={menu}
      canEdit
      onSave={onSave}
      onHide={onHide}
      {...props}
    />
  );
  return { onSave, onHide };
};

beforeEach(() => jest.clearAllMocks());

it('makes a theme from the words, names the dishes, and saves on close', async () => {
  makeEventTheme.mockResolvedValue({
    theme: { name: 'Spooky', bg: '#141211', ink: '#ffffff', motifs: ['bat'] },
    dishes: [
      { fun: 'Ghost Rolls', course: 'Appetizers' },
      { fun: 'Tomb Samosas', course: 'Appetizers' },
    ],
  });
  const { onSave, onHide } = open();
  fireEvent.change(screen.getByLabelText('Describe the theme'), { target: { value: 'spooky' } });
  fireEvent.click(screen.getByRole('button', { name: 'Make this theme' }));
  expect((await onPaper().findAllByText('Ghost Rolls')).length).toBe(2);
  expect(makeEventTheme).toHaveBeenCalledWith({
    eventName: 'Halloween',
    style: 'spooky',
    dishes: [
      { name: 'Pizza Rolls', about: '' },
      { name: 'Samosas', about: '' },
    ],
  });
  fireEvent.click(screen.getByLabelText('Fun dish names to match'));
  expect(onPaper().getAllByText('Pizza Rolls')).toHaveLength(2);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
  expect(onHide).toHaveBeenCalled();
  expect(onSave.mock.calls[0][0].printables.d1).toMatchObject({
    fun: false,
    prompt: 'spooky',
    theme: { name: 'Spooky' },
  });
});

it('keeps the look and says so when the theme maker fails', async () => {
  makeEventTheme.mockRejectedValue(new Error('The theme maker did not answer.'));
  open();
  fireEvent.change(screen.getByLabelText('Describe the theme'), { target: { value: 'x' } });
  fireEvent.click(screen.getByRole('button', { name: 'Make this theme' }));
  expect(await screen.findByText('The theme maker did not answer.')).toBeInTheDocument();
  expect(onPaper().getAllByText('Pizza Rolls')).toHaveLength(2);
});

it('asks for a check when nothing was recognized, and prints no Contains line', () => {
  open();
  expect(onPaper().getAllByText('Contains: dairy')).toHaveLength(2);
  expect(onPaper().getAllByText(/Contains:/)).toHaveLength(2);
  expect(screen.getAllByText('Check allergens')).toHaveLength(1);
  expect(screen.getByText(/1 card has no allergens listed/)).toBeInTheDocument();
});

it('prints only the paper, then puts the page back, and saves nothing unchanged', async () => {
  window.print = jest.fn(() => expect(document.body).toHaveClass('ep-printing'));
  const { onSave } = open();
  fireEvent.click(screen.getByRole('button', { name: 'Print cards' }));
  await waitFor(() => expect(window.print).toHaveBeenCalled());
  act(() => {
    window.dispatchEvent(new Event('afterprint'));
  });
  expect(document.body).not.toHaveClass('ep-printing');
  expect(onSave).not.toHaveBeenCalled();
});

it('someone who can only look sees the cards but no way to change them', () => {
  open({ canEdit: false });
  expect(screen.queryByLabelText('Describe the theme')).toBeNull();
  expect(screen.queryByText('Add a card')).toBeNull();
  expect(screen.getByRole('button', { name: 'Print cards' })).toBeEnabled();
});

it('says which dishes contain alcohol, on their cards and on the menu', () => {
  open({
    menu: [
      menu[0],
      {
        line: { recipeId: 'r3' },
        label: 'Sangria',
        recipe: { ingredients: ['1 bottle red wine', '2 oranges'] },
      },
    ],
  });
  // Both faces of its tent, and nobody else's.
  expect(onPaper().getAllByText(/^Contains: .*alcohol/)).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
  expect(onPaper().getAllByText('Contains alcohol')).toHaveLength(1);
  expect(onPaper().getByText('Contains alcohol').closest('.ep-item')).toHaveTextContent('Sangria');
});
