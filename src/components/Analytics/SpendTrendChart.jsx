// src/components/Analytics/SpendTrendChart.jsx
// Groceries, month by month, as a column each. Only the newest month and the
// dearest one carry a number: one on every column stops being read.

import React from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import ChartFrame from './ChartFrame';
import {
  AXIS_TICK,
  CHART_AXIS,
  CHART_GRID,
  COLUMN_RADIUS,
  MAX_BAR_SIZE,
  SERIES,
  TEXT_SECONDARY,
  TOOLTIP_STYLE,
  formatCurrency,
  formatCurrencyShort,
} from './chartTheme';

/** Which months get a number on them: the last, and the one that cost most. */
export const labeledMonths = (months) => {
  if (months.length === 0) return [];
  const spends = months.map((month) => month.spend);
  return [...new Set([months.length - 1, spends.indexOf(Math.max(...spends))])];
};

export const MonthLabel = ({ x, y, width = 0, value, index, labeled = [] }) => {
  if (!labeled.includes(index) || !value) return null;
  return (
    <text
      x={x + width / 2}
      y={y - 8}
      textAnchor="middle"
      fill={TEXT_SECONDARY}
      fontSize={13}
      fontWeight={600}
    >
      {formatCurrencyShort(value)}
    </text>
  );
};

/**
 * SpendTrendChart
 *
 * @param {Array} months - rows from useShoppingAnalytics().monthlySpend
 */
const SpendTrendChart = ({ months = [] }) => {
  const latest = months[months.length - 1];

  return (
    <ChartFrame
      title="Groceries by month"
      subtitle={latest ? `${formatCurrency(latest.spend)} so far in ${latest.label}.` : ''}
      isEmpty={months.length === 0}
      emptyMessage="Write a price when you add food and your months appear here."
      tableColumns={['Month', 'Spent', 'Purchases']}
      tableRows={months.map((month) => [
        month.label,
        formatCurrency(month.spend),
        String(month.purchases),
      ])}
    >
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={months} margin={{ top: 28, right: 8, bottom: 4, left: 0 }}>
          <CartesianGrid vertical={false} stroke={CHART_GRID} strokeWidth={1} />
          <XAxis dataKey="label" tick={AXIS_TICK} stroke={CHART_AXIS} tickLine={false} />
          <YAxis
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            tickFormatter={formatCurrencyShort}
            width={52}
          />
          <Tooltip
            cursor={{ fill: CHART_GRID }}
            contentStyle={TOOLTIP_STYLE}
            formatter={(value) => [formatCurrency(value), 'Spent']}
          />
          <Bar
            dataKey="spend"
            fill={SERIES}
            maxBarSize={MAX_BAR_SIZE}
            radius={COLUMN_RADIUS}
            label={<MonthLabel labeled={labeledMonths(months)} />}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
};

export default SpendTrendChart;
