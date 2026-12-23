// src/components/HelloFresh/PhotoImport.jsx
// Point your phone at the recipe card and let Claude Vision read it.

import React, { useRef, useState } from 'react';
import { Alert, Button, Spinner } from 'react-bootstrap';
import { Camera, RefreshCw } from 'lucide-react';

import { SUPPORTED_IMAGE_TYPES } from '../../services/helloFreshApi';

/**
 * When the AI cannot read a photo the cook needs to know what to change, not
 * that a request failed. Each code maps to something they can actually do.
 */
const RECOVERY_HINTS = {
  'unreadable-image': [
    'Lay the card flat and fill the frame with it.',
    'Turn on more light, and avoid glare from a flash.',
    'Photograph one side of the card at a time.',
  ],
  'vision-not-configured': ['Use “Enter it by hand” below, or paste the recipe link instead.'],
  'vision-request-failed': ['The AI service is having a moment. Try again shortly.'],
  network: ['Check your connection and try again.'],
  offline: ['You are offline. Reconnect and try again.'],
  'not-configured': ['Use “Enter it by hand” below, or paste the recipe link instead.'],
};

const PhotoImport = ({ onImport, onManualEntry, importing = false, error = null }) => {
  const fileInputRef = useRef(null);
  const [preview, setPreview] = useState(null);
  const [fileName, setFileName] = useState('');

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    // Let the same card be re-picked after a failure.
    event.target.value = '';
    if (!file) return;

    setFileName(file.name);
    setPreview(URL.createObjectURL(file));
    await onImport(file);
  };

  const openPicker = () => fileInputRef.current?.click();

  const hints = error ? (RECOVERY_HINTS[error.code] ?? RECOVERY_HINTS['unreadable-image']) : [];

  return (
    <div className="hellofresh__way">
      <p>
        Photograph the front of the recipe card and Claude reads the ingredients and steps off it.
        You check everything before it is saved.
      </p>

      {preview && (
        <img
          src={preview}
          alt={fileName ? `Preview of ${fileName}` : 'Recipe card preview'}
          className="hellofresh__preview"
        />
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept={SUPPORTED_IMAGE_TYPES.join(',')}
        capture="environment"
        className="d-none"
        onChange={handleFile}
        data-testid="photo-input"
        aria-label="Recipe card photo"
      />

      <div className="hellofresh__acts">
        <Button onClick={openPicker} disabled={importing}>
          {importing ? (
            <>
              <Spinner animation="border" size="sm" role="status" aria-hidden="true" />
              Reading the card…
            </>
          ) : (
            <>
              {preview ? <RefreshCw size={18} /> : <Camera size={18} />}
              {preview ? 'Try another photo' : 'Take or choose a photo'}
            </>
          )}
        </Button>

        <Button variant="outline-secondary" onClick={onManualEntry} disabled={importing}>
          Enter it by hand
        </Button>
      </div>

      {error && (
        <Alert variant="warning" className="mb-0">
          <div className="fw-semibold">{error.message}</div>

          {error.details?.length > 0 && (
            <ul className="mb-0 mt-2 small">
              {error.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}

          {hints.length > 0 && (
            <>
              <div className="small fw-semibold mt-2">What usually helps:</div>
              <ul className="mb-0 small">
                {hints.map((hint) => (
                  <li key={hint}>{hint}</li>
                ))}
              </ul>
            </>
          )}
        </Alert>
      )}
    </div>
  );
};

export default PhotoImport;
