// Combining the plan field by field when two phones clash (review item 29): the sync's side, with storage and the server
// replaced by fakes in memory, as sync.test.ts does.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import type { Cfg } from '../../src/shared/model/types.ts';

function fakeStorage(init: Record<string, string> = {}, limit = { room: Infinity }): Storage & { used(): number } {
  const m = new Map(Object.entries(init));
  const size = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  const room = () => limit.room;
  return {
    used: size,
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      const was = m.get(k);
      m.set(k, v);
      if (size() > room()) {
        if (was === undefined) m.delete(k);
        else m.set(k, was);
        throw new DOMException('full', 'QuotaExceededError');
      }
    },
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}
type Call = { method: string; path: string; body: unknown };
function fakeServer(answers: ((c: Call) => Response | Promise<Response>)[]) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const c: Call = { method: init.method ?? 'GET', path, body: init.body ? JSON.parse(String(init.body)) : undefined };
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
const plan = (goal: string): Cfg => ({ ...defaultCfg(), settings: { ...defaultCfg().settings, goal } });
const who = { user: 'alex@example.com' };
const base = (): { t?: number; data?: Cfg } | null => JSON.parse(ls.getItem('plantracker:base-cfg') ?? 'null');

let ls: Storage & { used(): number };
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
  const ui = await import('../../src/app/lib/ui.ts');
  sync.loadPhoneCopy();
  return { sync, docs, journal, ui };
}

describe('the base: the plan as last saved to the account', () => {
  it('is kept on a clean load, with its version', async () => {
    fakeServer([ok({ ...who, docs: { cfg: { t: 100, data: plan('from the account') } } })]);
    const { sync } = await load();
    await sync.pull();
    expect(base()?.t).toBe(100);
    expect(base()?.data?.settings.goal).toBe('from the account');
  });
  it('after a save, is what was sent, at the version the account gave it, never a later edit', async () => {
    let release = (): void => {};
    const held = new Promise<void>((r) => {
      release = r;
    });
    fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('from the account') } } }),
      async () => {
        await held;
        return Response.json({ ok: true, t: 101 });
      },
    ]);
    const { sync, docs } = await load();
    await sync.pull();
    docs.cfg().settings.goal = 'sent';
    docs.save('cfg');
    const sending = sync.pushAll();
    docs.cfg().settings.goal = 'edited while sending';
    release();
    await sending;
    expect(base()?.t).toBe(101);
    expect(base()?.data?.settings.goal).toBe('sent');
  });
  it('after a clash, is the other device’s plan as the account has it', async () => {
    fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      ok({ error: 'changed elsewhere', doc: { t: 900, data: plan('the other device') } }, 409),
      ok({ ok: true, t: 901 }),
    ]);
    const { sync, docs } = await load();
    await sync.pull();
    docs.cfg().settings.goal = 'this phone';
    docs.save('cfg');
    await sync.pushAll();
    expect(base()?.t).toBe(900);
    expect(base()?.data?.settings.goal).toBe('the other device');
  });
  it('goes on a reset, and with the rest of this phone’s copy when someone else signs in', async () => {
    fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      ok({ user: 'sam@example.com', docs: {} }),
    ]);
    const { sync, docs } = await load();
    await sync.pull();
    expect(base()).not.toBeNull();
    docs.resetPlan();
    expect(base()).toBeNull();
    const k = await import('../../src/app/lib/base.ts');
    k.keepBase(100, plan('old'));
    await sync.pull();
    expect(base()).toBeNull();
  });
  it('is only used at the version kept', async () => {
    const k = await import('../../src/app/lib/base.ts');
    k.keepBase(100, plan('kept'));
    expect((k.baseAt(100) as Cfg).settings.goal).toBe('kept');
    expect(k.baseAt(99)).toBeUndefined();
    expect(k.baseAt(undefined)).toBeUndefined();
    ls.setItem('plantracker:base-cfg', '{not json');
    expect(k.baseAt(100)).toBeUndefined();
  });
  it('is never loaded as a document', async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:base-cfg', JSON.stringify({ t: 100, data: plan('kept') }));
    const { docs } = await load();
    expect(docs.docNames()).not.toContain('base-cfg');
  });
  it('with storage full, goes first: the plan itself is still written', async () => {
    const limit = { room: Infinity };
    ls = fakeStorage({}, limit);
    vi.stubGlobal('localStorage', ls);
    fakeServer([ok({ ...who, docs: { cfg: { t: 100, data: plan('from the account') } } })]);
    const { sync, docs } = await load();
    await sync.pull();
    expect(base()).not.toBeNull();
    // Room for the plan as it is and a little more, not for a longer plan beside its base.
    limit.room = ls.used() + 100;
    docs.cfg().settings.goal = 'y'.repeat(190);
    docs.save('cfg');
    expect(JSON.parse(ls.getItem('plantracker:cfg') ?? 'null')?.data.settings.goal).toBe('y'.repeat(190));
    expect(base()).toBeNull();
  });
});

