import { firstUrl, handleShare, takeSharedImage, SHARE_CACHE } from '../shareTarget';

const fakeCaches = () => {
  const store = new Map();
  const cache = {
    put: async (k, v) => store.set(k, v),
    match: async (k) => store.get(k),
    delete: async (k) => store.delete(k),
  };
  return { open: async (name) => (name === SHARE_CACHE ? cache : null), store };
};

const post = (fields) => {
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => form.append(k, v));
  return { formData: async () => form };
};

describe('firstUrl', () => {
  it('finds the link in a share-sheet sentence', () => {
    expect(firstUrl('Check out this reel https://www.instagram.com/reel/abc/?igsh=1.')).toBe(
      'https://www.instagram.com/reel/abc/?igsh=1'
    );
  });
  it('returns an empty string when there is none', () => {
    expect(firstUrl('', null, 'a recipe')).toBe('');
  });
});

describe('handleShare', () => {
  it('sends shared words to the recipes page', async () => {
    const res = await handleShare(
      post({ text: 'Look https://www.facebook.com/reel/1', title: 'Reel' }),
      fakeCaches()
    );
    const url = new URL(res.headers.get('Location'), 'https://app.test');
    expect(url.pathname).toBe('/recipes');
    expect(url.searchParams.get('share-text')).toBe('Look https://www.facebook.com/reel/1');
    expect(url.searchParams.get('share-image')).toBeNull();
  });
});

describe('takeSharedImage', () => {
  it('returns nothing when there is no cache at all', async () => {
    expect(await takeSharedImage(undefined)).toBeNull();
  });
});
