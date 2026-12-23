// src/components/Ask/AskKitchen.jsx
// The "Ask" button and panel: questions about the kitchen, and drafts for
// changes (plan a dinner, a receipt photo into the pantry, a recipe link).

import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { AskPanel } from './AskPanel';
import { ask, askFacts, confirmDraft, forgetFact } from '../../backend/askHive';
import './AskPanel.css';

const EXAMPLES = [
  'What can I make with what is expiring?',
  'Plan Thursday dinner',
  'We are out of eggs',
];

const AskKitchen = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="ask-fab" onClick={() => setOpen(true)}>
        <Sparkles size={20} aria-hidden="true" />
        Ask
      </button>
      {open && (
        <AskPanel
          app="kitchenhub"
          title="Ask KitchenHub"
          examples={EXAMPLES}
          ask={ask}
          confirm={confirmDraft}
          facts={askFacts}
          forget={forgetFact}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};

export default AskKitchen;
