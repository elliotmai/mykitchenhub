// The library screen: search, tag chips, filters and sorting. Filtering happens
// in memory over the whole streamed library, so these tests drive the real
// controls rather than stubbing the filter helpers.

import React from 'react';
import { renderWithProviders, screen, within, makeRecipe } from '../../../test-utils';
import RecipeList, { LIBRARY_START } from '../RecipeList';

const LIBRARY = [
  makeRecipe({
    id: 'r1',
    name: 'Quick Pasta',
    tags: ['dinner', 'quick'],
    source: 'user-created',
    difficulty: 'easy',
    prepTime: 5,
    cookTime: 10,
  }),
  makeRecipe({
    id: 'r2',
    name: 'Slow Stew',
    tags: ['dinner'],
    source: 'legacy',
    difficulty: 'hard',
    prepTime: 20,
    cookTime: 160,
  }),
  makeRecipe({
    id: 'r3',
    name: 'Morning Toast',
    tags: ['breakfast'],
    source: 'hellofresh',
    difficulty: 'easy',
    prepTime: 2,
    cookTime: 3,
  }),
];

// The library opens on the shelves; these tests are about the list of recipes.
const inList = { ...LIBRARY_START, view: 'all' };
const Library = (props) => {
  const [library, setLibrary] = React.useState(inList);
  return <RecipeList recipes={LIBRARY} library={library} onLibrary={setLibrary} {...props} />;
};
const render = (props = {}) => renderWithProviders(<Library {...props} />);

const cardNames = () =>
  [...document.querySelectorAll('.recipe-card__name')].map((name) => name.textContent);

/** Opens the filter sheet and presses one of its choices. */
const filterBy = async (user, group, choice) => {
  await user.click(screen.getByRole('button', { name: /^Filters/ }));
  const sheet = await screen.findByRole('dialog', { name: 'Filter recipes' });
  await user.click(
    within(within(sheet).getByRole('group', { name: group })).getByRole('button', { name: choice })
  );
  await user.click(within(sheet).getByRole('button', { name: /^Show \d/ }));
};

describe('RecipeList favorites', () => {
  const withFavorite = [{ ...LIBRARY[0] }, { ...LIBRARY[1], favorite: true }, LIBRARY[2]];

  it('narrows to favorites and back', async () => {
    const { user } = render({ recipes: withFavorite });
    const toggle = screen.getByRole('button', { name: /Favorites/ });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Slow Stew')).toBeInTheDocument();
    expect(screen.queryByText('Quick Pasta')).not.toBeInTheDocument();
    await user.click(toggle);
    expect(screen.getByText('Quick Pasta')).toBeInTheDocument();
  });

  it('says how to add one when there are none', async () => {
    const { user } = render();
    await user.click(screen.getByRole('button', { name: /Favorites/ }));
    expect(screen.getByText('No favorites yet')).toBeInTheDocument();
  });

  it('stars a recipe from its card', async () => {
    const onToggleFavorite = jest.fn();
    const { user } = render({ onToggleFavorite });
    await user.click(screen.getByRole('button', { name: 'Favorite Slow Stew' }));
    expect(onToggleFavorite).toHaveBeenCalledWith(LIBRARY[1]);
  });
});

