// L6-logic review round 2 (notes/reviews/L6-logic-r2.md): a change made offline after the update is never carried
// over, a substitute word counts only right before a food word, more compounds and UK dishes, and the Worker parses a
// stored month only when it may need to. Made-up plans and days only; test addresses at example.com.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { type FoodTag, fitsDiet, nameTags } from '../../src/shared/model/diet.ts';
import { carryForward, FMT, needsStored } from '../../src/shared/model/carry.ts';
import { stable, versionOn, withHistory } from '../../src/shared/model/history.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';

describe('#2 a substitute word counts only right before the food word', () => {
  const reviewer = [
    'Vegan mayo chicken sandwich',
    'Vegan mayo tuna sandwich',
    'Vegan pesto chicken pasta',
    'Veggie-packed chicken stir fry',
    'Tofu stuffed chicken',
    'Meat-free Monday chicken',
    'Not vegan: beef stew',
    'Vegan. Beef stew',
    'Vegan! Chicken wrap',
    'Vegan? Chicken wrap',
    'Vegan | chicken wrap',
  ];
  it.each(reviewer)('%s is not vegetarian', (n) => {
    expect(fitsDiet('vegetarian', nameTags(n))).toBe(false);
  });
  it('"Vegan mayo egg sandwich" has egg; one cooking word between still counts ("jackfruit pulled pork")', () => {
    expect(nameTags('Vegan mayo egg sandwich')).toEqual(['egg']);
    for (const n of [
      'Jackfruit pulled pork',
      'Seitan smoked ham',
      'Tofu crispy duck',
      'Vegan battered fish',
      'Veggie style bacon',
    ])
      expect(nameTags(n), n).toEqual([]);
    // Two words between is too far.
    expect(nameTags('Jackfruit and pulled pork')).toEqual(['meat']);
    expect(nameTags('Tofu with smoked ham')).toEqual(['meat']);
  });
});

describe('nit 4: compounds and UK dishes', () => {
  const table: [string, FoodTag[]][] = [
    ['Hamburger', ['meat']],
    ['Cheeseburger', ['meat', 'dairy']],
    ['Beefburger and chips', ['meat']],
    ['Philly cheesesteak', ['meat', 'dairy']],
    ['Meatloaf', ['meat']],
    ['Bangers and mash', ['meat']],
    ['Full English', ['meat', 'egg']],
    ['Chicken wings', ['poultry']],
    ['Wings and dips', ['poultry']],
    ['Nuggets and chips', ['poultry']],
    ['Cornish pasty', ['meat']],
    ['Cheese and onion pasty', ['dairy']],
    ['Goat curry', ['meat']],
    ['Goats cheese salad', ['dairy']],
    ["Goat's cheese tart", ['dairy']],
    ['Roast potatoes and gravy', ['meat']],
    ['Onion gravy', []],
    ['Sausages and onion gravy', ['meat']],
    ['Vegetable gravy', []],
    ['Onion burger', ['meat']],
    ['Onion sausage roll', ['meat']],
    ['Veggie pasty', []],
    ['Toad in the hole', ['meat', 'egg']],
    ['Lardons salad', ['meat']],
    ['Escargots', ['shellfish']],
    ['Taramasalata', ['fish']],
    ['Miso soup with dashi', ['fish']],
    ['Bone broth', ['meat']],
    ['Scotch egg', ['meat', 'egg']],
    ['Cauliflower wings', []],
    ['Vegan nuggets', []],
    ['Veggie burger', []],
    ['Cauliflower steak', []],
    ['Latte', ['dairy']],
    ['Oat latte', []],
    ['Flat white', ['dairy']],
    ['Soya flat white', []],
    ['Cappuccino', ['dairy']],
    ['Tiramisu', ['egg', 'dairy']],
    ['Fudge', ['dairy']],
    ['Toffee apple', ['dairy']],
    ['Shortbread', ['dairy']],
    ['Victoria sponge', ['egg', 'dairy']],
    ['Yorkshire pudding', ['egg', 'dairy']],
    ['Nutella on toast', ['dairy']],
    ['Gelato', ['dairy']],
    ['Salted caramel', ['dairy']],
    ['Mango lassi', ['dairy']],
  ];
  it.each(table)('%s', (n, tags) => {
    expect(nameTags(n)).toEqual(tags);
  });
});

