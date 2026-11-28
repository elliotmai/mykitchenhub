// src/components/MealPlan/BatchCookingTips.jsx
// Prep worth doing ahead of the day: thawing, marinating, one pot of rice for two meals — roadmap 7.3.

import React from 'react';
import { Layers } from 'lucide-react';

/**
 * BatchCookingTips
 *
 * @param {array} tips - { key, group, title, detail, entryDates, fromAi }
 */
const BatchCookingTips = ({ tips = [] }) => {
  if (tips.length === 0) return null;

  return (
    <section className="meal-tips" aria-labelledby="meal-tips-title">
      <h2 className="meal-tips__title" id="meal-tips-title">
        <Layers size={18} aria-hidden="true" />
        Prep ahead
      </h2>

      <ul className="meal-tips__list">
        {tips.map((tip, index) => (
          <li key={tip.key ?? tip.group ?? index} className="meal-tips__item">
            <div className="meal-tips__item-title">{tip.title}</div>
            <div className="meal-tips__detail">{tip.detail}</div>
            {tip.entryDates?.length > 0 && (
              <div className="meal-tips__days">{tip.entryDates.join(', ')}</div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

export default BatchCookingTips;