describe('only a reset or a new plan replaces the whole plan (PLAN_PART / WHOLE)', () => {
  it('any other change to the plan is marked as a part of it', async () => {
    fakeServer([ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } })]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    docs.cfg().settings.goal = 'changed';
    docs.save('cfg');
    expect(journal.dirtyDays('cfg')).toEqual(['plan']);
    // An Undo that puts a whole copy back is a change like any other.
    const back = docs.snapshot(['cfg']);
    docs.cfg().settings.kcal = 1900;
    docs.save('cfg');
    back();
    expect(journal.dirtyDays('cfg')).toEqual(['plan']);
  });
  it('a reset marks the whole plan, and a change after it leaves it so', async () => {
    fakeServer([ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } })]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    docs.resetPlan();
    expect(journal.dirtyDays('cfg')).toEqual(['*']);
    docs.cfg().settings.goal = 'after the reset';
    docs.save('cfg');
    expect(journal.dirtyDays('cfg')).toEqual(['*']);
  });
  it('a brand-new plan marks the whole plan', async () => {
    fakeServer([ok({ ...who, docs: {} })]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    docs.setPlan(plan('new'));
    expect(journal.dirtyDays('cfg')).toEqual(['*']);
  });
  it('a month and the body log keep their marks', async () => {
    fakeServer([ok({ ...who, docs: {} })]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    docs.editDay('2026-12-20').brisk = 10;
    docs.saveDay('2026-12-20');
    docs.save('body');
    expect(journal.dirtyDays('m-2026-12')).toEqual(['2026-12-20']);
    expect(journal.dirtyDays('body')).toEqual(['*']);
  });
});

