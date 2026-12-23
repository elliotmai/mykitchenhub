// src/components/MealPlan/board/boardLayout.js
// Where everything sits on the week board, in CSS pixels: seven day columns,
// a row for each sitting, and the trails leftovers follow between plates.
// Pure arithmetic, so the drawing and dragging in WeekBoard.jsx stay simple.

/** The sittings with a row of their own. Snacks are listed under the board. */
export const BOARD_ROWS = ['breakfast', 'lunch', 'dinner'];

/** Below this width the board uses its phone layout. */
export const PHONE_BOARD = 760;

/** Plate sizes, row heights and the lane leftovers travel in, for a width. */
export const layoutBoard = (width) => {
  const W = Math.max(280, width || 0);
  const phone = W < PHONE_BOARD;
  if (phone) {
    const col = (W - 32) / 7;
    const r = { breakfast: col * 0.33, lunch: col * 0.37, dinner: col * 0.465 };
    // Wide phones and small tablets have bigger plates, so the rows move apart.
    const breakfast = Math.max(88, 70 + r.breakfast);
    const lunch = Math.max(134, breakfast + r.breakfast + r.lunch + 8);
    const lane = lunch + r.lunch + 11;
    const dinner = lunch + r.lunch + 34 + r.dinner;
    return {
      W,
      phone,
      gutter: 26,
      col,
      r,
      y: { breakfast, lunch, dinner },
      H: Math.round(dinner + r.dinner + 18),
      lane,
      laneStep: 9,
      portionWidth: 2.2,
    };
  }
  const col = (W - 128) / 7;
  const d = Math.min(60, col * 0.42);
  const r = { breakfast: d * 0.48, lunch: d * 0.62, dinner: d };
  const breakfast = 78 + r.breakfast;
  const lunch = breakfast + r.breakfast + 12 + r.lunch;
  const under = lunch + r.lunch;
  const dinner = under + 46 + d;
  return {
    W,
    phone,
    gutter: 104,
    col,
    r,
    y: { breakfast, lunch, dinner },
    H: Math.round(dinner + d + 54),
    lane: under + 15,
    laneStep: 16,
    portionWidth: 4.5,
  };
};

export const columnX = (layout, dayIndex) => layout.gutter + (dayIndex + 0.5) * layout.col;

/**
 * Where a plate goes when several meals share a sitting: the first in the
 * middle, the rest as side plates around it.
 */
export const platePlace = (layout, dayIndex, row, nth = 0, count = 1) => {
  const x = columnX(layout, dayIndex);
  const y = layout.y[row];
  const R = layout.r[row];
  if (count < 2) return { x, y, r: R };
  if (nth === 0) return { x: x - R * 0.2, y: y - R * 0.06, r: R * 0.92 };
  const side = [
    [0.66, 0.5, 0.52],
    [0.7, -0.52, 0.46],
    [-0.72, 0.62, 0.42],
  ][Math.min(nth - 1, 2)];
  return { x: x + R * side[0], y: y + R * side[1], r: Math.max(12, R * side[2]) };
};

/** The day column and sitting nearest a point: where a dragged plate lands. */
export const nearestSlot = (layout, x, y) => ({
  day: Math.max(0, Math.min(6, Math.floor((x - layout.gutter) / layout.col))),
  row: BOARD_ROWS.reduce((best, row) =>
    Math.abs(layout.y[row] - y) < Math.abs(layout.y[best] - y) ? row : best
  ),
});

/**
 * The trail from the plate that was cooked to the plate that eats it: up out
 * of one, along a lane, down into the other, with round corners.
 *
 * @param {{x,y,r}} from
 * @param {{x,y,r}} to
 * @param {number}  side  - 0..1, which part of the plate it leaves from
 * @param {number}  nth   - trails take turns between two lanes
 * @returns {{ pts: number[][], at: number[], length: number }}
 */
export const trailPath = (layout, from, to, side = 0.5, nth = 0) => {
  const x1 = from.x + from.r * (0.3 + side * 0.3);
  const x2 = to.x;
  const y1 = from.y - from.r * 0.7;
  const y2 = to.y + to.r * 0.6;
  const lane = Math.min(layout.lane + (nth % 2) * layout.laneStep, from.y - 4);
  const dir = x2 >= x1 ? 1 : -1;
  const q = Math.max(
    1,
    Math.min(
      layout.phone ? 9 : 20,
      Math.abs(x2 - x1) / 2,
      Math.abs(y1 - lane),
      Math.abs(lane - y2) + 2
    )
  );
  const pts = [[x1, y1]];
  const curve = (a, b, c) => {
    for (let i = 1; i <= 10; i += 1) {
      const t = i / 10;
      const u = 1 - t;
      pts.push([
        u * u * a[0] + 2 * u * t * b[0] + t * t * c[0],
        u * u * a[1] + 2 * u * t * b[1] + t * t * c[1],
      ]);
    }
  };
  const down = y2 >= lane ? 1 : -1;
  pts.push([x1, lane + q]);
  curve([x1, lane + q], [x1, lane], [x1 + q * dir, lane]);
  pts.push([x2 - q * dir, lane]);
  curve([x2 - q * dir, lane], [x2, lane], [x2, lane + q * down]);
  pts.push([x2, y2]);
  const at = [0];
  for (let i = 1; i < pts.length; i += 1) {
    at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return { pts, at, length: at[at.length - 1] };
};

/** The point `s` pixels along a trail. */
export const pointAlong = (path, s) => {
  let i = 1;
  while (i < path.at.length - 1 && path.at[i] < s) i += 1;
  const a = path.pts[i - 1];
  const b = path.pts[i];
  const t = Math.max(0, Math.min(1, (s - path.at[i - 1]) / (path.at[i] - path.at[i - 1] || 1)));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
};
