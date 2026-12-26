// The account sync, with storage and the server replaced by fakes in memory.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { defaultCfg } from '../../src/shared/model/defaults.ts';

function fakeStorage(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

type Call = { method: string; path: string; headers: Record<string, string>; body: unknown };
/** A stand-in for the server: answers each request with the next function in `answers`, and records it. */
function fakeServer(answers: ((c: Call) => Response | Promise<Response>)[]) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const c: Call = {
      method: init.method ?? 'GET',
      path,
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(c);
    const a = answers.shift();
    if (!a) throw new Error(`no answer left for ${c.method} ${path}`);
    return a(c);
  });
  return calls;
}
const ok =
  (body: unknown, status = 200) =>
  () =>
    Response.json(body, { status });
const down = () => () => Promise.reject(new TypeError('Failed to fetch'));
const plan = (goal: string) => ({ ...defaultCfg(), settings: { ...defaultCfg().settings, goal } });

let ls: Storage;
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  ls = fakeStorage();
  vi.stubGlobal('localStorage', ls);
  vi.stubGlobal('location', { assign: vi.fn() });
  vi.stubGlobal('caches', { keys: async () => [], delete: async () => true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function load() {
  const sync = await import('../../src/app/lib/sync.ts');
  const docs = await import('../../src/app/lib/docs.ts');
  const journal = await import('../../src/app/lib/journal.ts');
  sync.loadPhoneCopy();
  return { sync, docs, journal };
}

describe('loading from the account', () => {
  it("loads the account's documents and remembers who they belong to", async () => {
    fakeServer([ok({ user: 'alex@example.com', docs: { cfg: { t: 100, data: plan('from server') } } })]);
    const { sync, docs } = await load();
    await sync.pull();
    expect(sync.sync).toBe('ok');
    expect(sync.account).toBe('alex@example.com');
    expect(docs.cfg().settings.goal).toBe('from server');
    expect(ls.getItem('plantracker:who')).toBe('alex@example.com');
  });
  it("drops the previous person's copy when someone else signs in on the phone", async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:m-2026-11', JSON.stringify({ t: 5, data: { '2026-11-20': { brisk: 30 } } }));
    fakeServer([ok({ user: 'sam@example.com', docs: {} })]);
    const { sync, docs } = await load();
    expect(docs.readDay('2026-11-20').brisk).toBe(30);
    await sync.pull();
    expect(sync.account).toBe('sam@example.com');
    expect(docs.readDay('2026-11-20').brisk).toBeUndefined();
    expect(ls.getItem('plantracker:m-2026-11')).toBeNull();
  });
  it.each([
    ['someone else signs in: the previous person’s reminders stop on this phone', 'sam@example.com', 1],
    ['the same person signs in again: they carry on', 'alex@example.com', 0],
    [
      'the same person under a new account name (deleted or restored elsewhere): theirs, so they carry on',
      'alEx@example.com',
      0,
    ],
  ] as const)('reminders when %s', async (_, user, stops) => {
    // An earlier test's own switch of account may still be loading notify.ts: let it, then start afresh.
    await vi.dynamicImportSettled();
    vi.resetModules();
    const unsubscribeOnly = vi.fn(async () => {});
    vi.doMock('../../src/app/lib/notify.ts', () => ({ unsubscribeOnly }));
    ls.setItem('plantracker:who', 'alex@example.com');
    fakeServer([ok({ user, docs: {} })]);
    const { sync } = await load();
    await sync.pull();
    expect(sync.account).toBe(user);
    // notify.ts is loaded only when needed: wait for it.
    if (stops) await vi.waitFor(() => expect(unsubscribeOnly).toHaveBeenCalledTimes(1));
    await vi.dynamicImportSettled();
    expect(unsubscribeOnly).toHaveBeenCalledTimes(stops);
    vi.doUnmock('../../src/app/lib/notify.ts');
  });
  it('a first sign-in on a phone with no one’s copy stops nothing', async () => {
    // An earlier test's own switch of account may still be loading notify.ts: let it, then start afresh.
    await vi.dynamicImportSettled();
    vi.resetModules();
    const unsubscribeOnly = vi.fn(async () => {});
    vi.doMock('../../src/app/lib/notify.ts', () => ({ unsubscribeOnly }));
    fakeServer([ok({ user: 'sam@example.com', docs: {} })]);
    const { sync } = await load();
    await sync.pull();
    await vi.dynamicImportSettled();
    expect(unsubscribeOnly).not.toHaveBeenCalled();
    vi.doUnmock('../../src/app/lib/notify.ts');
  });
  it('calls it offline only when there is no answer, and "not saving" when the server answers badly', async () => {
    fakeServer([down(), ok({ error: 'boom' }, 500)]);
    const { sync } = await load();
    await sync.pull();
    expect(sync.sync).toBe('offline');
    await sync.pull();
    expect(sync.sync).toBe('error');
    expect(console.error).toHaveBeenCalled();
  });
});

describe('what the person is told', () => {
  it("says the other device's plan changes were replaced, rather than combined", async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:cfg', JSON.stringify({ t: 50, data: plan('changed on this phone') }));
    ls.setItem('plantracker:pending', JSON.stringify(['cfg']));
    ls.setItem('plantracker:dirty', JSON.stringify({ cfg: ['*'] }));
    fakeServer([
      ok({ user: 'alex@example.com', docs: { cfg: { t: 90, data: plan('changed on the other device') } } }),
      ok({ ok: true, t: 91 }),
    ]);
    const { sync, docs } = await load();
    const ui = await import('../../src/app/lib/ui.ts');
    await sync.pull();
    expect(docs.cfg().settings.goal).toBe('changed on this phone');
    expect(ui.toastMsg).not.toMatch(/Combined/);
    expect(ui.toastMsg).toMatch(/replac/);
  });
  it("keeps the other device's plan history when this phone's plan is kept, so its days are never re-judged (I-int r1b #3)", async () => {
    // This phone changed its goal offline, from an older copy with lifts 3 and no history. The other device changed
    // lifts to 5 on 1 November, and that is in its history.
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:cfg', JSON.stringify({ t: 50, data: plan('changed on this phone') }));
    ls.setItem('plantracker:pending', JSON.stringify(['cfg']));
    ls.setItem('plantracker:dirty', JSON.stringify({ cfg: ['*'] }));
    const theirs = plan('the other device');
    theirs.settings.lifts = 5;
    const history = { v: 1, changes: [{ on: '2026-11-01', before: { settings: { lifts: 3 } } }] };
    fakeServer([
      ok({ user: 'alex@example.com', docs: { cfg: { t: 90, data: { ...theirs, history } } } }),
      ok({ ok: true, t: 91 }),
    ]);
    const { sync, docs } = await load();
    const h = await import('../../src/app/lib/history.ts');
    await sync.pull();
    const c = docs.cfg();
    expect(c.settings.goal).toBe('changed on this phone');
    expect(h.versionOn(c, '2026-10-20').settings.lifts).toBe(3);
    expect(h.versionOn(c, '2026-11-05').settings.lifts).toBe(5);
    expect(h.historyOf(c)?.changes[0]?.on).toBe('2026-11-01');
  });
  it('does not point to a "delete old data" feature that does not exist when the account is full', async () => {
    fakeServer([ok({ user: 'alex@example.com', docs: {} }), ok({ error: 'storage limit' }, 507)]);
    const { sync, docs } = await load();
    const ui = await import('../../src/app/lib/ui.ts');
    await sync.pull();
    docs.editDay('2026-11-20').brisk = 20;
    docs.saveDay('2026-11-20');
    await vi.runOnlyPendingTimersAsync();
    expect(ui.toastMsg).toMatch(/full/);
    expect(ui.toastMsg).not.toMatch(/Delete old data/);
  });
  it('says the plan was replaced when a save finds another device saved it first', async () => {
    fakeServer([
      ok({ user: 'alex@example.com', docs: {} }),
      ok({ error: 'changed elsewhere', doc: { t: 900, data: plan('the other device') } }, 409),
      ok({ ok: true, t: 901 }),
    ]);
    const { sync, docs } = await load();
    const ui = await import('../../src/app/lib/ui.ts');
    await sync.pull();
    docs.cfg().settings.goal = 'this phone';
    docs.save('cfg');
    await vi.runOnlyPendingTimersAsync();
    expect(ui.toastMsg).toMatch(/^Your plan .*replaced/);
  });
});

