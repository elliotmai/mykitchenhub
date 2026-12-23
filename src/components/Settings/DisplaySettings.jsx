// src/components/Settings/DisplaySettings.jsx
// Settings, Fridge display: open the board, and make this device the one on
// the fridge. The switch is kept on the device, not the account: the tablet on
// the fridge and the phone in a pocket are the same person.

import React, { useState } from 'react';
import { Form } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { Monitor } from 'lucide-react';

import { isKioskDevice, setKioskDevice } from '../../utils/kioskMode';
import SettingsRow from './SettingsRow';

const DisplaySettings = () => {
  const [on, setOn] = useState(isKioskDevice);
  return (
    <>
      <p>
        The week, what to eat first, and a shopping list anyone can add to, big enough to read from
        across the kitchen. Tap a meal for its recipe. It keeps itself up to date.
      </p>
      <Link to="/kiosk" className="btn btn-primary mb-2">
        <Monitor size={20} aria-hidden="true" /> See it full screen
      </Link>
      <SettingsRow
        title="This is the fridge tablet"
        hint="It goes back to the display after two quiet minutes. Your other devices stay as they are."
        control={
          <Form.Check
            type="switch"
            id="kiosk-device-switch"
            aria-label="This is the fridge tablet"
            checked={on}
            onChange={(e) => {
              setKioskDevice(e.target.checked);
              setOn(e.target.checked);
            }}
          />
        }
      />
    </>
  );
};

export default DisplaySettings;
