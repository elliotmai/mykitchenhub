// The card is how a user sees "is this food still good?", so the tests are
// written around that question rather than around markup details.

import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import ItemCard from '../ItemCard';
import { makeItem, makeLocation, daysFromNow } from '../../../test-utils/factories';

describe('ItemCard content', () => {
  it('shows the item name, quantity and unit', () => {
    render(<ItemCard item={makeItem({ name: 'Whole Milk', quantity: 2, unit: 'gal' })} />);

    expect(screen.getByText('Whole Milk')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('gal')).toBeInTheDocument();
  });

  it('prefers the location label and icon over the raw location type', () => {
    render(
      <ItemCard
        item={makeItem({ locationType: 'fridge' })}
        location={makeLocation({ label: 'Garage Fridge', icon: '🚗' })}
      />
    );

    expect(screen.getByText('Garage Fridge')).toBeInTheDocument();
    expect(screen.getByText('🚗')).toBeInTheDocument();
  });

  it('falls back to the location type when no location document is supplied', () => {
    render(<ItemCard item={makeItem({ locationType: 'freezer' })} />);
    expect(screen.getByText('freezer')).toBeInTheDocument();
  });

  it('shows notes when present and omits the row when not', () => {
    const { rerender } = render(<ItemCard item={makeItem({ notes: 'opened Tuesday' })} />);
    expect(screen.getByText('opened Tuesday')).toBeInTheDocument();

    rerender(<ItemCard item={makeItem({ notes: '' })} />);
    expect(screen.queryByText('opened Tuesday')).not.toBeInTheDocument();
  });

  it('renders without a unit', () => {
    render(<ItemCard item={makeItem({ name: 'Eggs', quantity: 12, unit: '' })} />);
    expect(screen.getByText('12')).toBeInTheDocument();
  });
});

