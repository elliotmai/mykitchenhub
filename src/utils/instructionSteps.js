// src/utils/instructionSteps.js
// A recipe's steps as a list, whichever way they were saved. Pure, with no
// imports, so the server (the prep reminders, netlify/lib/prepReminders.mjs)
// can use the cooking timeline without pulling in the browser's hooks.

/** Instructions may be an array of steps or one blob of text; always list steps. */
export const instructionSteps = (instructions) => {
  if (Array.isArray(instructions)) return instructions.filter((s) => String(s).trim().length > 0);
  if (typeof instructions === 'string') {
    return instructions
      .split(/\r?\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
};

export default instructionSteps;