describe('Plan by: a plan taken from another device while sending (re-review 4)', () => {
  /** Monday's set-up study at 18:30, and (with `onIt`) Monday's workout moved onto it on the other device. */
  const timed = (onIt: boolean) => {
    const c = defaultCfg();
    c.settings.setup = { todo: [], planner: true, nudge: true, planBy: 'times', studyAt: '18:30' };
    c.settings.studyPlans = [
      { id: 'p1', name: 'Spanish', shade: 0, target: 'daily', week: 0, days: [0, 60, 0, 0, 0, 0, 0], exams: [] },
    ];
    c.schedule = {
      ...c.schedule,
      1: [
        { id: 'g1', s: onIt ? '18:00' : '07:00', e: onIt ? '19:00' : '08:00', label: 'Gym session', kind: 'gym' },
        { id: 's1', s: '18:30', e: '19:30', label: 'Spanish', kind: 'study', m: 60, p: 'p1', by: 'setup' },
      ],
    };
    return c;
  };
  it('the 409 path places set-up study off the workout once, and sends that', async () => {
    const calls = fakeServer([
      ok({ user: 'alex@example.com', docs: { cfg: { t: 100, data: timed(false) } } }),
      ok({ error: 'changed elsewhere', doc: { t: 200, data: timed(true) } }, 409),
      ok({ ok: true, t: 201 }),
    ]);
    const { sync, docs } = await load();
    const rewards = await import('../../src/app/lib/rewards.ts');
    await sync.pull();
    // Only a reward changed here, so the other device's plan is taken, with the workout it moved onto study.
    rewards.bankWeeks(['2026-11-16']);
    await vi.runOnlyPendingTimersAsync(); // the save finds the other device's: 409, combined here
    expect((docs.cfg().schedule[1] ?? []).find((b) => b.kind === 'gym')?.s).toBe('18:00');
    const study = () => (docs.cfg().schedule[1] ?? []).find((b) => b.kind === 'study');
    expect(study()?.s).toBe('19:00');
    await vi.runOnlyPendingTimersAsync(); // sent again
    const sent = calls[2]?.body as { data: { schedule: Record<number, { kind: string; s: string }[]> } } | undefined;
    expect(sent?.data.schedule[1]?.find((b) => b.kind === 'study')?.s).toBe('19:00');
  });
});