describe('nit 6: the Worker reads a stored copy only when the save may need it', () => {
  // Integration: decided by the save's format, not by what it holds (one format number per save, carry.ts).
  it('only a plan or a month saved by a format below something this version owns', () => {
    expect(needsStored('m-2026-12', FMT)).toBe(false);
    expect(needsStored('cfg', FMT)).toBe(false);
    expect(needsStored('m-2026-12', 5)).toBe(true);
    expect(needsStored('cfg', 5)).toBe(true);
    expect(needsStored('cfg', 0)).toBe(true);
    expect(needsStored('body', 0)).toBe(false);
  });
});

/* ----- #1: a change made after the update, before the account's copy was seen, is never carried over ----- */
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
function current(): Cfg {
  let c = cleanCfg(defaultCfg());
  c = withHistory(c, { ...c, settings: { ...c.settings, diet: 'pescatarian' } }, '2026-11-20');
  c.settings.mealTimes = { v: 1, remind: { lunch: '12:30' }, rough: {} };
  return c;
}
function older(c: Cfg): Record<string, unknown> {
  const o = JSON.parse(JSON.stringify(c)) as Cfg & { history?: { changes: { before: { settings?: object } }[] } };
  delete (o.settings as Partial<Cfg['settings']>).diet;
  delete o.settings.mealTimes;
  for (const ch of o.history?.changes ?? []) delete (ch.before.settings as { diet?: unknown } | undefined)?.diet;
  return o as unknown as Record<string, unknown>;
}

describe('#1 a change made offline after the update is never overwritten by the carry', () => {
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
  it('the reviewer’s repro: older copy, offline, set Vegan and a reminder, back online: both stay and are sent', async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:cfg', JSON.stringify({ t: 50, data: older(current()) }));
    ls.setItem('plantracker:sv', JSON.stringify({ cfg: 90 }));
    const sent: unknown[] = [],
      answers: (() => Response | Promise<Response>)[] = [
        () => Promise.reject(new TypeError('Failed to fetch')),
        () => Response.json({ user: 'alex@example.com', docs: { cfg: { t: 90, data: current() } } }),
        () => Response.json({ ok: true, t: 91 }),
      ];
    vi.stubGlobal('fetch', async (_p: string, init: RequestInit) => {
      sent.push(init.body ? JSON.parse(String(init.body)) : undefined);
      const a = answers.shift();
      if (!a) throw new Error('no answer left');
      return a();
    });
    const sync = await import('../../src/app/lib/sync.ts');
    const docs = await import('../../src/app/lib/docs.ts');
    const dated = await import('../../src/app/lib/changes/dated.ts');
    const diet = await import('../../src/app/lib/diet.ts');
    const mt = await import('../../src/app/lib/mealtimes.ts');
    sync.loadPhoneCopy();
    await sync.pull();
    expect(sync.sync).toBe('offline');
    // Offline, on the new app: the person picks Vegan and a breakfast reminder.
    dated.commit(diet.setDiet(docs.cfg(), 'vegan', '2026-12-10') as never);
    dated.commit(mt.setMealReminder(docs.cfg(), 'breakfast', '08:00') as never);
    await sync.pull();
    const c = docs.cfg();
    expect(c.settings.diet).toBe('vegan');
    expect(c.settings.mealTimes).toEqual({ v: 1, remind: { breakfast: '08:00' }, rough: {} });
    // The past is still the account's: Pescatarian from 20 Nov up to the change made here.
    const h = await import('../../src/shared/model/history.ts');
    expect(
      ['2026-11-19', '2026-11-22', '2026-12-09', '2026-12-10'].map((d) => h.versionOn(c, d).settings.diet),
    ).toEqual(['vegetarian', 'pescatarian', 'pescatarian', 'vegan']);
    await vi.runAllTimersAsync();
    const put = sent.find((b) => (b as { data?: Cfg })?.data?.settings) as { data: Cfg } | undefined;
    expect(put?.data.settings.diet).toBe('vegan');
    expect(put?.data.settings.mealTimes).toEqual({ v: 1, remind: { breakfast: '08:00' }, rough: {} });
  });
  it('a key the person didn’t touch is still taken from the account’s copy', async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:cfg', JSON.stringify({ t: 50, data: older(current()) }));
    ls.setItem('plantracker:sv', JSON.stringify({ cfg: 90 }));
    const answers: (() => Response | Promise<Response>)[] = [
      () => Promise.reject(new TypeError('Failed to fetch')),
      () => Response.json({ user: 'alex@example.com', docs: { cfg: { t: 90, data: current() } } }),
      () => Response.json({ ok: true, t: 91 }),
    ];
    vi.stubGlobal('fetch', async () => {
      const a = answers.shift();
      if (!a) throw new Error('no answer left');
      return a();
    });
    const sync = await import('../../src/app/lib/sync.ts');
    const docs = await import('../../src/app/lib/docs.ts');
    const dated = await import('../../src/app/lib/changes/dated.ts');
    const diet = await import('../../src/app/lib/diet.ts');
    sync.loadPhoneCopy();
    await sync.pull();
    dated.commit(diet.setDiet(docs.cfg(), 'vegan', '2026-12-10') as never);
    await sync.pull();
    // The diet was changed here and stays; the meal times weren't, so the account's come back.
    expect(docs.cfg().settings.diet).toBe('vegan');
    expect(docs.cfg().settings.mealTimes).toEqual({ v: 1, remind: { lunch: '12:30' }, rough: {} });
  });
});

