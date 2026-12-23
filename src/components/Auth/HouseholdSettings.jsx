// src/components/Auth/HouseholdSettings.jsx
// Settings, Household: the code someone else enters to join this kitchen's
// household (owners only, as in Hive and Let's Eat), and a new code that
// stops the old one working.

import React, { useState } from 'react';
import { Alert, Button } from 'react-bootstrap';

import { currentHousehold, householdCode, newHouseholdCode } from '../../backend/household';

const HouseholdSettings = () => {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (make) => {
    setBusy(true);
    setProblem('');
    try {
      setCode(await make(await currentHousehold()));
    } catch (err) {
      setProblem(
        /owner/i.test(err.message) ? 'Only the household’s owner can share its code.' : err.message
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p>
        Everyone in your household shares the recipes, meal plan, food, events and shopping list.
      </p>
      <p>
        To add someone, give them the household code. They sign in, choose “Join yours with its
        code” and type it in.
      </p>
      {code ? (
        <>
          <div className="settings-code">
            <span>
              Household code <b>{code}</b>
            </span>
            <Button
              variant="outline-secondary"
              disabled={busy}
              onClick={() => run(newHouseholdCode)}
            >
              New code
            </Button>
          </div>
          <p className="settings__lead mt-2">
            It doesn’t run out. A new code stops this one working.
          </p>
        </>
      ) : (
        <Button disabled={busy} onClick={() => run(householdCode)}>
          Show the household code
        </Button>
      )}
      {problem && (
        <Alert variant="warning" className="mt-3">
          {problem}
        </Alert>
      )}
    </>
  );
};

export default HouseholdSettings;
