// Onboarding redesign, fixes from the independent code review (20 Dec): a late move on never undoes Back, set-up's
// study blocks never touch the person's own, an old plan's "Mix" passes back unchanged, and the page registry's
// import of flow.ts stays inside its functions. Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { OPTION_DELAY, optionTap } from '../../src/app/lib/optiontap.ts';
import { studyPlans } from '../../src/app/lib/studyplans.ts';
import { uid } from '../../src/shared/model/dates.ts';
import type { Block } from '../../src/shared/model/types.ts';
import { cleanBlocks } from '../../src/shared/model/validate.ts';
import { useDocs as docs } from '../fixtures.ts';

const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');
const NONE = { exercise: false, diet: false, study: false, planner: false };
async function fresh(areas: Partial<FirstRun['areas']>): Promise<void> {
  docs();
  F._resetFlowForTest();
  const run: FirstRun = {
    first: 'Robin',
    last: 'Kerr',
    handle: '',
    sex: 'female',
    born: '1996-03',
    areas: { ...NONE, ...areas },
    planBy: 'days',
    pic: null,
  };
  expect(
    await finishFirstRun(run, false, {
      saveProfile: async () => true as const,
      savePic: async () => true as const,
      makePic: async () => null,
    }),
  ).toBe(true);
}

describe('a one-question page’s answers: 180 ms on, once, and never after the page has gone', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('a tap keeps the answer at once and moves on 180 ms later', () => {
    const t = optionTap(),
      pick = vi.fn(),
      done = vi.fn();
    expect(OPTION_DELAY).toBe(180);
    t.tap('gym', pick, done);
    expect(pick).toHaveBeenCalledWith('gym');
    vi.advanceTimersByTime(179);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledExactlyOnceWith('gym');
  });
  it('a second tap while that runs does nothing; after it, a tap works again', () => {
    const t = optionTap(),
      pick = vi.fn(),
      done = vi.fn();
    t.tap('gym', pick, done);
    t.tap('home', pick, done);
    vi.advanceTimersByTime(OPTION_DELAY);
    expect(pick).toHaveBeenCalledExactlyOnceWith('gym');
    expect(done).toHaveBeenCalledExactlyOnceWith('gym');
    t.tap('home', pick, done);
    vi.advanceTimersByTime(OPTION_DELAY);
    expect(done).toHaveBeenLastCalledWith('home');
  });
  it('the list gone (the page left, Back) before 180 ms: no move on, and a later tap still works', () => {
    const t = optionTap(),
      pick = vi.fn(),
      done = vi.fn();
    t.tap('gym', pick, done);
    t.stop();
    vi.advanceTimersByTime(OPTION_DELAY * 2);
    expect(done).not.toHaveBeenCalled();
    t.tap('home', pick, done);
    vi.advanceTimersByTime(OPTION_DELAY);
    expect(done).toHaveBeenCalledExactlyOnceWith('home');
  });
  it('OptionList stops its timer when it goes; each page body is its own (keyed by the page)', () => {
    const ui = src('app/components/ui.tsx'),
      flow = src('app/views/setup/Flow.tsx');
    expect(ui).toMatch(/useEffect\(\(\) => \(\) => t\.stop\(\), \[t\]\)/);
    expect(flow).toMatch(/<ExerciseStep\s+key=\{key\}/);
    expect(flow).toMatch(/<DietStep\s+key=\{key\}/);
    // Next on every page (owner, 23 Dec): a tap never moves the page on; F.advanceFrom stays, tested below.
    expect(flow).not.toMatch(/F\.advanceFrom\(area, key, /);
  });
});

describe('a late move on after Back is ignored', () => {
  const gym = { ...F.exDraft(), gym: true, place: 'gym' as const, equip: 'free' as const };
  beforeEach(() => fresh({ exercise: true }));
  it('tapped on Experience, then Back within 180 ms: the flow stays on the page before', () => {
    F.flowView();
    F.goPage('exercise', 'gym-level');
    // Back, before the tap's move on.
    F.goPage('exercise', 'gym-equip');
    const answered = { ...gym, level: 'some' as const };
    expect(F.advanceFrom('exercise', 'gym-level', answered)).toBeUndefined();
    expect(F.pageOf('exercise', answered)).toBe('gym-equip');
  });
  it('still on the page tapped: on to the next page', () => {
    F.flowView();
    F.goPage('exercise', 'gym-level');
    const answered = { ...gym, level: 'some' as const };
    expect(F.advanceFrom('exercise', 'gym-level', answered)).toBeNull();
    expect(F.pageOf('exercise', answered)).toBe('gym-aim');
  });
});