describe('RecipeList', () => {
  it('shows every recipe in the library', () => {
    render();

    expect(screen.getByText('Quick Pasta')).toBeInTheDocument();
    expect(screen.getByText('Slow Stew')).toBeInTheDocument();
    expect(screen.getByText('Morning Toast')).toBeInTheDocument();
  });

  it('counts the library in the search box', () => {
    render();

    expect(screen.getByPlaceholderText('Search 3 recipes')).toBeInTheDocument();
  });

  it('shows a spinner while loading rather than an empty library', () => {
    render({ recipes: [], loading: true });

    expect(screen.getByText(/loading recipes/i)).toBeInTheDocument();
    expect(screen.queryByText(/no recipes yet/i)).not.toBeInTheDocument();
  });

  it('invites the first recipe when the library is empty', async () => {
    const onAdd = jest.fn();
    const { user } = renderWithProviders(<RecipeList recipes={[]} onAdd={onAdd} />);

    expect(screen.getByText(/no recipes yet/i)).toBeInTheDocument();
    // The header and the empty state both offer it; the empty state is the one
    // a cook with nothing in the library will actually reach for.
    const buttons = screen.getAllByRole('button', { name: /add recipe/i });
    await user.click(buttons[buttons.length - 1]);

    expect(onAdd).toHaveBeenCalled();
  });

  describe('search', () => {
    it('filters by name', async () => {
      const { user } = render();

      await user.type(screen.getByLabelText('Search recipes'), 'pasta');

      expect(screen.getByText('Quick Pasta')).toBeInTheDocument();
      expect(screen.queryByText('Slow Stew')).not.toBeInTheDocument();
    });

    it('finds a recipe by an ingredient it contains', async () => {
      const { user } = renderWithProviders(
        <Library
          recipes={[
            makeRecipe({
              id: 'r1',
              name: 'Mystery Dish',
              ingredients: [{ name: 'anchovy', normalized: 'anchovy' }],
            }),
          ]}
        />
      );

      await user.type(screen.getByLabelText('Search recipes'), 'anchovy');

      expect(screen.getByText('Mystery Dish')).toBeInTheDocument();
    });

    it('says so when nothing matches, and offers a way out', async () => {
      const { user } = render();

      await user.type(screen.getByLabelText('Search recipes'), 'lasagne');
      expect(screen.getByText(/no recipes match/i)).toBeInTheDocument();

      // Offered twice: once beside the filter summary, once in the empty state.
      await user.click(screen.getAllByRole('button', { name: /clear filters/i })[0]);
      expect(screen.getByText('Quick Pasta')).toBeInTheDocument();
    });

    it('clears the search from the input itself', async () => {
      const { user } = render();
      const input = screen.getByLabelText('Search recipes');

      await user.type(input, 'pasta');
      await user.click(screen.getByRole('button', { name: /clear search/i }));

      expect(input).toHaveValue('');
      expect(screen.getByText('Slow Stew')).toBeInTheDocument();
    });
  });

  describe('filters', () => {
    it('filters by difficulty', async () => {
      const { user } = render();

      await filterBy(user, 'Difficulty', 'Hard');

      expect(screen.getByText('Slow Stew')).toBeInTheDocument();
      expect(screen.queryByText('Quick Pasta')).not.toBeInTheDocument();
    });

    it('filters by where the recipe came from', async () => {
      const { user } = render();

      await user.click(screen.getByRole('button', { name: /^Filters/ }));
      await user.selectOptions(await screen.findByLabelText('How it was added'), 'legacy');

      expect(screen.getByText('Slow Stew')).toBeInTheDocument();
      expect(screen.queryByText('Morning Toast')).not.toBeInTheDocument();
    });

    it('filters by how long the cook has got', async () => {
      const { user } = render();

      await filterBy(user, 'Time', 'Under 15 min');

      expect(screen.getByText('Quick Pasta')).toBeInTheDocument();
      expect(screen.getByText('Morning Toast')).toBeInTheDocument();
      expect(screen.queryByText('Slow Stew')).not.toBeInTheDocument();
    });

    it('filters by tag when a chip is pressed', async () => {
      const { user } = render();

      await user.click(screen.getByRole('button', { name: 'Breakfast' }));

      expect(screen.getByText('Morning Toast')).toBeInTheDocument();
      expect(screen.queryByText('Quick Pasta')).not.toBeInTheDocument();
    });

    it('narrows further with a second tag rather than widening', async () => {
      const { user } = render();

      await user.click(screen.getByRole('button', { name: 'Dinner' }));
      expect(screen.getByText('Slow Stew')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Quick' }));
      expect(screen.getByText('Quick Pasta')).toBeInTheDocument();
      expect(screen.queryByText('Slow Stew')).not.toBeInTheDocument();
    });

    it('unpresses a tag chip on a second click', async () => {
      const { user } = render();
      const chip = screen.getByRole('button', { name: 'Breakfast' });

      await user.click(chip);
      expect(chip).toHaveAttribute('aria-pressed', 'true');

      await user.click(chip);
      expect(chip).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByText('Quick Pasta')).toBeInTheDocument();
    });

    it('reports how much of the library is showing', async () => {
      const { user } = render();

      await filterBy(user, 'Difficulty', 'Hard');

      expect(screen.getByText(/showing 1 of 3 recipes/i)).toBeInTheDocument();
    });
  });

  describe('sorting', () => {
    it('sorts A to Z', async () => {
      const { user } = render();

      await user.click(screen.getByRole('button', { name: /^Filters/ }));
      await user.selectOptions(await screen.findByLabelText('Order'), 'name');

      expect(cardNames()).toEqual(['Morning Toast', 'Quick Pasta', 'Slow Stew']);
    });

    it('sorts quickest first', async () => {
      const { user } = render();

      await user.click(screen.getByRole('button', { name: /^Filters/ }));
      await user.selectOptions(await screen.findByLabelText('Order'), 'time');

      expect(cardNames()).toEqual(['Morning Toast', 'Quick Pasta', 'Slow Stew']);
    });

    it('sorts by most cooked', async () => {
      const { user } = renderWithProviders(
        <Library
          recipes={[
            makeRecipe({ id: 'a', name: 'Rarely', timesCooked: 1 }),
            makeRecipe({ id: 'b', name: 'Often', timesCooked: 12 }),
          ]}
        />
      );

      await user.click(screen.getByRole('button', { name: /^Filters/ }));
      await user.selectOptions(await screen.findByLabelText('Order'), 'timesCooked');

      expect(cardNames()).toEqual(['Often', 'Rarely']);
    });
  });

  describe('actions', () => {
    it('opens the add form from the header', async () => {
      const onAdd = jest.fn();
      const { user } = render({ onAdd });

      await user.click(screen.getAllByRole('button', { name: /add recipe/i })[0]);

      expect(onAdd).toHaveBeenCalled();
    });

    it('opens a recipe', async () => {
      const onView = jest.fn();
      const { user } = render({ onView });

      await user.click(screen.getByRole('button', { name: 'Slow Stew' }));

      expect(onView).toHaveBeenCalledWith(LIBRARY[1]);
    });

    it('opens the legacy sync dashboard when one is wired up', async () => {
      const onOpenSync = jest.fn();
      const { user } = render({ onOpenSync });

      await user.click(screen.getByRole('button', { name: /legacy sync/i }));

      expect(onOpenSync).toHaveBeenCalled();
    });

    it('hides the sync entry point when there is no handler for it', () => {
      render();

      expect(screen.queryByRole('button', { name: /legacy sync/i })).not.toBeInTheDocument();
    });
  });
});

