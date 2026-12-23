// src/cookbook/Cover.jsx
// The front of a cookbook: cloth, title, a photo from inside it, and whose it is.

import React from 'react';
import { CupSoda, Scissors, UtensilsCrossed, Wheat } from 'lucide-react';

import { CLIPPINGS, DRINKS } from './books';

const EMBLEMS = { 'bread-machine': Wheat, [DRINKS]: CupSoda, [CLIPPINGS]: Scissors };

const Cover = ({ book }) => {
  const Emblem = EMBLEMS[book.id] || UtensilsCrossed;
  return (
    <div className="cb-cover" style={{ backgroundColor: book.cover, color: book.ink }}>
      <p className="cb-cover__title">{book.title}</p>
      {book.photo ? (
        <div className="cb-cover__photo">
          <img src={book.photo} alt="" decoding="async" draggable="false" />
        </div>
      ) : (
        <div className="cb-cover__emblem">
          <Emblem size={150} strokeWidth={1} aria-hidden="true" />
        </div>
      )}
      <p className="cb-cover__by">{book.byline}</p>
    </div>
  );
};

export default Cover;
