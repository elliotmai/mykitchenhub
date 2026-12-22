// The one "Add a recipe" sheet: typed text, links, photos, PDFs and files all
// go to Claude; a Pestle zip comes in whole. The cook sees it before it saves.

import React from 'react';
import { strToU8, zipSync } from 'fflate';

import { renderWithProviders, screen, waitFor } from '../../../test-utils';
import * as fs from '../../../test-utils/mocks/firestore';
import { __callable } from '../../../test-utils/mocks/functions';
import RecipeImportModal from '../RecipeImportModal';

const recipeMd = (name) =>
  `# ${name}\n\n**Servings** 2.0\n\n## Ingredients\n\n* 1 cup rice\n\n## Instructions\n\n1. Cook it.\n`;

const zipFile = (entries) =>
  new File(
    [zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, strToU8(v)])))],
    'Export.zip',
    { type: 'application/zip' }
  );

const claudeRecipe = {
  name: 'Chili',
  ingredients: ['1 lb beef', '1 can beans'],
  instructions: ['Brown the beef.', 'Simmer with the beans.'],
  servings: 4,
  tags: [],
};

const trackBatches = () => {
  const written = [];
  fs.writeBatch.mockImplementation(() => ({
    set: jest.fn((_ref, data) => written.push(data)),
    commit: jest.fn(async () => undefined),
  }));
  return written;
};

const setup = (props = {}) =>
  renderWithProviders(
    <RecipeImportModal show onHide={jest.fn()} existingRecipes={[]} {...props} />
  );

const typeText = async (user, value) => {
  const box = screen.getByLabelText(/recipe link or text/i, { selector: 'textarea' });
  box.focus();
  await user.paste(value);
};

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

it('sends typed or pasted text to Claude, previews it, then adds it', async () => {
  const written = trackBatches();
  __callable('recipeFromAnything').mockResolvedValue({
    data: { recipe: claudeRecipe, warnings: ['Filled in the amounts.'] },
  });
  const { user } = setup();
  await typeText(user, 'grandma’s chili with beef and beans');
  await user.click(screen.getByRole('button', { name: /read it/i }));

  expect(await screen.findByText('Chili')).toBeInTheDocument();
  expect(screen.getByText(/Filled in the amounts/)).toBeInTheDocument();
  expect(__callable('recipeFromAnything').mock.calls[0][0]).toMatchObject({
    text: 'grandma’s chili with beef and beans',
    images: [],
    pdfs: [],
  });

  await user.click(screen.getByRole('button', { name: /^add 1$/i }));
  expect(await screen.findByText(/1 recipe added to your library/)).toBeInTheDocument();
  expect(written[0]).toMatchObject({ name: 'Chili', source: 'user-created' });
});

it('reads a lone link as a page, with its photo as the cover', async () => {
  __callable('recipeFromUrl').mockResolvedValue({
    data: {
      recipe: { ...claudeRecipe, name: 'Web Pancakes' },
      imageUrl: 'https://cook.test/p.jpg',
      pageUrl: 'https://cook.test/pancakes',
    },
  });
  const onImported = jest.fn();
  const { user } = setup({ onImported });
  await typeText(user, 'https://cook.test/pancakes');
  await user.click(screen.getByRole('button', { name: /read it/i }));
  expect(await screen.findByText('Web Pancakes')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /^add 1$/i }));
  await waitFor(() => expect(onImported).toHaveBeenCalled());
  expect(onImported.mock.calls[0][0].recipes[0]).toMatchObject({
    sourceUrl: 'https://cook.test/pancakes',
    imageUrl: 'https://cook.test/p.jpg',
    coverSource: { kind: 'web', pageUrl: 'https://cook.test/pancakes' },
  });
});

it('sends attached photos to Claude together with the text', async () => {
  __callable('recipeFromAnything').mockResolvedValue({ data: { recipe: claudeRecipe } });
  const { user } = setup();
  await user.upload(
    screen.getByLabelText('Photos or files', { selector: 'input' }),
    new File(['x'], 'card.png', { type: 'image/png' })
  );
  expect(screen.getByText('card.png')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /read it/i }));
  expect(await screen.findByText('Chili')).toBeInTheDocument();
  expect(__callable('recipeFromAnything').mock.calls[0][0].images).toHaveLength(1);
});

it('reads an attached text file as text', async () => {
  __callable('recipeFromAnything').mockResolvedValue({ data: { recipe: claudeRecipe } });
  const { user } = setup();
  await user.upload(
    screen.getByLabelText('Photos or files', { selector: 'input' }),
    new File(['Chili: beef, beans, simmer.'], 'chili.txt', { type: 'text/plain' })
  );
  await user.click(screen.getByRole('button', { name: /read it/i }));
  await screen.findByText('Chili');
  expect(__callable('recipeFromAnything').mock.calls[0][0].text).toContain('beef, beans');
});

it('still takes a Pestle zip whole, skipping what is already in the library', async () => {
  const written = trackBatches();
  const { user } = setup({ existingRecipes: [{ name: 'Miso Soup' }] });
  await user.upload(
    screen.getByLabelText('Photos or files', { selector: 'input' }),
    zipFile({ 'Miso Soup.md': recipeMd('Miso Soup'), 'Pierogi.md': recipeMd('Pierogi') })
  );
  await user.click(screen.getByRole('button', { name: /read it/i }));
  expect(
    await screen.findByText(/1 recipe already in your library will be skipped/)
  ).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /^add 1$/i }));
  await screen.findByText(/1 recipe added/);
  expect(written.map((d) => d.name)).toEqual(['Pierogi']);
});

it('says so when Claude finds no recipe', async () => {
  __callable('recipeFromAnything').mockResolvedValue({ data: { recipe: null, warnings: [] } });
  const { user } = setup();
  await typeText(user, 'just some words about my weekend away');
  await user.click(screen.getByRole('button', { name: /read it/i }));
  expect(await screen.findByText(/couldn’t find a recipe/i)).toBeInTheDocument();
});

it('explains an Instagram sign-in wall', async () => {
  __callable('recipeFromUrl').mockResolvedValue({
    data: {
      recipe: null,
      social: 'instagram',
      blocked: true,
      pageUrl: 'https://www.instagram.com/reel/x/',
    },
  });
  const { user } = setup();
  await typeText(user, 'https://www.instagram.com/reel/x/');
  await user.click(screen.getByRole('button', { name: /read it/i }));
  expect(await screen.findByText(/Instagram won’t show its caption/)).toBeInTheDocument();
});

it('reads a link shared from another app right away', async () => {
  __callable('recipeFromUrl').mockResolvedValue({
    data: { recipe: { ...claudeRecipe, name: 'Shared Soup' }, pageUrl: 'https://cook.test/s' },
  });
  setup({ initialLink: 'https://cook.test/s' });
  expect(await screen.findByText('Shared Soup')).toBeInTheDocument();
});

it('prefills text shared from another app', () => {
  setup({ initialText: '# Tomato Soup' });
  expect(screen.getByLabelText(/recipe link or text/i)).toHaveValue('# Tomato Soup');
});

it('offers the manual form', async () => {
  const onManual = jest.fn();
  const { user } = setup({ onManual });
  await user.click(screen.getByRole('button', { name: /type it in myself/i }));
  expect(onManual).toHaveBeenCalled();
});
