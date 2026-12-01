// src/components/Common/CoverPlaceholder.jsx
// What a recipe or dish shows when it has no photo.
//
// It used to be a grey box with a faint book icon, which across a library of
// mostly photo-less recipes made the grid a wall of identical grey. This sets
// the name's first letter large on one of four kitchen tints, picked from the
// name so a recipe keeps its colour, and the grid gets rhythm back without
// pretending to be a photo.

import React from 'react';
import './CoverPlaceholder.css';

const TINTS = ['sage', 'saffron', 'tomato', 'sky'];

/** The same name always lands on the same tint. */
export const tintFor = (name = '') => {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
};

/** First letter or digit of the name, uppercased; "?" for an empty name. */
export const initialFor = (name = '') => {
  const m = String(name).match(/[\p{L}\p{N}]/u);
  return m ? m[0].toUpperCase() : '?';
};

const CoverPlaceholder = ({ name = '', height = 140, radius = 0, className = '' }) => (
  <div
    aria-hidden="true"
    className={`cover-placeholder cover-placeholder--${tintFor(name)} ${className}`.trim()}
    style={{ height, borderRadius: radius }}
  >
    <span className="cover-placeholder__letter">{initialFor(name)}</span>
  </div>
);

export default CoverPlaceholder;
