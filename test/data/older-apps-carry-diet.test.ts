// L6 r1 #5: an older version of the app saving the plan or a month must not drop what this version owns. The Worker
// carries it forward from the stored copy before cleaning a save; the app does the same when this phone's own copy was
// last written by an older version. Made-up plans and days only; test addresses at example.com.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { call, setUpServerTests, token } from '../harness.ts';
import { FMT } from '../../src/shared/model/carry.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { versionOn, withHistory } from '../../src/shared/model/history.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';

/** The plan as a current app saves it: Anything since 25 Nov (Pescatarian from 20 Nov), with meal reminders. */
function current(): Cfg {
  let c = cleanCfg(defaultCfg());
  c = withHistory(c, { ...c, settings: { ...c.settings, diet: 'pescatarian' } }, '2026-11-20');
  c = withHistory(c, { ...c, settings: { ...c.settings, diet: 'any', lifts: 4 } }, '2026-11-25');
  c.settings.mealTimes = { v: 1, remind: { lunch: '12:30' }, rough: {} };
  return c;
}
/** What an older version (a6ea31b) sends: its validate.ts has no diet type, meal times, diet history or tick times. */
function older(c: Cfg, goal: string): Record<string, unknown> {
  const o = JSON.parse(JSON.stringify(c)) as Cfg & { history?: { changes: { before: { settings?: object } }[] } };
  o.settings.goal = goal;
  delete (o.settings as Partial<Cfg['settings']>).diet;
  delete o.settings.mealTimes;
  for (const ch of o.history?.changes ?? []) delete (ch.before.settings as { diet?: unknown } | undefined)?.diet;
  return o as unknown as Record<string, unknown>;
}

describe('the Worker keeps what an older app drops', () => {
  setUpServerTests();
  let jwt = '';
  beforeAll(async () => {
    jwt = await token({ email: 'sam@example.com' });
  });
  // A current app sends its format with `base` (integration: one format number per save); an older one sends neither.
  const put = (name: string, t: number, data: unknown, base?: number) =>
    call(`/api/docs/${name}`, {
      method: 'PUT',
      jwt,
      body: JSON.stringify(base === undefined ? { t, data } : { t, data, base, fmt: FMT }),
    });
  const stored = async (name: string) => JSON.parse((await call('/api/docs', { jwt })).text).docs[name];

  it('the plan: diet, meal times and the diet’s history survive an older save; the rest is the save’s', async () => {
    expect((await put('cfg', 1000, current())).status).toBe(200);
    const was = (await stored('cfg')) as { t: number; data: Cfg };
    // An older app (no `base`, newest stamp wins) saves a goal change.
    expect((await put('cfg', was.t + 10, older(current(), 'from the old phone'))).status).toBe(200);
    const now = (await stored('cfg')).data as Cfg;
    expect(now.settings.goal).toBe('from the old phone');
    expect(now.settings.diet).toBe('any');
    expect(now.settings.mealTimes).toEqual({ v: 1, remind: { lunch: '12:30' }, rough: {} });
    expect(['2026-11-19', '2026-11-22', '2026-11-26'].map((d) => versionOn(now, d).settings.diet)).toEqual([
      'vegetarian',
      'pescatarian',
      'any',
    ]);
    // A current app's save is taken as it is: a change of diet sticks.
    const t = (await stored('cfg')).t as number;
    const veg = { ...now, settings: { ...now.settings, diet: 'vegan' } };
    expect((await put('cfg', t + 1, veg, t)).status).toBe(200);
    expect(((await stored('cfg')).data as Cfg).settings.diet).toBe('vegan');
  });
  it('a month: a meal saved again by an older app keeps its tick time and calorie note', async () => {
    const month: Record<string, Day> = {
      '2026-12-02': {
        meals: {
          lunch: { id: 'own', n: 'Soup', kcal: 300, p: 12, done: true, at: '12:40' },
          snack: {
            id: 'lib-pf-chicken',
            n: 'Cold roast chicken breast (120 g)',
            kcal: 0,
            p: 37,
            done: true,
            nokcal: true,
          },
        },
      },
    };
    expect((await put('m-2026-12', 2000, month)).status).toBe(200);
    const t = (await stored('m-2026-12')).t as number;
    const old = JSON.parse(JSON.stringify(month)) as Record<string, Day>;
    const day = old['2026-12-02'] as Day;
    delete day.meals?.lunch?.at;
    delete day.meals?.snack?.nokcal;
    day.brisk = 20;
    expect((await put('m-2026-12', t + 10, old)).status).toBe(200);
    const now = (await stored('m-2026-12')).data['2026-12-02'] as Day;
    expect(now.brisk).toBe(20);
    expect(now.meals?.lunch?.at).toBe('12:40');
    expect(now.meals?.snack?.nokcal).toBe(true);
  });
});

/* ----- the app: this phone's copy written by an older version ----- */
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

describe('the app takes what its older copy dropped from the account’s copy', () => {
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
  const server = (answers: ((body: unknown) => Response)[]) => {
    const sent: unknown[] = [];
    vi.stubGlobal('fetch', async (_p: string, init: RequestInit) => {
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      sent.push(body);
      const a = answers.shift();
      if (!a) throw new Error('no answer left');
      return a(body);
    });
    return sent;
  };
  it('an unsaved change from before the update keeps the account’s diet and meal times when it is sent', async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:cfg', JSON.stringify({ t: 50, data: older(current(), 'changed before the update') }));
    ls.setItem('plantracker:sv', JSON.stringify({ cfg: 90 }));
    ls.setItem('plantracker:pending', JSON.stringify(['cfg']));
    ls.setItem('plantracker:dirty', JSON.stringify({ cfg: ['*'] }));
    const sent = server([
      () => Response.json({ user: 'alex@example.com', docs: { cfg: { t: 90, data: current() } } }),
      () => Response.json({ ok: true, t: 91 }),
    ]);
    const sync = await import('../../src/app/lib/sync.ts');
    const docs = await import('../../src/app/lib/docs.ts');
    sync.loadPhoneCopy();
    // Read as an old plan until the account's copy is seen.
    expect(docs.cfg().settings.diet).toBe('vegetarian');
    await sync.pull();
    const c = docs.cfg();
    expect(c.settings.goal).toBe('changed before the update');
    expect(c.settings.diet).toBe('any');
    expect(c.settings.mealTimes).toEqual({ v: 1, remind: { lunch: '12:30' }, rough: {} });
    expect(versionOn(c, '2026-11-22').settings.diet).toBe('pescatarian');
    await vi.runAllTimersAsync();
    const put = sent.find((b) => (b as { data?: Cfg })?.data?.settings) as { data: Cfg } | undefined;
    expect(put?.data.settings.diet).toBe('any');
  });
  it('a copy written by this version is left as it is', async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    const mine = { ...current(), settings: { ...current().settings, diet: 'vegan' as const } };
    ls.setItem('plantracker:cfg', JSON.stringify({ t: 90, data: mine, fmt: FMT }));
    ls.setItem('plantracker:sv', JSON.stringify({ cfg: 90 }));
    server([() => Response.json({ user: 'alex@example.com', docs: { cfg: { t: 90, data: current() } } })]);
    const sync = await import('../../src/app/lib/sync.ts');
    const docs = await import('../../src/app/lib/docs.ts');
    sync.loadPhoneCopy();
    await sync.pull();
    expect(docs.cfg().settings.diet).toBe('vegan');
  });
});
