// src/components/Settings/ProfileSettings.jsx
// Settings, Profile: your name, and the number alerts can be texted to.

import React, { useState } from 'react';
import { Alert, Button, Form } from 'react-bootstrap';

import { useAuth } from '../../hooks/useAuth';

/** @param {boolean} [nameOnly] - for an event partner, who gets no food alerts */
const ProfileSettings = ({ nameOnly = false }) => {
  const { user, userProfile, updateUserProfile } = useAuth();
  const [displayName, setDisplayName] = useState(
    userProfile?.displayName || user?.displayName || ''
  );
  const [phoneNumber, setPhoneNumber] = useState(userProfile?.preferences?.phoneNumber || '');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setStatus(null);
    const result = await updateUserProfile(
      nameOnly
        ? { displayName }
        : { displayName, preferences: { ...userProfile?.preferences, phoneNumber } }
    );
    setSaving(false);
    setStatus(
      result.success
        ? { variant: 'success', text: 'Saved.' }
        : { variant: 'danger', text: result.error }
    );
  };

  return (
    <Form onSubmit={save}>
      <Form.Group className="mb-3" controlId="profile-name">
        <Form.Label>Name</Form.Label>
        <Form.Control
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Your name"
          autoComplete="name"
        />
      </Form.Group>
      {!nameOnly && (
        <Form.Group className="mb-3" controlId="profile-phone">
          <Form.Label>Phone number</Form.Label>
          <Form.Control
            type="tel"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="+1 (555) 000-0000"
            autoComplete="tel"
          />
          <Form.Text>For text alerts about food that is about to go off.</Form.Text>
        </Form.Group>
      )}
      {status && (
        <Alert variant={status.variant} role="status">
          {status.text}
        </Alert>
      )}
      <Button type="submit" disabled={saving}>
        {saving ? 'Saving…' : 'Save'}
      </Button>
    </Form>
  );
};

export default ProfileSettings;