describe('a clash combined field by field (the probe, through the real sync)', () => {
  /** Phone B's newer plan: 2,500 kcal and a milk allergy. */
  const newer = (): Cfg => {
    const c = plan('old');
    c.settings.kcal = 2500;
    c.settings.mealPrefs = { ...c.settings.mealPrefs, allergens: ['milk'] };
    return c;
  };
  it('online: a stale phone’s unrelated edit, refused (409), keeps B’s newer calories and allergy, and sends them', async () => {
    const calls = fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      ok({ error: 'changed elsewhere', doc: { t: 900, data: newer() } }, 409),
      ok({ ok: true, t: 901 }),
    ]);
    const { sync, docs, ui } = await load();
    await sync.pull();
    docs.cfg().settings.goal = 'Run a 10k';
    docs.save('cfg');
    await vi.runOnlyPendingTimersAsync(); // the save, refused: combined here
    const c = docs.cfg();
    expect([c.settings.kcal, c.settings.mealPrefs.allergens, c.settings.goal]).toEqual([2500, ['milk'], 'Run a 10k']);
    expect(ui.toastMsg).toBe('Combined with changes from your other device.');
    await vi.runOnlyPendingTimersAsync(); // sent again, on top of the other device's
    const sent = calls[2]?.body as { data: Cfg; base: number };
    expect(sent.base).toBe(900);
    expect([sent.data.settings.kcal, sent.data.settings.mealPrefs.allergens, sent.data.settings.goal]).toEqual([
      2500,
      ['milk'],
      'Run a 10k',
    ]);
  });
  it('offline, then the account answers: the same', async () => {
    fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      down(),
      ok({ ...who, docs: { cfg: { t: 900, data: newer() } } }),
      ok({ ok: true, t: 901 }),
    ]);
    const { sync, docs, ui } = await load();
    await sync.pull();
    docs.cfg().settings.goal = 'Run a 10k';
    docs.save('cfg');
    await vi.runOnlyPendingTimersAsync(); // no signal
    expect(sync.sync).toBe('offline');
    await sync.pull();
    const c = docs.cfg();
    expect([c.settings.kcal, c.settings.mealPrefs.allergens, c.settings.goal]).toEqual([2500, ['milk'], 'Run a 10k']);
    expect(ui.toastMsg).toBe('Combined with changes from your other device.');
  });
  it('after a reload with the change still waiting, the base is still there to combine against', async () => {
    fakeServer([ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }), down()]);
    const first = await load();
    await first.sync.pull();
    first.docs.cfg().settings.goal = 'Run a 10k';
    first.docs.save('cfg');
    await vi.runOnlyPendingTimersAsync();
    vi.resetModules();
    fakeServer([ok({ ...who, docs: { cfg: { t: 900, data: newer() } } }), ok({ ok: true, t: 901 })]);
    const { sync, docs } = await load();
    await sync.pull();
    expect([docs.cfg().settings.kcal, docs.cfg().settings.goal]).toEqual([2500, 'Run a 10k']);
  });
  it('a group changed on both keeps this phone’s, and says so', async () => {
    const theirs = plan('old');
    theirs.settings.protein = 150;
    fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      ok({ error: 'changed elsewhere', doc: { t: 900, data: theirs } }, 409),
      ok({ ok: true, t: 901 }),
    ]);
    const { sync, docs, ui } = await load();
    await sync.pull();
    docs.cfg().settings.kcal = 1800;
    docs.save('cfg');
    await vi.runOnlyPendingTimersAsync();
    expect([docs.cfg().settings.kcal, docs.cfg().settings.protein]).toEqual([1800, plan('old').settings.protein]);
    expect(ui.toastMsg).toBe(
      "Combined with changes from your other device. Your targets were changed on both; this phone's were kept.",
    );
  });
  it('combined into exactly the other device’s plan: nothing is sent', async () => {
    const theirs = plan('Run a 10k');
    const calls = fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      ok({ error: 'changed elsewhere', doc: { t: 900, data: theirs } }, 409),
    ]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    docs.cfg().settings.goal = 'Run a 10k';
    docs.save('cfg');
    await vi.runOnlyPendingTimersAsync();
    await vi.runOnlyPendingTimersAsync();
    expect(journal.isPending('cfg')).toBe(false);
    expect(journal.dirtyDays('cfg')).toBeUndefined();
    expect(calls).toHaveLength(2);
  });
  it('a reset still replaces the other device’s whole plan, newer allergy and all (D5)', async () => {
    fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      ok({ error: 'changed elsewhere', doc: { t: 900, data: newer() } }, 409),
      ok({ ok: true, t: 901 }),
    ]);
    const { sync, docs, ui } = await load();
    await sync.pull();
    docs.resetPlan();
    await vi.runOnlyPendingTimersAsync();
    expect(docs.cfg().settings.mealPrefs.allergens).toEqual([]);
    expect(ui.toastMsg).toMatch(/replaced the other one/);
  });
  it('with no base kept (no room for it), this phone’s plan is kept as before', async () => {
    fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      ok({ error: 'changed elsewhere', doc: { t: 900, data: newer() } }, 409),
      ok({ ok: true, t: 901 }),
    ]);
    const { sync, docs, ui } = await load();
    await sync.pull();
    ls.removeItem('plantracker:base-cfg');
    docs.cfg().settings.goal = 'Run a 10k';
    docs.save('cfg');
    await vi.runOnlyPendingTimersAsync();
    expect(docs.cfg().settings.kcal).not.toBe(2500);
    expect(ui.toastMsg).toMatch(/replaced the other one/);
  });
  it('a combined plan past its history budget is compacted before it is sent (and harder when too large)', async () => {
    const compacted = vi.fn();
    fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      ok({ error: 'changed elsewhere', doc: { t: 900, data: newer() } }, 409),
      ok({ ok: true, t: 901 }),
    ]);
    const { sync, docs } = await load();
    docs.onCompact(compacted);
    await sync.pull();
    docs.cfg().settings.goal = 'Run a 10k';
    docs.save('cfg');
    await vi.runOnlyPendingTimersAsync();
    expect(compacted).toHaveBeenCalledTimes(1);
    // changes/dated.ts registers the compaction itself.
    vi.resetModules();
    const d = await import('../../src/app/lib/docs.ts');
    const seen: (number | undefined)[] = [];
    vi.doMock('../../src/app/lib/history.ts', async (orig) => ({
      ...(await orig<object>()),
      overBudget: (_c: unknown, budget?: number) => {
        seen.push(budget);
        return false;
      },
    }));
    await import('../../src/app/lib/changes/dated.ts');
    d.compactPlan();
    // Too large to save: a third of the history's budget.
    d.compactPlan(true);
    expect(seen).toEqual([undefined, 50_000]);
    vi.doUnmock('../../src/app/lib/history.ts');
  }, 30_000);
});

