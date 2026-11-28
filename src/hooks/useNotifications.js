// src/hooks/useNotifications.js
// In-app notifications — roadmap 6.2.
//
// The daily waste-alert function writes here whether or not an SMS went out,
// so the alerts are useful even with no SMS provider configured. Documents
// live at users/{uid}/notifications/{notificationId}.

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  limit as limitTo,
  updateDoc,
  writeBatch,
} from '../backend/firestore';

import { db } from '../services/firebase';
import { useAuth } from './useAuth';
import { friendlyError } from '../utils/firebaseErrors';

/** How many notifications to keep on screen. */
export const NOTIFICATION_PAGE_SIZE = 25;

/**
 * A notification older than this is hidden. The daily alert function deletes
 * them on its next run (ALERT_LIFESPAN_DAYS in
 * functions/src/wasteAlerts/sendDailyWasteAlerts.js — keep the two equal);
 * hiding them here means a week-old alert never shows in between.
 */
export const NOTIFICATION_LIFESPAN_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Firestore Timestamp, Date or ISO string → milliseconds, or NaN. */
const createdAtMs = (value) => {
  if (!value) return NaN;
  const date = value?.toDate ? value.toDate() : new Date(value);
  return date.getTime();
};

/** Whether a notification is still inside its week. One with no date is kept. */
export const isWithinLifespan = (notification, now = Date.now()) => {
  const ms = createdAtMs(notification?.createdAt);
  return Number.isNaN(ms) || now - ms < NOTIFICATION_LIFESPAN_DAYS * DAY_MS;
};

const useNotifications = ({ type = null, max = NOTIFICATION_PAGE_SIZE } = {}) => {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!user?.uid) {
      setNotifications([]);
      setLoading(false);
      return;
    }

    const ref = collection(db, 'users', user.uid, 'notifications');
    const q = query(ref, orderBy('createdAt', 'desc'), limitTo(max));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setNotifications(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
        setError(null);
      },
      (err) => {
        console.error('Error fetching notifications:', err);
        setError(friendlyError(err, { action: 'load your alerts' }));
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user?.uid, max]);

  const visible = useMemo(() => {
    const now = Date.now();
    return notifications.filter((n) => (!type || n.type === type) && isWithinLifespan(n, now));
  }, [notifications, type]);

  const unreadCount = useMemo(() => visible.filter((n) => !n.read).length, [visible]);

  const markAsRead = useCallback(
    async (notificationId) => {
      if (!user?.uid) return { success: false, error: 'Not authenticated' };
      try {
        await updateDoc(doc(db, 'users', user.uid, 'notifications', notificationId), {
          read: true,
        });
        return { success: true };
      } catch (err) {
        console.error('Error marking notification read:', err);
        return { success: false, error: friendlyError(err, { action: 'mark that as read' }) };
      }
    },
    [user?.uid]
  );

  const dismiss = useCallback(
    async (notificationId) => {
      if (!user?.uid) return { success: false, error: 'Not authenticated' };
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'notifications', notificationId));
        return { success: true };
      } catch (err) {
        console.error('Error dismissing notification:', err);
        return { success: false, error: friendlyError(err, { action: 'dismiss that alert' }) };
      }
    },
    [user?.uid]
  );

  /** Delete every notification on screen, in one go. */
  const clearAll = useCallback(async () => {
    if (!user?.uid) return { success: false, error: 'Not authenticated' };
    if (visible.length === 0) return { success: true };
    try {
      const batch = writeBatch(db);
      for (const n of visible) batch.delete(doc(db, 'users', user.uid, 'notifications', n.id));
      await batch.commit();
      return { success: true };
    } catch (err) {
      console.error('Error clearing notifications:', err);
      return { success: false, error: friendlyError(err, { action: 'clear your alerts' }) };
    }
  }, [user?.uid, visible]);

  return { notifications: visible, loading, error, unreadCount, markAsRead, dismiss, clearAll };
};

export default useNotifications;
