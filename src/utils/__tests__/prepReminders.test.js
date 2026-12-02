import { isDue, prepReminders, readPrepReminderPrefs, atTime } from '../prepReminders';
import { runPrepReminders, sendToHive } from '../../../netlify/lib/prepReminders.mjs';

// Thursday, Dec 10 2026. Everything is local time, so these hold in any zone.
const THU = '2026-12-10';
const local = (y, m, d, h, min = 0) => new Date(y, m - 1, d, h, min);

const chickenDinner = {
  id: 'e1',
  date: THU,
  mealType: 'dinner',
  recipeName: 'Lemon Chicken',
  recipeId: 'r1',
  status: 'planned',
  usesIngredients: [{ name: 'chicken thighs', quantity: 2, unit: 'lb' }],
};
const freezer = [{ name: 'chicken thighs', locationType: 'freezer' }];

describe('prepReminders', () => {
  test('a frozen protein thaws from 7:30 the evening before', () => {
    const list = prepReminders({
      entries: [chickenDinner],
      inventory: freezer,
      now: local(2026, 12, 8, 9),
    });
    const thaw = list.find((r) => r.kind === 'ahead');
    expect(thaw.title).toMatch(/Thaw the chicken thighs for Lemon Chicken/);
    expect(thaw.at).toEqual(local(2026, 12, 9, 19, 30));
    expect(thaw.id).toMatch(/^prep-thaw-chicken-thigh-2026-12-10$/);
  });

  test('a big roast starts thawing the morning it needs to', () => {
    const roast = {
      ...chickenDinner,
      recipeName: 'Pot Roast',
      usesIngredients: [{ name: 'beef chuck roast', quantity: 10, unit: 'lb' }],
    };
    const list = prepReminders({
      entries: [roast],
      inventory: [{ name: 'beef chuck roast', locationType: 'freezer' }],
      now: local(2026, 12, 7, 6),
    });
    const thaw = list.find((r) => r.kind === 'ahead');
    expect(thaw.at).toEqual(local(2026, 12, 7, 8, 0));
  });

  test('a marinade goes in the evening before', () => {
    const list = prepReminders({
      entries: [{ ...chickenDinner, usesIngredients: [] }],
      recipesById: {
        r1: { name: 'Lemon Chicken', instructions: ['Marinate the chicken in lemon.'] },
      },
      now: local(2026, 12, 9, 8),
    });
    const marinade = list.find((r) => /Marinate/.test(r.title));
    expect(marinade.at).toEqual(local(2026, 12, 9, 19, 30));
  });

  test('tells the cook when to start cooking to eat at their dinner time', () => {
    const list = prepReminders({
      entries: [{ ...chickenDinner, usesIngredients: [] }],
      recipesById: {
        r1: {
          name: 'Lemon Chicken',
          instructions: ['Heat the oven to 400°F.', 'Roast the chicken for 45 minutes.'],
        },
      },
      now: local(2026, 12, 10, 9),
      dinnerTime: '19:00',
    });
    const start = list.find((r) => r.kind === 'start');
    expect(start.title).toBe('Time to start Lemon Chicken');
    expect(start.id).toBe('prep-start-2026-12-10');
    expect(start.message).toMatch(/to eat at 7:00 PM/);
    expect(start.at < atTime(THU, '19:00')).toBe(true);
    expect(start.at > atTime(THU, '16:00')).toBe(true);
  });

  test('leaves out cooked, skipped, past and non-dinner meals', () => {
    const list = prepReminders({
      entries: [
        { ...chickenDinner, id: 'a', status: 'cooked' },
        { ...chickenDinner, id: 'b', status: 'skipped' },
        { ...chickenDinner, id: 'c', mealType: 'lunch' },
        { ...chickenDinner, id: 'd', date: '2026-12-01' },
      ],
      inventory: freezer,
      now: local(2026, 12, 8, 9),
    });
    expect(list).toEqual([]);
  });

  test('due from 15 minutes early until 2 hours late', () => {
    const r = { at: local(2026, 12, 9, 19, 30) };
    expect(isDue(r, local(2026, 12, 9, 19, 10))).toBe(false);
    expect(isDue(r, local(2026, 12, 9, 19, 15))).toBe(true);
    expect(isDue(r, local(2026, 12, 9, 21, 15))).toBe(true);
    expect(isDue(r, local(2026, 12, 9, 21, 30))).toBe(false);
  });
});

describe('readPrepReminderPrefs', () => {
  test('on at 6:30 until the cook says otherwise', () => {
    expect(readPrepReminderPrefs({})).toEqual({ enabled: true, dinnerTime: '18:30' });
    expect(
      readPrepReminderPrefs({
        preferences: { prepReminders: { enabled: false, dinnerTime: '7:15' } },
      })
    ).toEqual({ enabled: false, dinnerTime: '07:15' });
    expect(
      readPrepReminderPrefs({ preferences: { prepReminders: { dinnerTime: '25:00' } } }).dinnerTime
    ).toBe('18:30');
  });
});