describe('Plan by: the schedule this phone sends (re-review 5)', () => {
  const daysPlan = (chosen: boolean) => {
    const c = defaultCfg();
    c.settings.setup = {
      todo: [],
      planner: false,
      nudge: true,
      planBy: 'days',
      ...(chosen ? { planChosen: 'days' as const } : {}),
    };
    return c;
  };
  for (const chosen of [true, false])
    it(`Just the days ${chosen ? 'chosen' : 'worked out from an old plan'}: the PUT ${chosen ? 'carries' : 'leaves out'} endOnly, and a change to it alone is sent again`, async () => {
      const calls = fakeServer([
        ok({ user: 'alex@example.com', docs: { cfg: { t: 100, data: daysPlan(chosen) } } }),
        ok({ ok: true }),
        ok({ ok: true }),
      ]);
      const { sync } = await load();
      const notify = await import('../../src/app/lib/notify.ts');
      await sync.pull();
      await notify.sendSchedule(true);
      const put = calls.find((c) => c.path === '/api/push/schedule');
      const body = put?.body as { stamp: number; items: unknown[]; endOnly?: boolean } | undefined;
      expect(body?.endOnly).toBe(chosen ? true : undefined);
      expect(Object.keys(body ?? {}).sort()).toEqual(chosen ? ['endOnly', 'items', 'stamp'] : ['items', 'stamp']);
      // Sent: the same again is not sent.
      const n = calls.length;
      await notify.sendSchedule();
      expect(calls.length).toBe(n);
      if (!chosen) return;
      // As if what was sent last had the same days but no flag: the flag alone counts as a change.
      ls.setItem('plantracker:remindsent', `${Date.now()}\n${JSON.stringify(['alex@example.com', body?.items])}`);
      await notify.sendSchedule();
      expect(calls.length).toBe(n + 1);
    });
});