describe('another device that keeps saving first, and a plan too large to save', () => {
  const clash = (t: number) => ok({ error: 'changed elsewhere', doc: { t, data: plan(`there ${t}`) } }, 409);
  it('from the third clash in a row, the next try waits 5 seconds, then 10, up to 5 minutes; a save starts afresh', async () => {
    const calls = fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      clash(901),
      clash(902),
      clash(903),
      clash(904),
      ok({ ok: true, t: 905 }),
    ]);
    const { sync, docs } = await load();
    await sync.pull();
    const puts = () => calls.filter((c) => c.method === 'PUT').length;
    docs.cfg().settings.kcal = 1800; // kept from this phone each time, so there is always something to send
    docs.save('cfg');
    await vi.advanceTimersByTimeAsync(1200);
    expect(puts()).toBe(1);
    await vi.advanceTimersByTimeAsync(800);
    expect(puts()).toBe(2);
    await vi.advanceTimersByTimeAsync(800);
    expect(puts()).toBe(3);
    // Third in a row: 5 seconds.
    await vi.advanceTimersByTimeAsync(4900);
    expect(puts()).toBe(3);
    await vi.advanceTimersByTimeAsync(100);
    expect(puts()).toBe(4);
    // Fourth: 10 seconds.
    await vi.advanceTimersByTimeAsync(9900);
    expect(puts()).toBe(4);
    await vi.advanceTimersByTimeAsync(100);
    expect(puts()).toBe(5);
    expect(sync.sync).toBe('ok');
  });
  it('a plan too large to save is compacted harder once, and sent when that is enough', async () => {
    const calls = fakeServer([ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }), ok({ ok: true, t: 101 })]);
    const { sync, docs, ui } = await load();
    const tight: boolean[] = [];
    docs.onCompact((t) => {
      tight.push(t);
      docs.cfg().settings.goal = 'small';
      docs.save('cfg');
    });
    await sync.pull();
    docs.cfg().settings.goal = 'x'.repeat(300_000);
    docs.save('cfg');
    await sync.pushAll();
    expect(tight).toEqual([true]);
    expect((calls[1]?.body as { data: Cfg } | undefined)?.data.settings.goal).toBe('small');
    expect(ui.toastMsg).not.toMatch(/too large/);
  });
  it('the account refusing it as too large: compacted once and tried again, then given up, saying so', async () => {
    const calls = fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      ok({ error: 'too large' }, 413),
      ok({ error: 'too large' }, 413),
    ]);
    const { sync, docs, journal, ui } = await load();
    let n = 0;
    docs.onCompact(() => {
      n++;
      docs.cfg().settings.goal = `smaller ${n}`;
      docs.save('cfg');
    });
    await sync.pull();
    docs.cfg().settings.goal = 'big';
    docs.save('cfg');
    await sync.pushAll();
    expect(n).toBe(1);
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(2);
    expect(journal.isPending('cfg')).toBe(false);
    expect(ui.toastMsg).toBe('That change was too large to save to your account.');
  });
  it('nothing to compact: given up at once', async () => {
    const calls = fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      ok({ error: 'too large' }, 413),
    ]);
    const { sync, docs, ui } = await load();
    await sync.pull();
    docs.cfg().settings.goal = 'big';
    docs.save('cfg');
    await sync.pushAll();
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1);
    expect(ui.toastMsg).toBe('That change was too large to save to your account.');
  });
});

