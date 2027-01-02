// The final set-up walk's study findings (1 Jan): N1 two subjects one after another, N2 "Stop at the exam" for each
// subject, N7 no target after a stopped exam, N8 a week that adds up, W6 one story for exam easing and W10 no study owed
// for time already gone on the start day. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { blocksFor, firstWeekStats, studyPlanned, weekStats } from '../../src/app/lib/dated.ts';
import { _setDocsForTest, cfg } from '../../src/app/lib/docs.ts';
import { freedGym, taperWeek } from '../../src/app/lib/plan.ts';
import { planProgress, planWeekTargets, studyPlans } from '../../src/app/lib/studyplans.ts';
import { planCards } from '../../src/app/lib/studyview.ts';
import { EASE_STUDY } from '../../src/app/lib/taperoffer.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { placedMins, type StudyPlan, weekShares, withStudyPlans } from '../../src/shared/model/studyplans.ts';
import type { Block, Cfg } from '../../src/shared/model/types.ts';
import { cleanBody } from '../../src/shared/model/validate.ts';
import { runExp } from '../runexp.ts';

const mem = (): void => {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  });
};
const at = (iso: string): void => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
};
beforeEach(mem);
afterEach(() => {
  F._resetFlowForTest();
  vi.useRealTimers();
});
/** A screen's words. */
const words = async (file: string, name: string): Promise<string> => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, FunctionComponent>;
  return renderToStaticMarkup(createElement(m[name] as FunctionComponent))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
};
const html = async (file: string, name: string): Promise<string> => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, FunctionComponent>;
  return renderToStaticMarkup(createElement(m[name] as FunctionComponent));
};
const toMin = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/* ----- set-up, as a person does it ----- */
const run: FirstRun = {
  first: 'Ada',
  last: 'Moss',
  handle: '',
  sex: 'female',
  born: '2004-05',
  areas: { exercise: true, study: true, diet: false, planner: false },
  pic: null,
};
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
async function setUp(): Promise<void> {
  _setDocsForTest({ cfg: { t: 1, data: defaultCfg() }, body: { t: 1, data: cleanBody({}) } });
  F._resetFlowForTest();
  F.startQuick();
  expect(await finishFirstRun(run, false, deps)).toBe(true);
  expect(F.saveArea('planner', { ...F.weekDraft(), wake: '07:00', bed: '23:00', works: false })).toBeNull();
}
const training = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  cardioGoal: { ...F.NO_GOAL_DRAFT, aim: 'fitness' },
  cardioSet: 'no',
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'muscle',
  liftAvail: [2, 4],
  cardioAvail: [2, 4],
  cardioExp: { run: runExp('20') },
  lifts: 2,
  liftMins: 45,
  gymTime: '18:00',
  ...o,
});
const subject = (o: Partial<F.SubjectDraft>): F.SubjectDraft => ({ ...F.subjectDraft(), preset: 'custom', ...o });
/** A weekday's timed blocks in the plan: [start, end] minutes with the kind and label. */
const timed = (day: number): { k: string; l: string; s: number; e: number }[] =>
  (cfg().schedule[day] ?? [])
    .filter((b) => (b.kind === 'gym' || b.kind === 'study') && b.s && b.e)
    .map((b) => ({ k: b.kind, l: b.label, s: toMin(b.s), e: toMin(b.e) }));

