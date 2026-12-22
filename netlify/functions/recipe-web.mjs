/*
 * Recipes from the web, fetched here rather than in the browser (CORS):
 *   POST /api/recipeFromUrl  { url }            → { recipe, imageUrl, pageUrl }
 *        The page's schema.org Recipe (JSON-LD); its image, else og:image.
 *   POST /api/recipeFromText { text, sourceUrl } → { recipe | null, warnings }
 *        A pasted caption, read by Claude.
 *   POST /api/recipeFromImage { image, mediaType } → { recipe | null, warnings }
 *        A screenshot of a reel or post, read by Claude. Not stored.
 *   POST /api/recipeFromAnything { text, images[], pdfs[], sourceUrl } → { recipe | null, warnings }
 *        The one Add button: typed text, photos and PDFs read together by Claude.
 *   POST /api/recipeCover    { recipeId, imageUrl, household }
 *        → { imageUrl }  The photo copied into Storage at
 *        kitchen/<household>/recipes/<recipeId>/cover.jpg.
 *   POST /api/coverIdeas     { q }              → { ideas: [...] }
 *        Freely licensed photos of a dish from Openverse, commercial-safe
 *        licenses only, for a recipe with no page to take one from.
 * All three need a signed-in cook (callable in ../lib/kitchen.mjs).
 */
import scraper from '../../functions/src/hellofresh/helloFreshScraper.js';
import { callable, env, service } from '../lib/kitchen.mjs';
import { publicFetch, PublicFetchError } from '../lib/publicFetch.mjs';
import {
  AiError,
  isLoginWall,
  recipeFromCaption,
  recipeFromParts,
  recipeFromScreenshot,
  socialOf,
} from '../lib/recipeAi.mjs';

const { extractJsonLd, findRecipeNode, parseJsonLdRecipe } = scraper;

const fail = (message, status = 'invalid-argument') =>
  Object.assign(new Error(message), { status });

const decode = (s) =>
  String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();