describe('set-up’s study blocks never touch the person’s own', () => {
  const subj = (o: Partial<F.SubjectDraft> = {}): F.SubjectDraft => ({
    ...F.subjectDraft(),
    name: 'Spanish',
    target: 'daily',
    mins: 90,
    preset: 'weekdays',
    days: [1, 2, 3, 4, 5],
    ...o,
  });
  const study = (day: number): Block[] => (cfg().schedule[day] ?? []).filter((b) => b.kind === 'study');
  const put = (day: number, f: (l: Block[]) => Block[]): void => {
    cfg().schedule = { ...cfg().schedule, [day]: f(cfg().schedule[day] ?? []) };
  };
  const again = (o: Partial<F.SubjectDraft> = {}): string | null => {
    F._resetFlowForTest();
    const one = F.draftOf('study').subjects[0] as F.SubjectDraft;
    return F.saveArea('study', { subjects: [{ ...one, ...o }], gone: [] });
  };
  beforeEach(async () => {
    await fresh({ study: true });
    expect(F.saveArea('study', { subjects: [subj()], gone: [] })).toBeNull();
  });
  it('set-up’s own blocks are marked as set-up’s, and the mark is kept when the plan is read back', () => {
    const b = study(1);
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ by: 'setup', m: 90, s: '', e: '' });
    expect(cleanBlocks(b, 4)[0]?.by).toBe('setup');
    // Only a study block can carry it, and only as "setup".
    expect(cleanBlocks([{ ...b[0], kind: 'gym' }], 4)[0]?.by).toBeUndefined();
    expect(cleanBlocks([{ ...b[0], by: 'other' }], 4)[0]?.by).toBeUndefined();
  });
  it('a block the person made (no mark, as from Plan or an older app) is never changed by saving Study again', () => {
    const p = studyPlans()[0]?.id ?? '';
    const mine: Block = { id: uid(), s: '', e: '', label: 'Verbs', kind: 'study', m: 20, p };
    put(1, (l) => [...l.filter((b) => b.kind !== 'study'), mine]);
    expect(again({ mins: 60 })).toBeNull();
    expect(study(1)).toEqual([mine]);
    // Set-up's own blocks follow the new minutes.
    expect(study(2).map((b) => b.m)).toEqual([60]);
  });
  it('a timed block of the person’s stays as it is, and no untimed one is added beside it', () => {
    const p = studyPlans()[0]?.id ?? '';
    const timed: Block = { id: uid(), s: '19:00', e: '20:00', label: 'Spanish class', kind: 'study', p };
    put(2, (l) => [...l.filter((b) => b.kind !== 'study'), timed]);
    expect(again({ mins: 60 })).toBeNull();
    expect(study(2)).toEqual([timed]);
  });
  it('a day’s block the person deleted is not put back, unless that day’s time in set-up changed', () => {
    put(3, (l) => l.filter((b) => b.kind !== 'study'));
    // Saved again as it was.
    expect(again()).toBeNull();
    expect(study(3)).toEqual([]);
    // Saturday added: Saturday gets one; Wednesday stays as the person left it.
    expect(again({ preset: 'custom', days: [1, 2, 3, 4, 5, 6] })).toBeNull();
    expect(study(6)).toHaveLength(1);
    expect(study(3)).toEqual([]);
    // Wednesday's time changed in set-up: on Wednesday again, with the new time.
    expect(again({ mins: 45 })).toBeNull();
    expect(study(3).map((b) => b.m)).toEqual([45]);
  });
});

describe('an old plan with the kit as Mix passes back through Exercise and saves nothing', () => {
  beforeEach(() => fresh({ exercise: true }));
  it('trainer kit stored as "mix" (an older app), or not at all', () => {
    const d = {
      ...F.exDraft(),
      gym: true,
      lifts: 3,
      place: 'gym' as const,
      equip: 'free' as const,
      level: 'some' as const,
      aim: 'general' as const,
    };
    expect(F.saveArea('exercise', { ...d, split: F.suggested(d) })).toBeNull();
    for (const old of ['mix', undefined] as const) {
      const tr = cfg().trainer as Record<string, unknown>;
      if (old) tr.equip = old;
      else delete tr.equip;
      const before = JSON.stringify(cfg());
      F._resetFlowForTest();
      const back = F.draftOf('exercise');
      expect(back.equip).toBe('mix');
      expect(F.saveArea('exercise', back)).toBeNull();
      expect(JSON.stringify(cfg())).toBe(before);
    }
  });
});

describe('flow.ts and pages.ts', () => {
  it('pages.ts says no top-level use of F. (the two import each other)', () => {
    expect(src('app/lib/pages.ts').split('\n').slice(0, 12).join('\n')).toMatch(/no top-level use of `F\.`/);
  });
  it('the old exGaps is gone', () => {
    expect(src('app/lib/flow.ts')).not.toMatch(/\bexGaps\b/);
  });
});

describe('words on the session sheet: only what the review and mockups have', () => {
  it('"Each week" keeps its line of help (review section 5); the line saying Keep the same stays the same is gone', () => {
    const c = src('app/components/sheets/cardio.tsx');
    expect(c).toContain('>Build adds a little each week.</small>');
    expect(c).not.toContain('Keep the same stays as it is');
    // The review's line for More left closed, and mockup 08's line on the gym days, stay.
    expect(c).toContain('Left closed: a tick when it’s done, kept the same each week.');
    expect(src('app/views/setup/ExerciseStep.tsx')).toContain('Filled from {SPLITS[k].name}. Tap a day to change it.');
  });
});
