// Review item 29, the tidy-up: every Undo of the whole plan is guarded (a merge from another device in between makes it
// refuse, rather than silently take that device's changes back), and every action that writes several parts of the plan
// in one tap writes parts the field-by-field merge keeps together (planmerge.ts groups).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { changedGroups } from '../../src/shared/model/planmerge.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';

function fakeStorage(): Storage {
  const m = new Map<string, string>();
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
const ok =
  (body: unknown, status = 200) =>
  () =>
    Response.json(body, { status });
function fakeServer(answers: (() => Response)[]) {
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const a = answers.shift();
    if (!a) throw new Error(`no answer left for ${init.method} ${path}`);
    return a();
  });
}
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('localStorage', fakeStorage());
  vi.stubGlobal('location', { assign: vi.fn(), reload: vi.fn() });
  vi.stubGlobal('caches', { keys: async () => [], delete: async () => true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A set-up plan: a weight known (for Moderate protein), a study plan stored, two habits. */
const setUp = (): Cfg => {
  const c = cleanCfg(defaultCfg());
  c.settings.calc = { born: 1990, height: 175, weight: 70, day: 'sit', sessions: 2, aim: 'keep' };
  c.settings.protein = 150;
  c.settings.studyPlans = [
    { id: 'p1', name: 'Spanish', shade: 0, target: 'weekly', week: 180, days: [0, 0, 0, 0, 0, 0, 0], exams: [] },
  ];
  c.habits = [
    { k: 'h-a', label: 'Read' },
    { k: 'h-b', label: 'Water' },
  ];
  return cleanCfg(c);
};

describe('every Undo of the whole plan is guarded', () => {
  const files = (d: string): string[] =>
    readdirSync(d).flatMap((f) => {
      const p = join(d, f);
      return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
    });
  it('each copy taken to put back (snapshot) goes through guarded() or a fingerprint check, or is a rollback at once', () => {
    const found: string[] = [];
    for (const f of files('src/app')) {
      if (f.endsWith(join('lib', 'docs.ts'))) continue;
      const lines = readFileSync(f, 'utf8').split('\n');
      lines.forEach((line, i) => {
        if (!/\bsnapshot\(/.test(line)) return;
        // The rest of the function it is in: up to the next declaration at the start of a line.
        const end = lines.findIndex((l, j) => j > i && /^(export )?(function|const|let) /.test(l)),
          body = lines.slice(i, end < 0 ? undefined : end).join('\n');
        const guardedHere = /\bguarded\(|\bfingerprint\(|\bsetUpToast\(/.test(body),
          // A failed save put back straight away, before anything else can run (flow.ts saveFrom).
          rollback = /if \(!o\.ok\) \{\s*back\(\);\s*return/.test(body) && !/toast\([^;]*\bback\b/.test(body);
        found.push(`${f}:${i + 1}`);
        expect(guardedHere || rollback, `${f}:${i + 1}`).toBe(true);
      });
    }
    expect(found.length).toBeGreaterThan(10);
    // setUpToast guards what it is given.
    expect(readFileSync('src/app/lib/actions.ts', 'utf8')).toMatch(
      /export function setUpToast\(area: SetupArea, back: \(\) => void\): void \{\n\s*const undo = guarded\(back, \['cfg'\]\)/,
    );
  });
  it('a whole-plan Undo after a merge from another device refuses, and changes nothing', async () => {
    const theirs = setUp();
    theirs.settings.mealPrefs.allergens = ['milk'];
    fakeServer([
      ok({ user: 'alex@example.com', docs: { cfg: { t: 100, data: setUp() } } }),
      ok({ user: 'alex@example.com', docs: { cfg: { t: 900, data: theirs } } }),
    ]);
    const sync = await import('../../src/app/lib/sync.ts');
    const docs = await import('../../src/app/lib/docs.ts');
    const ui = await import('../../src/app/lib/ui.ts');
    const actions = await import('../../src/app/lib/actions.ts');
    sync.loadPhoneCopy();
    await sync.pull();
    actions.setFoodTargets({ kcal: 2100, protein: 120, carbs: 250, fat: 70, fibre: 30, kept: null });
    const undo = ui.toastUndo;
    expect(undo).not.toBeNull();
    await sync.pull(); // the other device's newer plan: combined here
    expect(docs.cfg().settings.mealPrefs.allergens).toEqual(['milk']);
    expect(undo?.()).toBe("It has changed since, so it wasn't put back");
    expect(docs.cfg().settings.kcal).toBe(2100);
    expect(docs.cfg().settings.mealPrefs.allergens).toEqual(['milk']);
  });
});

describe('the coupling audit: one tap writes parts the merge keeps together', () => {
  async function app() {
    const docs = await import('../../src/app/lib/docs.ts');
    docs._setDocsForTest({ cfg: { t: 1, data: setUp() } });
    return {
      docs,
      actions: await import('../../src/app/lib/actions.ts'),
      plan: await import('../../src/app/lib/changes/plan.ts'),
      ex: await import('../../src/app/lib/changes/exercise.ts'),
      study: await import('../../src/app/lib/changes/study.ts'),
      eats: await import('../../src/app/lib/eats.ts'),
    };
  }
  /** The groups one action changed: all within `allowed`, and at least one. */
  async function touches(
    run: (a: Awaited<ReturnType<typeof app>>) => unknown,
    allowed: string[],
    prep?: (a: Awaited<ReturnType<typeof app>>) => unknown,
  ) {
    const a = await app();
    await prep?.(a);
    const before = JSON.parse(JSON.stringify(a.docs.cfg())) as Cfg;
    await run(a);
    const got = changedGroups(before, a.docs.cfg());
    expect(got.length).toBeGreaterThan(0);
    expect(got.filter((g) => !allowed.includes(g))).toEqual([]);
    return got;
  }
  it('Moderate protein on sets the protein target: one group (targets)', async () => {
    expect(await touches((a) => a.actions.setFoodSwitch('moderateProtein', true), ['targets'])).toEqual(['targets']);
  });
  it('Work my targets out again: one group (targets)', async () => {
    const kept = {
      born: 1990,
      height: 175,
      weight: 72,
      day: 'sit' as const,
      sessions: 2 as const,
      aim: 'keep' as const,
    };
    await touches(
      (a) => a.actions.setFoodTargets({ kcal: 2100, protein: 120, carbs: 250, fat: 70, fibre: 30, kept }),
      ['targets'],
    );
  });
  it('weigh-in days show their row: one group', async () => {
    expect(await touches((a) => a.plan.setWeighDays([2]), ['weigh-ins'])).toEqual(['weigh-ins']);
  });
  it('how food is tracked, with macros by meal and the set-up: one group (areas)', async () => {
    await touches((a) => a.plan.setFood('meal'), ['choices in What you track']);
    await touches((a) => a.plan.setTrack({ study: false }), ['choices in What you track']);
  });
  it('a split chosen: the training plan, the names of exercises it drops, and the week’s gym blocks', async () => {
    await touches(
      (a) => a.ex.chooseSplit({ id: 'ppl3' }),
      // Exercise names are combined from both (never lost); gym blocks follow the training plan used.
      ['programme', 'exercise names kept', 'times in Your day'],
    );
    await touches(
      (a) => a.ex.setGymDays([1, 3, 6]),
      ['programme', 'times in Your day'],
      (a) => a.ex.chooseSplit({ id: 'ppl3' }),
    );
  });
  it('study plans saved: the study plans and the study blocks they place in the week', async () => {
    await touches(
      (a) =>
        a.study.savePlans([
          { id: 'p1', name: 'Spanish', shade: 0, target: 'daily', week: 180, days: [0, 60, 0, 60, 0, 0, 0], exams: [] },
        ]),
      // The week's blocks are combined by id, so the study blocks placed go with the device that placed them.
      ['study plans and exams', 'times in Your day'],
    );
  });
  it('a habit removed: the habit and its row on Today, both combined by key', async () => {
    await touches(
      (a) => {
        a.plan.toggleShow('h-a');
        a.plan.removeHabit('h-a');
      },
      ['habits', 'choices in Show on Today'],
    );
  });
  it('the diet chosen in Settings, and that it was chosen: one group (diet)', async () => {
    expect(await touches((a) => a.actions.setDietType('vegan'), ['diet'])).toEqual(['diet']);
  });
  it('eating times and the cardio plan are groups of their own', async () => {
    await touches((a) => a.eats.setEats(5), ['eating times']);
    await touches((a) => a.ex.saveCardio({ ...defaultCardio('2026-12-28'), perWeek: 2 }), ['cardio plan']);
  });
});

describe('no read-only "newer version" paths (final review S11)', () => {
  it('the app never says a part of the plan was saved by a newer version: the account refuses one', () => {
    const files = (d: string): string[] =>
      readdirSync(d).flatMap((f) => {
        const p = join(d, f);
        return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
      });
    const found = [...files('src/app'), ...files('src/shared')].filter((f) =>
      /saved by a newer version|changed on a newer version|READ_ONLY|newerWork/.test(readFileSync(f, 'utf8')),
    );
    expect(found).toEqual([]);
  });
});
