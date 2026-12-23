// src/backend/askHive.js
// Ask KitchenHub lives in Hive (it holds the Claude key and the tools that
// act as you; netlify/functions/ask.mjs there). This sends it your words and
// photos and shows back the drafts; nothing is saved until you confirm one.

import { supabase, HIVE_ORIGIN } from './supabase';

const HIVE_DEV = 'https://dev--fridge-board-7u23.netlify.app';
const onBranchDeploy =
  typeof window !== 'undefined' && /^(dev|sandbox)--/.test(window.location.hostname);
const HIVE = onBranchDeploy ? HIVE_DEV : HIVE_ORIGIN;

async function call(path, { method = 'POST', body, stream, onStatus } = {}) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(`${HIVE}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${data.session?.access_token}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(stream ? { accept: 'application/x-ndjson' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (stream && res.ok && (res.headers.get('content-type') || '').includes('ndjson') && res.body) {
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let last = null;
    for (;;) {
      const { value, done } = await reader.read();
      buf += dec.decode(value || new Uint8Array(), { stream: !done });
      let i = buf.indexOf('\n');
      while (i >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line) {
          const msg = JSON.parse(line);
          if (msg.status) onStatus?.(msg.status);
          else last = msg;
        }
        i = buf.indexOf('\n');
      }
      if (done) break;
    }
    if (!last || last.error) throw new Error(last?.error || 'Hive couldn’t answer that.');
    return last;
  }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || 'Hive couldn’t answer that.');
  return out;
}

/** { messages: [{ role, content }], images: [{ media_type, data }] } → { reply, drafts: [{ id, summary }] } */
export const ask = ({ messages, images }, onStatus) =>
  call('/api/ask', { body: { app: 'kitchenhub', messages, images }, stream: true, onStatus });

/** Save a draft the person confirmed → { ok, text } */
export const confirmDraft = (draftId) => call('/api/ask/confirm', { body: { draft_id: draftId } });

export const askFacts = async () => (await call('/api/ask/facts', { method: 'GET' })).facts;
export const forgetFact = (id) => call('/api/ask/facts', { method: 'DELETE', body: { id } });
