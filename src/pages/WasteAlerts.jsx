// src/pages/WasteAlerts.jsx
// Use it up: what is about to be thrown away, and what can be done about it
// tonight. Use some, freeze it, or cook something that needs it.

import React, { useState } from 'react';
import { Alert, Button, Spinner } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { ArrowLeft, Snowflake } from 'lucide-react';

import { useAuth } from '../hooks/useAuth';
import { getDaysUntilExpiration, isStaple } from '../hooks/useInventory';
import useNotifications from '../hooks/useNotifications';
import useRecipeSuggestions, { MEAL_PLAN_SOURCE } from '../hooks/useRecipeSuggestions';
import useWasteAlerts, { DEFAULT_ALERT_WINDOW_DAYS } from '../hooks/useWasteAlerts';
import PutOnDaySheet from '../cookbook/PutOnDaySheet';
import CookToUse from '../food/CookToUse';
import DailyAlerts from '../food/DailyAlerts';
import FoodPicture from '../food/FoodPicture';
import { FreezeSheet } from '../food/MoveSheets';
import { labelForUse } from '../food/FoodRow';
import { dayWord } from '../food/foodWords';
import useFoodActions from '../food/useFoodActions';
import { amountLeft } from '../utils/amounts';
import { locationName } from '../utils/putAway';
import '../food/Food.css';

/** "2 days left, use by Friday" */
const dueLine = (item) => {
  const days = getDaysUntilExpiration(item.expiresAt);
  if (days < 0) return `Past its date, ${dayWord(item.expiresAt)}`;
  if (days === 0) return 'Use it today';
  if (days === 1) return 'Use it by tomorrow';
  return `${days} days left, use by ${dayWord(item.expiresAt)}`;
};

/** "3 weeks", "9 months" */
const longer = (days) => {
  if (days < 14) return `${days} days`;
  if (days < 60) return `${Math.round(days / 7)} weeks`;
  return `${Math.round(days / 30)} months`;
};

const AtRisk = ({ item, place, gained, actions, onFreeze }) => {
  const [busy, setBusy] = useState(false);
  return (
    <li className="at-risk" data-testid="expiring-item">
      <Link to={`/inventory?food=${item.id}`} aria-label={`Open ${item.name}`}>
        <FoodPicture item={item} />
        <span>
          <b>{item.name}</b>
          <small>{[amountLeft(item.quantity, item.unit), place].filter(Boolean).join(', ')}</small>
          <small className="is-soon">{dueLine(item)}</small>
          {gained > 0 && <small>Freezing it buys about {longer(gained)}</small>}
        </span>
      </Link>
      <div>
        <Button
          variant="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await actions.use(item);
            setBusy(false);
          }}
        >
          {labelForUse(item)}
        </Button>
        {gained > 0 && (
          <Button variant="outline-secondary" disabled={busy} onClick={() => onFreeze(item)}>
            <Snowflake size={17} aria-hidden="true" /> Freeze
          </Button>
        )}
      </div>
    </li>
  );
};

/** The good outcome, said once. */
const AllFresh = ({ count, days }) => (
  <div className="cb-none" data-testid="nothing-at-risk">
    {count === 0 ? (
      <>
        <h2>Nothing to keep an eye on yet</h2>
        <p>Once there is food at home, anything close to its date shows up here.</p>
        <Link to="/inventory?action=add" className="btn btn-primary">
          Add food
        </Link>
      </>
    ) : (
      <>
        <h2>Nothing is going to waste</h2>
        <p>Everything at home has more than {days} days left.</p>
        <Link to="/meal-plan" className="btn btn-primary">
          See this week
        </Link>
      </>
    )}
  </div>
);

const WasteAlerts = () => {
  const { userProfile } = useAuth();
  const {
    loading,
    error,
    inventory,
    items,
    locations,
    expiringItems,
    freezerLocation,
    freezerSuggestions,
    freezeAll,
    freezeHalf,
  } = useWasteAlerts();
  const atRisk = expiringItems.filter((i) => !isStaple(i) && Number(i.quantity) > 0);
  const {
    suggestions,
    loading: recipesLoading,
    error: recipesError,
  } = useRecipeSuggestions(expiringItems, items);
  const {
    notifications,
    error: alertsError,
    markAsRead,
    dismiss,
    clearAll,
  } = useNotifications({ type: 'waste-alert' });
  const actions = useFoodActions({ inventory, freezeAll, freezeHalf });

  const [freezing, setFreezing] = useState(null);
  const [planning, setPlanning] = useState(null);

  const placeOf = (item) => locationName(locations.find((l) => l.id === item.locationId));
  const gainedBy = (item) => freezerSuggestions.find((s) => s.item.id === item.id)?.daysGained ?? 0;

  return (
    <div className="app-bleed waste-alerts-page">
      <div className="page-wrap food">
        <Link to="/inventory" className="page-back">
          <ArrowLeft size={19} aria-hidden="true" /> Food at home
        </Link>
        <header className="page-top">
          <h1>Use it up</h1>
        </header>

        {error && <Alert variant="danger">{error}</Alert>}
        {alertsError && (
          <Alert variant="warning">
            {alertsError}. Anything close to its date is still listed below.
          </Alert>
        )}
        {recipesError && (
          <Alert variant="warning">
            {recipesError}. You can still use or freeze what is listed below.
          </Alert>
        )}

        {loading ? (
          <div className="cb-loading">
            <Spinner size="sm" role="status" aria-label="Looking in the kitchen" /> Looking in the
            kitchen…
          </div>
        ) : (
          <div className={atRisk.length ? 'use-up' : undefined}>
            <div>
              {atRisk.length === 0 ? (
                <AllFresh count={items.length} days={DEFAULT_ALERT_WINDOW_DAYS} />
              ) : (
                <ul className="food-rows">
                  {atRisk.map((item) => (
                    <AtRisk
                      key={item.id}
                      item={item}
                      place={placeOf(item)}
                      gained={gainedBy(item)}
                      actions={actions}
                      onFreeze={setFreezing}
                    />
                  ))}
                </ul>
              )}
              <DailyAlerts
                alerts={notifications}
                texts={userProfile?.preferences?.smsAlerts}
                days={DEFAULT_ALERT_WINDOW_DAYS}
                onRead={markAsRead}
                onDismiss={dismiss}
                onClearAll={clearAll}
              />
            </div>
            {atRisk.length > 0 && (
              <CookToUse suggestions={suggestions} loading={recipesLoading} onPlan={setPlanning} />
            )}
          </div>
        )}
      </div>

      {freezing && (
        <FreezeSheet
          item={freezing}
          locations={locations}
          freezer={freezerLocation}
          onFreeze={actions.freeze}
          onHide={() => setFreezing(null)}
        />
      )}
      {planning && (
        <PutOnDaySheet
          recipe={planning}
          servings={planning.servings || 2}
          source={MEAL_PLAN_SOURCE}
          onHide={() => setPlanning(null)}
        />
      )}
    </div>
  );
};

export default WasteAlerts;
