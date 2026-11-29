// src/pages/ShoppingList.jsx
// The shopping list as its own screen.
//
// It also lives on the Meal Plan page, beside the week that produces half of
// it — that is where you add something you noticed while planning. This is the
// screen you open in the shop, so it gets the full width and nothing else on
// it.
//
// Both surfaces render the same ShoppingList component driven by the same two
// sources, so there is no second copy of the list to drift.

import { Container } from 'react-bootstrap';

import useMealPlan from '../hooks/useMealPlan';
import useShoppingList, { findDuplicateNames } from '../hooks/useShoppingList';
import { ShoppingList as ShoppingListPanel } from '../components/MealPlan';
import { useShoppingListActions } from '../components/MealPlan/useShoppingListActions';
import { usePutAway } from '../components/MealPlan/usePutAway';
import useStores from '../stores/useStores';
import { useToast } from '../components/Common';
import AmountCheck from '../components/Inventory/AmountCheck';

const ShoppingListPage = () => {
  // The derived half. useMealPlan is the only thing that computes it, and
  // asking it again here rather than recomputing keeps one definition of what
  // the week still needs.
  const { shoppingList, setDerivedBought, amountsToCheck, confirmAmount } = useMealPlan();
  const { items: manualItems } = useShoppingList();
  const actions = useShoppingListActions({ setDerivedBought });
  const putAway = usePutAway();
  const storesApi = useStores();
  const { showError } = useToast();
  const report = (result) => {
    if (result && !result.success) showError(result.error);
    return result;
  };

  const duplicateNames = findDuplicateNames(manualItems, shoppingList);

  return (
    <Container fluid className="px-0">
      {confirmAmount ? (
        <AmountCheck
          testId="plan-amount-check"
          title="Is this how much you still have?"
          intro="This week's meals use these. Check them before you shop, so the list buys only what is missing."
          items={amountsToCheck || []}
          onConfirm={(item, quantity) => confirmAmount(item.id, quantity)}
        />
      ) : null}
      <ShoppingListPanel
        headingLevel={1}
        putAway={putAway}
        items={shoppingList}
        manualItems={manualItems}
        duplicateNames={duplicateNames}
        {...actions}
        stores={storesApi.stores}
        storeOf={storesApi.storeOf}
        usualStore={storesApi.usualStore}
        onSetStore={(item, store) => storesApi.setStore(item, store).then(report)}
        onAddStore={storesApi.addStore}
        onRemoveStore={(id) => storesApi.removeStore(id).then(report)}
      />
    </Container>
  );
};

export default ShoppingListPage;