describe('Plan by: saving reminders sends the schedule at once when it decides them (re-review 6)', () => {
  const plan = (mode: 'days' | 'times') => {
    const c = defaultCfg();
    c.settings.setup = { todo: [], planner: mode === 'times', nudge: true, planBy: mode, planChosen: mode };
    return c;
  };
  /** The browser's push parts, stood in: notifications allowed, a service worker ready, one subscription. */
  const browser = () => {
    const sub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      options: {},
      toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }),
      unsubscribe: async () => true,
    };
    vi.stubGlobal('Notification', { permission: 'granted' });
    vi.stubGlobal('navigator', {
      userAgent: 'test',
      platform: 'Linux',
      maxTouchPoints: 0,
      serviceWorker: { ready: Promise.resolve({ pushManager: { getSubscription: async () => sub } }) },
    });
    vi.stubGlobal('document', { addEventListener: () => undefined, visibilityState: 'visible' });
    vi.stubGlobal('setInterval', () => 0);
  };
  for (const mode of ['days', 'times'] as const)
    it(`with ${mode === 'days' ? 'a chosen Just the days' : 'Days and times'}, saving only a morning reminder ${mode === 'days' ? 'sends' : "doesn't send"} the schedule`, async () => {
      browser();
      const calls = fakeServer([
        ok({ user: 'alex@example.com', docs: { cfg: { t: 100, data: plan(mode) } } }),
        ok({ key: 'AAAA' }),
        ok({ ok: true }),
        ok({ ok: true }),
        ok({ ok: true }),
      ]);
      const { sync } = await load();
      const notify = await import('../../src/app/lib/notify.ts');
      await sync.pull();
      expect((await notify.saveReminders({ ...notify.NONE, morning: '07:30' })).k).toBe('ready');
      await Promise.resolve();
      await Promise.resolve();
      const sched = calls.filter((c) => c.path === '/api/push/schedule');
      if (mode === 'times') expect(sched).toEqual([]);
      else {
        expect(sched.length).toBeGreaterThan(0);
        for (const c of sched) expect((c.body as { endOnly?: boolean }).endOnly).toBe(true);
      }
    });
});

