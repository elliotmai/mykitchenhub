// src/components/Analytics/ShoppingPatterns.jsx
// The Spending page's one component: a line of totals, three charts and the
// regulars, all from what was written down when food was bought.
//
// Nothing here assumes there *is* any history. With an empty kitchen it says
// how to start; with food but no prices it still shows what gets bought most
// and says plainly why the money charts are blank.

import React from 'react';
import { Alert, Spinner } from 'react-bootstrap';
import TopItemsChart from './TopItemsChart';
import SpendTrendChart from './SpendTrendChart';
import StoreChart from './StoreChart';
import FrequentItemsTable from './FrequentItemsTable';
import { formatCurrency } from './chartTheme';

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * ShoppingPatterns
 *
 * @param {object} analytics - the whole return value of useShoppingAnalytics()
 */
const ShoppingPatterns = ({ analytics }) => {
  const {
    loading = false,
    error = null,
    totals,
    frequentItems = [],
    stores = [],
    monthlySpend = [],
    hasPurchaseData = false,
    hasPriceData = false,
  } = analytics ?? {};

  if (loading) {
    return (
      <div className="spend-wait" role="status">
        <Spinner animation="border" size="sm" aria-hidden="true" /> Adding it up
      </div>
    );
  }

  if (!hasPurchaseData) {
    return (
      <>
        {error ? <Alert variant="warning">{error}.</Alert> : null}
        <div className="cb-none">
          <h2>Nothing bought yet</h2>
          <p>
            Put a price and a store on food as you add it. This page then shows what you buy most,
            what it costs, and where it costs the least.
          </p>
        </div>
      </>
    );
  }

  return (
    <div className="spend">
      {error ? <Alert variant="warning">{error}. Some numbers may be missing.</Alert> : null}

      <dl className="spend-totals">
        <div className="is-main">
          <dt>Spent on groceries</dt>
          <dd>{formatCurrency(totals.spend)}</dd>
          <dd className="spend-totals__note">
            from {count(totals.pricedPurchases, 'purchase', 'purchases')} with a price
          </dd>
        </div>
        <div>
          <dt>Purchases</dt>
          <dd>{totals.purchases}</dd>
        </div>
        <div>
          <dt>Average price</dt>
          <dd>{formatCurrency(totals.averagePrice)}</dd>
        </div>
        <div>
          <dt>{totals.storesUsed === 1 ? 'Store' : 'Stores'}</dt>
          <dd>{totals.storesUsed}</dd>
        </div>
      </dl>

      {!hasPriceData ? (
        <p className="spend-hint">
          None of it has a price yet. Write one when you add food and the money charts fill in.
        </p>
      ) : null}

      <div className="spend-charts">
        <SpendTrendChart months={hasPriceData ? monthlySpend : []} />
        <StoreChart stores={stores} />
        <TopItemsChart items={frequentItems} />
        <FrequentItemsTable items={frequentItems} />
      </div>
    </div>
  );
};

export default ShoppingPatterns;
