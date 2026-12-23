/** @jest-environment jsdom */
import { TextEncoder, TextDecoder } from 'util';

global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;

const { buildRecipePdf, fileNameFor, recipeLink } = require('../shareRecipe');

const recipe = {
  id: 'abc 1',
  name: 'Grandma’s Chili ⅓ batch',
  servings: 4,
  prepTime: 10,
  cookTime: 30,
  ingredients: [
    { name: 'beans', text: '2 cups beans' },
    { name: 'salt', text: '1 tsp salt' },
  ],
  instructions: ['Soak the beans.', 'Simmer for 30 minutes.'],
};

test('link opens the recipe in KitchenHub', () => {
  expect(recipeLink(recipe, 'https://x.app')).toBe('https://x.app/recipes?recipe=abc%201');
});

test('file name is tidy', () => {
  expect(fileNameFor(recipe)).toBe('grandma-s-chili-1-3-batch.pdf');
});

test('builds a PDF blob', async () => {
  const blob = await buildRecipePdf(recipe, 'https://x.app/recipes?recipe=abc');
  expect(blob.type).toBe('application/pdf');
  expect(blob.size).toBeGreaterThan(1000);
});