describe('rewards never bring back an old plan (J-int r1b #2)', () => {
  const doors3 = { advent: { v: 1, year: 2026, doors: [3] } };
  it('banking a good week after another device edited the plan keeps that device’s plan, with both devices’ rewards', async () => {
    const calls = fakeServer([
      ok({ user: 'alex@example.com', docs: { cfg: { t: 100, data: plan('before') } } }),
      ok(
        {
          error: 'changed elsewhere',
          doc: { t: 200, data: { ...plan('edited on the other device'), rewards: doors3 } },
        },
        409,
      ),
      ok({ ok: true, t: 201 }),
    ]);
    const { sync, docs } = await load();
    const rewards = await import('../../src/app/lib/rewards.ts');
    const ui = await import('../../src/app/lib/ui.ts');
    await sync.pull();
    rewards.bankWeeks(['2026-11-16']);
    await vi.runOnlyPendingTimersAsync(); // the save finds the other device's: 409
    expect(docs.cfg().settings.goal).toBe('edited on the other device');
    expect(ui.toastMsg).toMatch(/Combined/);
    await vi.runOnlyPendingTimersAsync(); // sent again, on top of the other device's
    expect(calls[2]?.body).toMatchObject({
      base: 200,
      data: {
        settings: { goal: 'edited on the other device' },
        rewards: { weeks: { v: 1, weeks: ['2026-11-16'] }, advent: { v: 1, year: 2026, doors: [3] } },
      },
    });
  });
  it('a door opened on a phone left open takes the account’s newer plan when it next loads', async () => {
    // Saved here last visit: only a door, on an old copy of the plan. The other device has since edited the plan.
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem(
      'plantracker:cfg',
      JSON.stringify({ t: 150, data: { ...plan('old copy'), rewards: { advent: { v: 1, year: 2026, doors: [9] } } } }),
    );
    ls.setItem('plantracker:sv', JSON.stringify({ cfg: 100 }));
    ls.setItem('plantracker:pending', JSON.stringify(['cfg']));
    ls.setItem('plantracker:dirty', JSON.stringify({ cfg: ['rewards'] }));
    const calls = fakeServer([
      ok({
        user: 'alex@example.com',
        docs: { cfg: { t: 200, data: { ...plan('edited on the other device'), rewards: doors3 } } },
      }),
      ok({ ok: true, t: 201 }),
    ]);
    const { sync, docs } = await load();
    await sync.pull();
    expect(docs.cfg().settings.goal).toBe('edited on the other device');
    expect(docs.cfg().rewards?.advent).toEqual({ v: 1, year: 2026, doors: [3, 9] });
    await vi.runOnlyPendingTimersAsync();
    expect(calls[1]?.body).toMatchObject({ base: 200, data: { settings: { goal: 'edited on the other device' } } });
  });
  it('a door opened before the account is confirmed is saved once it is, over the account’s plan', async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:cfg', JSON.stringify({ t: 100, data: plan('phone copy') }));
    ls.setItem('plantracker:sv', JSON.stringify({ cfg: 100 }));
    const calls = fakeServer([
      ok({ user: 'alex@example.com', docs: { cfg: { t: 300, data: plan('edited on the other device') } } }),
      ok({ ok: true, t: 301 }),
    ]);
    const { sync, docs, journal } = await load();
    const rewards = await import('../../src/app/lib/rewards.ts');
    const dec9 = new Date('2026-12-09T12:00:00Z');
    // Offline so far: the door shows as opened, and nothing is queued.
    expect(rewards.openAdventDoor(dec9, 9)).toBe(true);
    expect(rewards.openedDoors(dec9)).toEqual([9]);
    expect(journal.pendingCount()).toBe(0);
    await sync.pull();
    await vi.runOnlyPendingTimersAsync();
    expect(calls[1]?.body).toMatchObject({
      base: 300,
      data: { settings: { goal: 'edited on the other device' }, rewards: { advent: { v: 1, year: 2026, doors: [9] } } },
    });
    expect(docs.cfg().settings.goal).toBe('edited on the other device');
  });
  it('a door opened before the account is confirmed is still opened after a reload, and saved once it is', async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:cfg', JSON.stringify({ t: 100, data: plan('phone copy') }));
    ls.setItem('plantracker:sv', JSON.stringify({ cfg: 100 }));
    const dec9 = new Date('2026-12-09T12:00:00Z');
    // Opened offline, then the app is closed and opened again (still offline at first).
    await load();
    expect((await import('../../src/app/lib/rewards.ts')).openAdventDoor(dec9, 9)).toBe(true);
    vi.resetModules();
    const calls = fakeServer([
      ok({ user: 'alex@example.com', docs: { cfg: { t: 300, data: plan('edited on the other device') } } }),
      ok({ ok: true, t: 301 }),
    ]);
    const { sync, docs } = await load();
    const rewards = await import('../../src/app/lib/rewards.ts');
    expect(rewards.openedDoors(dec9)).toEqual([9]);
    // And its stamp, which its reward card said is in the Logbook.
    const r = (await import('../../src/app/lib/seasons.ts')).doorContent(9, 2026).reward;
    expect(r.kind === 'stamp' && rewards.kept()).toContain(r.kind === 'stamp' ? r.id : 'a stamp');
    await sync.pull();
    await vi.runOnlyPendingTimersAsync();
    expect(calls[1]?.body).toMatchObject({
      base: 300,
      data: { settings: { goal: 'edited on the other device' }, rewards: { advent: { v: 1, year: 2026, doors: [9] } } },
    });
    expect(docs.cfg().rewards?.advent).toEqual({ v: 1, year: 2026, doors: [9] });
  });
  it('a door held over a reload never reaches someone else’s account, and is forgotten', async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:cfg', JSON.stringify({ t: 100, data: plan('phone copy') }));
    const dec9 = new Date('2026-12-09T12:00:00Z');
    await load();
    (await import('../../src/app/lib/rewards.ts')).openAdventDoor(dec9, 9);
    vi.resetModules();
    const calls = fakeServer([ok({ user: 'sam@example.com', docs: { cfg: { t: 5, data: plan('sam') } } })]);
    const { sync, docs } = await load();
    const rewards = await import('../../src/app/lib/rewards.ts');
    await sync.pull();
    await vi.runOnlyPendingTimersAsync();
    expect(calls).toHaveLength(1);
    expect(docs.cfg().rewards).toBeUndefined();
    expect(rewards.openedDoors(dec9)).toEqual([]);
    // Nothing of it is left on the phone either.
    expect(Array.from({ length: ls.length }, (_, i) => ls.getItem(ls.key(i) ?? '') ?? '').join()).not.toMatch(
      /"doors"/,
    );
  });
  it('a door opened before the account is confirmed never reaches someone else’s account', async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:cfg', JSON.stringify({ t: 100, data: plan('phone copy') }));
    ls.setItem('plantracker:sv', JSON.stringify({ cfg: 100 }));
    const calls = fakeServer([ok({ user: 'sam@example.com', docs: { cfg: { t: 5, data: plan('sam') } } })]);
    const { sync, docs } = await load();
    const rewards = await import('../../src/app/lib/rewards.ts');
    const dec9 = new Date('2026-12-09T12:00:00Z');
    rewards.openAdventDoor(dec9, 9);
    await sync.pull();
    await vi.runOnlyPendingTimersAsync();
    expect(calls).toHaveLength(1);
    expect(docs.cfg().rewards).toBeUndefined();
    expect(rewards.openedDoors(dec9)).toEqual([]);
  });
});

