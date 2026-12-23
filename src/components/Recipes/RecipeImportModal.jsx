// src/components/Recipes/RecipeImportModal.jsx
// The one "Add a recipe" sheet. Type or paste text, paste a link, or attach
// photos, PDFs and files; Claude reads it all into a recipe, and the cook sees
// it before anything is saved. "Type it in myself" opens the manual form.
// A Pestle "Export all" zip still comes in whole, without Claude.

import React, { useEffect, useRef, useState } from 'react';
import { Modal, Button, Form, Alert, ProgressBar, ListGroup, Spinner } from 'react-bootstrap';
import { Upload, CheckCircle, Paperclip, PencilLine, Sparkles } from 'lucide-react';

import useRecipeImport from '../../hooks/useRecipeImport';
import { webRecipeToMarkdown } from '../../utils/recipeImport';
import { recipeFromUrl, recipeFromAnything } from '../../services/recipeWeb';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const SITE = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' };
const URL_ONLY = /^https?:\/\/\S+$/i;
const FIRST_URL = /https?:\/\/[^\s<>"')]+/i;
const isZip = (f) => /\.zip$/i.test(f.name) || f.type === 'application/zip';
const isPdf = (f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
const isImage = (f) =>
  /^image\//i.test(f.type) || /\.(jpe?g|png|webp|gif|heic|avif)$/i.test(f.name);

const readText = (file) =>
  typeof file.text === 'function'
    ? file.text()
    : new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('A file could not be read.'));
        reader.readAsText(file);
      });

/**
 * RecipeImportModal: the one "Add a recipe" sheet.
 *
 * @param {boolean}  show
 * @param {function} onHide
 * @param {array}    existingRecipes - the current library, to skip duplicates
 * @param {string}   initialText     - prefill (from the share sheet)
 * @param {string}   initialLink     - a shared link: read right away
 * @param {File}     initialImage    - a shared screenshot: read right away
 * @param {function} onManual        - () => void, opens the type-it-yourself form
 * @param {function} onOpenRecipe    - (id) => void, offered after a single import
 * @param {function} onImported      - ({ ids, recipes }) => void, after a save
 */
