// Scaling a recipe on screen: the servings control and the ½× 1× 2× 3× sizes,
// on the recipe page and in cook mode. The engine itself is tested in
// src/utils/__tests__/recipeScale.test.js; these check what the cook sees.

import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';

import ScaleControl from '../ScaleControl';
import CookMode from '../CookMode';
import RecipeDetail from '../../../pages/RecipeDetail';
import { makeRecipe } from '../../../test-utils/factories';

const stew = (overrides = {}) =>
  makeRecipe({
    id: 'stew',
    name: 'Beef Stew',
    servings: 4,
    ingredients: [
      { name: 'beef chuck', quantity: 2, unit: 'lb', text: '2 lb beef chuck, cubed' },
      { name: 'olive oil', quantity: 2, unit: 'tbsp', text: '2 tbsp olive oil' },
      { name: 'kosher salt', quantity: 2, unit: 'tsp', text: '2 tsp kosher salt' },
      { name: 'bay leaf', quantity: 1, unit: '', text: '1 bay leaf' },
    ],
    instructions: ['Brown the beef chuck in the olive oil.', 'Simmer 2 hours with the bay leaf.'],
    ...overrides,
  });

describe('ScaleControl', () => {
  it('marks the size on show and hands back the factor chosen', () => {
    const onChange = jest.fn();
    render(<ScaleControl baseServings={4} factor={1} onChange={onChange} />);

    expect(screen.getByRole('button', { name: 'As written' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Make 2×' }));
    expect(onChange).toHaveBeenCalledWith(2);
    fireEvent.click(screen.getByRole('button', { name: 'Make ½×' }));
    expect(onChange).toHaveBeenCalledWith(0.5);
  });

  it('steps servings one person at a time, from a half as well', () => {
    const onChange = jest.fn();
    const { rerender } = render(<ScaleControl baseServings={4} factor={1} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'More servings' }));
    expect(onChange).toHaveBeenLastCalledWith(5 / 4);

    // ½× of a recipe for 5 is 2½: the steps go to 3 and 2.
    rerender(<ScaleControl baseServings={5} factor={0.5} onChange={onChange} />);
    expect(screen.getByText('2½')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'More servings' }));
    expect(onChange).toHaveBeenLastCalledWith(3 / 5);
    fireEvent.click(screen.getByRole('button', { name: 'Fewer servings' }));
    expect(onChange).toHaveBeenLastCalledWith(2 / 5);
  });

  it('says the saved recipe is untouched, and shows the chef notes', () => {
    render(
      <ScaleControl
        baseServings={4}
        factor={3}
        onChange={jest.fn()}
        notes={[
          { level: 'warn', text: 'Bake in batches.' },
          { level: 'info', text: 'Use a wider pot.' },
        ]}
      />
    );
    expect(
      screen.getByText('Amounts for 12, scaled from 4. Your saved recipe stays the same.')
    ).toBeInTheDocument();
    expect(screen.getByText('Heads up:')).toBeInTheDocument();
    expect(screen.getByText('Use a wider pot.')).toBeInTheDocument();
  });
});

describe('RecipeDetail scaling', () => {
  it('rescales every line live, scales seasoning back, and keeps the recipe as saved', () => {
    const recipe = stew();
    const saved = JSON.stringify(recipe);
    render(<RecipeDetail recipe={recipe} onBack={jest.fn()} />);
    const lines = () =>
      within(screen.getByTestId('recipe-ingredients'))
        .getAllByRole('listitem')
        .map((li) => [...li.querySelectorAll('b, .cb-ing__name')].map((x) => x.textContent));

    expect(lines()[0]).toEqual(['2 lb', 'beef chuck, cubed']);
    expect(screen.getByText('Serves 4')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Make 3×' }));
    expect(lines()[0]).toEqual(['6 lb', 'beef chuck, cubed']);
    expect(lines()[1]).toEqual(['6 tbsp', 'olive oil']);
    // 6 tsp linear; salt is scaled back past 2× and says so.
    expect(lines()[2][0]).toBe('1 tbsp + 2 tsp');
    expect(lines()[2][1]).toMatch(/^kosher salt.*Taste and add more\.$/);
    expect(lines()[3]).toEqual(['2', expect.stringMatching(/^bay leaves/)]);
    expect(screen.getByText('Serves 12')).toBeInTheDocument();
    expect(screen.getByText(/Taste near the end/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'As written' }));
    expect(lines()[2]).toEqual(['2 tsp', 'kosher salt']);
    expect(JSON.stringify(recipe)).toBe(saved);
  });

  it('warns before a cake is doubled past what the chemistry allows', () => {
    render(
      <RecipeDetail
        recipe={stew({
          name: 'Vanilla Layer Cake',
          ingredients: [
            { name: 'flour', quantity: 2, unit: 'cup', text: '2 cups all-purpose flour' },
            { name: 'baking powder', quantity: 2, unit: 'tsp', text: '2 tsp baking powder' },
            { name: 'eggs', quantity: 3, unit: '', text: '3 large eggs' },
          ],
          instructions: ['Bake at 350°F for 30 minutes.'],
        })}
        onBack={jest.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Make 3×' }));
    expect(screen.getByText(/Baking is chemistry/)).toBeInTheDocument();
  });

  it('opens cook mode at the size on show', () => {
    render(<RecipeDetail recipe={stew()} onBack={jest.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Make 2×' }));
    fireEvent.click(screen.getByRole('button', { name: /Cook/ }));
    const dialog = screen.getByRole('dialog', { name: 'Cooking Beef Stew' });
    expect(within(dialog).getByRole('button', { name: /4 lb beef chuck/ })).toBeInTheDocument();
    expect(within(dialog).getByText(/Serves 8/)).toBeInTheDocument();
  });
});

describe('CookMode scaling', () => {
  it('scales the gather list and each step’s amounts together', () => {
    render(<CookMode recipe={stew()} initialFactor={0.5} onClose={jest.fn()} />);
    expect(screen.getByRole('button', { name: /1 lb beef chuck/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /1 tbsp olive oil/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Make 2×' }));
    expect(screen.getByRole('button', { name: /4 lb beef chuck/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Start step 1/ }));
    expect(screen.getByText('4 lb')).toBeInTheDocument();
    expect(screen.getByText('¼ cup')).toBeInTheDocument();
  });
});
