// RecipeDetail — the parts an imported recipe brings with it: a description,
// notes, a link back to where it came from, and ingredient lines as written.

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import RecipeDetail from '../RecipeDetail';
import { makeRecipe } from '../../test-utils/factories';

const renderDetail = (overrides = {}) =>
  render(<RecipeDetail recipe={makeRecipe(overrides)} onBack={jest.fn()} />);

it('shows what a Pestle import carries', () => {
  renderDetail({
    source: 'user-created',
    importedFrom: 'pestle',
    sourceUrl: 'https://www.thekitchn.com',
    description: 'A quick, warming soup.',
    notes: 'Do not boil the miso.\nServe at once.',
    ingredients: [
      { name: 'salt', quantity: 0.5, unit: 'tsp', normalized: 'salt', text: '½ tsp salt' },
      { name: 'water', quantity: 2, unit: 'cups', normalized: 'water' },
    ],
  });

  expect(screen.getByText(/imported from Pestle/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'thekitchn.com' })).toHaveAttribute(
    'href',
    'https://www.thekitchn.com'
  );
  expect(screen.getByText('A quick, warming soup.')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Notes' })).toBeInTheDocument();
  expect(screen.getByText(/Do not boil the miso/)).toBeInTheDocument();
  // The amount comes first and stands out.
  expect(screen.getByText('½ tsp')).toHaveClass('cb-ing__amount');
  expect(screen.getByText('salt')).toBeInTheDocument();
  expect(screen.getByText('2 cups')).toBeInTheDocument();
  expect(screen.getByText('water')).toBeInTheDocument();
});

it('leaves the extras out when a recipe has none, and ignores a non-web source link', () => {
  renderDetail({ sourceUrl: 'ftp://example.com/recipe', description: undefined, notes: undefined });
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Notes' })).not.toBeInTheDocument();
});

it('shows the original scan, pages in order, and the times as written', () => {
  renderDetail({
    name: 'Apple Cake',
    servingsText: 'One 9×13 pan',
    timesAsWritten: { bake: '45 min at 350' },
    scans: [
      { page: 12, url: 'https://x.test/p12.jpg' },
      { page: 11, url: 'https://x.test/p11.jpg' },
    ],
  });
  expect(screen.getByRole('heading', { name: 'Original scan' })).toBeInTheDocument();
  const pages = screen.getAllByRole('img', { name: /Apple Cake, page/ });
  expect(pages.map((p) => p.getAttribute('src'))).toEqual([
    'https://x.test/p11.jpg',
    'https://x.test/p12.jpg',
  ]);
  expect(pages[0]).toHaveAttribute('loading', 'lazy');
  expect(screen.getByText('One 9×13 pan')).toBeInTheDocument();
  expect(screen.getByText(/As written: bake 45 min at 350/)).toBeInTheDocument();
});

it('offers a recipe photo as the dish cover, and moving to another dish', () => {
  const onUseAsCover = jest.fn();
  const onMoveDish = jest.fn();
  const recipe = makeRecipe({ id: 'r1', name: 'Lasagna', imageUrl: 'https://x.test/l.jpg' });
  const dish = { id: 'lasagna', name: 'Lasagna', recipes: [recipe], coverRecipeId: null };
  render(
    <RecipeDetail
      recipe={recipe}
      onBack={jest.fn()}
      dish={dish}
      onOpenDish={jest.fn()}
      dishes={[dish, { id: 'pasta', name: 'Pasta', recipes: [] }]}
      onMoveDish={onMoveDish}
      onMoveNewDish={jest.fn()}
      onUseAsCover={onUseAsCover}
    />
  );
  fireEvent.click(screen.getByRole('button', { name: 'More for Lasagna' }));
  expect(screen.getByRole('button', { name: /Dish: Lasagna/ })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: /Move Lasagna/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Use as dish cover' }));
  expect(onUseAsCover).toHaveBeenCalledWith(dish, recipe);
});

it('says how to make an ingredient the kitchen lacks but can make', () => {
  render(
    <RecipeDetail
      recipe={makeRecipe({
        ingredients: [
          { name: 'buttermilk', normalized: 'buttermilk', quantity: 1, unit: 'cup' },
          { name: 'kosher salt', normalized: 'kosher salt', quantity: 1, unit: 'tsp' },
          { name: 'cake flour', normalized: 'cake flour', quantity: 2, unit: 'cups' },
        ],
      })}
      inventoryItems={[
        { name: 'Whole milk', quantity: 1 },
        { name: 'Lemons', quantity: 2 },
        { name: 'Salt', quantity: 0, alwaysHave: true, alsoCovers: ['kosher salt'] },
      ]}
      onBack={jest.fn()}
    />
  );

  expect(screen.getByTestId('make-from')).toHaveTextContent('Make it: whole milk + lemon');
  expect(screen.getByTestId('make-from')).toHaveTextContent(/lemon juice or vinegar/);
  // A staple's other names are in the kitchen; cake flour can't be made here.
  expect(screen.getAllByText('In your kitchen')).toHaveLength(1);
  expect(screen.getAllByTestId('make-from')).toHaveLength(1);
});

describe('what the kitchen has that will do', () => {
  const stocked = (...names) => names.map((name) => ({ name, normalized: name, quantity: 1 }));

  it('counts a kind of the thing as in the kitchen', () => {
    render(
      <RecipeDetail
        recipe={makeRecipe({
          name: 'Creamed Spinach',
          ingredients: [{ name: 'cream', quantity: 0.5, unit: 'cup', normalized: 'cream' }],
        })}
        inventoryItems={stocked('heavy whipping cream')}
        onBack={jest.fn()}
      />
    );
    expect(screen.getByText('In your kitchen')).toBeInTheDocument();
  });

  it('offers a stand-in with its badge, and what to watch for', () => {
    render(
      <RecipeDetail
        recipe={makeRecipe({
          name: 'Chicken Alfredo',
          ingredients: [
            { name: 'heavy cream', quantity: 1, unit: 'cup', normalized: 'heavy cream' },
          ],
          instructions: ['Simmer the sauce 5 minutes.'],
        })}
        inventoryItems={stocked('half-and-half')}
        onBack={jest.fn()}
      />
    );
    expect(screen.queryByTestId('stand-in')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Swap for heavy cream' }));
    expect(screen.getByTestId('stand-in')).toHaveTextContent(
      'Use your half-and-half. Good swap. For sauces. It will not whip or reduce as thick.'
    );
  });

  it('offers nothing for what holds a bake up', () => {
    render(
      <RecipeDetail
        recipe={makeRecipe({
          name: 'Shortbread',
          ingredients: [{ name: 'butter', quantity: 1, unit: 'cup', normalized: 'butter' }],
          instructions: ['Bake at 325°F for 20 minutes.'],
        })}
        inventoryItems={stocked('olive oil')}
        onBack={jest.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: /^Swap/ })).not.toBeInTheDocument();
  });
});

it('has Ask in the recipe menu, but not for an event partner', () => {
  const recipe = makeRecipe({ id: 'r1', name: 'Lasagna' });
  const { unmount } = render(<RecipeDetail recipe={recipe} onBack={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'More for Lasagna' }));
  expect(screen.getByRole('button', { name: /Ask KitchenHub/ })).toBeInTheDocument();
  unmount();

  render(<RecipeDetail recipe={recipe} kitchen={false} onBack={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'More for Lasagna' }));
  expect(screen.queryByRole('button', { name: /Ask KitchenHub/ })).not.toBeInTheDocument();
});
