// src/components/Recipes/RecipePersonal.jsx
// The parts of a recipe that are the household's own rather than the
// recipe's: the favorite star, the recipe's name (anyone can rename it), and
// "Our notes", free-form memories like "Brought to Halloween 2004, big hit".
//
// All three are shared by everyone in the kitchen, like the rest of the
// recipe library.

import React, { useEffect, useRef, useState } from 'react';
import { Button, Form } from 'react-bootstrap';
import { Check, StickyNote, Pencil, Star, X } from 'lucide-react';

import { OUR_NOTES_MAX } from '../../hooks/useRecipes';
import './RecipePersonal.css';

/**
 * The star that marks a favorite.
 *
 * @param {object}   recipe
 * @param {function} onToggle - (recipe) => void
 * @param {string}   look     - 'chip' (over a photo) or 'button' (with a label)
 */
export const FavoriteButton = ({ recipe, onToggle, look = 'chip' }) => {
  if (!recipe || !onToggle) return null;
  const on = Boolean(recipe.favorite);
  const name = recipe.name || 'this recipe';
  return (
    <button
      type="button"
      className={`fav-star fav-star--${look}${on ? ' is-on' : ''}`}
      aria-pressed={on}
      aria-label={look === 'chip' ? `Favorite ${name}` : undefined}
      title={on ? 'Remove from favorites' : 'Add to favorites'}
      onClick={(e) => {
        e.stopPropagation();
        onToggle(recipe);
      }}
    >
      <Star
        size={look === 'chip' ? 18 : 16}
        aria-hidden="true"
        fill={on ? 'currentColor' : 'none'}
      />
      {look === 'button' && <span>{on ? 'Favorite' : 'Add to favorites'}</span>}
    </button>
  );
};

/**
 * The recipe's name as the page heading, with a pencil to rename it in place.
 *
 * @param {object}   recipe
 * @param {function} onRename - (recipe, name) => Promise<{success, error}>
 */
export const RecipeTitle = ({ recipe, onRename }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  // Another recipe opened while renaming: drop the half-typed name.
  useEffect(() => {
    setEditing(false);
    setError('');
  }, [recipe?.id]);

  const start = () => {
    setDraft(recipe.name || '');
    setError('');
    setEditing(true);
  };

  const save = async (e) => {
    e.preventDefault();
    const name = draft.trim();
    if (!name) {
      setError('Give the recipe a name.');
      return;
    }
    if (name === recipe.name) {
      setEditing(false);
      return;
    }
    setSaving(true);
    const result = await onRename(recipe, name);
    setSaving(false);
    if (result?.success === false) setError(result.error || 'Could not rename the recipe.');
    else setEditing(false);
  };

  if (!editing) {
    return (
      <div className="recipe-title">
        <h1 className="h3 mb-1">{recipe.name}</h1>
        {onRename && (
          <button
            type="button"
            className="recipe-title__edit"
            onClick={start}
            aria-label={`Rename ${recipe.name}`}
            title="Rename"
          >
            <Pencil size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  return (
    <Form className="recipe-title recipe-title--editing" onSubmit={save} noValidate>
      <Form.Control
        ref={inputRef}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setEditing(false);
        }}
        aria-label="Recipe name"
        maxLength={120}
        isInvalid={Boolean(error)}
        className="recipe-title__input"
      />
      <Button type="submit" variant="primary" disabled={saving} aria-label="Save name">
        <Check size={18} aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="light"
        onClick={() => setEditing(false)}
        aria-label="Cancel rename"
      >
        <X size={18} aria-hidden="true" />
      </Button>
      {error && (
        <div className="recipe-title__error" role="alert">
          {error}
        </div>
      )}
    </Form>
  );
};

/**
 * "Our notes": what the household remembers about a recipe.
 *
 * @param {object}   recipe
 * @param {function} onSave - (recipe, text) => Promise<{success, error}>
 */
export const OurNotes = ({ recipe, onSave }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const notes = String(recipe?.ourNotes ?? '').trim();

  useEffect(() => {
    setEditing(false);
    setError('');
  }, [recipe?.id]);

  if (!onSave && !notes) return null;

  const start = () => {
    setDraft(notes);
    setError('');
    setEditing(true);
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    const result = await onSave(recipe, draft);
    setSaving(false);
    if (result?.success === false) setError(result.error || 'Could not save the note.');
    else setEditing(false);
  };

  if (editing) {
    return (
      <Form className="our-notes our-notes--editing" onSubmit={save}>
        <Form.Label htmlFor={`our-notes-${recipe.id}`} className="our-notes__title">
          <StickyNote size={18} aria-hidden="true" /> Our notes
        </Form.Label>
        <Form.Control
          id={`our-notes-${recipe.id}`}
          as="textarea"
          rows={4}
          autoFocus
          value={draft}
          maxLength={OUR_NOTES_MAX}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Brought to Halloween 2004, big hit. Double the garlic next time."
          isInvalid={Boolean(error)}
        />
        {error && (
          <div className="invalid-feedback d-block" role="alert">
            {error}
          </div>
        )}
        <div className="our-notes__actions">
          <Button type="submit" variant="primary" size="sm" disabled={saving}>
            {saving ? 'Saving…' : 'Save note'}
          </Button>
          <Button type="button" variant="light" size="sm" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
      </Form>
    );
  }

  if (!notes) {
    return (
      <button type="button" className="our-notes our-notes--empty" onClick={start}>
        <StickyNote size={18} aria-hidden="true" />
        <span>
          <strong>Add a note</strong>
          <span className="our-notes__hint">When you made it, who loved it, what you'd change</span>
        </span>
      </button>
    );
  }

  return (
    <section className="our-notes" aria-label="Our notes">
      <div className="our-notes__head">
        <h2 className="our-notes__title">
          <StickyNote size={18} aria-hidden="true" /> Our notes
        </h2>
        {onSave && (
          <Button variant="link" size="sm" className="p-0" onClick={start}>
            Edit note
          </Button>
        )}
      </div>
      <p className="our-notes__text">{notes}</p>
    </section>
  );
};