describe('one toast for a pass (review of K, must-fix 2)', () => {
  it('the plan and a month refused in the same pass: the plan’s clash is still named', async () => {
    const theirs = plan('old');
    theirs.settings.protein = 150;
    fakeServer([
      ok({
        ...who,
        docs: { cfg: { t: 100, data: plan('old') }, 'm-2026-12': { t: 100, data: { '2026-12-01': { brisk: 5 } } } },
      }),
      ok({ error: 'changed elsewhere', doc: { t: 900, data: theirs } }, 409),
      ok(
        {
          error: 'changed elsewhere',
          doc: { t: 900, data: { '2026-12-01': { brisk: 5 }, '2026-12-02': { brisk: 9 } } },
        },
        409,
      ),
      ok({ ok: true, t: 901 }),
      ok({ ok: true, t: 901 }),
    ]);
    const { sync, docs, ui } = await load();
    await sync.pull();
    docs.cfg().settings.kcal = 1800;
    docs.save('cfg');
    docs.editDay('2026-12-03').brisk = 20;
    docs.saveDay('2026-12-03');
    await vi.runOnlyPendingTimersAsync();
    expect(ui.toastMsg).toMatch(/Your targets were changed on both/);
  });
  it('on a load, the body log kept from this phone and the plan’s clash are both said', async () => {
    const theirs = plan('old');
    theirs.settings.protein = 150;
    ls.setItem('plantracker:who', 'alex@example.com');
    fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') }, body: { t: 100, data: { meas: [] } } } }),
      down(),
      ok({
        ...who,
        docs: {
          cfg: { t: 900, data: theirs },
          body: {
            t: 900,
            data: { meas: [{ d: '2026-12-01', waist: 80, hips: null, chest: null, arm: null, thigh: null }] },
          },
        },
      }),
      ok({ ok: true, t: 901 }),
      ok({ ok: true, t: 901 }),
    ]);
    const { sync, docs, ui } = await load();
    await sync.pull();
    docs.cfg().settings.kcal = 1800;
    docs.save('cfg');
    docs.save('body');
    await vi.runOnlyPendingTimersAsync(); // no signal
    await sync.pull();
    expect(ui.toastMsg).toMatch(/Your targets were changed on both/);
    expect(ui.toastMsg).toMatch(/Your body log was also changed on another device/);
  });
});

describe('a reset saved while another change was made (review of K, should-fix 2)', () => {
  it('once the reset is saved, the change made meanwhile is a part of the plan, so a later clash is combined', async () => {
    let release: (r: Response) => void = () => {};
    const theirs = defaultCfg();
    theirs.settings.kcal = 2500;
    fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      () =>
        new Promise<Response>((r) => {
          release = r;
        }),
      ok({ error: 'changed elsewhere', doc: { t: 200, data: theirs } }, 409),
      ok({ ok: true, t: 201 }),
    ]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    docs.resetPlan();
    const sending = sync.pushAll();
    await Promise.resolve();
    docs.cfg().settings.goal = 'after the reset';
    docs.save('cfg');
    release(Response.json({ ok: true, t: 101 }));
    await sending;
    expect(journal.dirtyDays('cfg')).toEqual(['plan']);
    await vi.runOnlyPendingTimersAsync();
    expect([docs.cfg().settings.kcal, docs.cfg().settings.goal]).toEqual([2500, 'after the reset']);
  });
  it('a reset made while another save was on its way stays a reset', async () => {
    let release: (r: Response) => void = () => {};
    fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      () =>
        new Promise<Response>((r) => {
          release = r;
        }),
    ]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    docs.cfg().settings.goal = 'changed';
    docs.save('cfg');
    const sending = sync.pushAll();
    await Promise.resolve();
    docs.resetPlan();
    release(Response.json({ ok: true, t: 101 }));
    await sending;
    expect(journal.dirtyDays('cfg')).toEqual(['*']);
  });
});

