// src/services/recipeWeb.js
// The web side of adding a recipe, done by netlify/functions/recipe-web.mjs
// (the browser can't read other sites): a recipe from its page, its photo
// copied into the household's Storage, and freely licensed photo ideas for a
// recipe that has no page.

import { getFunctions, httpsCallable } from '../backend/functions';
import { myHousehold } from '../backend/supabase';
import { compressImage } from '../utils/imageCompression';

const call = (name) => httpsCallable(getFunctions(), name);

/**
 * { recipe | null, title, caption, imageUrl, pageUrl, social, blocked, fromCaption }
 * `blocked` is Instagram/Facebook turning the server away at their sign-in page.
 * A reel's caption is read into a recipe on the spot (`fromCaption`).
 */
export const recipeFromUrl = async (url) =>
  (await call('recipeFromUrl')({ url: String(url ?? '').trim(), readCaption: true })).data;

/** A pasted caption → { recipe | null, warnings } */
export const recipeFromText = async (text, sourceUrl = '') =>
  (await call('recipeFromText')({ text, sourceUrl })).data;

/** A screenshot (File or Blob) of a reel or post → { recipe | null, warnings }. Nothing is kept. */
export const recipeFromImage = async (original) => {
  const file = await compressImage(original);
  const image = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('That picture could not be read.'));
    reader.readAsDataURL(file);
  });
  return (await call('recipeFromImage')({ image, mediaType: file.type })).data;
};

const toDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('A file could not be read.'));
    reader.readAsDataURL(file);
  });

/**
 * Everything the one Add button takes, read together by Claude:
 * typed or pasted text, photos (File/Blob) and PDFs. → { recipe | null, warnings }
 */
export const recipeFromAnything = async ({ text = '', sourceUrl = '', images = [], pdfs = [] }) => {
  const shots = await Promise.all(
    images.map(async (original) => {
      const file = await compressImage(original);
      return { image: await toDataUrl(file), mediaType: file.type };
    })
  );
  const docs = await Promise.all(pdfs.map(toDataUrl));
  return (await call('recipeFromAnything')({ text, sourceUrl, images: shots, pdfs: docs })).data;
};

/** Copy a photo into Storage as the recipe's cover: { imageUrl }. */
export const copyCover = async (recipeId, imageUrl) =>
  (await call('recipeCover')({ recipeId, imageUrl, household: await myHousehold() })).data;

/** Up to three freely licensed photos of a dish. */
export const coverIdeas = async (q) => (await call('coverIdeas')({ q })).data?.ideas || [];

/** "Photo: Jane Doe, CC BY 2.0" */
export const ideaCredit = (idea) =>
  [
    idea.creator ? `Photo: ${idea.creator}` : 'Photo',
    idea.license === 'cc0'
      ? 'CC0'
      : idea.license === 'pdm'
        ? 'public domain'
        : `CC ${idea.license.toUpperCase()} ${idea.licenseVersion}`.trim(),
  ].join(', ');
