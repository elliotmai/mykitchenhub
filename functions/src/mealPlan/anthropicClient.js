// functions/src/mealPlan/anthropicClient.js
// The Claude call behind "Find new recipes with AI".
//
// The key comes from ANTHROPIC_API_KEY (Netlify environment). It is never
// logged, and a missing key is not an error: the caller falls back to the
// library planner.
//
// This runs inside a Netlify *background* function
// (netlify/functions/generate-meal-plan-ai.mjs), which may run for 15
// minutes. The old version ran in the ordinary /api/generateMealPlan function,
// which Netlify cuts off after about 30 seconds — a week of meals from Claude
// takes longer than that, so every AI plan ended in a 504.

const Anthropic = require('@anthropic-ai/sdk');

const { PLAN_SCHEMA } = require('./planSchema');

const DEFAULT_MODEL = 'claude-opus-5-5';
const MAX_TOKENS = 32000;
const EFFORT = 'medium';
// Server-side fallback: a request Claude declines is re-run on a fallback
// model inside the same call rather than failing the plan.
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

// The background function has 15 minutes. Two attempts of six minutes each
// leave time to write the library plan if both fail.
const REQUEST_TIMEOUT_MS = 6 * 60 * 1000;
const MAX_RETRIES = 1;

const env = (key) => {
  const value = globalThis.Netlify?.env?.get?.(key) ?? process.env[key];
  return value === undefined || value === '' ? null : value;
};

/** The configured API key, or null when the feature should degrade. */
function resolveApiKey() {
  return env('ANTHROPIC_API_KEY');
}

/** The model to plan with; ANTHROPIC_MODEL overrides it without a code change. */
function resolveModel() {
  return env('ANTHROPIC_MODEL') || DEFAULT_MODEL;
}

/** An Anthropic client, or null when no credential is available. */
function createClient(apiKey = resolveApiKey()) {
  if (!apiKey) return null;
  const Ctor = Anthropic.Anthropic || Anthropic;
  return new Ctor({ apiKey, timeout: REQUEST_TIMEOUT_MS, maxRetries: MAX_RETRIES });
}

/** Concatenate the text blocks of a Messages API response. */
function textOf(response) {
  return (response?.content || [])
    .filter((block) => block?.type === 'text')
    .map((block) => block.text)
    .join('');
}

/**
 * Ask Claude for a week of meals.
 *
 * Streamed, because a week with full new recipes is a long answer and a
 * non-streaming request that long risks an HTTP timeout. Structured outputs
 * pin the response to PLAN_SCHEMA, so the caller parses validated JSON.
 *
 * @param {object} client - an Anthropic client (injected in tests)
 * @param {{system: string, user: string}} prompt
 * @param {{model?: string}} [options]
 * @returns {Promise<{ raw: string, model: string }>}
 */
async function requestPlan(client, prompt, { model = resolveModel() } = {}) {
  const stream = client.beta.messages.stream({
    model,
    max_tokens: MAX_TOKENS,
    betas: [FALLBACK_BETA],
    fallbacks: 'default',
    system: prompt.system,
    output_config: {
      effort: EFFORT,
      format: { type: 'json_schema', schema: PLAN_SCHEMA },
    },
    messages: [{ role: 'user', content: prompt.user }],
  });
  const response = await stream.finalMessage();

  // A refusal is a successful HTTP response with empty content — reading
  // content[0] without checking would look like a malformed plan.
  if (response?.stop_reason === 'refusal') {
    const error = new Error('The planner declined this request.');
    error.code = 'refusal';
    throw error;
  }

  // Hitting the output cap leaves the JSON cut off mid-object. It parses as
  // garbage rather than failing loudly, so name it here instead of letting a
  // half-week of meals through as if it were the whole plan.
  if (response?.stop_reason === 'max_tokens') {
    const error = new Error('The planner ran out of room before finishing the week.');
    error.code = 'truncated';
    throw error;
  }

  return { raw: textOf(response), model: response?.model || model };
}

module.exports = {
  createClient,
  resolveApiKey,
  resolveModel,
  requestPlan,
  textOf,
  MODEL: DEFAULT_MODEL,
  DEFAULT_MODEL,
  MAX_TOKENS,
  EFFORT,
  FALLBACK_BETA,
  REQUEST_TIMEOUT_MS,
  MAX_RETRIES,
};
