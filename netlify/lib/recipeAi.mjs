/*
 * Recipes out of a reel's caption, a pasted caption or a screenshot, read by
 * Claude. Nothing is downloaded or kept: the text or the picture goes in, a
 * recipe in the same shape recipeFromUrl returns comes out.
 *
 * The key is ANTHROPIC_API_KEY on this site. Without it these calls answer
 * "not configured" and the app falls back to pasting the recipe by hand.
 */
import Anthropic from '@anthropic-ai/sdk';
import { env } from './kitchen.mjs';

const MODEL = () => env('ANTHROPIC_MODEL', 'claude-opus-5-5');
const apiKey = () => String(env('ANTHROPIC_API_KEY', '')).trim();

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

const SOCIAL_HOSTS = [
  ['instagram', /(^|\.)instagram\.com$/i],
  ['facebook', /(^|\.)(facebook\.com|fb\.watch|fb\.com)$/i],
  ['tiktok', /(^|\.)tiktok\.com$/i],
];

/** 'instagram' | 'facebook' | 'tiktok' | null for a web address. */
export function socialOf(url) {
  try {
    const host = new URL(url).hostname;
    return SOCIAL_HOSTS.find(([, re]) => re.test(host))?.[0] ?? null;
  } catch {
    return null;
  }
}

/** True for the sign-in page a social site hands to a visitor who isn't signed in. */
export function isLoginWall({ pageUrl = '', title = '', caption = '' } = {}) {
  if (/\/(accounts\/login|login)(\/|\?|$)/i.test(pageUrl)) return true;
  const t = `${title} ${caption}`.toLowerCase();
  return (
    /log in or sign up|log into facebook|login • instagram|log in to instagram/.test(t.trim()) ||
    /see posts, photos and more on facebook|create an account or log in to instagram/.test(t)
  );
}

const RECIPE_SCHEMA = {
  type: 'object',
  properties: {
    found: {
      type: 'boolean',
      description: 'False when there is no recipe in what you were given.',
    },
    name: { type: 'string' },
    description: { type: 'string', description: 'One short sentence. Empty if none.' },
    servings: { type: 'integer', description: '0 when not stated.' },
    prepTime: { type: 'integer', description: 'Minutes, 0 when not stated.' },
    cookTime: { type: 'integer', description: 'Minutes, 0 when not stated.' },
    tags: { type: 'array', items: { type: 'string' }, description: 'Short lowercase labels.' },
    ingredients: {
      type: 'array',
      items: { type: 'string' },
      description: 'One per entry, amount first: "2 cups flour".',
    },
    instructions: {
      type: 'array',
      items: { type: 'string' },
      description: 'One step per entry, in order.',
    },
    warnings: {
      type: 'array',
      items: { type: 'string' },
      description: 'Anything you guessed or could not read.',
    },
  },
  required: [
    'found',
    'name',
    'description',
    'servings',
    'prepTime',
    'cookTime',
    'tags',
    'ingredients',
    'instructions',
    'warnings',
  ],
  additionalProperties: false,
};

const SYSTEM = [
  'You turn what a cook found on social media (a reel or post caption, or a screenshot of one) into a recipe for their recipe app.',
  'Use only what is there. Never invent an ingredient, amount or step; if an amount is not given, write the ingredient without one.',
  'If there is no recipe (just a joke, a promo, a list of hashtags), set found to false and leave the rest empty.',
  'Write every instruction so it names each ingredient that step uses, and how much when it uses only part of it (for example "stir in 2 cups of the cheddar"), so the app can show them beside the step.',
  'Drop hashtags, @mentions, "follow for more" and link-in-bio lines. Use American spelling and units as written.',
].join(' ');

export class AiError extends Error {
  constructor(message, status = 'failed-precondition') {
    super(message);
    this.status = status;
  }
}

function client() {
  const key = apiKey();
  if (!key)
    throw new AiError(
      'Reading captions and screenshots is not switched on here yet.',
      'failed-precondition'
    );
  return new Anthropic({ apiKey: key, timeout: 60_000, maxRetries: 1 });
}

async function ask(content) {
  let message;
  try {
    message = await client().messages.create({
      model: MODEL(),
      max_tokens: 8000,
      system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: RECIPE_SCHEMA } },
      messages: [{ role: 'user', content }],
    });
  } catch (err) {
    if (err instanceof AiError) throw err;
    throw new AiError(
      'The recipe reader did not answer. Try again in a moment.',
      'failed-precondition'
    );
  }
  const text = (message?.content || []).find((b) => b?.type === 'text')?.text;
  if (!text) throw new AiError('The recipe reader returned nothing.', 'failed-precondition');
  let out;
  try {
    out = JSON.parse(text);
  } catch {
    throw new AiError('The recipe reader returned something unreadable.', 'failed-precondition');
  }
  return shape(out);
}

const strings = (list, max) =>
  (Array.isArray(list) ? list : [])
    .map((s) => String(s ?? '').trim())
    .filter(Boolean)
    .slice(0, max);

