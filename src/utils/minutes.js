// src/utils/minutes.js

/** "35 min", "1 hr 10 min", or null. */
export const minutesLabel = (minutes) => {
  const total = Math.round(Number(minutes) || 0);
  if (total <= 0) return null;
  if (total < 60) return `${total} min`;
  const m = total % 60;
  return `${Math.floor(total / 60)} hr${m ? ` ${m} min` : ''}`;
};

export default minutesLabel;
