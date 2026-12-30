// "My physio's exercises" is never coached and never shared (owner, 21 Dec; agreed rules "My physio's exercises" and
// "Privacy"). Nothing that coaches, plans or suggests reads the list or its ticks: the coach's cards, easier weeks and
// tapers, goal plans, the split builder, "Suggest a week". Nothing that leaves the phone or another person sees reads
// them either: share cards, the feed, spreadsheets, the calendar file, notifications. Nor does anything that judges a day. Walked through the imports, then checked by what
// each gives with and without a list. Agreed Q2 (batch G) is the list's own change, not a reader: adding a library lift
// done with gym sessions takes the app's own accessory sets off (physiosets.ts, test/physio/batch-g-physio-sets.test.ts).
// Made-up data only.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { coachCards } from '../../src/app/lib/coaching.ts';
import { foodCsv, liftsCsv, studyCsv, weighCsv } from '../../src/app/lib/csv.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { buildIcs } from '../../src/app/lib/ics.ts';
import { exFor, suggestion } from '../../src/app/lib/plan.ts';
import { planSchedule } from '../../src/app/lib/remind.ts';
import { buildCard } from '../../src/app/lib/sharecard.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { chooseSplit } from '../../src/shared/model/exerciseplan.ts';
import type { PhysioStore } from '../../src/shared/model/physio.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { MON, useDocs as loadDocs } from '../fixtures.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
/** Every module these import (type-only imports left out: they carry no code). */
function closure(from: string[]): string[] {
  const seen = new Set<string>(),
    todo = from.map((f) => resolve(ROOT, f));
  while (todo.length) {
    const f = todo.pop() as string;
    if (seen.has(f)) continue;
    seen.add(f);
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/(?:^|\n)\s*(import|export)\s+(type\s+)?[^'";]*?['"](\.[^'"]+)['"]/g)) {
      if (m[2]) continue;
      const p = resolve(dirname(f), m[3] as string);
      if (existsSync(p)) todo.push(p);
    }
  }
  return [...seen].map((f) => relative(ROOT, f)).sort();
}
/** The coach, easier weeks and tapers, goal plans, the split builder and "Suggest a week". */
const COACHES = [
  'src/shared/model/coach.ts',
  'src/app/lib/coaching.ts',
  'src/app/lib/coach.ts',
  'src/shared/model/goalplan.ts',
  'src/shared/model/cadence.ts',
  'src/shared/model/splits.ts',
  'src/shared/model/exerciseplan.ts',
  'src/shared/model/cardio.ts',
  'src/shared/model/cardiocards.ts',
  'src/app/lib/exercise.ts',
  'src/app/lib/taperoffer.ts',
  'src/app/lib/plan.ts',
  'src/app/lib/train.ts',
];
/** What leaves the phone or another person sees: share cards, the feed, spreadsheets, the calendar file,
 *  notifications and reminders, and the server's posts, feed and pushes. */
