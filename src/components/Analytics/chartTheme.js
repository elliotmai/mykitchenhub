// src/components/Analytics/chartTheme.js
// The chart half of the design system.
//
// Every chart on the Spending page draws one series, so they all wear one
// green and there is no color to decode. It is a step of the app's own green,
// checked against the page (#f7f9f4) for lightness, chroma and 3:1 contrast.

/** The one mark color. */
export const SERIES = '#2e7d53';

/** Chart chrome, mirroring the design-system tokens by value. */
export const CHART_SURFACE = '#ffffff'; // --mkh-bg-card
export const CHART_GRID = '#dfe7da';
export const CHART_AXIS = '#c9d5c6'; // --mkh-border
export const TEXT_MUTED = '#5b6b60'; // --mkh-text-muted
export const TEXT_SECONDARY = '#33443a'; // --mkh-text-secondary
export const TEXT_PRIMARY = '#1b241e'; // --mkh-text-primary

/** Bars are capped rather than filling their band, so the gap does the separating. */
export const MAX_BAR_SIZE = 24;

/** 4px rounded data-end, square at the baseline — horizontal bars grow right. */
export const BAR_RADIUS = [0, 4, 4, 0];

/** The same bar standing up. */
export const COLUMN_RADIUS = [4, 4, 0, 0];

/** Shared axis tick styling: text tokens, never the series color. */
export const AXIS_TICK = { fill: TEXT_MUTED, fontSize: 12 };

/** Tooltip chrome, matching the app's card surface. */
export const TOOLTIP_STYLE = {
  backgroundColor: CHART_SURFACE,
  border: `1px solid ${CHART_AXIS}`,
  borderRadius: 8,
  boxShadow: '0 4px 6px rgba(20, 50, 36, 0.12)',
  color: TEXT_PRIMARY,
  fontSize: 13,
};

/** `12.99` → `$12.99`; null → "no price" rather than `$NaN`. */
export const formatCurrency = (value) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'No price';
  return `$${value.toFixed(2)}`;
};

/** Axis-friendly money: `$0`, `$48`, `$1.2k`. */
export const formatCurrencyShort = (value) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '';
  if (Math.abs(value) >= 1000) return `$${(value / 1000).toFixed(1)}k`;
  return `$${Math.round(value)}`;
};

/** `1` → `1 time`, `4` → `4 times`. */
export const formatPurchases = (count) => `${count} ${count === 1 ? 'time' : 'times'}`;
