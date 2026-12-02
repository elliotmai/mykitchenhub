/**
 * The nightly waste alert sweep.
 *
 * The database is a recording fake so the tests can assert on
 * *what* was written to *which* path without an emulator, the clock is
 * injected, and the SMS client is a jest.fn() — nothing here can send a real
 * text or cost money.
 */

let writes;
let deletes;
let inventories;
let queries;

/** A chainable Firestore fake that records every set() by path. */
const makeDb = (users = [], inventoryByUser = {}, notificationsByUser = {}) => {
  inventories = inventoryByUser;

  const docSnapshot = (id, data) => ({ id, data: () => data, exists: true });

  const inventoryQuery = (uid) => {
    const chain = {
      // Recorded and actually applied: a fake that ignored the bound would let
      // a wrong cutoff pass every assertion below.
      where: (field, op, value) => {
        queries.push({ uid, field, op, value });
        return chain;
      },
      orderBy: () => chain,
      limit: () => chain,
      get: async () => {
        const bound = queries.filter((q) => q.uid === uid && q.field === 'expiresAt').pop();
        const items = (inventories[uid] ?? []).filter(
          (item) => !bound || !item.expiresAt || item.expiresAt <= bound.value
        );
        return { docs: items.map(({ id, ...data }) => docSnapshot(id, data)), size: items.length };
      },
    };
    return chain;
  };

  const notificationDoc = (path) => ({
    __path: path,
    set: jest.fn(async (data) => {
      writes.push({ path, data });
    }),
    delete: jest.fn(async () => {
      deletes.push(path);
    }),
  });

  // The notifications already stored, filtered for real so a wrong cutoff
  // shows up as the wrong documents deleted.
  const notificationsCollection = (base, uid) => {
    const filters = [];
    const chain = {
      doc: (id) => notificationDoc(`${base}/${id}`),
      where: (field, op, value) => {
        filters.push({ field, op, value });
        return chain;
      },
      get: async () => {
        const stored = (notificationsByUser[uid] ?? []).filter((n) =>
          filters.every(({ field, op, value }) => (op === '<' ? n[field] < value : true))
        );
        return {
          docs: stored.map(({ id, ...data }) => docSnapshot(id, data)),
          size: stored.length,
        };
      },
    };
    return chain;
  };

  return {
    collection: (name) => ({
      get: async () => ({
        docs: users.map(({ id, ...data }) => docSnapshot(id, data)),
        size: users.length,
      }),
      doc: (uid) => ({
        collection: (sub) =>
          sub === 'inventory'
            ? inventoryQuery(uid)
            : notificationsCollection(`${name}/${uid}/${sub}`, uid),
      }),
    }),
  };
};

const {
  runDailyWasteAlerts,
  wantsWasteAlerts,
  endOfWindow,
  isoDay,
  ALERT_LIFESPAN_DAYS,
  ALERT_TIME_ZONE,
  ALERT_WINDOW_DAYS,
  NOTIFICATION_TYPE,
  expiryCutoff,
  isAlertHour,
} = require('../sendDailyWasteAlerts');

const NOW = new Date('2026-08-14T13:00:00Z');

const user = (id, preferences) => ({ id, preferences });

const alertingUser = (id = 'user-1', overrides = {}) =>
  user(id, {
    smsAlerts: { enabled: false, phoneNumber: '', time: '09:00' },
    notifications: { expiringSoon: true },
    ...overrides,
  });

const expiringItem = (id, name, iso) => ({
  id,
  name,
  quantity: 1,
  expiresAt: new Date(iso),
});

/** An SMS sender that never touches the network. */
const mockSender = (result = { sent: true, skipped: false, reason: null }) =>
  jest.fn(async () => result);