describe('N1: subjects go one after another, clear of workouts', () => {
  beforeEach(() => at('2027-01-18T08:00:00Z'));
  it('Biology and Chemistry at 16:00 with a workout at 18:00: nothing overlaps, nothing is dropped', async () => {
    await setUp();
    expect(F.saveArea('exercise', training())).toBeNull();
    expect(
      F.saveArea('study', {
        subjects: [
          subject({ name: 'Biology', target: 'daily', mins: 120, days: [1, 2, 3, 4, 5] }),
          subject({ name: 'Chemistry', target: 'weekly', mins: 360, days: [0, 1, 2, 3, 4, 5, 6] }),
        ],
        gone: [],
        time: '16:00',
      }),
    ).toBeNull();
    const gymDays = exerciseOf(cfg()).plan?.split?.weekdays ?? [];
    expect(gymDays.length).toBe(2);
    for (let d = 0; d < 7; d++) {
      const xs = timed(d);
      for (const a of xs)
        for (const b of xs)
          if (a !== b) expect(a.s < b.e && b.s < a.e, `day ${d}: ${a.l} and ${b.l} overlap`).toBe(false);
      // Every subject with minutes that day has a time.
      for (const p of studyPlans())
        if (placedMins(p, d) > 0)
          expect(
            xs.some((x) => x.l === p.name),
            `day ${d}: ${p.name}`,
          ).toBe(true);
    }
    // Biology first at the study time, Chemistry straight after it, or after the workout on a gym day.
    const mon = timed(1),
      gd = gymDays[0] as number,
      gym = timed(gd).find((x) => x.k === 'gym');
    expect(mon.find((x) => x.l === 'Biology')).toMatchObject({ s: 16 * 60, e: 18 * 60 });
    expect(mon.find((x) => x.l === 'Chemistry')?.s).toBe(18 * 60);
    expect(timed(gd).find((x) => x.l === 'Chemistry')?.s).toBe(gym?.e);
    // Placed again on a later save: the same times.
    const before = JSON.stringify(cfg().schedule);
    expect(F.saveArea('study', F.draftOf('study'))).toBeNull();
    expect(JSON.stringify(cfg().schedule)).toBe(before);
  });
  it('no room for a subject: it is not planned that day (not made "any time"), and Your first week says so', async () => {
    await setUp();
    expect(F.saveArea('exercise', training({ gymTime: '12:00' }))).toBeNull();
    expect(
      F.saveArea('study', {
        subjects: [
          subject({ name: 'Biology', target: 'daily', mins: 480, days: [1] }),
          subject({ name: 'Chemistry', target: 'daily', mins: 480, days: [1] }),
        ],
        gone: [],
        time: '09:00',
      }),
    ).toBeNull();
    const mon = '2027-01-18',
      day = blocksFor(mon).base.filter((b) => b.kind === 'study');
    // Biology fits (09:00 to 17:00); Chemistry has no room between waking and bed that day.
    expect(day.map((b) => `${b.label} ${b.s}`)).toEqual(['Biology 09:00']);
    expect(studyPlanned(mon)).toBe(480);
    expect(F.studyNoRoom()).toEqual(['Chemistry isn’t planned on Mon: no room that day.']);
    const { SetupFlow } = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
      )) as { SetupFlow: FunctionComponent<{ view: string }> },
      page = renderToStaticMarkup(createElement(SetupFlow, { view: 'last' })).replace(/<[^>]+>/g, ' ');
    expect(page).toContain('Chemistry isn’t planned on Mon: no room that day.');
    // The Study tab counts it as not planned.
    const ch = studyPlans().find((p) => p.name === 'Chemistry');
    expect(planProgress(ch?.id ?? '', mon, '08:00', mon)?.notPlanned).toBe(480);
  });
});

/* ----- plans built directly ----- */
const setupBlock = (p: string, name: string, day: number, s: string, m: number): Block => {
  const e = `${String(Math.floor((toMin(s) + m) / 60)).padStart(2, '0')}:${String((toMin(s) + m) % 60).padStart(2, '0')}`;
  return { id: `${p}-${day}`, s, e, label: name, kind: 'study', m, p, by: 'setup' };
};
function usePlans(plans: StudyPlan[], start: string, t: string, tweak: (c: Cfg) => void = () => {}): void {
  const c = defaultCfg();
  c.settings.start = start;
  c.settings.track = { ...c.settings.track, study: true };
  c.settings = withStudyPlans(c.settings, plans, t);
  for (let d = 0; d < 7; d++) {
    c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'study' && b.kind !== 'gym');
    let s = 16 * 60;
    for (const p of plans) {
      const m = placedMins(p, d);
      if (!m) continue;
      const hh = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
      c.schedule[d]?.push(setupBlock(p.id, p.name, d, hh, m));
      s += m;
    }
  }
  tweak(c);
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) } });
}
const daily = (
  id: string,
  name: string,
  mins: number,
  days: number[],
  exams: string[] = [],
  stop = false,
): StudyPlan => ({
  id,
  name,
  shade: 0,
  target: 'daily',
  week: 0,
  days: Array.from({ length: 7 }, (_, d) => (days.includes(d) ? mins : 0)),
  exams: exams.map((date, i) => ({ id: `${id}e${i}`, name: '', date })),
  ...(stop ? { untilExam: true as const } : {}),
});
const weekly = (
  id: string,
  name: string,
  week: number,
  on: number[],
  exams: string[] = [],
  stop = false,
): StudyPlan => ({
  ...daily(id, name, 0, [], exams, stop),
  target: 'weekly',
  week,
  on,
});
const studyOf = (d: string): string[] =>
  blocksFor(d)
    .base.filter((b) => b.kind === 'study')
    .map((b) => b.label);