/** Model output → the recipe shape recipeFromUrl returns, or null when there is no recipe. */
export function shape(out) {
  const ingredients = strings(out?.ingredients, 80);
  const instructions = strings(out?.instructions, 60);
  const name = String(out?.name ?? '')
    .trim()
    .slice(0, 120);
  if (!out?.found || !name || !ingredients.length || !instructions.length) {
    return { recipe: null, warnings: strings(out?.warnings, 5) };
  }
  const n = (v) => (Number.isFinite(v) && v > 0 ? Math.round(v) : null);
  return {
    recipe: {
      name,
      description: String(out.description ?? '')
        .trim()
        .slice(0, 600),
      servings: n(out.servings),
      prepTime: n(out.prepTime),
      cookTime: n(out.cookTime),
      tags: strings(out.tags, 12).map((t) => t.toLowerCase()),
      ingredients,
      instructions,
    },
    warnings: strings(out.warnings, 5),
  };
}

/** A caption (or any pasted text) → { recipe | null, warnings }. */
export async function recipeFromCaption(text, { sourceUrl = '' } = {}) {
  const body = String(text ?? '')
    .trim()
    .slice(0, 12_000);
  if (body.length < 40) return { recipe: null, warnings: [] };
  return ask([
    { type: 'text', text: `${sourceUrl ? `Posted at ${sourceUrl}\n\n` : ''}Caption:\n${body}` },
  ]);
}

/** A screenshot or photo → { recipe | null, warnings }. `image` is base64 or a data: URL. */
export async function recipeFromScreenshot(image, declaredType) {
  const raw = String(image ?? '').trim();
  const m = raw.match(/^data:([a-z]+\/[a-z0-9.+-]+);base64,(.*)$/is);
  const data = m ? m[2] : raw;
  const mediaType = String(m?.[1] ?? declaredType ?? 'image/jpeg').toLowerCase();
  if (!data || !/^[A-Za-z0-9+/]+=*$/.test(data))
    throw new AiError(
      'That picture could not be read. Try another screenshot.',
      'invalid-argument'
    );
  if (!IMAGE_TYPES.includes(mediaType))
    throw new AiError('Use a JPEG, PNG, WebP or GIF picture.', 'invalid-argument');
  if (Math.floor((data.replace(/=+$/, '').length * 3) / 4) > MAX_IMAGE_BYTES) {
    throw new AiError('That picture is too large. Try a smaller screenshot.', 'invalid-argument');
  }
  return ask([
    { type: 'image', source: { type: 'base64', media_type: mediaType, data } },
    {
      type: 'text',
      text: 'Read the recipe in this screenshot (caption, on-screen text or a recipe card).',
    },
  ]);
}

const MAX_PARTS = 6;
const MAX_PDF_BYTES = 12 * 1024 * 1024;
const b64Bytes = (data) => Math.floor((data.replace(/=+$/, '').length * 3) / 4);
const stripData = (value) => {
  const m = String(value ?? '')
    .trim()
    .match(/^data:([a-z]+\/[a-z0-9.+-]+);base64,(.*)$/is);
  return m
    ? { type: m[1].toLowerCase(), data: m[2] }
    : { type: '', data: String(value ?? '').trim() };
};

/**
 * Anything the cook gave the one Add button, in one read: typed or pasted
 * text, photos, and PDFs, together. Returns { recipe | null, warnings }.
 * `images` and `pdfs` are base64 or data: URLs.
 */
export async function recipeFromParts({ text = '', sourceUrl = '', images = [], pdfs = [] } = {}) {
  const body = String(text ?? '')
    .trim()
    .slice(0, 20_000);
  const content = [];
  for (const item of (Array.isArray(images) ? images : []).slice(0, MAX_PARTS)) {
    const { type, data } = stripData(item?.image ?? item);
    const mediaType = (type || String(item?.mediaType ?? 'image/jpeg')).toLowerCase();
    if (!data || !/^[A-Za-z0-9+/]+=*$/.test(data))
      throw new AiError('A picture could not be read. Try another one.', 'invalid-argument');
    if (!IMAGE_TYPES.includes(mediaType))
      throw new AiError('Use JPEG, PNG, WebP or GIF pictures.', 'invalid-argument');
    if (b64Bytes(data) > MAX_IMAGE_BYTES)
      throw new AiError('A picture is too large. Try a smaller one.', 'invalid-argument');
    content.push({ type: 'image', source: { type: 'base64', media_type: mediaType, data } });
  }
  for (const item of (Array.isArray(pdfs) ? pdfs : []).slice(0, 2)) {
    const { data } = stripData(item?.pdf ?? item);
    if (!data || !/^[A-Za-z0-9+/]+=*$/.test(data))
      throw new AiError('A PDF could not be read.', 'invalid-argument');
    if (b64Bytes(data) > MAX_PDF_BYTES)
      throw new AiError('A PDF is too large. Try fewer pages.', 'invalid-argument');
    content.push({
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data },
    });
  }
  if (!content.length && body.length < 15) return { recipe: null, warnings: [] };
  content.push({
    type: 'text',
    text: `${sourceUrl ? `Found at ${sourceUrl}\n\n` : ''}${
      body ? `Text from the cook:\n${body}` : 'Read the recipe in what is attached.'
    }\n\nIf this is a description or idea rather than a full recipe (for example "my grandma's chili"), write a sensible recipe for it and say in warnings that you filled it in.`,
  });
  return ask(content);
}