describe('RecipeList shelves', () => {
  const shelved = [
    ...Array.from({ length: 9 }, (_, i) =>
      makeRecipe({ id: `b${i}`, name: `Betty ${i}`, sourceName: 'Betty Crocker website' })
    ),
    makeRecipe({ id: 'card', name: 'Grandma Fudge', sourceName: 'Handwritten index card' }),
    makeRecipe({ id: 'own', name: 'Our Chili', source: 'user-created' }),
  ];
  const show = (props = {}) =>
    renderWithProviders(<RecipeList recipes={shelved} onView={jest.fn()} {...props} />);

  it('opens on the books, with the handwritten cards in the tin', () => {
    show();
    expect(screen.getByRole('button', { name: /Betty Crocker/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Our own recipes/ })).toBeInTheDocument();
    expect(screen.getAllByText('Grandma Fudge').length).toBeGreaterThan(0);
    // The recipes themselves are inside the books.
    expect(screen.queryByText('Betty 3')).not.toBeInTheDocument();
  });

  it('hands over the book that was pulled out', async () => {
    const onOpenBook = jest.fn();
    const { user } = show({ onOpenBook });
    await user.click(screen.getByRole('button', { name: /Betty Crocker/ }));
    expect(onOpenBook.mock.calls[0][0]).toMatchObject({ id: 'betty-crocker', count: 9 });
    expect(onOpenBook.mock.calls[0][1]).toBeInstanceOf(HTMLElement);
  });

  it('finds a book by its title, along with recipes that match', async () => {
    const onOpenBook = jest.fn();
    const { user } = show({ onOpenBook });
    await user.type(screen.getByLabelText('Search recipes'), 'betty');
    expect(screen.getByText('Betty 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Betty Crocker/ }));
    expect(onOpenBook.mock.calls[0][0].id).toBe('betty-crocker');
  });

  it('narrows to one book from the filters', async () => {
    const { user } = show();
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    await user.selectOptions(await screen.findByLabelText('Book'), 'ours');
    expect(screen.getByText('Our Chili')).toBeInTheDocument();
    expect(screen.queryByText('Betty 3')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filters, 1 on' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByText('Our Chili')).not.toBeInTheDocument();
  });

  it('shows a long list a page at a time', async () => {
    const many = Array.from({ length: 70 }, (_, i) => makeRecipe({ id: `m${i}`, name: `R ${i}` }));
    const { user } = render({ recipes: many });
    expect(cardNames()).toHaveLength(60);
    await user.click(screen.getByRole('button', { name: 'Show more' }));
    expect(cardNames()).toHaveLength(70);
  });
});