describe('saving to the account', () => {
  it('sends a change with the version it was based on and the account it is for', async () => {
    const calls = fakeServer([ok({ user: 'alex@example.com', docs: {} }), ok({ ok: true, t: 500 })]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    docs.editDay('2026-11-20').brisk = 20;
    docs.saveDay('2026-11-20');
    expect(journal.pendingCount()).toBe(1);
    await vi.runOnlyPendingTimersAsync();
    const put = calls[1];
    expect(put?.method).toBe('PUT');
    expect(put?.path).toBe('/api/docs/m-2026-11');
    expect(put?.headers['X-Slancio-Account']).toBe('alex@example.com');
    expect(put?.body).toMatchObject({ base: 0, data: { '2026-11-20': { brisk: 20 } } });
    expect(journal.pendingCount()).toBe(0);
    expect(journal.serverVersion('m-2026-11')).toBe(500);
  });
  it('sends nothing until the server has said who is signed in', async () => {
    const calls = fakeServer([]);
    const { sync, docs } = await load();
    docs.editDay('2026-11-20').brisk = 20;
    docs.saveDay('2026-11-20');
    await sync.pushAll();
    expect(calls).toHaveLength(0);
  });
  it('merges day by day when another device saved the same month first', async () => {
    const theirs = { t: 900, data: { '2026-11-19': { brisk: 45 }, '2026-11-20': { brisk: 5 } } };
    const calls = fakeServer([
      ok({ user: 'alex@example.com', docs: {} }),
      ok({ error: 'changed elsewhere', doc: theirs }, 409),
      ok({ ok: true, t: 901 }),
    ]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    docs.editDay('2026-11-20').brisk = 20;
    docs.saveDay('2026-11-20');
    await vi.runOnlyPendingTimersAsync(); // first try: 409
    expect(docs.readDay('2026-11-19').brisk).toBe(45); // their day arrives
    expect(docs.readDay('2026-11-20').brisk).toBe(20); // this phone's day is kept
    await vi.runOnlyPendingTimersAsync(); // second try: based on their version
    expect(calls[2]?.body).toMatchObject({
      base: 900,
      data: { '2026-11-19': { brisk: 45 }, '2026-11-20': { brisk: 20 } },
    });
    expect(journal.pendingCount()).toBe(0);
  });
  it('keeps a change queued while offline and tries again later', async () => {
    fakeServer([ok({ user: 'alex@example.com', docs: {} }), down(), ok({ ok: true, t: 7 })]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    docs.editDay('2026-11-20').brisk = 20;
    docs.saveDay('2026-11-20');
    await vi.runOnlyPendingTimersAsync();
    expect(sync.sync).toBe('offline');
    expect(journal.pendingCount()).toBe(1);
    await vi.runOnlyPendingTimersAsync(); // the retry
    expect(sync.sync).toBe('ok');
    expect(journal.pendingCount()).toBe(0);
  });
  it('checks again who is signed in if the server says a save is for the wrong account', async () => {
    const calls = fakeServer([
      ok({ user: 'alex@example.com', docs: {} }),
      ok({ error: 'wrong account' }, 403),
      ok({ user: 'sam@example.com', docs: {} }),
    ]);
    const { sync, docs } = await load();
    await sync.pull();
    docs.editDay('2026-11-20').brisk = 20;
    docs.saveDay('2026-11-20');
    await vi.runOnlyPendingTimersAsync();
    await vi.waitFor(() => expect(sync.account).toBe('sam@example.com'));
    expect(calls[2]?.method).toBe('GET');
    expect(docs.readDay('2026-11-20').brisk).toBeUndefined(); // Alex's change never reaches Sam
  });
});

describe('whose copy is on the phone', () => {
  it('removes a copy with no recorded owner before anything is shown or sent', async () => {
    ls.setItem('plantracker:m-2026-11', JSON.stringify({ t: 5, data: { '2026-11-20': { brisk: 30 } } }));
    ls.setItem('plantracker:pending', JSON.stringify(['m-2026-11']));
    const calls = fakeServer([ok({ user: 'sam@example.com', docs: {} }), ok({ ok: true, t: 1 })]);
    const { sync, docs } = await load();
    expect(docs.readDay('2026-11-20').brisk).toBeUndefined(); // gone at start-up, before the server answers
    await sync.pull();
    await vi.runOnlyPendingTimersAsync();
    expect(calls.filter((c) => c.method === 'PUT')).toEqual([]);
  });
  it('waits for the server, and uses the phone copy only if there is no answer within 10 seconds', async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:m-2026-11', JSON.stringify({ t: 5, data: { '2026-11-20': { brisk: 30 } } }));
    // A server that never answers, until the app gives up.
    vi.stubGlobal(
      'fetch',
      (_path: string, init: RequestInit) =>
        new Promise((_res, rej) =>
          init.signal?.addEventListener('abort', () => rej(new DOMException('', 'AbortError'))),
        ),
    );
    const { sync, docs } = await load();
    const loading = sync.pull();
    await vi.advanceTimersByTimeAsync(9_000);
    expect(sync.booted).toBe(false); // still "Loading your account…"
    await vi.advanceTimersByTimeAsync(1_500);
    await loading;
    expect(sync.booted).toBe(true);
    expect(sync.sync).toBe('offline');
    expect(sync.confirmed).toBe(false); // so set-up is never offered on a phone that hasn't reached the account
    expect(docs.readDay('2026-11-20').brisk).toBe(30);
  });
  it('gives up on an answer that starts but never finishes, so "Loading" ends', async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    vi.stubGlobal(
      'fetch',
      async () => new Response(new ReadableStream({ start() {} }), { headers: { 'content-type': 'application/json' } }),
    );
    const { sync } = await load();
    const loading = sync.pull();
    await vi.advanceTimersByTimeAsync(41_000);
    await loading;
    expect(sync.booted).toBe(true);
    expect(sync.sync).toBe('offline');
  });
  it('checks with the server once at a time', async () => {
    let answer: (r: Response) => void = () => {};
    const fetches = vi.fn(() => new Promise<Response>((res) => (answer = res)));
    vi.stubGlobal('fetch', fetches);
    const { sync } = await load();
    const first = sync.pull(),
      second = sync.pull();
    expect(sync.checking).toBe(true);
    answer(Response.json({ user: 'alex@example.com', docs: {} }));
    await Promise.all([first, second]);
    expect(fetches).toHaveBeenCalledTimes(1);
    expect(sync.checking).toBe(false);
  });
  it('drops a copy with no recorded owner when the server names who is signed in, even with no stamp', async () => {
    ls.setItem('plantracker:m-2026-11', JSON.stringify({ data: { '2026-11-20': { brisk: 30 } } }));
    fakeServer([ok({ user: 'sam@example.com', docs: {} })]);
    const { sync, docs } = await load();
    await sync.pull();
    expect(docs.readDay('2026-11-20').brisk).toBeUndefined();
  });
});

describe('deleting everything', () => {
  // Changed with delete-and-undo (approved 11 Dec): no sign-out; the phone is cleared and reloads into set-up
  // (more in delete-undo-app.test.ts).
  it('sends DELETE with the account it is for, then clears the phone without signing out', async () => {
    const calls = fakeServer([
      ok({ user: 'alex@example.com', docs: {} }),
      ok({ ok: true, deleted: 3, user: 'alEx@example.com' }),
    ]);
    const { sync } = await load();
    await sync.pull();
    expect(await sync.deleteAccountData()).toBe(true);
    expect(calls[1]).toMatchObject({ method: 'DELETE', path: '/api/docs' });
    expect(calls[1]?.headers['X-Slancio-Account']).toBe('alex@example.com');
    const left = Array.from({ length: ls.length }, (_, i) => ls.key(i) ?? '');
    expect(left.filter((k) => /^plantracker:(cfg|body|m-)/.test(k))).toEqual([]);
    expect(ls.getItem('plantracker:who')).toBe('alEx@example.com');
    expect(location.assign).not.toHaveBeenCalled();
  });
});

describe('signing out (review leftovers, 13 Dec)', () => {
  it('asks the site to clear this browser’s cache (other people’s pictures) before signing out', async () => {
    vi.useRealTimers();
    const calls = fakeServer(Array.from({ length: 6 }, () => ok({ ok: true })));
    const { WHO } = await import('../../src/app/lib/storage.ts');
    ls.setItem(WHO, 'alex@example.com');
    let askedBeforeLeaving = false;
    vi.mocked(location.assign).mockImplementation(() => {
      askedBeforeLeaving = calls.some((c) => c.path === '/api/forget');
    });
    const sync = await import('../../src/app/lib/sync.ts');
    await sync.signOut();
    const forget = calls.find((c) => c.path === '/api/forget');
    expect(forget?.method).toBe('POST');
    // Said for whom, so the site refuses it from anyone else.
    expect(forget?.headers['X-Slancio-Account']).toBe('alex@example.com');
    // Asked before leaving for the sign-out page (the cache is cleared while still signed in).
    expect(askedBeforeLeaving).toBe(true);
    expect(location.assign).toHaveBeenCalledWith('/cdn-cgi/access/logout');
  });
  it('with no one signed in on this phone, signs out once the site answers, naming no account', async () => {
    vi.useRealTimers();
    const calls = fakeServer(Array.from({ length: 6 }, () => ok({ error: 'account missing' }, 400)));
    const sync = await import('../../src/app/lib/sync.ts');
    expect(await sync.signOut()).toBe(true);
    expect(calls.find((c) => c.path === '/api/forget')?.headers['X-Slancio-Account']).toBeUndefined();
    expect(location.assign).toHaveBeenCalledWith('/cdn-cgi/access/logout');
  });
  it('doesn’t sign out if the site can’t be reached, and says so (security B-02)', async () => {
    vi.useRealTimers();
    fakeServer(Array.from({ length: 6 }, () => down()));
    const sync = await import('../../src/app/lib/sync.ts');
    expect(await sync.signOut()).toMatch(/connection/);
    expect(location.assign).not.toHaveBeenCalled();
  });
});
