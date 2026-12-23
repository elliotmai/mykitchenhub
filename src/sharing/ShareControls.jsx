// src/sharing/ShareControls.jsx
// Sharing, for the household: a link anyone can open to join (copy it, or
// make a new one that stops the old), an emailed invite, and the people it's
// shared with (view only or can edit, and remove). For event partners
// (kind 'partner') or one event's guests (kind 'event').

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button } from 'react-bootstrap';
import { Copy, Link2, Mail, X } from 'lucide-react';

import { inviteByEmail, joinUrl, setSharing, shareLink, sharingPeople } from '../backend/sharing';
import './ShareControls.css';

const ShareControls = ({ kind, eventId = '', what }) => {
  const [link, setLink] = useState('');
  const [people, setPeople] = useState([]);
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');

  const load = useCallback(async () => {
    try {
      setPeople(await sharingPeople(kind, eventId));
    } catch (err) {
      setProblem(err.message);
    }
  }, [kind, eventId]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (work, done) => {
    setProblem('');
    setNote('');
    try {
      const out = await work();
      if (done) setNote(done(out));
      await load();
    } catch (err) {
      setProblem(err.message || 'Something went wrong.');
    }
  };

  const makeLink = (reset) =>
    act(
      async () => {
        const token = await shareLink(kind, eventId, reset);
        setLink(joinUrl(token));
      },
      () => (reset ? 'New link made. The old one no longer works.' : '')
    );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setNote('Link copied.');
    } catch {
      setNote('Select the link and copy it.');
    }
  };

  return (
    <div className="share">
      <p>
        People who open the link and sign in with a Hive account (or make one) can {what}. They
        don’t join your household.
      </p>
      {link ? (
        <div className="share__row">
          <input
            className="form-control"
            readOnly
            value={link}
            aria-label="Invite link"
            onFocus={(e) => e.target.select()}
          />
          <Button onClick={copy}>
            <Copy size={18} aria-hidden="true" /> Copy
          </Button>
        </div>
      ) : (
        <Button className="share__link" onClick={() => makeLink(false)}>
          <Link2 size={18} aria-hidden="true" /> Get the invite link
        </Button>
      )}
      {link && (
        <button type="button" className="share__again" onClick={() => makeLink(true)}>
          Make a new link and stop the old one
        </button>
      )}
      <form
        className="share__row"
        onSubmit={(e) => {
          e.preventDefault();
          act(
            () => inviteByEmail(kind, eventId, email),
            (addr) => {
              setEmail('');
              return `Invited ${addr}. They’re added when they sign in with that email.`;
            }
          );
        }}
      >
        <input
          className="form-control"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
          aria-label="Invite by email"
        />
        <Button type="submit" variant="outline-secondary" disabled={!email.includes('@')}>
          <Mail size={18} aria-hidden="true" /> Invite
        </Button>
      </form>
      {people.length > 0 && (
        <>
          <h3>Shared with</h3>
          <ul className="share__people">
            {people.map((p) => (
              <li key={p.user_id || p.email}>
                <span>
                  {p.name || p.email}
                  {p.pending && <small>Invited, not joined yet</small>}
                </span>
                <select
                  className="form-select"
                  value={p.can_edit ? 'edit' : 'view'}
                  onChange={(e) =>
                    act(() => setSharing(kind, eventId, p, { canEdit: e.target.value === 'edit' }))
                  }
                  aria-label={`What ${p.name || p.email} can do`}
                >
                  <option value="edit">Can edit</option>
                  <option value="view">View only</option>
                </select>
                <button
                  type="button"
                  aria-label={`Remove ${p.name || p.email}`}
                  onClick={() => act(() => setSharing(kind, eventId, p, { remove: true }))}
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {note && (
        <p role="status" className="share__note">
          {note}
        </p>
      )}
      {problem && (
        <Alert variant="warning" className="mb-0">
          {problem}
        </Alert>
      )}
    </div>
  );
};

export default ShareControls;