describe('ItemCard expiration colour-coding', () => {
  it.each([
    ['Expired', -1],
    ['Use today', 1],
    ['Soon', 4],
    ['Fresh', 60],
  ])('badges an item as %s when it expires in %i days', (label, days) => {
    render(<ItemCard item={makeItem({ expiresAt: daysFromNow(days) })} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('describes the remaining time in words', () => {
    render(<ItemCard item={makeItem({ expiresAt: daysFromNow(1) })} />);
    expect(screen.getByText('Expires tomorrow')).toBeInTheDocument();
  });

  it('marks expiring items with a status class the stylesheet can target', () => {
    const { container } = render(<ItemCard item={makeItem({ expiresAt: daysFromNow(-2) })} />);
    expect(container.querySelector('.expiration-critical')).toBeInTheDocument();
  });

  it.each([
    ['an expired', -1, /check it before you cook/i],
    ['a critical', 1, /freeze/i],
  ])('tells the cook what to do about %s item', (_label, days, advice) => {
    render(<ItemCard item={makeItem({ expiresAt: daysFromNow(days) })} />);

    const warning = screen.getByTestId('expiration-warning');
    expect(warning).toBeInTheDocument();
    expect(warning).toHaveTextContent(advice);
  });

  it.each([
    ['soon', 4],
    ['fresh', 60],
  ])('stays quiet about a %s item, so the warnings mean something', (_label, days) => {
    render(<ItemCard item={makeItem({ expiresAt: daysFromNow(days) })} />);
    expect(screen.queryByTestId('expiration-warning')).not.toBeInTheDocument();
  });

  it('treats an item with no expiry as fresh instead of erroring', () => {
    render(<ItemCard item={makeItem({ expiresAt: null })} />);
    expect(screen.getByText('Fresh')).toBeInTheDocument();
    expect(screen.getByText('No expiry')).toBeInTheDocument();
  });
});

describe('ItemCard actions', () => {
  it('passes the whole item to onEdit', async () => {
    const onEdit = jest.fn();
    const item = makeItem({ name: 'Milk' });
    render(<ItemCard item={item} onEdit={onEdit} />);

    await userEvent.click(screen.getByRole('button', { name: /edit/i }));

    expect(onEdit).toHaveBeenCalledWith(item);
  });

  it('passes the whole item to onDelete', async () => {
    const onDelete = jest.fn();
    const item = makeItem({ name: 'Milk' });
    const { container } = render(<ItemCard item={item} onDelete={onDelete} />);

    const buttons = container.querySelectorAll('button');
    await userEvent.click(buttons[buttons.length - 1]);

    expect(onDelete).toHaveBeenCalledWith(item);
  });

  it('does not crash when no handlers are wired up', async () => {
    render(<ItemCard item={makeItem()} />);
    await userEvent.click(screen.getByRole('button', { name: /edit/i }));
    expect(screen.getByRole('button', { name: /edit/i })).toBeInTheDocument();
  });
});

describe('ItemCard staples', () => {
  it('says "Always have" instead of an expiry, and what else it counts as', () => {
    render(
      <ItemCard
        item={makeItem({
          name: 'Chicken bouillon',
          alwaysHave: true,
          expiresAt: null,
          alsoCovers: ['chicken broth', 'chicken stock'],
        })}
      />
    );

    expect(screen.getByText('Always have')).toBeInTheDocument();
    expect(screen.getByText('Also counts as chicken broth, chicken stock')).toBeInTheDocument();
    expect(screen.queryByText('No expiry')).not.toBeInTheDocument();
  });
});

describe('ItemCard eggs from the farm', () => {
  it('says the eggs come from the farm and how many came in today', () => {
    const today = new Date();
    const day = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, '0'),
      String(today.getDate()).padStart(2, '0'),
    ].join('-');
    render(
      <ItemCard
        item={makeItem({
          name: 'Eggs',
          farm: {
            source: 'galaxyfarm',
            name: 'Galaxy Farm',
            entries: { 'l:a': { v: 1, n: 6, d: day } },
          },
        })}
      />
    );
    expect(screen.getByTestId('farm-source')).toHaveTextContent(
      'From Galaxy Farm · 6 collected today'
    );
  });

  it('says nothing about a farm for an ordinary item', () => {
    render(<ItemCard item={makeItem({ name: 'Milk' })} />);
    expect(screen.queryByTestId('farm-source')).not.toBeInTheDocument();
  });
});

describe('ItemCard purchases', () => {
  it('lists each purchase and when it goes off, soonest first', () => {
    const soon = new Date(2026, 11, 1, 12);
    const later = new Date(2026, 11, 8, 12);
    render(
      <ItemCard
        item={makeItem({
          name: 'Milk',
          quantity: 3,
          unit: 'gal',
          expiresAt: soon,
          batches: [
            { quantity: 2, addedAt: later, expiresAt: later },
            { quantity: 1, addedAt: soon, expiresAt: soon },
          ],
        })}
      />
    );

    const lines = screen.getByRole('list', { name: 'Milk purchases' }).querySelectorAll('li');
    expect([...lines].map((li) => li.textContent)).toEqual([
      `1 gal, use by ${soon.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
      `2 gal, use by ${later.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
    ]);
  });

  it('shows no list for an item bought once', () => {
    render(<ItemCard item={makeItem({ name: 'Milk' })} />);
    expect(screen.queryByTestId('item-batches')).not.toBeInTheDocument();
  });
});

describe('ItemCard "Amount"', () => {
  const milk = () => makeItem({ name: 'Milk', quantity: 2, unit: 'gallons' });

  it('opens with the amount held, and saves what is really left', async () => {
    const onUpdateAmount = jest.fn().mockResolvedValue({ success: true });
    render(<ItemCard item={milk()} onUpdateAmount={onUpdateAmount} />);

    await userEvent.click(screen.getByRole('button', { name: 'Update how much Milk is left' }));
    const field = screen.getByLabelText('How much Milk is left');
    expect(field).toHaveValue('2');

    await userEvent.clear(field);
    await userEvent.type(field, '1½');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onUpdateAmount).toHaveBeenCalledWith(expect.objectContaining({ name: 'Milk' }), 1.5);
    expect(screen.queryByTestId('update-amount')).not.toBeInTheDocument();
  });

  it('takes 0 for something used up', async () => {
    const onUpdateAmount = jest.fn().mockResolvedValue({ success: true });
    render(<ItemCard item={milk()} onUpdateAmount={onUpdateAmount} />);

    await userEvent.click(screen.getByRole('button', { name: 'Update how much Milk is left' }));
    await userEvent.clear(screen.getByLabelText('How much Milk is left'));
    await userEvent.type(screen.getByLabelText('How much Milk is left'), '0');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onUpdateAmount).toHaveBeenCalledWith(expect.anything(), 0);
  });

  it('says the oldest goes first when there is more than one purchase', async () => {
    const item = makeItem({
      name: 'Milk',
      quantity: 2,
      batches: [
        { quantity: 1, addedAt: daysFromNow(-6), expiresAt: daysFromNow(1) },
        { quantity: 1, addedAt: daysFromNow(-1), expiresAt: daysFromNow(6) },
      ],
    });
    render(<ItemCard item={item} onUpdateAmount={jest.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Update how much Milk is left' }));
    expect(screen.getByTestId('update-amount')).toHaveTextContent('oldest first');
  });

  it('asks for an amount it can read, and stays open on a failed save', async () => {
    const onUpdateAmount = jest.fn().mockResolvedValue({ success: false, error: 'Offline.' });
    render(<ItemCard item={milk()} onUpdateAmount={onUpdateAmount} />);

    await userEvent.click(screen.getByRole('button', { name: 'Update how much Milk is left' }));
    await userEvent.clear(screen.getByLabelText('How much Milk is left'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter how much is left');
    expect(onUpdateAmount).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('How much Milk is left'), '1');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Offline.');
    expect(screen.getByTestId('update-amount')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('update-amount')).not.toBeInTheDocument();
  });

  it('is not offered for a staple', () => {
    render(
      <ItemCard item={makeItem({ name: 'Salt', alwaysHave: true })} onUpdateAmount={jest.fn()} />
    );
    expect(screen.queryByRole('button', { name: /how much/ })).not.toBeInTheDocument();
  });
});