describe('a reset that clashes replaces everything (review of K, should-fix 3; D5)', () => {
  it('the other device’s goals, study plans, work hours, exercise plan, trainer’s notes and physio list don’t come back', async () => {
    const theirs = plan('old') as Cfg & Record<string, unknown>;
    theirs.goals = {
      v: 1,
      training: { kind: 'dated', start: '2026-12-28', end: '2027-03-28', set: '2026-12-20' },
      study: { kind: 'ongoing' },
      eating: { kind: 'ongoing' },
    };
    theirs.coach = { v: 1, dismissed: { a: 'b' }, next: {}, lighter: [] };
    theirs.physio = {
      v: 1,
      items: [{ id: 'p1', n: 'Calf raise', sets: 3, u: 'reps', reps: 15, often: 'gym' }],
    } as never;
    theirs.exercise = { v: 1, cardio: { ...defaultCardio('2026-12-28'), perWeek: 3 } };
    theirs.settings.work = { v: 1, mode: 'same', week: {} } as never;
    theirs.settings.studyPlans = [
      { id: 'p1', name: 'Spanish', shade: 0, target: 'weekly', week: 180, days: [0, 0, 0, 0, 0, 0, 0], exams: [] },
    ];
    fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      ok({ error: 'changed elsewhere', doc: { t: 900, data: theirs } }, 409),
      ok({ ok: true, t: 901 }),
    ]);
    const { sync, docs } = await load();
    await sync.pull();
    docs.resetPlan();
    await vi.runOnlyPendingTimersAsync();
    const c = docs.cfg();
    expect([c.goals, c.coach, c.physio, c.exercise, c.settings.work, c.settings.studyPlans]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe('clashes in a row start afresh (review of K, nit)', () => {
  const clash = (t: number) => ok({ error: 'changed elsewhere', doc: { t, data: plan(`there ${t}`) } }, 409);
  it('after a load that brings the phone up to date, the next clash is the first again', async () => {
    const calls = fakeServer([
      ok({ ...who, docs: { cfg: { t: 100, data: plan('old') } } }),
      clash(901),
      clash(902),
      clash(903),
      ok({ ...who, docs: { cfg: { t: 904, data: plan('there 904') } } }),
      clash(905),
      ok({ ok: true, t: 906 }),
    ]);
    const { sync, docs } = await load();
    await sync.pull();
    const puts = () => calls.filter((c) => c.method === 'PUT').length;
    docs.cfg().settings.kcal = 1800;
    docs.save('cfg');
    await vi.advanceTimersByTimeAsync(1200 + 800 + 800);
    expect(puts()).toBe(3);
    await sync.pull(); // up to date: its save goes at once, and is refused once more
    expect(puts()).toBe(4);
    await vi.advanceTimersByTimeAsync(800);
    expect(puts()).toBe(5);
  });
});

describe('a reset replaces the trainer’s notes and physio list too (second review of K, should-fix 5)', () => {
  it('this phone’s notes and list, as reset with a change after it, aren’t combined with the other device’s', async () => {
    const { mergePlan } = await import('../../src/shared/model/merge.ts');
    const mine = plan('reset') as Cfg;
    mine.coach = { v: 1, dismissed: { here: 'x' }, next: {}, lighter: [] };
    mine.physio = { v: 1, items: [] } as never;
    const theirs = plan('old') as Cfg;
    theirs.coach = { v: 1, dismissed: { there: 'y' }, next: {}, lighter: [] };
    theirs.physio = {
      v: 1,
      items: [{ id: 'p1', n: 'Calf raise', sets: 3, u: 'reps', reps: 15, often: 'gym' }],
    } as never;
    const out = mergePlan(mine, theirs, '2026-12-29', true);
    expect((out.coach as { dismissed: Record<string, string> }).dismissed).toEqual({ here: 'x' });
    expect(out.physio?.items).toEqual([]);
  });
});

describe('a reset combines nothing but saved recipes (third review of K, nit)', () => {
  it('a goal set after the reset doesn’t pick up the old one, and old topics don’t join a new plan', async () => {
    const { mergePlan } = await import('../../src/shared/model/merge.ts');
    const goal = (end: string) => ({
      v: 1,
      training: { kind: 'dated', start: '2026-12-28', end, set: '2026-12-20' },
      study: { kind: 'ongoing' },
      eating: { kind: 'ongoing' },
    });
    const sp = [
      {
        id: 'p1',
        name: 'Spanish',
        shade: 0,
        target: 'weekly' as const,
        week: 180,
        days: [0, 0, 0, 0, 0, 0, 0],
        exams: [],
      },
    ];
    const mine = plan('reset') as Cfg;
    mine.goals = { ...goal('2027-03-28'), training: { kind: 'ongoing' } };
    mine.settings.studyPlans = sp;
    const theirs = plan('old') as Cfg;
    theirs.goals = goal('2027-05-30');
    theirs.settings.studyPlans = sp;
    theirs.settings.topics = { p1: ['Verbs'] };
    const out = mergePlan(mine, theirs, '2026-12-29', true);
    expect(out.goals).toEqual(mine.goals);
    expect(out.settings.topics).toBeUndefined();
  });
});
