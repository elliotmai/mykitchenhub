/*
 * /api/generateMealPlanAI: "Plan my week" with "Find new recipes with AI".
 *
 * A Netlify background function: the caller gets an empty 202 straight away
 * and this keeps running for up to 15 minutes, which a Claude-written week
 * needs. The answer goes to users/<uid>/mealPlanJobs/<jobId>, a row only that
 * person can read, and the screen polls it (src/hooks/useMealPlan.js).
 *
 * Netlify retries a background function that throws, so this never throws:
 * every outcome, failure included, is written to the job row, and a job that
 * already finished is left alone.
 */
import planModule from '../../functions/src/mealPlan/generateMealPlan.js';
import { signedIn } from '../lib/kitchen.mjs';

const { generatePlanForUser } = planModule;

const JOB_ID = /^[A-Za-z0-9_-]{8,64}$/;

export default async (req) => {
  if (req.method !== 'POST') return;
  let who;
  try {
    who = await signedIn(req);
  } catch (err) {
    console.error('generateMealPlanAI: could not check the sign-in:', err.message);
    return;
  }
  if (!who?.db) return;

  const body = await req.json().catch(() => ({}));
  const data = body?.data ?? {};
  if (!JOB_ID.test(String(data.jobId ?? ''))) return;

  const job = who.db.collection('users').doc(who.uid).collection('mealPlanJobs').doc(data.jobId);
  const existing = await job.get().catch(() => null);
  if (existing?.exists && ['done', 'failed'].includes(existing.data()?.status)) return;

  const write = (fields) =>
    job
      .set({ ...fields, updatedAt: new Date().toISOString() }, { merge: true })
      .catch((err) => console.error('generateMealPlanAI: could not write the job:', err.message));

  await write({ status: 'running', weekStart: data.weekStart ?? null, startedAt: new Date().toISOString() });

  try {
    const result = await generatePlanForUser({
      uid: who.uid,
      db: who.db,
      weekStart: data.weekStart,
      days: data.days,
      choices: data.choices || {},
      useAI: true,
    });
    await write({ status: 'done', result });
  } catch (err) {
    console.error('generateMealPlanAI failed:', err?.message);
    await write({ status: 'failed', error: 'Could not plan the week. Try again.' });
  }
};

export const config = { path: '/api/generateMealPlanAI', background: true };
