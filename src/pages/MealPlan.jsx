// src/pages/MealPlan.jsx
// Meal planning page — roadmap 7.1 / 7.2 / 7.3.

import React from 'react';
import PlanSwitch from '../components/Layout/PlanSwitch';
import MealPlanView from '../components/MealPlan/MealPlanView';

const MealPlan = () => (
  <>
    <PlanSwitch />
    <MealPlanView />
  </>
);

export default MealPlan;
