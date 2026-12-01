// src/pages/Dashboard.jsx
// Dashboard page - main overview of kitchen status
//
// Every number here is read live from Firestore. The collections it reads are
// owned by other roadmap phases, so each one is treated as optional: an empty
// or missing collection renders an empty state, never an error and never a
// blank tile.

import React, { useMemo, useState } from 'react';
import { Row, Col, Alert } from 'react-bootstrap';
import { Package, BookOpen, Calendar, AlertTriangle } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import useInventory, { isExpiringWithin } from '../hooks/useInventory';
import useRecipeCount from '../hooks/useRecipeCount';
import useMealPlan, { fromDayKey, shiftDayKey } from '../hooks/useMealPlan';
import {
  StatCard,
  UrgentAlerts,
  MealPlanPreview,
  QuickActions,
  TonightCard,
  countPlannedMeals,
} from '../components/Dashboard';
import AmountCheck from '../components/Inventory/AmountCheck';
import { weeklyAmountCheck } from '../utils/amountCheck';
import '../components/Dashboard/Dashboard.css';

// "Not now" on the weekly check holds until tomorrow, on this device.
const SNOOZE_KEY = 'mkh.amountCheck.snoozedOn';
const todayKey = () => new Date().toDateString();
const snoozedToday = () => {
  try {
    return window.localStorage.getItem(SNOOZE_KEY) === todayKey();
  } catch {
    return false;
  }
};
const snoozeForToday = () => {
  try {
    window.localStorage.setItem(SNOOZE_KEY, todayKey());
  } catch {
    // Private mode or blocked storage: it just stays hidden until a reload.
  }
};

/** "Aug 10 – Aug 16" for the week starting at a `YYYY-MM-DD` key. */
export const weekRangeLabel = (weekStart) => {
  if (!weekStart) return '';
  const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${fmt(fromDayKey(weekStart))} – ${fmt(fromDayKey(shiftDayKey(weekStart, 6)))}`;
};

/**
 * Items in the five-day window the inventory page colour-codes as at-risk.
 *
 * Shares `isExpiringWithin` with the waste-alerts page so the dashboard tile
 * and that page can never disagree about the same kitchen — the two used to
 * define the window separately, one by status name and one by day count.
 */
export const EXPIRING_WINDOW_DAYS = 5;

export const countExpiringSoon = (items = []) =>
  items.filter((item) => isExpiringWithin(item, EXPIRING_WINDOW_DAYS)).length;

/**
 * Dashboard Page
 *
 * Main overview showing:
 * - Quick stats (inventory count, recipes, expiring items, meals planned)
 * - Urgent alerts
 * - This week's meal plan preview
 * - Quick actions
 */
const Dashboard = () => {
  const { userProfile } = useAuth();
  const { items, loading: itemsLoading, error: itemsError, confirmAmount } = useInventory();
  const { count: recipeCount, loading: recipesLoading, error: recipesError } = useRecipeCount();
  const {
    weekStart,
    weekDays,
    entriesByDay,
    weekEntries,
    loading: planLoading,
    error: planError,
  } = useMealPlan();

  // Once a week, mostly at the weekend: is this how much you still have, for
  // the things bought or cooked with most (src/utils/amountCheck.js).
  const [snoozed, setSnoozed] = useState(snoozedToday);
  const toCheck = useMemo(
    () => (itemsLoading ? [] : weeklyAmountCheck(items, { entries: weekEntries || [] })),
    [items, itemsLoading, weekEntries]
  );

  // A tile whose source failed shows a dash, not a zero. "0 recipes" and
  // "we could not read your recipes" are different statements, and only one of
  // them is true — a confident zero sends someone looking for food they have.
  const loadErrors = [itemsError, recipesError, planError].filter(Boolean);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const displayName = userProfile?.displayName || 'there';
  const expiringSoon = countExpiringSoon(items);
  const mealCount = countPlannedMeals(entriesByDay);
  const weekLabel = weekRangeLabel(weekStart);

  return (
    <div className="dashboard-page">
      {/* Welcome Header */}
      <header className="dashboard-page__header">
        <p className="dashboard-page__date">
          {new Date().toLocaleDateString('en-US', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
          })}
        </p>
        <h1 className="dashboard-page__greeting">
          {getGreeting()}, {displayName}
        </h1>
      </header>

      {loadErrors.length > 0 ? (
        <Alert variant="warning" className="mb-4">
          {loadErrors.join('. ')}. The numbers below may be out of date.
        </Alert>
      ) : null}

      <Row className="g-3 mb-4 align-items-stretch">
        <Col lg={7}>
          <TonightCard weekDays={weekDays} entriesByDay={entriesByDay} loading={planLoading} />
        </Col>
        <Col lg={5}>
          {/* Quick Stats */}
          <Row className="g-2 g-md-3">
            <Col xs={3} lg={6}>
              <StatCard
                label="Items"
                value={itemsError ? null : items.length}
                icon={Package}
                to="/inventory"
                loading={itemsLoading}
                hint="in your kitchen"
              />
            </Col>
            <Col xs={3} lg={6}>
              <StatCard
                label="Use soon"
                value={itemsError ? null : expiringSoon}
                icon={AlertTriangle}
                tone={expiringSoon > 0 ? 'warning' : 'default'}
                to="/inventory"
                loading={itemsLoading}
                hint="within 5 days"
              />
            </Col>
            <Col xs={3} lg={6}>
              <StatCard
                label="Recipes"
                value={recipesError ? null : recipeCount}
                icon={BookOpen}
                tone="success"
                to="/recipes"
                loading={recipesLoading}
                hint="ready to cook"
              />
            </Col>
            <Col xs={3} lg={6}>
              <StatCard
                label="Planned"
                value={planError ? null : mealCount}
                icon={Calendar}
                to="/meal-plan"
                loading={planLoading}
                hint="this week"
              />
            </Col>
          </Row>
        </Col>
      </Row>

      {!snoozed && toCheck.length > 0 && confirmAmount ? (
        <AmountCheck
          testId="weekly-amount-check"
          title="Is this how much you still have?"
          intro="A quick weekly check of the things you use most, so your shopping list and meal plans start from real amounts."
          items={toCheck}
          onConfirm={(item, quantity) => confirmAmount(item.id, quantity)}
          onDismiss={() => {
            snoozeForToday();
            setSnoozed(true);
          }}
        />
      ) : null}

      <Row className="g-3">
        <Col lg={6}>
          <UrgentAlerts items={items} loading={itemsLoading} />
        </Col>

        <Col lg={6}>
          <MealPlanPreview
            weekDays={weekDays}
            entriesByDay={entriesByDay}
            weekLabel={weekLabel}
            loading={planLoading}
          />
        </Col>

        <Col xs={12}>
          <QuickActions />
        </Col>
      </Row>
    </div>
  );
};

export default Dashboard;
