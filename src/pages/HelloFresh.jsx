// src/pages/HelloFresh.jsx
// HelloFresh integration — roadmap phase 5.
//
// Two jobs on one page: getting a recipe in (photo, link, or by hand), and
// logging the box it came in so the ingredients reach the fridge.

import React, { useState } from 'react';
import { Alert, Button } from 'react-bootstrap';
import { ArrowLeft, Camera, Link2, PackageOpen, Pencil } from 'lucide-react';
import { Link } from 'react-router-dom';

import {
  AddDeliveryModal,
  DeliveryHistory,
  EditDeliveryModal,
  PhotoImport,
  RecipeReviewForm,
  UrlImport,
} from '../components/HelloFresh';
import { ConfirmModal, useToast } from '../components/Common';
import useDeliveries from '../hooks/useDeliveries';
import useHelloFreshImport from '../hooks/useHelloFreshImport';
import useHelloFreshRecipes from '../hooks/useHelloFreshRecipes';
import useStorageLocations from '../hooks/useStorageLocations';
import './HelloFresh.css';

const METHODS = [
  { id: 'photo', label: 'Photo', Icon: Camera },
  { id: 'url', label: 'Link', Icon: Link2 },
  { id: 'manual', label: 'By hand', Icon: Pencil },
];

const HelloFresh = () => {
  const { showSuccess, showError } = useToast();

  const {
    configured,
    draft,
    warnings,
    importing,
    saving: savingRecipe,
    error: importError,
    importPhoto,
    importUrl,
    startManualEntry,
    saveDraft,
    reset,
  } = useHelloFreshImport();

  const { recipes, loading: recipesLoading } = useHelloFreshRecipes();
  const { locations } = useStorageLocations();
  const {
    deliveries,
    loading: deliveriesLoading,
    saving: savingDelivery,
    error: deliveriesError,
    addDelivery,
    updateDelivery,
    deleteDelivery,
  } = useDeliveries();

  const [importMethod, setImportMethod] = useState('photo');
  const [showDeliveryModal, setShowDeliveryModal] = useState(false);
  const [editingDelivery, setEditingDelivery] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const handleSave = async (candidate) => {
    const result = await saveDraft(candidate);
    if (result.success) {
      showSuccess(`“${candidate.name}” is in your recipe book.`);
      reset();
    }
    return result;
  };

  const handleAddDelivery = async (payload) => {
    const result = await addDelivery(payload);
    if (result.success) {
      showSuccess(
        `Delivery saved. ${result.itemsAdded} ingredient${
          result.itemsAdded === 1 ? '' : 's'
        } stored and ${result.mealsScheduled} meal${
          result.mealsScheduled === 1 ? '' : 's'
        } scheduled.`
      );
    }
    return result;
  };

  const handleEditDelivery = async (delivery, changes) => {
    const result = await updateDelivery(delivery.id, changes);
    if (result.success) showSuccess('Delivery updated.');
    else showError(result.error || 'That change could not be saved.');
    // Handed back so the dialog stays open on a refusal rather than closing
    // over an edit that never landed.
    return result;
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const result = await deleteDelivery(deleteTarget.id);
    setDeleting(false);

    if (result?.success) setDeleteTarget(null);
    else showError(result?.error ?? 'That delivery could not be removed.');
  };

  return (
    <div className="hellofresh">
      <Link to="/settings" className="page-back">
        <ArrowLeft size={20} aria-hidden="true" /> All settings
      </Link>
      <div className="page-top">
        <h1>HelloFresh</h1>
        <Button onClick={() => setShowDeliveryModal(true)}>
          <PackageOpen size={20} aria-hidden="true" /> Add delivery
        </Button>
      </div>

      {!configured && (
        <Alert variant="info">
          Automatic import is off on this build, but you can still add recipes by hand.
        </Alert>
      )}

      {deliveriesError && <Alert variant="danger">{deliveriesError}</Alert>}

      <section>
        <h2>Add a recipe</h2>

        {draft ? (
          <RecipeReviewForm
            draft={draft}
            warnings={warnings}
            saving={savingRecipe}
            error={importError}
            onSave={handleSave}
            onCancel={reset}
          />
        ) : (
          <>
            <div className="seg" role="group" aria-label="How to add it">
              {METHODS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={importMethod === id}
                  onClick={() => setImportMethod(id)}
                >
                  <Icon size={18} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
            {importMethod === 'photo' && (
              <PhotoImport
                onImport={importPhoto}
                onManualEntry={startManualEntry}
                importing={importing}
                error={importError}
              />
            )}
            {importMethod === 'url' && (
              <UrlImport
                onImport={importUrl}
                onManualEntry={startManualEntry}
                importing={importing}
                error={importError}
              />
            )}
            {importMethod === 'manual' && (
              <div className="hellofresh__way">
                <p>No card to photograph and no link? Type the recipe in yourself.</p>
                <Button onClick={startManualEntry}>Start a blank recipe</Button>
              </div>
            )}
          </>
        )}

        {!draft && recipes.length > 0 && (
          <p className="hellofresh__count">
            {recipes.length === 1
              ? 'One HelloFresh recipe is in your book. '
              : `${recipes.length} HelloFresh recipes are in your book. `}
            <Link to="/recipes">See your recipes</Link>
          </p>
        )}
      </section>

      <section>
        <h2>Deliveries</h2>
        <DeliveryHistory
          deliveries={deliveries}
          loading={deliveriesLoading}
          onEdit={setEditingDelivery}
          onDelete={setDeleteTarget}
        />
      </section>

      <AddDeliveryModal
        show={showDeliveryModal}
        onHide={() => setShowDeliveryModal(false)}
        onSubmit={handleAddDelivery}
        recipes={recipes}
        recipesLoading={recipesLoading}
        locations={locations}
        saving={savingDelivery}
      />

      <EditDeliveryModal
        show={Boolean(editingDelivery)}
        onHide={() => setEditingDelivery(null)}
        onSave={handleEditDelivery}
        delivery={editingDelivery}
      />

      <ConfirmModal
        show={Boolean(deleteTarget)}
        onHide={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        variant="danger"
        title="Remove delivery"
        message="This removes the delivery record. Ingredients already in your kitchen and meals already scheduled stay put."
        confirmText="Remove"
      />
    </div>
  );
};

export default HelloFresh;
