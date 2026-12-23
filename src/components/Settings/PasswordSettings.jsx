// src/components/Settings/PasswordSettings.jsx
// Settings, Password: change the one you sign in with.

import React, { useState } from 'react';
import { Alert, Button, Form } from 'react-bootstrap';

import { useAuth } from '../../hooks/useAuth';

const EMPTY = { current: '', next: '', again: '' };

const PasswordSettings = () => {
  const { updateUserPassword } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);

  const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.value }));
  const fail = (text) => setStatus({ variant: 'danger', text });

  const save = async (event) => {
    event.preventDefault();
    if (form.next.length < 6) return fail('Use at least 6 characters for the new password.');
    if (form.next !== form.again) return fail('The two new passwords don’t match.');

    setSaving(true);
    setStatus(null);
    const result = await updateUserPassword(form.current, form.next);
    setSaving(false);
    if (!result.success) return fail(result.error);
    setForm(EMPTY);
    return setStatus({ variant: 'success', text: 'Your password is changed.' });
  };

  return (
    <Form onSubmit={save}>
      <Form.Group className="mb-3" controlId="password-current">
        <Form.Label>Password now</Form.Label>
        <Form.Control
          type="password"
          value={form.current}
          onChange={set('current')}
          autoComplete="current-password"
          required
        />
      </Form.Group>
      <Form.Group className="mb-3" controlId="password-new">
        <Form.Label>New password</Form.Label>
        <Form.Control
          type="password"
          value={form.next}
          onChange={set('next')}
          autoComplete="new-password"
          required
        />
        <Form.Text>At least 6 characters.</Form.Text>
      </Form.Group>
      <Form.Group className="mb-3" controlId="password-again">
        <Form.Label>New password again</Form.Label>
        <Form.Control
          type="password"
          value={form.again}
          onChange={set('again')}
          autoComplete="new-password"
          required
        />
      </Form.Group>
      {status && (
        <Alert variant={status.variant} role="status">
          {status.text}
        </Alert>
      )}
      <Button type="submit" disabled={saving}>
        {saving ? 'Changing…' : 'Change it'}
      </Button>
    </Form>
  );
};

export default PasswordSettings;