/* ----- #1, the past of a key changed here: only the person's first change had the filled-in value as "before" ----- */
describe('#1 a dated key changed here keeps its past from the account', () => {
  const VEG = stable('vegetarian');
  /** This phone's older copy of `c`, cleaned by this version (Vegetarian filled in), then changed here. */
  function mine(c: Cfg, changes: [string, Cfg['settings']['diet']][]): Cfg {
    let m = cleanCfg(older(c));
    for (const [on, diet] of changes) m = withHistory(m, { ...m, settings: { ...m.settings, diet } }, on);
    return m;
  }
  const dietOn = (c: unknown, ds: string[]) => ds.map((d) => versionOn(cleanCfg(c), d).settings.diet);
  it('when the account also changed something else that day', () => {
    let acct = current();
    acct = withHistory(
      acct,
      { ...acct, settings: { ...acct.settings, protein: acct.settings.protein + 10 } },
      '2026-12-10',
    );
    const out = carryForward('cfg', mine(current(), [['2026-12-10', 'vegan']]), acct, [], { diet: VEG });
    expect(dietOn(out, ['2026-11-19', '2026-11-22', '2026-12-09', '2026-12-10'])).toEqual([
      'vegetarian',
      'pescatarian',
      'pescatarian',
      'vegan',
    ]);
  });
  it('when the person changed it more than once here, only the first change is put right', () => {
    const out = carryForward(
      'cfg',
      mine(current(), [
        ['2026-12-08', 'vegan'],
        ['2026-12-09', 'vegetarian'],
        ['2026-12-10', 'any'],
      ]),
      current(),
      [],
      { diet: VEG },
    );
    expect(dietOn(out, ['2026-11-19', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'])).toEqual([
      'vegetarian',
      'pescatarian',
      'vegan',
      'vegetarian',
      'any',
    ]);
  });
  it('when the account changed it again after the person’s change, the value before theirs is the account’s then', () => {
    let acct = current();
    acct = withHistory(acct, { ...acct, settings: { ...acct.settings, diet: 'any' } }, '2026-12-05');
    const out = carryForward('cfg', mine(current(), [['2026-12-03', 'vegan']]), acct, [], { diet: VEG });
    // Before the person's change: what the account had then (Pescatarian), not its value now.
    expect(dietOn(out, ['2026-11-19', '2026-12-02'])).toEqual(['vegetarian', 'pescatarian']);
  });
});

/* ----- #1 across a restart: the record of what was filled in is kept until the account's copy is seen ----- */
describe('#1 the app closed and opened again before the account’s copy was seen', () => {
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
  /** Starts the app offline on an older copy, runs `offline` (the person's taps), closes it, then starts it again
   *  online. Returns the plan after and what was sent. */
  async function run(
    offline: (m: {
      docs: typeof import('../../src/app/lib/docs.ts');
      dated: typeof import('../../src/app/lib/changes/dated.ts');
      diet: typeof import('../../src/app/lib/diet.ts');
    }) => void,
  ): Promise<{ c: Cfg; put: Cfg | undefined }> {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:cfg', JSON.stringify({ t: 50, data: older(current()) }));
    ls.setItem('plantracker:sv', JSON.stringify({ cfg: 90 }));
    const sent: unknown[] = [],
      answers: (() => Response | Promise<Response>)[] = [
        () => Promise.reject(new TypeError('Failed to fetch')),
        () => Response.json({ user: 'alex@example.com', docs: { cfg: { t: 90, data: current() } } }),
        () => Response.json({ ok: true, t: 91 }),
      ];
    vi.stubGlobal('fetch', async (_p: string, init: RequestInit) => {
      sent.push(init.body ? JSON.parse(String(init.body)) : undefined);
      const a = answers.shift();
      if (!a) throw new Error('no answer left');
      return a();
    });
    {
      const sync = await import('../../src/app/lib/sync.ts');
      sync.loadPhoneCopy();
      await sync.pull();
      expect(sync.sync).toBe('offline');
      offline({
        docs: await import('../../src/app/lib/docs.ts'),
        dated: await import('../../src/app/lib/changes/dated.ts'),
        diet: await import('../../src/app/lib/diet.ts'),
      });
    }
    // Closed and opened again: a fresh start on the same storage.
    vi.resetModules();
    const sync = await import('../../src/app/lib/sync.ts');
    const docs = await import('../../src/app/lib/docs.ts');
    sync.loadPhoneCopy();
    await sync.pull();
    expect(sync.sync).toBe('ok');
    await vi.runAllTimersAsync();
    expect(ls.getItem('plantracker:carry')).toBeNull();
    const put = sent.find((b) => (b as { data?: Cfg })?.data?.settings) as { data: Cfg } | undefined;
    return { c: docs.cfg(), put: put?.data };
  }
  it('another plan change made offline: the account’s diet and reminders still come back, and are sent', async () => {
    const { c, put } = await run(({ docs, dated, diet }) => {
      dated.commit(diet.setSuggestions(docs.cfg(), false, '2026-12-10'));
    });
    expect(c.settings.show.mealIdeas).toBe(false);
    expect(c.settings.diet).toBe('pescatarian');
    expect(c.settings.mealTimes).toEqual({ v: 1, remind: { lunch: '12:30' }, rough: {} });
    expect(put?.settings.diet).toBe('pescatarian');
    expect(put?.settings.mealTimes).toEqual({ v: 1, remind: { lunch: '12:30' }, rough: {} });
  });
  it('Vegan picked offline stays, with the account’s past', async () => {
    const { c, put } = await run(({ docs, dated, diet }) => {
      dated.commit(diet.setDiet(docs.cfg(), 'vegan', '2026-12-10') as never);
    });
    expect(c.settings.diet).toBe('vegan');
    expect(['2026-11-19', '2026-11-22', '2026-12-09'].map((d) => versionOn(c, d).settings.diet)).toEqual([
      'vegetarian',
      'pescatarian',
      'pescatarian',
    ]);
    expect(c.settings.mealTimes).toEqual({ v: 1, remind: { lunch: '12:30' }, rough: {} });
    expect(put?.settings.diet).toBe('vegan');
  });
  it('Vegan picked offline, then Vegetarian again the next day: still the person’s choice', async () => {
    const { c, put } = await run(({ docs, dated, diet }) => {
      dated.commit(diet.setDiet(docs.cfg(), 'vegan', '2026-12-08') as never);
      dated.commit(diet.setDiet(docs.cfg(), 'vegetarian', '2026-12-09') as never);
    });
    expect(c.settings.diet).toBe('vegetarian');
    expect(['2026-12-07', '2026-12-08', '2026-12-09'].map((d) => versionOn(c, d).settings.diet)).toEqual([
      'pescatarian',
      'vegan',
      'vegetarian',
    ]);
    expect(put?.settings.diet).toBe('vegetarian');
  });
  it('Vegan picked offline and undone: the account’s diet comes back', async () => {
    const { c } = await run(({ docs, dated, diet }) => {
      const undo = dated.commit(diet.setDiet(docs.cfg(), 'vegan', '2026-12-10') as never);
      expect(undo()).toBeUndefined();
      dated.commit(diet.setSuggestions(docs.cfg(), false, '2026-12-10'));
    });
    expect(c.settings.diet).toBe('pescatarian');
  });
});