const SHARERS = [
  'src/app/lib/sharecard.ts',
  'src/app/lib/social.ts',
  'src/app/lib/csv.ts',
  'src/app/lib/ics.ts',
  'src/app/lib/notify.ts',
  'src/app/lib/remind.ts',
  'src/app/lib/reminders.ts',
  'src/worker/posts.ts',
  'src/worker/social.ts',
  'src/worker/push.ts',
];
/** What judges a day (as the health answers' boundary). */
const DATED = [
  'src/app/lib/dated.ts',
  'src/shared/model/history.ts',
  'src/app/lib/changes/dated.ts',
  'src/app/lib/stats.ts',
  'src/app/lib/progress.ts',
  'src/app/lib/weekgrid.ts',
];
/** Only the data's own cleaning, carrying and merging may touch the list. */
const KEEPERS = /shared\/model\/(validate|physio|types|carry|merge|planmerge)\.ts$/;
/** The list's screens and changes: never reached from these. */
const APP_MODULES = /(app\/lib\/changes\/physio|views\/train\/Physio|sheets\/physio)\.tsx?$/;
/** Its model: imported only by the cleaning (validate.ts), carrying and merging. */
const MODEL_IMPORT = /from\s+['"][./]*(shared\/model\/)?physio\.ts['"]/;
const READS = /\.physio\b|physioOf|\.px\b|\bpx\s*[:?]|PhysioItem|PhysioStore/;

describe.each([
  ['coaches and plans', COACHES],
  ['shares or sends', SHARERS],
  ['judges a day', DATED],
])('nothing that %s reads the list', (_, from) => {
  const files = closure(from);
  it('walks a real import tree', () => {
    for (const f of from) expect(files).toContain(f);
    expect(files.length).toBeGreaterThan(from.length);
  });
  it('imports none of its modules; its model only through the cleaning', () => {
    expect(files.filter((f) => APP_MODULES.test(f))).toEqual([]);
    expect(files.filter((f) => !KEEPERS.test(f) && MODEL_IMPORT.test(readFileSync(resolve(ROOT, f), 'utf8')))).toEqual(
      [],
    );
  });
  it('reads neither the list nor its ticks: only the cleaning touches them', () => {
    expect(files.filter((f) => !KEEPERS.test(f) && READS.test(readFileSync(resolve(ROOT, f), 'utf8')))).toEqual([]);
  });
});

const TODAY = addD(MON, 30);
const LIST: PhysioStore = {
  v: 1,
  items: [
    { id: 'p1', n: 'Single-leg stand', sets: 3, u: 'sec', hold: 30, side: true, often: { day: 2 }, note: 'Private.' },
    { id: 'p2', n: 'Calf raise', lib: 'calf', sets: 3, u: 'reps', reps: 15, often: 'gym' },
    { id: 'p3', n: 'Squat', lib: 'squat', sets: 10, u: 'reps', reps: 50, often: { week: 7 } },
  ],
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  setUi({ date: TODAY });
});
afterEach(() => vi.useRealTimers());
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};

/** Everything these give, for a plan with a split and logged days, with or without the list and ticks. */
function outputs(withList: boolean): unknown {
  const days: Record<string, Day> = {};
  for (let i = 1; i <= 20; i++) {
    const d = addD(TODAY, -i);
    days[d] = { brisk: 20, ...(withList ? { px: { p1: 2, p2: 1, p3: 1 } } : {}) };
  }
  days[TODAY] = withList ? { px: { p1: 1 } } : {};
  loadDocs(days, (c) => {
    if (withList) c.physio = structuredClone(LIST);
  });
  putPlan(ok(chooseSplit(cfg(), { id: 'fb3', cadence: 3 }, MON)));
  const all = { workouts: true, tops: true, target: true, names: true, protein: true };
  return {
    cards: coachCards(TODAY),
    workouts: cfg().order.map((k) => [exFor(k, TODAY), exFor(k, addD(TODAY, 7))]),
    next: suggestion(TODAY),
    share: buildCard(all, TODAY),
    csv: [liftsCsv(), weighCsv(), studyCsv(), foodCsv()],
    ics: buildIcs(cfg(), TODAY, addD(TODAY, 28), new Date(`${TODAY}T10:00:00Z`)),
    remind: planSchedule(TODAY),
  };
}

describe('the same with or without a list', () => {
  it('coach cards, the workouts and easier weeks, the share card, spreadsheets, calendar and reminders', () => {
    const without = outputs(false),
      withIt = outputs(true);
    expect(cfg().physio).toEqual(LIST);
    expect(JSON.stringify(withIt)).toBe(JSON.stringify(without));
    expect(JSON.stringify(withIt)).not.toMatch(/Single-leg stand|Private\./);
  });
});

describe('Settings › Your data › Privacy says so', () => {
  it('one short part: kept on the account, never shared', async () => {
    loadDocs();
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      path = '../../src/app/views/settings/privacy.tsx',
      m = (await import(path)) as Record<string, () => null>;
    const h = renderToStaticMarkup(createElement(m.Privacy as () => null));
    expect(h).toContain('My physio’s exercises, if you add them');
    expect(h).toContain(
      'The exercises, notes and ticks you add, kept on your account. Never in a share card, the feed, a spreadsheet, a calendar file or a notification.',
    );
  });
});
