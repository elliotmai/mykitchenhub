// src/pages/Inventory.jsx
// Inventory management page — Phase 3.2
// Wires together useInventory, useStorageLocations, InventoryList,
// AddItemModal, and ConfirmModal into a fully functional inventory view.

import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button } from 'react-bootstrap';
import { Upload } from 'lucide-react';

import useInventory from '../hooks/useInventory';
import useStorageLocations from '../hooks/useStorageLocations';
import useCSVImport from '../hooks/useCSVImport';
import InventoryList from '../components/Inventory/InventoryList';
import AddItemModal from '../components/Inventory/AddItemModal';
import CSVImporter from '../components/CSVImport/CSVImporter';
import ConfirmModal from '../components/Common/ConfirmModal';
import { useToast } from '../components/Common';
import { restockTarget } from '../utils/putAway';
import { formatQuantity } from '../utils/ingredientMeasure';

const Inventory = () => {
  const {
    items,
    loading: itemsLoading,
    error: itemsError,
    addItem,
    updateItem,
    restockItem,
    confirmAmount,
    deleteItem,
  } = useInventory();
  const { showSuccess } = useToast();

  const { locations, loading: locationsLoading } = useStorageLocations();

  const {
    importItems,
    importing,
    progress: importProgress,
    history: importHistory,
  } = useCSVImport();

  // ── Modal state ──────────────────────────────────────────────────────────
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [editItem, setEditItem] = useState(null); // item being edited
  const [deleteTarget, setDeleteTarget] = useState(null); // item pending deletion
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const loading = itemsLoading || locationsLoading;

  // ── App shortcut ─────────────────────────────────────────────────────────
  //
  // A long press on the installed app's home-screen icon offers "Add Item",
  // which opens /inventory?action=add (public/manifest.json). Nothing read that
  // parameter, so the shortcut quietly did nothing but navigate — roadmap 9.4.
  //
  // The parameter is consumed as soon as it is honoured. Left in the URL it
  // would reopen the form every time the page re-rendered, and the back button
  // would land the cook back inside the form they had just closed.
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (searchParams.get('action') !== 'add') return;

    setEditItem(null);
    setShowAddModal(true);

    const next = new URLSearchParams(searchParams);
    next.delete('action');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // ── Handlers ─────────────────────────────────────────────────────────────

  const handleOpenAdd = () => {
    setEditItem(null);
    setShowAddModal(true);
  };

  const handleOpenEdit = (item) => {
    setEditItem(item);
    setShowAddModal(true);
  };

  const handleSave = async (data) => {
    if (editItem) {
      // The cook just looked at it, so the amount counts as checked
      // (src/utils/amountCheck.js).
      return updateItem(editItem.id, { ...data, countedAt: new Date() });
    }
    // Bought more of something already here: add it to that item as its own
    // purchase, with its own expiry date, rather than a second card.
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
        showSuccess(
          `Added to the ${target.item.name} you already had. Each purchase keeps its own expiry date.`
        );
      }
      return result;
    }
    return addItem(data);
  };

  // How much is left now, after a splash of milk here and a slice of cheese
  // there. Less than before comes off the purchase that goes off first.
  const handleUpdateAmount = async (item, quantity) => {
    const result = await confirmAmount(item.id, quantity);
    if (result?.success) {
      const unit = item.unit ? ` ${item.unit}` : '';
      showSuccess(
        quantity > 0
          ? `${item.name}: ${formatQuantity(quantity)}${unit} left.`
          : `${item.name} is used up. It stays here at 0 until you buy more or remove it.`
      );
    }
    return result;
  };

  const handleOpenDelete = (item) => {
    setDeleteError('');
    setDeleteTarget(item);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const result = await deleteItem(deleteTarget.id);
    setDeleting(false);
    if (result?.success) {
      setDeleteTarget(null);
    } else {
      setDeleteError(result?.error || 'Could not delete item. Please try again.');
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="inventory-page">
      {/* Global error banner */}
      {itemsError && (
        <Alert variant="danger" className="mb-3">
          {itemsError}
        </Alert>
      )}

      {deleteError && (
        <Alert variant="warning" dismissible onClose={() => setDeleteError('')} className="mb-3">
          {deleteError}
        </Alert>
      )}

      {/* Bulk import */}
      <div className="d-flex justify-content-end mb-2">
        <Button
          variant="outline-primary"
          size="sm"
          className="d-flex align-items-center gap-2"
          onClick={() => setShowImportModal(true)}
        >
          <Upload size={16} />
          Import CSV
        </Button>
      </div>

      {/* Main list */}
      <InventoryList
        items={items}
        locations={locations}
        loading={loading}
        onAdd={handleOpenAdd}
        onEdit={handleOpenEdit}
        onDelete={handleOpenDelete}
        onUpdateAmount={handleUpdateAmount}
      />

      {/* Add / Edit modal */}
      <AddItemModal
        show={showAddModal}
        onHide={() => setShowAddModal(false)}
        onSave={handleSave}
        locations={locations}
        editItem={editItem}
      />

      {/* CSV bulk import modal */}
      <CSVImporter
        show={showImportModal}
        onHide={() => setShowImportModal(false)}
        locations={locations}
        onImport={importItems}
        importing={importing}
        progress={importProgress}
        history={importHistory}
      />

      {/* Delete confirmation modal */}
      <ConfirmModal
        show={Boolean(deleteTarget)}
        onHide={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        variant="danger"
        title="Delete Item"
        message={
          deleteTarget
            ? `Are you sure you want to remove "${deleteTarget.name}" from your inventory? This cannot be undone.`
            : ''
        }
        confirmText="Delete"
      />
    </div>
  );
};

export default Inventory;