beforeEach(() => {
  writes = [];
  deletes = [];
  queries = [];
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

const notificationFor = (uid) =>
  writes.find((w) => w.path.startsWith(`users/${uid}/notifications/`));

describe('wantsWasteAlerts', () => {
  it('says yes by default — a new account gets its alerts', () => {
    expect(wantsWasteAlerts({})).toBe(true);
  });

  it('says no when the cook has switched in-app alerts off and wants no texts', () => {
    expect(wantsWasteAlerts({ notifications: { expiringSoon: false } })).toBe(false);
  });

  it('still says yes when they want texts but not the in-app list', () => {
    expect(
      wantsWasteAlerts({
        notifications: { expiringSoon: false },
        smsAlerts: { enabled: true },
      })
    ).toBe(true);
  });
});

describe('the alert window', () => {
  it('runs to the end of the last day, not to this time of day N days out', () => {
    // At a 9 AM run a rolling "now + 3 × 24h" cutoff stops at 9 AM three days
    // later, so food going off that evening never reaches the query — while
    // the wording, which counts calendar days, would have called it
    // "in 3 days" had it arrived.
    const cutoff = endOfWindow(new Date('2026-08-14T09:00:00'), 3);

    expect(cutoff.getFullYear()).toBe(2026);
    expect(cutoff.getMonth()).toBe(7);
    expect(cutoff.getDate()).toBe(17);
    expect(cutoff.getHours()).toBe(23);
    expect(cutoff.getMinutes()).toBe(59);
  });

  it('asks Firestore for that cutoff', async () => {
    const db = makeDb([alertingUser()], { 'user-1': [] });

    await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), env: {} });

    const bound = queries.find((q) => q.field === 'expiresAt');
    expect(bound.op).toBe('<=');
    expect(bound.value).toEqual(endOfWindow(NOW, ALERT_WINDOW_DAYS));
  });

  it('reaches food expiring late on the last day of the window', async () => {
    const db = makeDb([alertingUser()], {
      // NOW is 2026-08-14; three days out is the 17th, late in the evening.
      'user-1': [expiringItem('item-1', 'spinach', '2026-08-17T22:00:00')],
    });

    const summary = await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), env: {} });

    expect(summary.usersAlerted).toBe(1);
  });

  it('leaves food beyond the window alone', async () => {
    const db = makeDb([alertingUser()], {
      'user-1': [expiringItem('item-1', 'rice', '2026-09-30T12:00:00')],
    });

    const summary = await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), env: {} });

    expect(summary.usersAlerted).toBe(0);
  });
});

