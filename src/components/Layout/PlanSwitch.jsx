// src/components/Layout/PlanSwitch.jsx
// Phones only: a two-way switch between the week's meal plan and Events.
//
// The bottom bar holds five tabs and Events had none, so it sat two taps deep
// in the avatar menu. Events is planning too, so it shares the Plan tab: this
// switch sits at the top of both pages. Hidden on desktop (the sidebar lists
// both) and in a shared kitchen (the bar there already offers Events).

import React from 'react';
import { NavLink } from 'react-router-dom';
import { CalendarDays, CalendarHeart } from 'lucide-react';
import { useKitchen } from '../Auth/HouseholdGate';
import './PlanSwitch.css';

const PlanSwitch = () => {
  const { active } = useKitchen();
  if (active) return null;
  return (
    <nav className="plan-switch d-lg-none" aria-label="Planning">
      <NavLink to="/meal-plan" className="plan-switch__link">
        <CalendarDays size={18} aria-hidden="true" /> This week
      </NavLink>
      <NavLink to="/events" className="plan-switch__link">
        <CalendarHeart size={18} aria-hidden="true" /> Events
      </NavLink>
    </nav>
  );
};

export default PlanSwitch;