describe('N2 and C13: "Stop at the exam" is kept for each subject', () => {
  const BIO = '2027-02-11',
    CHEM = '2027-02-16',
    plans = [
      daily('bio', 'Biology', 120, [1, 2, 3, 4, 5], [BIO], true),
      weekly('chem', 'Chemistry', 360, [0, 1, 2, 3, 4, 5, 6], [CHEM], true),
    ];
  it('no Biology on or after its exam day, nothing after the last exam', () => {
    at('2027-01-19T08:00:00Z');
    usePlans(plans, '2027-01-18', '2027-01-19');
    expect(studyOf('2027-02-10')).toEqual(['Biology', 'Chemistry']);
    expect(studyOf(BIO)).toEqual(['Chemistry']);
    expect(studyOf('2027-02-12')).toEqual(['Chemistry']);
    expect(studyOf(CHEM)).toEqual([]);
    expect(studyOf('2027-02-18')).toEqual([]);
  });
  it('Settings › Study asks it for each subject, and keeps the answers after the exams', async () => {
    at('2027-02-18T08:00:00Z');
    usePlans(plans, '2027-01-18', '2027-01-19');
    setUi({ settings: true, morePage: 'studyset' });
    const page = await html('views/settings/plans.tsx', 'StudySet'),
      text = page.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const name of ['Biology', 'Chemistry'])
      expect(page).toMatch(
        new RegExp(`aria-label="After the exam: ${name}"[^]*?aria-checked="true"[^>]*>Stop at the exam`),
      );
    expect(text).not.toContain('Set the exam date first');
    expect(text).not.toContain('How long study runs');
    // Keep going for one subject: only that one changes.
    const A = await import('../../src/app/lib/actions.ts');
    expect(A.editStudyPlan('bio', { untilExam: false })).toBe(true);
    expect(studyPlans().map((p) => [p.id, !!p.untilExam])).toEqual([
      ['bio', false],
      ['chem', true],
    ]);
    // Keep going is kept as picked, so Settings shows it chosen.
    const again = await html('views/settings/plans.tsx', 'StudySet');
    expect(again).toMatch(/aria-label="After the exam: Biology"[\s\S]*?aria-checked="true"[^>]*>Keep going/);
  });
  it('an exam added in Settings, never asked: nothing chosen, and study keeps going (review nit)', async () => {
    at('2027-01-19T08:00:00Z');
    usePlans([daily('bio', 'Biology', 120, [1, 2, 3, 4, 5], [BIO])], '2027-01-18', '2027-01-19');
    setUi({ settings: true, morePage: 'studyset' });
    const page = await html('views/settings/plans.tsx', 'StudySet'),
      group = page.slice(page.indexOf('aria-label="After the exam: Biology"'));
    expect(group.slice(0, group.indexOf('</div>'))).not.toContain('aria-checked="true"');
    expect(studyOf('2027-02-22')).toEqual(['Biology']);
  });
});

