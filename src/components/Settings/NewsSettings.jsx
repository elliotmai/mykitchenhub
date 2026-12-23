// src/components/Settings/NewsSettings.jsx
// Settings, What's new: the same notes the popup shows once, kept to read again.

import React, { useState } from 'react';
import { Button } from 'react-bootstrap';

import { WHATS_NEW } from '../../config/whatsNew';

const PAGE = 8;

/** Older notes open with an emoji, which reads as a stray mark in a list. */
const plain = (item) => item.replace(/^[^\p{L}\p{N}“"]+/u, '');

/** "2026.12.22.3" was the 22nd of December. */
const dayOf = ({ version }) => {
  const [year, month, day] = String(version).split('.').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
};

const NewsSettings = () => {
  const [shown, setShown] = useState(PAGE);
  return (
    <div className="settings-news">
      {WHATS_NEW.slice(0, shown).map((entry, i, all) => (
        <section key={entry.version}>
          {(i === 0 || dayOf(all[i - 1]) !== dayOf(entry)) && <h3>{dayOf(entry)}</h3>}
          <ul>
            {entry.items.map((item) => (
              <li key={item}>{plain(item)}</li>
            ))}
          </ul>
        </section>
      ))}
      {shown < WHATS_NEW.length && (
        <Button variant="outline-secondary" onClick={() => setShown((n) => n + PAGE)}>
          Show older
        </Button>
      )}
    </div>
  );
};

export default NewsSettings;
