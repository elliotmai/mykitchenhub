// src/index.js
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { initAnalytics } from './services/analytics';
import 'bootstrap/dist/css/bootstrap.min.css';
// Self-hosted, so they ship in the precached bundle and work offline (no
// third-party request on the critical path). Latin subsets only.
import '@fontsource-variable/figtree/index.css';
import '@fontsource-variable/bricolage-grotesque/index.css';
import './styles/index.css';

// Switches itself off when there is no GA4 property configured, when the build
// points at the emulators, or when the browser will not have it. Never throws.
initAnalytics();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
