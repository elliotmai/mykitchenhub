import React from 'react';
import { render } from '@testing-library/react';

import CoverPlaceholder, { initialFor, tintFor } from '../CoverPlaceholder';

describe('CoverPlaceholder', () => {
  it('uses the first letter or digit of the name', () => {
    expect(initialFor('  sourdough')).toBe('S');
    expect(initialFor('"7-layer dip"')).toBe('7');
    expect(initialFor('')).toBe('?');
  });

  it('gives the same name the same tint every time', () => {
    expect(tintFor('Chili')).toBe(tintFor('Chili'));
    expect(['sage', 'saffron', 'tomato', 'sky']).toContain(tintFor('Chili'));
  });

  it('is hidden from screen readers, since the name is right under it', () => {
    const { container } = render(<CoverPlaceholder name="Chili" />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.firstChild).toHaveTextContent('C');
  });
});
