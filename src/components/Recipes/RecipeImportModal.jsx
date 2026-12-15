// src/components/Recipes/RecipeImportModal.jsx
// "Import recipes": paste one that ChatGPT or Claude wrote, or pick the zip
// Pestle's "Export all" produced. Either way the cook sees what will come in
// before anything is saved.

import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Button,
  Form,
  Alert,
  ProgressBar,
  ListGroup,
  Spinner,
  Tabs,
  Tab,
} from 'react-bootstrap';
import { Upload, CheckCircle, Copy, Check } from 'lucide-react';

import useRecipeImport from '../../hooks/useRecipeImport';
import { RECIPE_FORMAT_PROMPT, webRecipeToMarkdown } from '../../utils/recipeImport';
import { recipeFromUrl, recipeFromText, recipeFromImage } from '../../services/recipeWeb';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const IMPORT_TABS = { paste: 'paste', link: 'link', pestle: 'pestle' };

/** Clipboard write with a fallback for browsers that refuse the async API. */
const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
    area.remove();
    return Boolean(ok);
  }
};

/**
 * RecipeImportModal
 *
 * @param {boolean}  show
 * @param {function} onHide
 * @param {array}    existingRecipes - the current library, to skip duplicates
 * @param {string}   initialTab      - 'paste' (default) or 'pestle'
 * @param {string}   initialText     - prefill for the paste box (from the share sheet)
 * @param {string}   initialLink     - a shared link: opens "From a link" and reads it
 * @param {File}     initialImage    - a shared screenshot: opens "From a link" and reads it
 * @param {function} onOpenRecipe    - (id) => void, offered after a single import
 * @param {function} onImported      - ({ ids, recipes }) => void, after a save
 */