describe('the schedule', () => {
  it('counts days in the timezone it is scheduled in', () => {
    // Not UTC. The function runs in UTC, so at the 9 AM New York firing an
    // item stamped for 23:00 that evening is already the next UTC day — the
    // text said "tomorrow" beside a card correctly reading "Expires today".
    expect(ALERT_TIME_ZONE).toBe('America/New_York');

    // Netlify schedules in UTC: the job fires at 13:00 and 14:00 UTC and runs
    // in whichever is 9 AM in New York, using the same constant the day
    // arithmetic counts in, never its own hardcoded copy.
    expect(isAlertHour(new Date('2026-01-15T14:00:00Z'))).toBe(true); // EST
    expect(isAlertHour(new Date('2026-01-15T13:00:00Z'))).toBe(false);
    expect(isAlertHour(new Date('2026-07-15T13:00:00Z'))).toBe(true); // EDT
    expect(isAlertHour(new Date('2026-07-15T14:00:00Z'))).toBe(false);
    const source = require('fs').readFileSync(
      require('path').join(__dirname, '../../../../netlify/functions/daily-waste-alerts.mjs'),
      'utf8'
    );
    expect(source).toMatch(/isAlertHour\(/);
    expect(source).toMatch(/schedule: '0 13,14 \* \* \*'/);
  });

  it('needs a database', async () => {
    await expect(runDailyWasteAlerts({})).rejects.toThrow('needs a database');
  });

  it('names the notification for the cook’s day, not the server’s', () => {
    // 01:30 UTC on the 15th is still 21:30 on the 14th in New York.
    expect(isoDay(new Date('2026-08-15T01:30:00Z'))).toBe('2026-08-14');
    expect(isoDay(new Date('2026-08-14T13:00:00Z'))).toBe('2026-08-14');
  });
});

describe('runDailyWasteAlerts', () => {
  it('writes an in-app notification even with no SMS provider configured', async () => {
    const db = makeDb([alertingUser()], {
      'user-1': [expiringItem('item-1', 'spinach', '2026-08-14T18:00:00Z')],
    });
    const send = mockSender();

    const summary = await runDailyWasteAlerts({ db, now: NOW, send, env: {} });

    expect(summary).toMatchObject({ usersAlerted: 1, notificationsWritten: 1, smsSent: 0 });
    const notification = notificationFor('user-1');
    expect(notification.data).toMatchObject({
      type: NOTIFICATION_TYPE,
      read: false,
      channel: 'in-app',
      itemIds: ['item-1'],
      itemCount: 1,
    });
    expect(notification.data.body).toContain('spinach');
    // The cook did not ask for texts, so none was attempted.
    expect(send).not.toHaveBeenCalled();
  });

  it('sends the alert to the cook’s phone through Hive when a phone sender is given', async () => {
    const db = makeDb([alertingUser()], {
      'user-1': [expiringItem('item-1', 'spinach', '2026-08-14T18:00:00Z')],
    });
    const push = jest.fn(async () => ({ sent: true }));

    const summary = await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), push, env: {} });

    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][0]).toMatchObject({ uid: 'user-1' });
    expect(push.mock.calls[0][0].message).toContain('spinach');
    expect(summary.pushed).toBe(1);
    expect(notificationFor('user-1').data.channel).toBe('phone');
  });

  it('still writes the in-app alert when the phone sender throws', async () => {
    const db = makeDb([alertingUser()], {
      'user-1': [expiringItem('item-1', 'spinach', '2026-08-14T18:00:00Z')],
    });
    const push = jest.fn(async () => { throw new Error('down'); });

    const summary = await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), push, env: {} });

    expect(summary).toMatchObject({ pushed: 0, notificationsWritten: 1, errors: 0 });
    expect(notificationFor('user-1').data.channel).toBe('in-app');
  });

  it('uses a date-derived id so a re-run updates rather than duplicates', async () => {
    const db = makeDb([alertingUser()], {
      'user-1': [expiringItem('item-1', 'spinach', '2026-08-14T18:00:00Z')],
    });

    await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), env: {} });

    expect(notificationFor('user-1').path).toBe(
      'users/user-1/notifications/waste-alert-2026-08-14'
    );
  });

  it('texts the cooks who asked for texts', async () => {
    const db = makeDb(
      [alertingUser('user-1', { smsAlerts: { enabled: true, phoneNumber: '+15551234567' } })],
      { 'user-1': [expiringItem('item-1', 'spinach', '2026-08-14T18:00:00Z')] }
    );
    const send = mockSender();

    const summary = await runDailyWasteAlerts({ db, now: NOW, send, env: {} });

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBe('+15551234567');
    expect(send.mock.calls[0][1]).toContain('spinach');
    expect(summary.smsSent).toBe(1);
    expect(notificationFor('user-1').data.channel).toBe('sms');
  });

  it('records why a text did not go out, and still writes the in-app alert', async () => {
    const db = makeDb(
      [alertingUser('user-1', { smsAlerts: { enabled: true, phoneNumber: '+15551234567' } })],
      { 'user-1': [expiringItem('item-1', 'spinach', '2026-08-14T18:00:00Z')] }
    );
    const send = mockSender({ sent: false, skipped: true, reason: 'not-configured' });

    const summary = await runDailyWasteAlerts({ db, now: NOW, send, env: {} });

    expect(summary).toMatchObject({ smsSent: 0, smsSkipped: 1, notificationsWritten: 1 });
    expect(notificationFor('user-1').data).toMatchObject({
      channel: 'in-app',
      smsStatus: 'not-configured',
    });
  });

  it('leaves alone the cooks who have nothing expiring', async () => {
    const db = makeDb([alertingUser()], { 'user-1': [] });

    const summary = await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), env: {} });

    expect(summary).toMatchObject({ usersChecked: 1, usersAlerted: 0, notificationsWritten: 0 });
    expect(writes).toEqual([]);
  });

  it('respects a cook who has turned every alert off', async () => {
    const db = makeDb(
      [
        user('user-1', {
          notifications: { expiringSoon: false },
          smsAlerts: { enabled: false },
        }),
      ],
      { 'user-1': [expiringItem('item-1', 'spinach', '2026-08-14T18:00:00Z')] }
    );

    const summary = await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), env: {} });

    expect(summary.usersAlerted).toBe(0);
    expect(writes).toEqual([]);
  });

  it('ignores items that have been used up', async () => {
    const db = makeDb([alertingUser()], {
      'user-1': [
        { ...expiringItem('item-1', 'spinach', '2026-08-14T18:00:00Z'), quantity: 0 },
        expiringItem('item-2', 'milk', '2026-08-15T09:00:00Z'),
      ],
    });

    await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), env: {} });

    expect(notificationFor('user-1').data.itemIds).toEqual(['item-2']);
  });

  it('ignores items with no expiry date at all', async () => {
    const db = makeDb([alertingUser()], {
      'user-1': [{ id: 'item-1', name: 'salt', quantity: 1, expiresAt: null }],
    });

    const summary = await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), env: {} });

    expect(summary.usersAlerted).toBe(0);
  });

  it('keeps going when one account is broken', async () => {
    const db = makeDb([alertingUser('user-1'), alertingUser('user-2')], {
      'user-2': [expiringItem('item-1', 'spinach', '2026-08-14T18:00:00Z')],
    });

    // Poison the first user's inventory read.
    const original = db.collection;
    db.collection = (name) => {
      const ref = original(name);
      return {
        ...ref,
        doc: (uid) =>
          uid === 'user-1'
            ? {
                collection: () => ({
                  where: () => {
                    throw new Error('index missing');
                  },
                }),
              }
            : ref.doc(uid),
      };
    };

    const summary = await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), env: {} });

    expect(summary.errors).toBe(1);
    expect(summary.notificationsWritten).toBe(1);
    expect(notificationFor('user-2')).toBeDefined();
  });

  it('alerts every cook who needs one', async () => {
    const db = makeDb([alertingUser('user-1'), alertingUser('user-2')], {
      'user-1': [expiringItem('item-1', 'spinach', '2026-08-14T18:00:00Z')],
      'user-2': [expiringItem('item-2', 'milk', '2026-08-15T09:00:00Z')],
    });

    const summary = await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), env: {} });

    expect(summary).toMatchObject({ usersChecked: 2, usersAlerted: 2, notificationsWritten: 2 });
  });

  it('still writes the in-app alert when the SMS sender throws', async () => {
    // `sendSms` is written never to throw, but if it ever does the failure
    // used to reach the per-user handler, which counted an error and moved on
    // — costing this cook the channel that exists precisely for when texting
    // does not work.
    const db = makeDb(
      [alertingUser('user-1', { smsAlerts: { enabled: true, phoneNumber: '+15551234567' } })],
      { 'user-1': [expiringItem('item-1', 'spinach', '2026-08-14T18:00:00Z')] }
    );
    const send = jest.fn(async () => {
      throw new Error('provider adapter blew up');
    });

    const summary = await runDailyWasteAlerts({ db, now: NOW, send, env: {} });

    expect(summary).toMatchObject({ errors: 0, notificationsWritten: 1, smsSkipped: 1 });
    expect(notificationFor('user-1').data).toMatchObject({
      channel: 'in-app',
      smsStatus: 'sender-threw',
    });
  });

  it('survives an SMS client that resolves with nothing at all', async () => {
    const db = makeDb(
      [alertingUser('user-1', { smsAlerts: { enabled: true, phoneNumber: '+15551234567' } })],
      { 'user-1': [expiringItem('item-1', 'spinach', '2026-08-14T18:00:00Z')] }
    );

    const summary = await runDailyWasteAlerts({
      db,
      now: NOW,
      send: jest.fn(async () => undefined),
      env: {},
    });

    expect(summary).toMatchObject({ errors: 0, notificationsWritten: 1 });
    expect(notificationFor('user-1').data.channel).toBe('in-app');
  });

  it('reaches food expiring late on the last day of the window', async () => {
    // The cutoff used to be "now plus N × 24 hours", so at a 9 AM run an item
    // going off at 6 PM three days out fell outside the query — while
    // `describeTiming`, which counts calendar days, would happily have called
    // it "in 3 days".
    const db = makeDb([alertingUser()], {
      'user-1': [expiringItem('item-1', 'spinach', '2026-08-17T22:00:00Z')],
    });

    const summary = await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), env: {} });

    expect(summary.usersAlerted).toBe(1);
  });

  it('stamps the notification with the run time it was given', async () => {
    const db = makeDb([alertingUser()], {
      'user-1': [expiringItem('item-1', 'spinach', '2026-08-14T18:00:00Z')],
    });

    await runDailyWasteAlerts({ db, now: NOW, send: mockSender(), env: {} });

    expect(notificationFor('user-1').data.createdAt).toBe(NOW.toISOString());
  });
});

