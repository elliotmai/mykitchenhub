// src/cookbook/BookShelves.jsx
// The household's cookbooks, spine out. A shelf holds what fits across the
// screen and the rest go on the next one; past two shelves (three on a phone)
// a button shows them all, so the shelf never pushes the page down forever.

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'react-bootstrap';
import { ChevronDown, ChevronUp } from 'lucide-react';

import { fillShelves } from './books';

const WIDE = 860;

const Spine = ({ book, width, leaning, onOpen }) => (
  <button
    type="button"
    className={`cb-spine${book.folder ? ' cb-spine--folder' : ''}${leaning ? ' is-leaning' : ''}`}
    data-book={book.id}
    style={{
      width,
      height: `${book.height * 92}%`,
      backgroundColor: book.cover,
      color: book.ink,
    }}
    aria-label={`${book.title}, ${book.count} ${book.count === 1 ? 'recipe' : 'recipes'}`}
    onClick={(e) => onOpen(book, e.currentTarget)}
  >
    <b className={book.short.length > 16 ? 'is-long' : undefined}>{book.short}</b>
    <em>{book.count}</em>
  </button>
);

const BookShelves = ({ books, onOpen, showAll = false, onShowAll }) => {
  const ref = useRef(null);
  const [width, setWidth] = useState(() => window.innerWidth || 1024);

  useLayoutEffect(() => {
    const measure = () => setWidth(ref.current?.clientWidth || window.innerWidth || 1024);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const wide = width >= WIDE;
  const gap = wide ? 6 : 3;
  const room = wide ? Math.min(width - 48, 1240) : width - 26;
  const scale = wide ? 1.5 : Math.min(1.25, (width - 54) / 300);
  const shelves = useMemo(
    () => fillShelves(books, room, { scale, gap }),
    [books, room, scale, gap]
  );

  const most = wide ? 2 : 3;
  const folded = !showAll && shelves.length > most;
  const shown = folded ? shelves.slice(0, most) : shelves;
  const lastRow = shelves[shelves.length - 1] || [];
  const used = lastRow.reduce((sum, s) => sum + s.width + gap, 0);
  // The last book leans on its neighbor when there is room for it to.
  const canLean = !folded && lastRow.length > 2 && used + 34 < room;

  return (
    <section className="cb-wall" aria-label="Your cookbooks" ref={ref}>
      {shown.map((row, r) => (
        <div className="cb-shelf" key={row[0].book.id}>
          {row.map(({ book, width: w }, i) => (
            <Spine
              key={book.id}
              book={book}
              width={w}
              leaning={canLean && r === shown.length - 1 && i === row.length - 1}
              onOpen={onOpen}
            />
          ))}
        </div>
      ))}
      {shelves.length > most && (
        <div className="cb-wall__more">
          <Button variant="light" onClick={() => onShowAll?.(!showAll)}>
            {folded ? (
              <>
                <ChevronDown size={18} aria-hidden="true" /> See all {books.length} books
              </>
            ) : (
              <>
                <ChevronUp size={18} aria-hidden="true" /> Show fewer
              </>
            )}
          </Button>
        </div>
      )}
    </section>
  );
};

export default BookShelves;