describe('N7: after a stopped exam nothing is asked for', () => {
  const EXAM = '2027-01-18'; // a Monday
  const pexam = weekly('pe', 'Practice Exam', 600, [0, 1, 2, 3, 4, 5, 6], [EXAM], true);
  it('no target, no "not planned" and no pace in the weeks after, and the week before keeps all of it', async () => {
    at('2027-01-20T09:00:00Z');
    usePlans([pexam], '2026-11-22', '2026-11-22');
    expect(weekStats('2027-01-11').studyTarget).toBe(10);
    expect(weekStats('2027-01-20').studyTarget).toBe(0);
    expect(weekStats('2027-01-27').studyTarget).toBe(0);
    expect(planWeekTargets('2027-01-20')).toEqual({ pe: 0 });
    const card = planCards('09:00', '2027-01-20')[0];
    expect(card?.notPlanned).toBe('');
    setUi({ tab: 'study', settings: false, date: '2027-01-20' });
    const page = await words('views/Study.tsx', 'Study');
    expect(page).not.toMatch(/not planned|Need .* a day|0 min of 10 h/);
    expect(page).toContain('Stopped at the exam');
    // The quiet days after it don't promise study again on Friday.
    expect(page).not.toMatch(/until Friday/);
  });
  it('both subjects stopped, the last exam earlier this week: no target and no Need line (review R4)', async () => {
    at('2027-02-11T09:00:00Z'); // Thursday
    usePlans(
      [
        daily('bio', 'Biology', 30, [1, 2, 3, 4, 5], ['2027-02-08'], true),
        daily('chem', 'Chemistry', 25, [1, 2, 3, 4, 5], ['2027-02-09'], true),
      ],
      '2026-11-22',
      '2026-11-22',
    );
    expect(weekStats('2027-02-11').studyTarget).toBeGreaterThan(0); // Monday's shares were owed
    setUi({ tab: 'study', settings: false, date: '2027-02-11' });
    const page = await words('views/Study.tsx', 'Study');
    expect(page.match(/Stopped at the exam/g)?.length).toBe(2);
    expect(page).not.toMatch(/Need .* a day|No days left|\d+ min of \d+ min/);
    expect(page).toContain('This week');
  });
  it('an exam mid-week: only the days before it are owed', () => {
    const thu = '2027-01-21';
    at('2027-01-19T09:00:00Z');
    usePlans([{ ...pexam, exams: [{ id: 'e', name: '', date: thu }] }], '2026-11-22', '2026-11-22');
    // Monday to Wednesday's shares (weekShares: 1 h 30, 1 h 25, 1 h 25).
    expect(planWeekTargets(thu)).toEqual({ pe: 260 });
  });
});