// A tiny household kitchen: paths to documents, with the calls the run makes.
const fakeDb = (docs) => {
  const store = new Map(Object.entries(docs));
  const snap = (path) => ({
    id: path.split('/').pop(),
    exists: store.has(path),
    data: () => store.get(path),
  });
  const children = (path) =>
    [...store.keys()].filter(
      (p) => p.startsWith(`${path}/`) && !p.slice(path.length + 1).includes('/')
    );
  const collection = (path) => ({
    get: async () => ({ docs: children(path).map(snap) }),
    where: (field, op, value) => ({
      get: async () => ({
        docs: children(path)
          .filter((p) => op === '<' && String(store.get(p)[field]) < value)
          .map(snap),
      }),
    }),
    doc: (id) => docRef(`${path}/${id}`),
  });
  const docRef = (path) => ({
    id: path.split('/').pop(),
    get: async () => snap(path),
    set: async (data) => store.set(path, data),
    delete: async () => store.delete(path),
    collection: (name) => collection(`${path}/${name}`),
  });
  return { collection, store };
};

describe('runPrepReminders', () => {
  const kitchen = (prefs = {}) =>
    fakeDb({
      'users/u1': { preferences: { prepReminders: prefs } },
      'users/u1/mealPlanEntries/e1': chickenDinner,
      'users/u1/inventory/i1': freezer[0],
      'users/u1/prepReminders/old': { createdAt: '2026-11-01T00:00:00.000Z' },
      'users/u1/notifications/waste-alert-2026-11-01': {
        type: 'waste-alert',
        createdAt: '2026-11-01T00:00:00.000Z',
      },
    });
  const evening = local(2026, 12, 9, 19, 30);

  test('sends a due reminder once, and tidies last week', async () => {
    const db = kitchen();
    const send = jest.fn(async () => ({ sent: true }));
    const first = await runPrepReminders({ db, now: evening, send });
    expect(first).toMatchObject({ cooks: 1, due: 1, sent: 1 });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ uid: 'u1', title: expect.stringMatching(/Thaw the chicken/) })
    );
    expect(db.store.has('users/u1/prepReminders/old')).toBe(false);
    // The waste alerts are theirs to tidy.
    expect(db.store.has('users/u1/notifications/waste-alert-2026-11-01')).toBe(true);
    expect(db.store.get('users/u1/prepReminders/prep-thaw-chicken-thigh-2026-12-10')).toMatchObject(
      { status: 'sent', kind: 'ahead' }
    );

    const again = await runPrepReminders({ db, now: local(2026, 12, 9, 19, 45), send });
    expect(again.sent).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
  });

  test('not set up yet: nothing is marked sent, so it goes once it is', async () => {
    const db = kitchen();
    await runPrepReminders({
      db,
      now: evening,
      send: async () => ({ sent: false, reason: 'unconfigured' }),
    });
    expect(db.store.has('users/u1/prepReminders/prep-thaw-chicken-thigh-2026-12-10')).toBe(false);
  });

  test('Hive down for a moment: tried again on the next run', async () => {
    const db = kitchen();
    const send = jest
      .fn()
      .mockResolvedValueOnce({ sent: false, reason: 'hive 502', retry: true })
      .mockResolvedValueOnce({ sent: true });
    await runPrepReminders({ db, now: evening, send });
    expect(db.store.has('users/u1/prepReminders/prep-thaw-chicken-thigh-2026-12-10')).toBe(false);
    const again = await runPrepReminders({ db, now: local(2026, 12, 9, 19, 45), send });
    expect(again.sent).toBe(1);
  });

  test('a phone that is not set up is not asked again', async () => {
    const db = kitchen();
    const send = jest.fn(async () => ({ sent: false, reason: 'no phone' }));
    await runPrepReminders({ db, now: evening, send });
    await runPrepReminders({ db, now: local(2026, 12, 9, 19, 45), send });
    expect(send).toHaveBeenCalledTimes(1);
  });

  test('nothing for a cook who turned reminders off', async () => {
    const send = jest.fn();
    const summary = await runPrepReminders({ db: kitchen({ enabled: false }), now: evening, send });
    expect(summary.cooks).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('sendToHive', () => {
  const env = (values) => (key, fallback) => values[key] ?? fallback;

  test('posts to Hive with the app key, naming the person', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: true, json: async () => ({ sent: 1 }) }));
    const result = await sendToHive(
      { uid: 'u1', title: 'T', message: 'M' },
      { env: env({ HIVE_NOTIFY_KEY: 'k'.repeat(30) }), fetchImpl }
    );
    expect(result).toEqual({ sent: true, reason: undefined });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://hive.flyingdoublemranch.com/api/notify');
    expect(init.headers['x-hive-notify-key']).toBe('k'.repeat(30));
    expect(JSON.parse(init.body)).toMatchObject({ to: { user: 'u1' }, title: 'T', message: 'M' });
  });

  test('without a key it sends nothing', async () => {
    const fetchImpl = jest.fn();
    expect(await sendToHive({ uid: 'u1' }, { env: env({}), fetchImpl })).toEqual({
      sent: false,
      reason: 'unconfigured',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test('Hive errors and dropped connections are worth a retry; a refusal is not', async () => {
    const key = { HIVE_NOTIFY_KEY: 'k'.repeat(30) };
    const status = (code) => async () => ({ ok: false, status: code, json: async () => ({}) });
    expect(
      await sendToHive({ uid: 'u1' }, { env: env(key), fetchImpl: status(503) })
    ).toMatchObject({ retry: true });
    expect(
      await sendToHive({ uid: 'u1' }, { env: env(key), fetchImpl: status(403) })
    ).not.toHaveProperty('retry');
    const offline = async () => {
      throw new Error('fetch failed');
    };
    expect(await sendToHive({ uid: 'u1' }, { env: env(key), fetchImpl: offline })).toMatchObject({
      retry: true,
    });
  });
});
