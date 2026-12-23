// src/pages/Inventory.jsx
// Food at home. Holds the open food, the forms and sheets around the list, and
// what the staples and the shopping list say to each other.

import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert } from 'react-bootstrap';

import useCSVImport from '../hooks/useCSVImport';
import useRecipeSuggestions, { MEAL_PLAN_SOURCE } from '../hooks/useRecipeSuggestions';
import useShoppingList from '../hooks/useShoppingList';
import useWasteAlerts from '../hooks/useWasteAlerts';
import InventoryList from '../components/Inventory/InventoryList';
import AddItemModal from '../components/Inventory/AddItemModal';
import CSVImporter from '../components/CSVImport/CSVImporter';
import { useToast } from '../components/Common';
import PutOnDaySheet from '../cookbook/PutOnDaySheet';
import { FreezeSheet, MoveSheet } from '../food/MoveSheets';
import UseFirst from '../food/UseFirst';
import useFoodActions from '../food/useFoodActions';
import { inSentence, isAre } from '../food/foodWords';
import { isStaple } from '../hooks/useInventory';
import { ingredientKey } from '../utils/ingredientMeasure';
import { locationName, restockTarget } from '../utils/putAway';

const Inventory = () => {
  const {
    loading,
    error,
    inventory,
    items,
    locations,
    expiringItems,
    freezerLocation,
    freezeAll,
    freezeHalf,
  } = useWasteAlerts();
  const { addItem, updateItem, restockItem, deleteItem, restoreItem } = inventory;
  const { items: listed, addItem: addToList, removeItem: removeFromList } = useShoppingList();
  const { showSuccess, showError, addToast } = useToast();
  const actions = useFoodActions({ inventory, freezeAll, freezeHalf });

  const eatFirst = useMemo(
    () => expiringItems.filter((i) => !isStaple(i) && Number(i.quantity) > 0),
    [expiringItems]
  );
  const { suggestions } = useRecipeSuggestions(eatFirst, items);

  const {
    importItems,
    importing,
    progress: importProgress,
    history: importHistory,
  } = useCSVImport();

  const [form, setForm] = useState(null); // { item } to edit, { start } to add
  const [importOpen, setImportOpen] = useState(false);
  const [moving, setMoving] = useState(null);
  const [freezing, setFreezing] = useState(null);
  const [planning, setPlanning] = useState(null);
  const [landedId, setLandedId] = useState(null);

  // The app's home-screen shortcut opens /inventory?action=add. It is used up
  // once honored, so Back does not land in a form that was just closed. The
  // food that is open is in the address, so another page can point at it.
  const [searchParams, setSearchParams] = useSearchParams();
  const openId = searchParams.get('food');
  const setOpenId = (id) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set('food', id);
        else next.delete('food');
        return next;
      },
      { replace: true }
    );
  useEffect(() => {
    if (searchParams.get('action') !== 'add') return;
    setForm({});
    const next = new URLSearchParams(searchParams);
    next.delete('action');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const save = async (data) => {
    if (form?.item) {
      // The cook just looked at it, so the amount counts as checked
      // (src/utils/amountCheck.js).
      return updateItem(form.item.id, { ...data, countedAt: new Date() });
    }
    // Bought more of something already here: add it to that item as its own
    // purchase, with its own use-by date, rather than a second row.
    const target = data.alwaysHave ? null : restockTarget(items, data);
    if (target) {
      const result = await restockItem(target.item.id, {
        quantity: target.quantity,
        unit: target.item.unit,
        shelfLifeDays: data.shelfLifeDays,
        price: data.price,
        store: data.store,
        notes: data.notes,
      });
      if (result?.success) {
        setLandedId(target.item.id);
        showSuccess(
          `Added to the ${inSentence(target.item.name)} you already had. Each one keeps its own date.`
        );
      }
      return result;
    }
    const result = await addItem(data);
    if (result?.success) {
      setLandedId(result.id);
      const place = locations.find((l) => l.id === data.locationId);
      showSuccess(
        data.alwaysHave
          ? `${data.name} ${isAre(data.name)} always kept now.`
          : `${data.name} ${isAre(data.name)} in the ${place ? locationName(place) : 'kitchen'} now.`
      );
    }
    return result;
  };

  const remove = async (item) => {
    const result = await deleteItem(item.id);
    if (result?.success === false) return result;
    setForm(null);
    addToast({
      variant: 'success',
      message: `${item.name} ${isAre(item.name)} off the list of food at home.`,
      duration: 7000,
      action: { label: 'Undo', onClick: () => restoreItem(item) },
    });
    return result;
  };

  // A staple is running low while it is waiting on the shopping list.
  const waiting = useMemo(
    () =>
      new Map(
        listed.filter((l) => l.status !== 'bought').map((l) => [ingredientKey(l.name), l.id])
      ),
    [listed]
  );
  const setLow = async (item, low) => {
    const id = waiting.get(ingredientKey(item.name));
    const result = low ? await addToList({ name: item.name }) : await removeFromList(id);
    if (result?.success === false) showError(result.error);
    else
      addToast({
        variant: 'success',
        message: `${item.name} ${isAre(item.name)} ${low ? 'on' : 'off'} the shopping list.`,
        topic: 'food',
      });
  };

  return (
    <div className="inventory-page app-bleed">
      {error && (
        <Alert variant="danger" className="m-3">
          {error}
        </Alert>
      )}

      <InventoryList
        items={items}
        locations={locations}
        loading={loading}
        actions={actions}
        openId={openId}
        onOpen={setOpenId}
        landedId={landedId}
        useFirst={
          <UseFirst
            items={eatFirst}
            idea={suggestions[0]}
            onPlan={(recipe) => setPlanning(recipe)}
          />
        }
        onAdd={(start) => setForm({ start })}
        onImport={() => setImportOpen(true)}
        onEdit={(item) => setForm({ item })}
        onMove={setMoving}
        onFreeze={setFreezing}
        isLow={(item) => waiting.has(ingredientKey(item.name))}
        onLow={setLow}
        onWant={async (name) => {
          const result = await addToList({ name });
          if (result?.success) showSuccess(`${name} is on the shopping list.`);
          else showError(result?.error);
        }}
      />

      <AddItemModal
        show={Boolean(form)}
        onHide={() => setForm(null)}
        onSave={save}
        onRemove={remove}
        onImport={() => {
          setForm(null);
          setImportOpen(true);
        }}
        locations={locations}
        editItem={form?.item ?? null}
        start={form?.start}
      />

      <CSVImporter
        show={importOpen}
        onHide={() => setImportOpen(false)}
        locations={locations}
        onImport={importItems}
        importing={importing}
        progress={importProgress}
        history={importHistory}
      />

      {moving && (
        <MoveSheet
          item={moving}
          locations={locations}
          onMove={async (item, to) => {
            await actions.move(item, to);
            setLandedId(item.id);
          }}
          onHide={() => setMoving(null)}
        />
      )}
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

export default Inventory;