describe('N8: a weekly target adds up over its days', () => {
  it('set-up says the range when the days differ: 1 h 25 to 1 h 30 (review nit)', () => {
    const x = { ...F.subjectDraft(), name: 'Maths', target: 'weekly' as const, mins: 600, days: [0, 1, 2, 3, 4, 5, 6] };
    expect(F.shareRange(x)).toEqual([85, 90]);
    expect(F.shareRange({ ...x, mins: 360, days: [1, 3, 5] })).toEqual([120, 120]);
  });
  it('10 h over seven days is 1 h 30 on Monday and 1 h 25 on the rest: 10 h exactly, and nothing "not planned"', () => {
    const shares = weekShares(600, [0, 1, 2, 3, 4, 5, 6]);
    expect(shares).toEqual([85, 90, 85, 85, 85, 85, 85]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(600);
    // Any week over any days adds up.
    for (const w of [5, 20, 95, 360, 437, 600, 1234])
      for (const on of [[1], [1, 3, 5], [0, 6], [0, 1, 2, 3, 4, 5, 6]])
        expect(
          weekShares(w, on).reduce((a, b) => a + b, 0),
          `${w} on ${on}`,
        ).toBe(w);
    at('2026-11-23T06:30:00Z');
    usePlans([weekly('pe', 'Practice Exam', 600, [0, 1, 2, 3, 4, 5, 6])], '2026-11-22', '2026-11-22');
    expect(planProgress('pe', '2026-11-23', '06:30', '2026-11-23')?.notPlanned).toBe(0);
  });
});

describe('W6: exam easing tells one story', () => {
  // A week in 2027. (The walk's November 2026 dates are before FREED_STUDY_UNTIL, whose weeks keep what they had:
  // the merge put that date back, 2 Jan, so no week gone by recounts.)
  for (const [exam, wed] of [['2027-01-22', '2027-01-13']] as const)
    it(`a session fewer and the study hours as they were (${wed})`, async () => {
      at(`${wed}T12:00:00Z`);
      const c0 = defaultCfg();
      c0.settings.start = addD(wed, -30);
      c0.settings.exam = exam;
      c0.settings.studyMin = 5;
      c0.settings.lifts = 3;
      c0.settings.taper = true;
      _setDocsForTest({ cfg: { t: 1, data: c0 }, body: { t: 1, data: cleanBody({}) } });
      // What the plan does: one gym session fewer, and the week's study target stays 5 h.
      expect(taperWeek(wed)).toBe(true);
      expect(freedGym(wed)).toBeGreaterThan(0);
      expect(weekStats(wed).studyTarget).toBe(5);
      expect(weekStats(wed).liftTarget).toBe(2);
      // What the card (Study), Exercise and Settings › Study say: that, in the same words.
      setUi({ date: wed, tab: 'gym', settings: false });
      const ex = await words('views/train/Home.tsx', 'Train');
      setUi({ tab: 'study' });
      const study = await words('views/Study.tsx', 'Study');
      setUi({ settings: true, morePage: 'studyset' });
      const set = await words('views/settings/plans.tsx', 'StudySet');
      for (const s of [ex, set]) expect(s).toContain(EASE_STUDY);
      for (const s of [ex, study, set]) {
        expect(s).not.toMatch(/goes to study|more study this week|Nothing extra/);
      }
    });
  it('the card on Study says it too', async () => {
    const wed = '2027-01-06',
      exam = '2027-01-22';
    at(`${wed}T12:00:00Z`);
    usePlans([weekly('p1', 'Maths', 300, [1, 3, 5], [exam])], '2026-12-01', '2026-12-01', (c) => {
      c.settings.lifts = 3;
      c.settings.track = { ...c.settings.track, train: true };
    });
    setUi({ date: wed, tab: 'study', settings: false });
    const study = await words('views/Study.tsx', 'Study');
    expect(study).toContain('Ease training before the exam?');
    expect(study).toContain(EASE_STUDY);
  });
});

describe('W10: time already gone on the start day is not owed', () => {
  const THU = '2027-01-07',
    FRI = '2027-01-08';
  const aws = daily('aws', 'AWS Solutions Architect', 60, [0, 1, 2, 3, 4, 5, 6]);
  const tom = (): void =>
    usePlans([aws], THU, THU, (c) => {
      c.settings.startedAt = `${THU}T21:15`;
      for (let d = 0; d < 7; d++) {
        const b = c.schedule[d]?.find((x) => x.kind === 'study');
        if (b) Object.assign(b, { s: '19:30', e: '20:30' });
      }
    });
  it('Thursday 21:15: nothing owed today, and the week is Friday to Sunday', async () => {
    at(`${THU}T21:15:00Z`);
    tom();
    const pp = planProgress('aws', THU, '21:15', THU);
    expect(pp?.target).toBe(0);
    expect(pp?.notPlanned).toBe(0);
    expect(planCards('21:15', THU)[0]?.line).toBe('Nothing more today');
    expect(firstWeekStats(weekStats(THU)).studyTarget).toBe(3);
    setUi({ tab: 'study', settings: false, date: THU });
    const page = await words('views/Study.tsx', 'Study');
    expect(page).toContain('0 min of 3 h');
    expect(page).toContain('Need 1 h a day to get there');
    expect(page).not.toMatch(/not planned/);
  });
  it('Friday 08:00: 1 h a day to get there, not 1 h 20', async () => {
    at(`${FRI}T08:00:00Z`);
    tom();
    expect(planProgress('aws', FRI, '08:00', FRI)?.target).toBe(60);
    setUi({ tab: 'study', settings: false, date: FRI });
    const page = await words('views/Study.tsx', 'Study');
    expect(page).toContain('0 min of 3 h');
    expect(page).toContain('Need 1 h a day to get there');
  });
  it('started in the morning, before the study time: the whole day is owed', () => {
    at(`${THU}T08:00:00Z`);
    usePlans([aws], THU, THU, (c) => {
      c.settings.startedAt = `${THU}T08:00`;
    });
    expect(planProgress('aws', THU, '08:00', THU)?.target).toBe(60);
    expect(firstWeekStats(weekStats(THU)).studyTarget).toBe(4);
  });
});

describe('the merge’s check: nothing before the study stream’s dates reads differently (2 Jan)', () => {
  const BIO = '2026-12-10',
    bio = (stop: boolean) => daily('bio', 'Biology', 120, [1, 2, 3, 4, 5], [BIO], stop);
  it('a subject that stopped at an exam in December: those weeks owe what they always did', () => {
    at('2027-01-02T08:00:00Z');
    usePlans([bio(false)], '2026-11-16', '2026-11-17');
    const kept = [weekStats('2026-12-07').studyTarget, weekStats('2026-12-14').studyTarget];
    usePlans([bio(true)], '2026-11-16', '2026-11-17');
    expect([weekStats('2026-12-07').studyTarget, weekStats('2026-12-14').studyTarget]).toEqual(kept);
    // Its days after the exam are still shown as they were (EXAM_DAY_FROM 18 Dec: the 14th is before it).
    expect(studyOf('2026-12-14')).toEqual(['Biology']);
  });
});
