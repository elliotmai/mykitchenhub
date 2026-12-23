// src/pages/Analytics.jsx
// Spending: what gets bought most, what it costs, how the months compare, and
// which store costs the least. Built from purchases of food at home.

import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import useShoppingAnalytics from '../hooks/useShoppingAnalytics';
import { ShoppingPatterns } from '../components/Analytics';
import '../components/Analytics/Analytics.css';

const Analytics = () => {
  const analytics = useShoppingAnalytics();

  return (
    <div className="app-bleed">
      <div className="page-wrap">
        <Link to="/shopping-list" className="page-back">
          <ArrowLeft size={18} aria-hidden="true" /> Shopping
        </Link>
        <div className="page-top">
          <h1>Spending</h1>
        </div>
        <ShoppingPatterns analytics={analytics} />
      </div>
    </div>
  );
};

export default Analytics;