describe('the one-week lifespan', () => {
  const daysAgo = (n) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000).toISOString();
  const stored = (id, createdAt, type = NOTIFICATION_TYPE) => ({ id, type, createdAt });

  it('is a week', () => {
    expect(ALERT_LIFESPAN_DAYS).toBe(7);
    expect(expiryCutoff(NOW).toISOString()).toBe(daysAgo(7));
  });

  it('deletes daily alerts more than a week old and keeps the rest', async () => {
    const db = makeDb(
      [alertingUser('user-1')],
      {},
      {
        'user-1': [
          stored('waste-alert-old', daysAgo(8)),
          stored('waste-alert-edge', daysAgo(7)),
          stored('waste-alert-recent', daysAgo(2)),
        ],
      }
    );

    const summary = await runDailyWasteAlerts({ db, now: NOW, send: mockSender() });

    expect(deletes).toEqual(['users/user-1/notifications/waste-alert-old']);
    expect(summary.notificationsExpired).toBe(1);
  });

  it('leaves other kinds of notification alone, however old', async () => {
    const db = makeDb(
      [alertingUser('user-1')],
      {},
      {
        'user-1': [stored('system-1', daysAgo(30), 'system')],
      }
    );

    await runDailyWasteAlerts({ db, now: NOW, send: mockSender() });

    expect(deletes).toEqual([]);
  });

  it('still tidies up for a cook who has switched alerts off', async () => {
    const db = makeDb(
      [user('user-1', { notifications: { expiringSoon: false } })],
      {},
      { 'user-1': [stored('waste-alert-old', daysAgo(10))] }
    );

    await runDailyWasteAlerts({ db, now: NOW, send: mockSender() });

    expect(deletes).toEqual(['users/user-1/notifications/waste-alert-old']);
  });

  it("does not cost anyone today's alert when tidying fails", async () => {
    const db = makeDb([alertingUser('user-1')], {
      'user-1': [expiringItem('i-1', 'milk', '2026-08-14T20:00:00Z')],
    });
    const users = db.collection('users');
    const realDoc = users.doc;
    db.collection = () => ({
      ...users,
      doc: (uid) => {
        const d = realDoc(uid);
        return {
          collection: (sub) => {
            const c = d.collection(sub);
            if (sub !== 'notifications') return c;
            return {
              ...c,
              where: () => ({
                get: async () => {
                  throw new Error('offline');
                },
              }),
            };
          },
        };
      },
    });

    const summary = await runDailyWasteAlerts({ db, now: NOW, send: mockSender() });

    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/Expiring old alerts failed/));
    expect(notificationFor('user-1')).toBeDefined();
    expect(summary.errors).toBe(0);
  });
});