/** og:image / twitter:image, in either attribute order. */
export function metaImage(html) {
  for (const name of ['og:image:secure_url', 'og:image', 'twitter:image']) {
    const esc = name.replace(/[:]/g, '\\:');
    const a = html.match(
      new RegExp(`<meta[^>]+(?:property|name)=["']${esc}["'][^>]*content=["']([^"']+)["']`, 'i')
    );
    const b = html.match(
      new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${esc}["']`, 'i')
    );
    const hit = a?.[1] || b?.[1];
    if (hit) return decode(hit);
  }
  return null;
}

/** og:description / description: where a reel or a post keeps its caption. */
export function metaDescription(html) {
  for (const name of ['og:description', 'twitter:description', 'description']) {
    const esc = name.replace(/[:]/g, '\\:');
    const a = html.match(
      new RegExp(`<meta[^>]+(?:property|name)=["']${esc}["'][^>]*content=["']([^"']*)["']`, 'i')
    );
    const b = html.match(
      new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${esc}["']`, 'i')
    );
    const hit = a?.[1] || b?.[1];
    if (hit) return decode(hit).slice(0, 4000);
  }
  return '';
}

const titleOf = (html) => decode(html.match(/<title[^>]*>([^<]{1,200})<\/title>/i)?.[1] || '');

const absolute = (value, base) => {
  try {
    return value ? new URL(value, base).href : null;
  } catch {
    return null;
  }
};

export async function recipeFromUrl({ data }) {
  const social = socialOf(data.url);
  // Optional backup for Facebook: the cook's own signed-in session, kept as the
  // FACEBOOK_COOKIE secret on this site (never in the repo) and sent only to
  // facebook.com. Without it, Facebook shows its sign-in page.
  const cookie = social === 'facebook' ? env('FACEBOOK_COOKIE', '') : '';
  let page;
  try {
    page = await publicFetch(data.url, {
      accept: 'text/html,application/xhtml+xml',
      maxBytes: 4_000_000,
      cookie,
    });
  } catch (err) {
    // Instagram and Facebook turn visitors who aren't signed in away; say so
    // instead of calling it a broken page.
    if (social) {
      return {
        recipe: null,
        title: '',
        caption: '',
        imageUrl: null,
        pageUrl: data.url,
        social,
        blocked: true,
      };
    }
    throw fail(
      err instanceof PublicFetchError ? err.message : 'That page could not be loaded right now.',
      'failed-precondition'
    );
  }
  const html = page.body.toString('utf8');
  const node = findRecipeNode(extractJsonLd(html));
  const pageUrl = page.url.href;
  const image = absolute(
    (node && parseJsonLdRecipe(node, pageUrl).imageUrl) || metaImage(html),
    pageUrl
  );
  if (!node) {
    // No schema.org recipe (a reel, a TikTok, a post): its caption.
    const title = titleOf(html);
    const caption = metaDescription(html);
    const blocked = Boolean(social) && isLoginWall({ pageUrl, title, caption });
    const out = {
      recipe: null,
      title,
      caption: blocked ? '' : caption,
      imageUrl: blocked ? null : image,
      pageUrl,
      social,
      blocked,
    };
    // The app asks for the caption to be read right away (the connector reads it itself).
    if (data.readCaption && !blocked) {
      try {
        const read = await recipeFromCaption(caption, { sourceUrl: pageUrl });
        if (read.recipe)
          return { ...out, recipe: read.recipe, fromCaption: true, warnings: read.warnings };
      } catch (err) {
        if (!(err instanceof AiError)) throw err;
      }
    }
    return out;
  }
  const raw = parseJsonLdRecipe(node, pageUrl);
  return {
    recipe: {
      name: decode(raw.name),
      ingredients: raw.ingredients.map((i) => decode(i)).filter(Boolean),
      instructions: raw.instructions.map((s) => decode(s)).filter(Boolean),
      servings: raw.servings,
      prepTime: raw.prepTime,
      cookTime: raw.cookTime,
      tags: raw.tags
        .map((t) => decode(t))
        .filter(Boolean)
        .slice(0, 20),
      description: decode(typeof node.description === 'string' ? node.description : '').slice(
        0,
        600
      ),
    },
    imageUrl: image,
    pageUrl,
  };
}

const aiCall = (run) => async (ctx) => {
  try {
    return await run(ctx);
  } catch (err) {
    if (err instanceof AiError) throw fail(err.message, err.status);
    throw err;
  }
};

const recipeFromText = aiCall(({ data }) =>
  recipeFromCaption(data.text, {
    sourceUrl: typeof data.sourceUrl === 'string' ? data.sourceUrl : '',
  })
);
const recipeFromAnything = aiCall(({ data }) =>
  recipeFromParts({
    text: data.text,
    sourceUrl: typeof data.sourceUrl === 'string' ? data.sourceUrl : '',
    images: data.images,
    pdfs: data.pdfs,
  })
);
const recipeFromImage = aiCall(({ data }) => recipeFromScreenshot(data.image, data.mediaType));

const IMAGE_TYPES = /^image\/(jpeg|png|webp|gif|avif)\b/i;

async function recipeCover({ householdId, data }) {
  const recipeId = String(data.recipeId || '');
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(recipeId)) throw fail('Which recipe?');
  if (data.household && data.household !== householdId) {
    throw fail('Covers can only be copied into your own household.', 'permission-denied');
  }
  let image;
  try {
    image = await publicFetch(data.imageUrl, { accept: 'image/*', maxBytes: 8_000_000 });
  } catch (err) {
    throw fail(
      err instanceof PublicFetchError ? err.message : 'That photo could not be loaded.',
      'failed-precondition'
    );
  }
  const type = image.type.split(';')[0].trim().toLowerCase();
  if (!IMAGE_TYPES.test(type)) throw fail('That link is not a photo.', 'failed-precondition');
  const path = `${householdId}/recipes/${recipeId}/cover.jpg`;
  const storage = service().storage.from('kitchen');
  const { error } = await storage.upload(path, image.body, {
    contentType: type,
    upsert: true,
    cacheControl: '3600',
  });
  if (error) throw fail('The photo could not be saved.', 'internal');
  const { data: pub } = storage.getPublicUrl(path);
  return { imageUrl: `${pub.publicUrl}?v=${Date.now()}` };
}

/** Openverse licenses that allow any use, credited (cc0, pdm, by, by-sa). */
const SAFE = new Set(['cc0', 'pdm', 'by', 'by-sa']);

async function coverIdeas({ data }) {
  const q = String(data.q || '')
    .trim()
    .slice(0, 80);
  if (!q) return { ideas: [] };
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(`${q} food`)}&license=${[...SAFE].join(',')}&mature=false&page_size=12`;
  let res;
  try {
    res = await publicFetch(url, { accept: 'application/json', maxBytes: 1_000_000 });
  } catch {
    throw fail('Couldn’t look for photos right now.', 'failed-precondition');
  }
  let body;
  try {
    body = JSON.parse(res.body.toString('utf8'));
  } catch {
    return { ideas: [] };
  }
  const ideas = (body.results || [])
    .filter((r) => SAFE.has(String(r.license).toLowerCase()) && r.url)
    .slice(0, 3)
    .map((r) => ({
      url: r.url,
      thumbnail: r.thumbnail || r.url,
      title: String(r.title || '').slice(0, 120),
      creator: String(r.creator || '').slice(0, 80),
      license: String(r.license).toLowerCase(),
      licenseVersion: r.license_version || '',
      licenseUrl: r.license_url || '',
      pageUrl: r.foreign_landing_url || '',
    }));
  return { ideas };
}

const HANDLERS = {
  recipeFromUrl,
  recipeFromText,
  recipeFromImage,
  recipeFromAnything,
  recipeCover,
  coverIdeas,
};

export default async (req) => {
  const name = new URL(req.url).pathname.split('/').pop();
  return callable(HANDLERS[name] || recipeFromUrl)(req);
};

export const config = {
  path: [
    '/api/recipeFromUrl',
    '/api/recipeFromText',
    '/api/recipeFromImage',
    '/api/recipeFromAnything',
    '/api/recipeCover',
    '/api/coverIdeas',
  ],
};