const RecipeImportModal = ({
  show,
  onHide,
  existingRecipes = [],
  initialText = '',
  initialLink = '',
  initialImage = null,
  onManual,
  onOpenRecipe,
  onImported,
}) => {
  const {
    plan,
    preparing,
    committing,
    progress,
    result,
    error,
    prepareFiles,
    prepareText,
    commit,
    reset,
  } = useRecipeImport(existingRecipes);
  const fileRef = useRef(null);
  const [text, setText] = useState(initialText);
  const [files, setFiles] = useState([]);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState('');
  const [warnings, setWarnings] = useState([]);

  /** Turn what Claude or the page gave back into a preview, or say what is missing. */
  const showRead = (page, { sourceUrl = '', fallback }) => {
    if (!page?.recipe?.name) {
      setProblem(fallback);
      return;
    }
    setWarnings(page.warnings || []);
    prepareText(webRecipeToMarkdown(page.recipe, page.pageUrl || sourceUrl), {
      origin: 'web',
      extra: {
        ...(page.pageUrl || sourceUrl ? { sourceUrl: page.pageUrl || sourceUrl } : {}),
        imageUrl: page.imageUrl || null,
        ...(page.imageUrl ? { coverSource: { kind: 'web', pageUrl: page.pageUrl } } : {}),
      },
    });
  };

  const run = async (work) => {
    reset();
    setProblem('');
    setWarnings([]);
    setReading(true);
    try {
      await work();
    } catch (err) {
      setProblem(err.message || 'That could not be read.');
    } finally {
      setReading(false);
    }
  };

  const readLinkAt = (address) =>
    run(async () => {
      const page = await recipeFromUrl(address);
      const site = SITE[page?.social];
      showRead(page, {
        fallback: page?.blocked
          ? `${site || 'That site'} won’t show its caption to KitchenHub. Copy the caption (tap “See more” first) and paste it here, or attach a screenshot of the post. Nothing is downloaded.`
          : site
            ? `No recipe in that ${site} post’s caption. If the recipe is in the video, attach a screenshot of it.`
            : 'No recipe was found on that page. Copy the recipe’s text and paste it here.',
      });
    });

  const readFiles = (list, typed = '') =>
    run(async () => {
      const all = Array.from(list);
      if (all.some(isZip)) {
        await prepareFiles(all.filter(isZip));
        return;
      }
      const images = all.filter(isImage);
      const pdfs = all.filter(isPdf);
      const others = all.filter((f) => !isImage(f) && !isPdf(f));
      const fileText = await Promise.all(others.map(readText));
      const body = [typed, ...fileText]
        .map((t) => t.trim())
        .filter(Boolean)
        .join('\n\n');
      const sourceUrl = body.match(FIRST_URL)?.[0] || '';
      const page = await recipeFromAnything({ text: body, sourceUrl, images, pdfs });
      showRead(page, {
        sourceUrl,
        fallback:
          'Claude couldn’t find a recipe in that. Add the ingredients and steps, a clearer photo, or just describe the dish.',
      });
    });

  const readIt = () => {
    const typed = text.trim();
    if (!files.length && URL_ONLY.test(typed)) return readLinkAt(typed);
    return readFiles(files, typed);
  };

  const save = async () => {
    const outcome = await commit();
    if (outcome?.success && outcome.imported) onImported?.(outcome);
  };

  useEffect(() => {
    if (show) {
      setText(initialText);
      if (initialLink) {
        setText(initialLink);
        readLinkAt(initialLink);
      }
    } else {
      setFiles([]);
      setProblem('');
      reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, initialText, initialLink, reset]);

  // A screenshot can arrive a moment after the sheet opens (read from the cache).
  useEffect(() => {
    if (show && initialImage) {
      setFiles([initialImage]);
      readFiles([initialImage]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, initialImage]);

  const edited = () => {
    if (plan || error || problem) {
      reset();
      setProblem('');
    }
  };

  const addFiles = (event) => {
    const picked = Array.from(event.target.files || []);
    event.target.value = '';
    if (!picked.length) return;
    edited();
    setFiles((prev) => [...prev, ...picked].slice(0, 8));
  };

  const busy = reading || preparing || committing;
  const done = Boolean(result?.success);
  const readyCount = plan?.ready.length ?? 0;
  const missingSteps = plan?.ready.filter((r) => r.missingSteps) ?? [];
  const singleId = done && result.ids?.length === 1 ? result.ids[0] : null;
  const canRead = Boolean(text.trim() || files.length) && !busy;

  const summary = plan && !preparing && (
    <>
      <Alert variant={readyCount > 0 ? 'success' : 'secondary'} className="mb-3">
        <strong>{plural(readyCount, 'recipe')}</strong> ready to add.
        {plan.duplicates.length > 0 && (
          <>
            {' '}
            {plural(plan.duplicates.length, 'recipe')} already in your library will be skipped
            {plan.duplicates.length <= 3 && <> ({plan.duplicates.map((d) => d.name).join(', ')})</>}
            .
          </>
        )}
        {plan.problems.length > 0 && <> {plural(plan.problems.length, 'file')} couldn’t be read.</>}
      </Alert>

      {warnings.length > 0 && (
        <Alert variant="warning" className="mb-3">
          Claude noted: {warnings.join(' ')}
        </Alert>
      )}

      {missingSteps.length > 0 && (
        <Alert variant="warning" className="mb-3">
          No steps found for {missingSteps.map((r) => r.name).join(', ')}. It will be added with a
          reminder to add them.
        </Alert>
      )}

      {committing && (
        <ProgressBar
          className="mb-3"
          now={progress.total ? (progress.done / progress.total) * 100 : 0}
          label={`${progress.done} / ${progress.total}`}
        />
      )}

      {readyCount > 0 && (
        <ListGroup variant="flush" style={{ maxHeight: 220, overflowY: 'auto' }}>
          {plan.ready.map((r) => (
            <ListGroup.Item key={r.fileName} className="px-0 py-1 small">
              <span className="fw-semibold">{r.name}</span>
              <span className="text-muted">
                , {plural(r.document.ingredients.length, 'ingredient')}
                {!r.missingSteps && <>, {plural(r.document.instructions.length, 'step')}</>}
              </span>
            </ListGroup.Item>
          ))}
        </ListGroup>
      )}

      {plan.problems.length > 0 && (
        <details className="mt-3 small">
          <summary>What couldn’t be read</summary>
          <ul className="mb-0">
            {plan.problems.map((p) => (
              <li key={p.fileName}>
                {p.name}: {p.problem}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );

  return (
    <Modal
      show={show}
      onHide={committing ? undefined : onHide}
      centered
      scrollable
      aria-labelledby="recipe-import-title"
    >
      <Modal.Header closeButton={!committing}>
        <Modal.Title id="recipe-import-title">Add a recipe</Modal.Title>
      </Modal.Header>

      <Modal.Body>
        {done ? (
          <div className="text-center py-3">
            <CheckCircle
              size={40}
              className="mb-2"
              style={{ color: 'var(--mkh-success, #198754)' }}
            />
            <p className="mb-0 fw-semibold">
              {plural(result.imported, 'recipe')} added to your library.
            </p>
          </div>
        ) : (
          <>
            <p className="text-muted small mb-2">
              Paste a link or the recipe’s text, describe a dish, or attach photos, PDFs and files.
              Claude reads it and you check it before it’s saved.
            </p>
            <Form.Group controlId="recipe-add-text" className="mb-2">
              <Form.Label className="visually-hidden">Recipe link or text</Form.Label>
              <Form.Control
                as="textarea"
                rows={6}
                placeholder="https://…  or paste the recipe  or “grandma’s chili”"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  edited();
                }}
                disabled={busy}
              />
            </Form.Group>

            {files.length > 0 && (
              <div className="d-flex flex-wrap gap-2 mb-2">
                {files.map((f, i) => (
                  <span
                    key={`${f.name}-${i}`}
                    className="border rounded-3 d-inline-flex align-items-center ps-3 small fw-semibold mw-100"
                  >
                    <span className="text-truncate" title={f.name}>
                      {f.name}
                    </span>
                    <button
                      type="button"
                      className="btn-close flex-shrink-0 p-0"
                      style={{ width: 44, height: 44, backgroundSize: '0.75rem' }}
                      aria-label={`Remove ${f.name}`}
                      disabled={busy}
                      onClick={() => {
                        edited();
                        setFiles((prev) => prev.filter((_, j) => j !== i));
                      }}
                    />
                  </span>
                ))}
              </div>
            )}

            <div className="d-flex flex-wrap gap-2 mb-3">
              <Button
                variant="outline-secondary"
                className="d-flex align-items-center gap-2"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
              >
                <Paperclip size={16} /> Photos or files
              </Button>
              <input
                ref={fileRef}
                type="file"
                multiple
                hidden
                aria-label="Photos or files"
                accept="image/*,.pdf,.txt,.md,.markdown,.zip,application/pdf,text/plain,text/markdown,application/zip"
                onChange={addFiles}
              />
              {onManual && (
                <Button
                  variant="outline-secondary"
                  className="d-flex align-items-center gap-2"
                  onClick={onManual}
                  disabled={busy}
                >
                  <PencilLine size={16} /> Type it in myself
                </Button>
              )}
              <Button
                variant={readyCount > 0 ? 'outline-primary' : 'primary'}
                className="d-flex align-items-center gap-2 ms-auto"
                onClick={readIt}
                disabled={!canRead}
              >
                {reading || preparing ? <Spinner size="sm" /> : <Sparkles size={16} />}
                {reading || preparing ? 'Reading…' : 'Read it'}
              </Button>
            </div>

            {(problem || error) && <Alert variant="warning">{problem || error}</Alert>}
            {summary}
          </>
        )}
      </Modal.Body>

      <Modal.Footer>
        {done ? (
          <>
            {singleId && onOpenRecipe && (
              <Button
                variant="outline-primary"
                onClick={() => {
                  onHide?.();
                  onOpenRecipe(singleId);
                }}
              >
                Open recipe
              </Button>
            )}
            <Button variant="primary" onClick={onHide}>
              Done
            </Button>
          </>
        ) : (
          <>
            <Button variant="light" onClick={onHide} disabled={committing}>
              Cancel
            </Button>
            <Button
              variant="primary"
              className="d-flex align-items-center gap-2"
              onClick={save}
              disabled={!readyCount || preparing || committing}
            >
              {committing ? <Spinner size="sm" /> : <Upload size={16} />}
              {committing ? 'Adding…' : `Add ${readyCount || ''}`.trim()}
            </Button>
          </>
        )}
      </Modal.Footer>
    </Modal>
  );
};

export default RecipeImportModal;
