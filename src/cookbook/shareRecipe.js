// src/cookbook/shareRecipe.js
// Share a recipe as a PDF plus a link back to it in KitchenHub. The phone's own
// share sheet gets the PDF file and the link; where a browser can't share
// files, the PDF downloads and the link is copied instead.

import { ingredientRows } from './RecipePages';
import { instructionSteps, totalTime } from '../hooks/useRecipes';
import { stepText } from '../utils/amounts';
import { minutesLabel } from '../utils/minutes';

/** Where this recipe opens in KitchenHub (household members sign in first). */
export const recipeLink = (recipe, origin = window.location.origin) =>
  `${origin}/recipes?recipe=${encodeURIComponent(recipe.id)}`;

const FRACTIONS = {
  '⅓': '1/3',
  '⅔': '2/3',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
  '⅕': '1/5',
};

/** The built-in PDF fonts only cover Latin-1, so keep to what they can draw. */
const plain = (text) =>
  String(text ?? '')
    .replace(/[⅓⅔⅛⅜⅝⅞⅕]/g, (c) => FRACTIONS[c])
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[^\n\x20-\x7e\u00a0-\u00ff]/g, '')
    .trim();

export const fileNameFor = (recipe) =>
  `${
    plain(recipe.name)
      .replace(/[^\w]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'recipe'
  }.pdf`;

/** A one-page-or-more PDF of the recipe: title, facts, ingredients, steps, link. */
export const buildRecipePdf = async (recipe, link) => {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const margin = 54;
  const width = W - margin * 2;
  let y = margin;

  const room = (need) => {
    if (y + need > H - margin) {
      doc.addPage();
      y = margin;
    }
  };
  const write = (text, { size = 11, bold = false, color = 40, indent = 0, gap = 4 } = {}) => {
    doc
      .setFont('helvetica', bold ? 'bold' : 'normal')
      .setFontSize(size)
      .setTextColor(color);
    const lines = doc.splitTextToSize(plain(text), width - indent);
    const lead = size * 1.35;
    lines.forEach((line) => {
      room(lead);
      doc.text(line, margin + indent, y + size);
      y += lead;
    });
    y += gap;
  };

  write(recipe.name || 'Recipe', { size: 24, bold: true, color: 20, gap: 6 });

  const time = totalTime(recipe);
  const facts = [
    recipe.servingsText || (recipe.servings ? `Serves ${recipe.servings}` : ''),
    time ? `${minutesLabel(time)} total` : '',
    recipe.sourceName ? `From ${recipe.sourceName}` : '',
  ].filter(Boolean);
  if (facts.length) write(facts.join('   |   '), { size: 10, color: 110, gap: 10 });
  if (recipe.description) write(recipe.description, { size: 11, color: 70, gap: 10 });

  const rows = ingredientRows(recipe);
  if (rows.length) {
    write('Ingredients', { size: 14, bold: true, color: 20, gap: 4 });
    let group = null;
    rows.forEach((row) => {
      if (row.group && row.group !== group) write(row.group, { bold: true, gap: 2 });
      group = row.group;
      write(`-  ${[row.amount, row.name].filter(Boolean).join(' ')}`, { gap: 1, indent: 8 });
    });
    y += 10;
  }

  const steps = instructionSteps(recipe.instructions);
  if (steps.length) {
    write('Steps', { size: 14, bold: true, color: 20, gap: 4 });
    steps.forEach((step, i) => {
      write(`${i + 1}.  ${stepText(typeof step === 'string' ? step : step.text || '')}`, {
        gap: 6,
        indent: 8,
      });
    });
  }

  if (recipe.ourNotes) {
    y += 6;
    write('Our notes', { size: 14, bold: true, color: 20, gap: 4 });
    write(recipe.ourNotes, { gap: 6 });
  }

  room(40);
  y += 8;
  doc.setDrawColor(210).line(margin, y, W - margin, y);
  y += 6;
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(60, 100, 200);
  const label = 'Open this recipe in KitchenHub';
  doc.text(label, margin, y + 10);
  doc.link(margin, y, doc.getTextWidth(label), 14, { url: link });
  doc.setTextColor(120).text(link, margin, y + 24);

  return doc.output('blob');
};

/**
 * Share the recipe.
 * @returns {Promise<'shared'|'saved'|'cancelled'>} saved = downloaded + link copied
 */
export const shareRecipe = async (recipe) => {
  const link = recipeLink(recipe);
  const blob = await buildRecipePdf(recipe, link);
  const name = fileNameFor(recipe);
  const file = new File([blob], name, { type: 'application/pdf' });
  const data = { files: [file], title: recipe.name, text: `${recipe.name}\n${link}` };

  if (navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  try {
    await navigator.clipboard?.writeText(link);
  } catch {
    /* the PDF carries the link anyway */
  }
  return 'saved';
};
