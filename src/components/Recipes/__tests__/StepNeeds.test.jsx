import React from 'react';
import { render, screen, within } from '@testing-library/react';
import StepNeeds from '../StepNeeds';

const recipe = {
  ingredients: [
    {
      name: 'shredded sharp cheddar cheese',
      text: '2.5 cup shredded sharp cheddar cheese',
      quantity: 2.5,
      unit: 'cup',
    },
    { name: 'salted butter', text: '6 tbsp salted butter', quantity: 6, unit: 'tbsp' },
  ],
};

it('lists what the step uses, with the share it names', () => {
  render(
    <StepNeeds step="Stir in 2 cups of the cheddar and the butter." recipe={recipe} index={3} />
  );
  const list = screen.getByRole('list', { name: 'Ingredients for step 4' });
  expect(within(list).getByText('2 cups')).toBeInTheDocument();
  expect(within(list).getByText('6 tbsp')).toBeInTheDocument();
});

it('shows nothing when the step names no ingredient', () => {
  const { container } = render(<StepNeeds step="Let it rest." recipe={recipe} index={0} />);
  expect(container).toBeEmptyDOMElement();
});

it("uses the recipe's own list when it has one", () => {
  render(
    <StepNeeds step="Let it rest." recipe={{ ...recipe, stepIngredients: [[1]] }} index={0} />
  );
  expect(screen.getByText(/salted butter/)).toBeInTheDocument();
});
