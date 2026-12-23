// src/pages/ShoppingList.jsx
// What to buy: the week's meals less what is at home, plus whatever anyone
// typed in. Someone who only shares events sees the typed list alone, with
// nothing about the household's stores, food or meals.

import React, { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';

import useMealPlan, { shiftDayKey, startOfWeek, toDayKey } from '../hooks/useMealPlan';
import useRecipes from '../hooks/useRecipes';
import useShoppingList, { findDuplicateNames } from '../hooks/useShoppingList';
import { useKitchen } from '../components/Auth/HouseholdGate';
import { useToast } from '../components/Common';
import { StillHave } from '../components/MealPlan/WeekAside';
import { useShoppingListActions } from '../components/MealPlan/useShoppingListActions';
import { usePutAway } from '../components/MealPlan/usePutAway';
import { recipePhoto } from '../cookbook/RecipePages';
import { isAre } from '../food/foodWords';
import ShoppingList from '../shopping/ShoppingList';
import { mealsByIngredient } from '../shopping/lines';
import { NO_STORE } from '../stores/storeLogic';
import useStores from '../stores/useStores';

const EventShopping = () => {
  const { items } = useShoppingList();
  const actions = useShoppingListActions();
  return (
    <div className="app-bleed">
      <ShoppingList manualItems={items} {...actions} busyId={actions.busyItemId} />
    </div>
  );
};

const HouseholdShopping = () => {
  const plan = useMealPlan();
  const { items: typed, addItem, removeItem } = useShoppingList();
  const actions = useShoppingListActions({ setDerivedBought: plan.setDerivedBought });
  const putAway = usePutAway();
  const stores = useStores();
  const { recipes } = useRecipes();
  const { addToast, showError } = useToast();

  // /shopping-list?week=2026-12-28 opens on that week.
  const [params, setParams] = useSearchParams();
  const thisWeek = toDayKey(startOfWeek());
  const nextWeek = shiftDayKey(thisWeek, 7);
  const asked = params.get('week');
  const { goToDate, weekStart } = plan;
  useEffect(() => {
    goToDate(asked || thisWeek);
  }, [asked, thisWeek, goToDate]);
  const week =
    weekStart === thisWeek ? 'this week' : weekStart === nextWeek ? 'next week' : 'that week';

  const meals = useMemo(() => mealsByIngredient(plan.weekEntries), [plan.weekEntries]);
  const photos = useMemo(() => new Map(recipes.map((r) => [r.id, recipePhoto(r)])), [recipes]);
  const duplicates = useMemo(
    () => findDuplicateNames(typed, plan.shoppingList),
    [typed, plan.shoppingList]
  );

  const setStore = async (row, storeId) => {
    const was = stores.storeOf(row);
    const result = await stores.setStore(row, storeId);
    if (!result?.success) {
      showError(result?.error);
      return;
    }
    const name = stores.stores.find((s) => s.id === storeId)?.name;
    const goes = isAre(row.name) === 'are' ? 'go' : 'goes';
    addToast({
      variant: 'success',
      topic: 'shopping',
      message:
        storeId === NO_STORE
          ? `${row.name} ${goes} to no store in particular.`
          : `${row.name} ${goes} to ${name} from now on.`,
      action: { label: 'Undo', onClick: () => stores.setStore(row, was) },
    });
  };

  const buyAnyway = async (row) => {
    const result = await addItem({ name: row.name, quantity: row.quantity, unit: row.unit });
    if (!result?.success) {
      showError(result?.error);
      return;
    }
    addToast({
      variant: 'success',
      topic: 'shopping',
      message: `${row.name} ${isAre(row.name)} on the list too.`,
      action: { label: 'Undo', onClick: () => removeItem(result.id) },
    });
  };

  return (
    <div className="app-bleed">
      <ShoppingList
        items={plan.shoppingList}
        manualItems={typed}
        duplicates={duplicates}
        meals={meals}
        photoOf={(id) => photos.get(id)}
        {...actions}
        busyId={actions.busyItemId}
        putAway={putAway}
        stores={{
          ...stores,
          removeStore: async (id) => {
            const result = await stores.removeStore(id);
            if (!result?.success) showError(result?.error);
          },
        }}
        onSetStore={setStore}
        onBuyAnyway={buyAnyway}
        week={week}
        actions={
          <Link
            to="/analytics"
            className="btn btn-outline-secondary shop-spending"
            aria-label="Spending"
          >
            <BarChart3 size={20} aria-hidden="true" />
            <span>Spending</span>
          </Link>
        }
      >
        <div className="seg shop-week" role="group" aria-label="Which week">
          {[
            [thisWeek, 'This week'],
            [nextWeek, 'Next week'],
          ].map(([start, label]) => (
            <button
              key={start}
              type="button"
              aria-pressed={weekStart === start}
              onClick={() =>
                setParams(start === thisWeek ? {} : { week: start }, { replace: true })
              }
            >
              {label}
            </button>
          ))}
        </div>
        <div className="week-aside shop-check">
          <StillHave
            items={plan.amountsToCheck}
            onConfirm={(i, q) => plan.confirmAmount(i.id, q)}
          />
        </div>
      </ShoppingList>
    </div>
  );
};

const ShoppingListPage = () => {
  const { active } = useKitchen();
  return active ? <EventShopping /> : <HouseholdShopping />;
};

export default ShoppingListPage;
