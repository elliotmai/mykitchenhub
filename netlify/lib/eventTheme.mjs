/*
 * A look for an event's printed cards, made by Claude: colors, a font and,
 * if asked, themed dish names ("Witch's Brew Punch") with a plain line under
 * each. Only the event name, the style the person typed and the card titles
 * go in; nothing else about the household does.
 */
import Anthropic from '@anthropic-ai/sdk';
import { env } from './kitchen.mjs';

const MODEL = () => env('ANTHROPIC_MODEL', 'claude-opus-5-5');
const apiKey = () => String(env('ANTHROPIC_API_KEY', '')).trim();

const FONTS = ['serif', 'sans', 'display', 'script', 'mono'];

const SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Two or three words naming the look.' },
    bg: { type: 'string', description: 'Card background, #rrggbb. Light enough to print.' },
    ink: { type: 'string', description: 'Text color, #rrggbb, readable on bg.' },
    accent: { type: 'string', description: 'Titles and borders, #rrggbb.' },
    font: { type: 'string', enum: FONTS },
    cards: {
      type: 'array',
      items: {
        type: 'object',
        properties: { title: { type: 'string' }, description: { type: 'string' } },
        required: ['title', 'description'],
        additionalProperties: false,
      },
    },
  },
  required: ['name', 'bg', 'ink', 'accent', 'font', 'cards'],
  additionalProperties: false,
};

const SYSTEM = [
  'You design printed tent place cards for a household event, for a home cook.',
  'Pick colors that print well: a light background, dark readable text, one strong accent. Never gold or brass.',
  'When renameDishes is true, give each card a short fun title that fits the theme, but keep the real dish recognizable, and write one plain line saying what it is.',
  'When renameDishes is false, return each title exactly as given and keep its description unchanged.',
  'Return exactly one card per input card, in the same order. Names of people are never changed. American spelling.',
].join(' ');

export class ThemeError extends Error {
  constructor(message, status = 'failed-precondition') {
    super(message);
    this.status = status;
  }
}

export async function themeForEvent({ eventName, style, renameDishes, cards }) {
  const key = apiKey();
  if (!key) throw new ThemeError('Themes are not switched on here yet.');
  const input = (Array.isArray(cards) ? cards : []).slice(0, 60).map((c) => ({
    title: String(c?.title ?? '').slice(0, 80),
    description: String(c?.description ?? '').slice(0, 200),
    isGuest: !!c?.isGuest,
  }));
  let message;
  try {
    message = await new Anthropic({ apiKey: key, timeout: 60_000, maxRetries: 1 }).messages.create({
      model: MODEL(),
      max_tokens: 6000,
      system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [
        {
          role: 'user',
          content: JSON.stringify({
            event: String(eventName ?? '').slice(0, 120),
            style: String(style ?? '').slice(0, 300),
            renameDishes: !!renameDishes,
            cards: input,
          }),
        },
      ],
    });
  } catch {
    throw new ThemeError('The theme maker did not answer. Try again in a moment.');
  }
  const text = (message?.content || []).find((b) => b?.type === 'text')?.text;
  let out;
  try {
    out = JSON.parse(text);
  } catch {
    throw new ThemeError('The theme maker returned something unreadable.');
  }
  // Guests keep their names whatever the model says.
  const outCards = (Array.isArray(out.cards) ? out.cards : []).slice(0, input.length);
  return {
    theme: { name: out.name, bg: out.bg, ink: out.ink, accent: out.accent, font: out.font },
    cards: input.map((c, i) =>
      c.isGuest || !renameDishes || !outCards[i]
        ? { title: c.title, description: c.description }
        : { title: outCards[i].title, description: outCards[i].description }
    ),
  };
}
