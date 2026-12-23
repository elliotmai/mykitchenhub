// src/components/Layout/AppLayout.jsx
// Main application layout wrapper
// Top bar, page, footer, and the bottom tabs on phones

import React, { useCallback } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import useWasteAlerts from '../../hooks/useWasteAlerts';
import useIdleReturn from '../../hooks/useIdleReturn';
import { isKioskDevice } from '../../utils/kioskMode';
import Navbar from './Navbar';
import MobileNav from './MobileNav';
import Footer from './Footer';
import { WhatsNew } from '../Common';
import AskKitchen from '../Ask/AskKitchen';
import { useKitchen } from '../Auth/HouseholdGate';
import './AppLayout.css';

/**
 * AppLayout
 *
 * The alert count is worked out here, from the same hook the Use it up page
 * reads, so the badge on Food at home and that page cannot disagree.
 */
const AppLayout = () => {
  const { counts } = useWasteAlerts();
  const alertCount = counts.total;
  const { active: partnerKitchen } = useKitchen();
  const navigate = useNavigate();

  // On the fridge tablet only, drift back to the board once everyone has walked
  // away. Someone taps in to add an item, gets called to the hob, and the
  // display everyone relies on is left showing a half-filled form.
  //
  // Read once per render rather than cached: turning the toggle off in Settings
  // should take effect without reloading the tablet.
  const returnToBoard = useCallback(() => navigate('/kiosk'), [navigate]);
  useIdleReturn(returnToBoard, { enabled: isKioskDevice() });

  return (
    <div className="app-layout">
      <Navbar alertCount={alertCount} />

      <main className="app-layout__main">
        <div className="app-layout__content">
          <Outlet />
        </div>
        <Footer />
      </main>

      <MobileNav alertCount={alertCount} />

      {/* Ask: not on the fridge tablet or for an event partner (who sees only part of the kitchen). */}
      {!partnerKitchen && !isKioskDevice() && <AskKitchen />}

      {/* Not for an event partner: it names the pages they do not have. */}
      {!partnerKitchen && <WhatsNew />}
    </div>
  );
};

export default AppLayout;