const RecipeImportModal = ({
  show,
  onHide,
  existingRecipes = [],
  initialTab = IMPORT_TABS.paste,
  initialText = '',
  initialLink = '',
  initialImage = null,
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
  const inputRef = useRef(null);
  const [tab, setTab] = useState(initialTab);
  const [text, setText] = useState(initialText);
  const [copied, setCopied] = useState(false);
  const [link, setLink] = useState('');
  const [reading, setReading] = useState(false);
  const [linkProblem, setLinkProblem] = useState('');
  const [caption, setCaption] = useState('');
  const shotRef = useRef(null);

  const SITE = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' };

  /** Turn what Claude or the page gave back into a preview, or say what is missing. */
  const showRead = (page, { sourceUrl = '', fallback }) => {
    if (!page?.recipe?.name) {
      setLinkProblem(fallback);
      return;
    }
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
    setLinkProblem('');
    setReading(true);
    try {
      await work();
    } catch (err) {
      setLinkProblem(err.message || 'That could not be read.');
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
          ? `${site || 'That site'} won’t show its caption to KitchenHub. ${
              page.social === 'facebook'
                ? 'In Facebook, tap “See more”, press and hold the caption and choose Copy, then tap “Paste copied caption” below. A screenshot works too.'
                : 'Share a screenshot of the post or paste its caption below.'
            } Nothing is downloaded.`
          : site
            ? `No recipe in that ${site} post’s caption. If the recipe is in the video, share a screenshot of it below.`
            : 'No recipe was found on that page. Copy the recipe’s text and use “Paste a recipe”.',
      });
    });

  const readLink = (event) => {
    event.preventDefault();
    return readLinkAt(link);
  };

  const readCaption = (event) => {
    event.preventDefault();
    return run(async () =>
      showRead(await recipeFromText(caption, link.trim()), {
        sourceUrl: link.trim(),
        fallback: 'No recipe in that text. Include the ingredients and the steps.',
      })
    );
  };

  /** One tap: read the caption the cook just copied (Facebook hides it from us). */
  const readCopiedCaption = () =>
    run(async () => {
      let copied = '';
      try {
        copied = (await navigator.clipboard.readText()) || '';
      } catch {
        throw new Error(
          'KitchenHub could not read your clipboard. Paste the caption into the box instead.'
        );
      }
      setCaption(copied);
      showRead(await recipeFromText(copied, link.trim()), {
        sourceUrl: link.trim(),
        fallback:
          'The copied text has no recipe in it. Copy the caption (ingredients and steps) and try again.',
      });
    });

  const readScreenshot = (file) =>
    run(async () =>
      showRead(await recipeFromImage(file), {
        fallback:
          'No recipe could be read in that picture. Try a screenshot of the caption or the recipe on screen.',
      })
    );

  const save = async () => {
    const outcome = await commit();
    if (outcome?.success && outcome.imported) onImported?.(outcome);
  };

  useEffect(() => {
    if (show) {
      setTab(initialLink || initialImage ? IMPORT_TABS.link : initialTab);
      setText(initialText);
      if (initialLink) {
        setLink(initialLink);
        readLinkAt(initialLink);
      }
    } else {
      setCaption('');
      reset();
      setCopied(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, initialTab, initialText, initialLink, reset]);

  // A screenshot can arrive a moment after the sheet opens (read from the cache).
  useEffect(() => {
    if (show && initialImage) readScreenshot(initialImage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, initialImage]);

  const switchTab = (key) => {
    if (committing) return;
    reset();
    setTab(key);
  };

  const handleFiles = (event) => {
    const { files } = event.target;
    if (files?.length) prepareFiles(files);
  };

  const handleCopyFormat = async () => {
    setCopied(await copyText(RECIPE_FORMAT_PROMPT));
  };

  const done = Boolean(result?.success);
  const readyCount = plan?.ready.length ?? 0;
  const missingSteps = plan?.ready.filter((r) => r.missingSteps) ?? [];
  const singleId = done && result.ids?.length === 1 ? result.ids[0] : null;

  const summary = plan && !preparing && (
    <>
      <Alert variant={readyCount > 0 ? 'info' : 'secondary'} className="mb-3">
        <strong>{plural(readyCount, 'recipe')}</strong> ready to import.
        {plan.duplicates.length > 0 && (
          <>
            {' '}
            {plural(plan.duplicates.length, 'recipe')} already in your library will be skipped
            {plan.duplicates.length <= 3 && <> ({plan.duplicates.map((d) => d.name).join(', ')})</>}
            .
          </>
        )}
        {plan.problems.length > 0 && (
          <>
            {' '}
            {plural(plan.problems.length, tab === IMPORT_TABS.paste ? 'part' : 'file')} couldn’t be
            read.
          </>
        )}
      </Alert>

      {missingSteps.length > 0 && (
        <Alert variant="warning" className="mb-3">
          No steps found for {missingSteps.map((r) => r.name).join(', ')}. It will be imported with
          a reminder to add them.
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
                {' '}
                · {plural(r.document.ingredients.length, 'ingredient')}
                {!r.missingSteps && <> · {plural(r.document.instructions.length, 'step')}</>}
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
        <Modal.Title id="recipe-import-title">Import recipes</Modal.Title>
      </Modal.Header>

      <Modal.Body>
        {done ? (
          <div className="text-center py-3">
            <CheckCircle
              size={40}
              className="mb-2"
              style={{ color: 'var(--mkh-success, #198754)' }}
            />
            <p className="mb-1 fw-semibold">
              {plural(result.imported, 'recipe')} added to your library.
            </p>
            {tab === IMPORT_TABS.pestle && (
              <p className="text-muted mb-0">
                They’re tagged <strong>pestle</strong> so you can filter to them.
              </p>
            )}
          </div>
        ) : (
          <Tabs
            activeKey={tab}
            onSelect={switchTab}
            className="mb-3"
            fill
            mountOnEnter
            unmountOnExit
          >
            <Tab eventKey={IMPORT_TABS.paste} title="Paste a recipe" disabled={committing}>
              <p className="text-muted small mb-2">
                Paste a recipe from ChatGPT, Claude or anywhere else. For the cleanest result, copy
                the format below and send it to the assistant with your request — or after it, as
                “rewrite that recipe in this format”.
              </p>

              <div className="d-flex gap-2 flex-wrap mb-2">
                <Button
                  variant="outline-secondary"
                  size="sm"
                  className="d-flex align-items-center gap-1"
                  onClick={handleCopyFormat}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? 'Format copied' : 'Copy format for ChatGPT / Claude'}
                </Button>
              </div>

              <details className="small mb-3">
                <summary>Show the format</summary>
                <pre
                  className="mt-2 mb-0 p-2"
                  style={{
                    whiteSpace: 'pre-wrap',
                    background: 'var(--mkh-bg-subtle, #f6f6f6)',
                    borderRadius: 'var(--mkh-radius-md, 6px)',
                    fontSize: '0.8rem',
                  }}
                >
                  {RECIPE_FORMAT_PROMPT}
                </pre>
              </details>

              <Form.Group controlId="recipe-import-text" className="mb-2">
                <Form.Label className="visually-hidden">Recipe text</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={8}
                  placeholder={
                    '# Recipe name\n\n## Ingredients\n* 1 cup rice\n\n## Instructions\n1. Cook the rice.'
                  }
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (plan || error) reset();
                  }}
                  disabled={committing}
                />
              </Form.Group>

              <div className="d-flex justify-content-end mb-3">
                <Button
                  variant="outline-primary"
                  size="sm"
                  onClick={() => prepareText(text)}
                  disabled={!text.trim() || committing}
                >
                  Preview
                </Button>
              </div>

              {error && <Alert variant="danger">{error}</Alert>}
              {summary}
            </Tab>

            <Tab eventKey={IMPORT_TABS.link} title="From a link" disabled={committing}>
              <p className="text-muted small mb-2">
                Paste the address of a recipe page. Its photo comes along as the cover.
              </p>
              <Form onSubmit={readLink} className="d-flex gap-2 mb-3">
                <Form.Control
                  type="url"
                  inputMode="url"
                  aria-label="Recipe page address"
                  placeholder="https://…"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  disabled={reading || committing}
                />
                <Button
                  type="submit"
                  variant="outline-primary"
                  disabled={!link.trim() || reading || committing}
                >
                  {reading ? <Spinner size="sm" /> : 'Read'}
                </Button>
              </Form>
              {(linkProblem || error) && <Alert variant="warning">{linkProblem || error}</Alert>}
              {!plan && (
                <>
                  <p className="text-muted small mb-1">
                    Instagram or Facebook reel? Share it to KitchenHub from the share sheet, or give
                    it a screenshot or its caption. The video is never downloaded.
                  </p>
                  <Form onSubmit={readCaption} className="mb-2">
                    <Form.Control
                      as="textarea"
                      rows={3}
                      aria-label="Caption text"
                      placeholder="Paste the caption here…"
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      disabled={reading || committing}
                      className="mb-2"
                    />
                    <div className="d-flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline-primary"
                        size="sm"
                        onClick={readCopiedCaption}
                        disabled={reading || committing}
                      >
                        Paste copied caption
                      </Button>
                      <Button
                        type="submit"
                        variant="outline-primary"
                        size="sm"
                        disabled={caption.trim().length < 40 || reading || committing}
                      >
                        Read caption
                      </Button>
                      <Button
                        type="button"
                        variant="outline-secondary"
                        size="sm"
                        onClick={() => shotRef.current?.click()}
                        disabled={reading || committing}
                      >
                        Read a screenshot
                      </Button>
                      <input
                        ref={shotRef}
                        type="file"
                        accept="image/*"
                        hidden
                        aria-label="Screenshot of a recipe"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) readScreenshot(file);
                        }}
                      />
                    </div>
                  </Form>
                </>
              )}
              {summary}
            </Tab>

            <Tab eventKey={IMPORT_TABS.pestle} title="Pestle export" disabled={committing}>
              <p className="text-muted">
                In Pestle, use <strong>Export all</strong> and choose the .zip it gives you. You can
                also pick individual .md recipe files.
              </p>

              <Form.Group controlId="pestle-import-file" className="mb-3">
                <Form.Label className="visually-hidden">Pestle export</Form.Label>
                <Form.Control
                  ref={inputRef}
                  type="file"
                  accept=".zip,.md,.markdown,application/zip,text/markdown"
                  multiple
                  onChange={handleFiles}
                  disabled={preparing || committing}
                />
              </Form.Group>

              {preparing && (
                <div className="d-flex align-items-center gap-2 text-muted">
                  <Spinner size="sm" /> Reading recipes…
                </div>
              )}

              {error && <Alert variant="danger">{error}</Alert>}
              {summary}
            </Tab>
          </Tabs>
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
              {committing ? 'Importing…' : `Import ${readyCount || ''}`.trim()}
            </Button>
          </>
        )}
      </Modal.Footer>
    </Modal>
  );
};

export default RecipeImportModal;
