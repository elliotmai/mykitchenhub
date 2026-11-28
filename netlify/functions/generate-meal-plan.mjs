/*
 * /api/generateMealPlan: a week of dinners picked from the household's own
 * recipes and kitchen (functions/src/mealPlan). No AI here: that runs in the
 * background function next door (generate-meal-plan-ai.mjs), because a Claude
 * call takes longer than an ordinary function is allowed to run.
 */
import planModule from '../../functions/src/mealPlan/generateMealPlan.js';
import { callable } from '../lib/kitchen.mjs';

const { generatePlanForUser } = planModule;

export default callable(async ({ uid, db, data }) => {
  try {
    return await generatePlanForUser({
      uid,
      db,
      weekStart: data.weekStart,
      days: data.days,
      choices: data.choices || {},
      useAI: false,
    });
  } catch (err) {
    console.error('generateMealPlan failed:', err?.message);
    throw Object.assign(new Error('Could not generate a meal plan.'), { status: 'internal' });
  }
});

export const config = { path: '/api/generateMealPlan' };
