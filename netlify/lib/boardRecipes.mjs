/*
 * Recipes through the board API, for Hive's chatbot (the Hive Brain connector
 * in Fridge-Board, netlify/lib/actions/kitchen.mjs):
 *
 *   POST /api/board/recipe-page { url }
 *        → { recipe | null, title, caption, imageUrl, pageUrl }
 *        A page's schema.org recipe, or, for a reel or post with none, its
 *        caption so the caller can read the recipe out of it.
 *   POST /api/board/recipes { markdown, key?, imageUrl?, dryRun? }
 *        → { recipe, duplicateOf? } with dryRun; else { id, name, created }
 *        One recipe in RECIPE_FORMAT_PROMPT Markdown (src/utils/recipeImport.js),
 *        parsed and built exactly as the app's own paste import does.
 *        `key` makes it safe to send twice: the same key is the same recipe id,
 *        and a second save changes nothing.
 *
 * Who is calling is ../lib/kitchenAuth.mjs (a Hive pass or a Connected-apps
 * token); the recipe goes into that person's household library.
 */
import {
  buildRecipeImportDocument,
  parseRecipeMarkdown,
  recipeDraftProblem,
  recipeKey,
} from '../../src/utils/recipeImport.js';

export const MAX_MARKDOWN = 40_000;
const KEY = /^[A-Za-z0-9_-]{8,40}$/;

const fail = (status, error) => ({ status, body: { error } });

const httpUrl = (v) => {
  try {
    const u = new URL(String(v || ''));
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
};

/** The recipe document a Markdown recipe becomes, or { error }. */
export function recipeFromMarkdown(markdown, { imageUrl } = {}) {
  if (typeof markdown !== 'string' || !markdown.trim()) return { error: 'Send the recipe as markdown.' };
  if (markdown.length > MAX_MARKDOWN) return { error: 'That recipe is too long.' };
  const draft = parseRecipeMarkdown(markdown);
  const problem = recipeDraftProblem(draft);
  if (problem) return { error: problem };
  const doc = buildRecipeImportDocument(draft, draft.source ? 'web' : 'pasted');
  const image = httpUrl(imageUrl);
  if (image) {
    doc.imageUrl = image;
    if (doc.sourceUrl) doc.coverSource = { kind: 'web', pageUrl: doc.sourceUrl };
  }
  return { doc };
}

/**
 * Handle POST /recipes. `store` reads and writes the household's recipes:
 *   findByName(name) → { id, name } | null
 *   insert(id, data) → true when written, false when that id already exists
 */
export async function addRecipe({ body, uid, store, now = Date.now(), newId }) {
  const { doc, error } = recipeFromMarkdown(body?.markdown, { imageUrl: body?.imageUrl });
  if (error) return fail(400, error);
  if (body?.key !== undefined && !KEY.test(String(body.key))) return fail(400, 'key must be 8 to 40 letters, digits, _ or -.');
  const same = await store.findByName(doc.name);
  if (body?.dryRun === true) {
    return { status: 200, body: { recipe: doc, ...(same ? { duplicateOf: same } : {}) } };
  }
  const id = body?.key ? `hive_${body.key}` : newId();
  const created = await store.insert(id, { ...doc, createdAt: { $ts: now }, createdBy: uid });
  return { status: 200, body: { id, name: doc.name, created } };
}

/** The name match the library uses to spot a recipe it already has. */
export const sameRecipe = (a, b) => recipeKey(a) === recipeKey(b);
