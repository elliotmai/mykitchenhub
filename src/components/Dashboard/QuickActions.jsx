// src/components/Dashboard/QuickActions.jsx
// The four things someone standing in their kitchen actually wants to do next.

import React from 'react';
import { Card } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { Plus, Calendar, BookOpen, BarChart3 } from 'lucide-react';

// These navigate, so they are links wearing button styling rather than
// react-bootstrap Buttons — <Button as={Link}> stamps role="button" on the
// anchor, which announces "button" to a screen reader for something that
// actually moves you to another page.

/** Order matters: most-used first, because on a phone the last one is a scroll away. */
export const QUICK_ACTIONS = [
  { to: '/inventory', label: 'Add an item', icon: Plus, variant: 'outline-secondary' },
  {
    to: '/meal-plan',
    label: "Plan this week's meals",
    icon: Calendar,
    variant: 'outline-secondary',
  },
  { to: '/recipes', label: 'Find a recipe', icon: BookOpen, variant: 'outline-secondary' },
  {
    to: '/analytics',
    label: 'See shopping insights',
    icon: BarChart3,
    variant: 'outline-secondary',
  },
];

/** QuickActions — a stack of links, full width so they're thumb-sized on mobile. */
const QuickActions = () => (
  <Card className="quick-actions">
    <Card.Header className="bg-transparent">
      <h2 className="dashboard-section-title mb-0">Shortcuts</h2>
    </Card.Header>
    <Card.Body>
      <div className="quick-actions__grid">
        {QUICK_ACTIONS.map(({ to, label, icon: Icon, variant }) => (
          <Link key={to} to={to} className={`btn btn-${variant} quick-actions__link`}>
            <Icon size={18} aria-hidden="true" />
            {label}
          </Link>
        ))}
      </div>
    </Card.Body>
  </Card>
);

export default QuickActions;
