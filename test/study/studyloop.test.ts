// Phase 16a, the study loop: a study timer that logs when it stops, subjects for study, and hours banked towards the
// exam.
import { describe, expect, it } from 'vitest';
import { _setDocsForTest, cfg, readDay } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanBody, cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import {
  RUN_MAX,
  discardRun,
  moveStudy,
  setRunSub,
  skipToday,
  startRun,
  stopRun,
  tick,
} from '../../src/app/lib/changes/day.ts';
import { addSubject, removeSubject } from '../../src/app/lib/changes/plan.ts';
import { banked, bySubject, lastSubject, running, runs, studyOn } from '../../src/app/lib/study.ts';
import type { Day } from '../../src/shared/model/types.ts';

const MON = '2026-11-16'; // the starter plan has a study block, mon-study, 19:30 to 20:30, on weekdays
const at = (d: string, hm: string): number => new Date(`${d}T${hm}:00`).getTime();
const editTick = (): void => {
  tick(MON, 'mon-study'); // ticked from its row while the timer ran
};
function setup(days: Record<string, Day> = {}, set: (c: ReturnType<typeof defaultCfg>) => void = () => {}) {
  const c = defaultCfg();
  c.settings.start = MON;
  c.settings.studyMin = 5;
  set(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) }, ...months });
}

describe('the study timer', () => {
  it('started from a study block, ticks that block with the real minutes and the subject', () => {
    setup();
    expect(startRun(MON, at(MON, '19:30'), 'mon-study', 'Subject A')).toBe(true);
    expect(readDay(MON).run).toMatchObject({ id: 'mon-study', sub: 'Subject A' });
    expect(startRun(MON, at(MON, '19:31'))).toBe(false); // one at a time
    expect(stopRun(MON, at(MON, '20:12'))).toBe(42);
    const r = readDay(MON);
    expect(r.run).toBeUndefined();
    // Phase L5: with when it really started and finished (the block is a window, 19:30 to 20:30).
    expect(r.t?.['mon-study']).toEqual({ m: 42, k: 'study', l: 'Study', sub: 'Subject A', s: '19:30', e: '20:12' });
    expect(studyOn(MON)).toBe(42);
  });
  it('with no block, adds a done session at the times it ran', () => {
    setup({ [MON]: { t: { 'mon-study': { m: 60, k: 'study', l: 'Study' } } } });
    startRun(MON, at(MON, '21:00') + 50000); // 21:00:50
    expect(stopRun(MON, at(MON, '21:25') + 10000)).toBe(24);
    const x = readDay(MON).extra?.[0];
    // Phase L5: named after its study plan (a plan from before: "Study", from the exam's name, here none).
    expect(x).toMatchObject({ label: 'Study', mins: 24, kind: 'study', s: '21:00', e: '21:24', done: true });
    expect(readDay(MON).t?.['mon-study']?.m).toBe(60); // the ticked block is left as it was
    expect(studyOn(MON)).toBe(84);
    startRun(MON, at(MON, '22:00'), undefined, 'Subject B');
    stopRun(MON, at(MON, '22:30'));
    expect(readDay(MON).extra?.[1]).toMatchObject({ label: 'Study', sub: 'Subject B', mins: 30 });
  });
  it("if the block was ticked while the timer ran, the timer's time replaces it, so nothing counts twice", () => {
    setup();
    startRun(MON, at(MON, '19:30'), 'mon-study', 'Subject B');
    editTick();
    expect(stopRun(MON, at(MON, '20:10'))).toBe(40);
    expect(readDay(MON).t?.['mon-study']).toEqual({
      m: 40,
      k: 'study',
      l: 'Study',
      sub: 'Subject B',
      s: '19:30',
      e: '20:10',
    });
    expect(readDay(MON).extra ?? []).toEqual([]);
    expect(studyOn(MON)).toBe(40);
  });
  it('if the block was skipped or moved while the timer ran, the time is logged as a session instead', () => {
    setup();
    startRun(MON, at(MON, '19:30'), 'mon-study');
    moveStudy(MON, 'mon-study', '2026-11-17');
    expect(stopRun(MON, at(MON, '20:00'))).toBe(30);
    expect(readDay(MON).t?.['mon-study']).toBeUndefined();
    expect(readDay(MON).extra?.[0]).toMatchObject({ mins: 30, done: true });
  });
  it('if the block was skipped while the timer ran, the time is logged as a session', () => {
    setup();
    startRun(MON, at(MON, '19:30'), 'mon-study');
    skipToday(MON, 'mon-study');
    expect(stopRun(MON, at(MON, '19:50'))).toBe(20);
    expect(readDay(MON).t?.['mon-study']).toBeUndefined();
    expect(readDay(MON).extra?.[0]).toMatchObject({ mins: 20, done: true, label: 'Study', s: '19:30', e: '19:50' });
  });
  it('a full day still takes the time on a study block or extra study the timer was for', () => {
    const extra = Array.from({ length: 29 }, (_, i) => ({
      id: `e${i}`,
      label: 'x',
      kind: 'routine' as const,
      mins: 0,
      s: '',
      e: '',
    }));
    setup({ [MON]: { extra: [...extra, { id: 'st', label: 'Moved study', kind: 'study', mins: 60, s: '', e: '' }] } });
    startRun(MON, at(MON, '19:30'), 'mon-study');
    expect(stopRun(MON, at(MON, '20:00'))).toBe(30);
    expect(readDay(MON).t?.['mon-study']?.m).toBe(30);
    startRun(MON, at(MON, '21:00'), 'st');
    expect(stopRun(MON, at(MON, '21:45'))).toBe(45);
    expect(readDay(MON).extra?.[29]).toMatchObject({ id: 'st', done: true, mins: 45 });
  });
  it('a day already holding 30 things takes no new session: the timer keeps running', () => {
    const extra = Array.from({ length: 30 }, (_, i) => ({
      id: `e${i}`,
      label: 'x',
      kind: 'routine' as const,
      mins: 0,
      s: '',
      e: '',
    }));
    setup({ [MON]: { extra } });
    startRun(MON, at(MON, '19:00'));
    expect(stopRun(MON, at(MON, '19:30'))).toBeNull();
    expect(readDay(MON).run).toBeDefined();
    expect(readDay(MON).extra).toHaveLength(30);
  });
  it('started from extra study not yet done, marks that done with the real minutes', () => {
    setup({ [MON]: { extra: [{ id: 'x1', label: 'Moved study', kind: 'study', mins: 60, s: '', e: '' }] } });
    startRun(MON, at(MON, '18:00'), 'x1');
    stopRun(MON, at(MON, '18:50'));
    expect(readDay(MON).extra).toEqual([
      // Phase L5: at its real times.
      { id: 'x1', label: 'Moved study', kind: 'study', mins: 50, s: '18:00', e: '18:50', done: true },
    ]);
  });
  it('logs at least a minute and at most twelve hours, and past midnight on the day it started', () => {
    setup();
    startRun(MON, at(MON, '20:00'));
    expect(stopRun(MON, at(MON, '20:00') + 5000)).toBe(1);
    // Phase L5: inside the planned block (19:30 to 20:30), so it ticks it.
    expect(readDay(MON).t?.['mon-study']).toMatchObject({ m: 1, s: '20:00', e: '20:01' });
    startRun(MON, at(MON, '23:30'));
    expect(running('2026-11-17')).toMatchObject({ day: MON });
    expect(stopRun(MON, at('2026-11-17', '00:15'))).toBe(45);
    // Its real finish, past midnight.
    expect(readDay(MON).extra?.[0]).toMatchObject({ s: '23:30', e: '00:15', mins: 45 });
    expect(studyOn('2026-11-17')).toBe(0);
    startRun(MON, at(MON, '08:00'));
    expect(stopRun(MON, at('2026-11-18', '08:00'))).toBe(RUN_MAX);
  });
  it('finds timers left running in the past week, latest first, and none older', () => {
    setup({
      '2026-11-16': { run: { at: at('2026-11-16', '19:00') } },
      '2026-11-18': { run: { at: at('2026-11-18', '08:00') } },
      '2026-11-08': { run: { at: at('2026-11-08', '08:00') } },
    });
    expect(runs('2026-11-18').map((x) => x.day)).toEqual(['2026-11-18', '2026-11-16']);
    expect(running('2026-11-18')?.day).toBe('2026-11-18');
    expect(running('2026-11-22')?.day).toBe('2026-11-18');
    expect(runs('2026-11-14').map((x) => x.day)).toEqual(['2026-11-08']);
  });
  it('can be thrown away without logging anything', () => {
    setup();
    startRun(MON, at(MON, '19:30'), 'mon-study');
    discardRun(MON);
    expect(readDay(MON).run).toBeUndefined();
    expect(studyOn(MON)).toBe(0);
    expect(stopRun(MON, at(MON, '20:00'))).toBeNull();
  });
});

describe('saved data', () => {
  it('keeps a running timer and study subjects, and drops junk', () => {
    const d = cleanDay({
      run: { at: at(MON, '19:30'), id: 'mon-study', sub: ' Subject A ', x: 1 },
      t: { 'mon-study': { m: 30, k: 'study', l: 'Study', sub: 'Subject B' } },
      extra: [{ id: 'x1', label: 'S', kind: 'study', mins: 20, s: '', e: '', done: true, sub: 'Subject C' }],
    });
    expect(d.run).toEqual({ at: at(MON, '19:30'), id: 'mon-study', sub: 'Subject A' });
    expect(d.t?.['mon-study']?.sub).toBe('Subject B');
    expect(d.extra?.[0]?.sub).toBe('Subject C');
    expect(cleanDay({ run: { at: 'soon' } }).run).toBeUndefined();
    expect(cleanDay({ run: { at: 5 } }).run).toBeUndefined();
    expect(cleanDay({ t: { a: { m: 1, k: 'study', l: 'S', sub: 7 } } }).t?.a).toEqual({ m: 1, k: 'study', l: 'S' });
  });
  it('keeps up to twelve distinct subjects in settings, and older plans have none', () => {
    const c = defaultCfg() as unknown as { settings: Record<string, unknown> };
    c.settings.subjects = [
      'Subject D',
      'Subject D',
      'subject d',
      '',
      5,
      ...Array.from({ length: 20 }, (_, i) => `S${i}`),
    ];
    const s = cleanCfg(c).settings.subjects;
    expect(s[0]).toBe('Subject D');
    expect(s).not.toContain('');
    expect(new Set(s.map((x) => x.toLowerCase())).size).toBe(s.length);
    expect(s).not.toContain('subject d');
    expect(s.length).toBeLessThanOrEqual(12);
    delete c.settings.subjects;
    expect(cleanCfg(c).settings.subjects).toEqual([]);
  });
});

describe('hours banked and by subject', () => {
  it('counts study done against what was due since the plan started, up to the exam', () => {
    // 5 hours a week over five one-hour weekday blocks: an hour due each weekday. Exam on the second Friday.
    setup(
      {
        [MON]: { t: { 'mon-study': { m: 90, k: 'study', l: 'Study' } } },
        '2026-11-17': { t: { 'tue-study': { m: 60, k: 'study', l: 'Study' } } },
      },
      (c) => {
        c.settings.exam = '2026-11-27';
        c.settings.taper = false; // the exam fortnight's extra study is tested in test/exercise/taper.test.ts
      },
    );
    const b = banked('2026-11-19'); // Thursday: Mon, Tue and Wed were due
    expect(b.done).toBe(150);
    expect(b.due).toBe(180);
    expect(b.total).toBe(600); // ten weekdays up to the exam
    expect(b.to).toBe('2026-11-27');
    cfg().settings.exam = '';
    expect(banked('2026-11-19').to).toBe('2027-05-16'); // no exam: the plan's 26 weeks
    cfg().settings.exam = '2027-08-01';
    // An exam after the old plan length ends: up to the exam, as the length no longer ends anything (K-int r1a #5).
    expect(banked('2026-11-19').to).toBe('2027-08-01');
  });
  it('days off are not due', () => {
    setup({ '2026-11-17': { off: 'Sick day' } }, (c) => {
      c.settings.exam = '2026-11-20';
      c.settings.taper = false;
    });
    expect(banked('2026-11-19')).toMatchObject({ due: 120, total: 240 });
  });
  it('adds up study by subject, most first, with study that has none grouped together', () => {
    setup({
      [MON]: {
        t: { 'mon-study': { m: 60, k: 'study', l: 'Study', sub: 'Subject B' } },
        extra: [
          { id: 'a', label: 'Subject D', kind: 'study', mins: 90, s: '', e: '', done: true, sub: 'Subject D' },
          { id: 'b', label: 'Later', kind: 'study', mins: 30, s: '', e: '' }, // not done: doesn't count
          { id: 'c', label: 'Extra study', kind: 'study', mins: 20, s: '', e: '', done: true },
        ],
      },
      '2026-11-18': { t: { 'wed-study': { m: 45, k: 'study', l: 'Study', sub: 'Subject B' } } },
    });
    expect(bySubject(MON, '2026-11-22')).toEqual([
      { sub: 'Subject B', m: 105 },
      { sub: 'Subject D', m: 90 },
      { sub: '', m: 20 },
    ]);
  });
});

describe('subjects', () => {
  it('adds each subject once, up to twelve, and removing one keeps its past hours', () => {
    setup({ [MON]: { t: { 'mon-study': { m: 60, k: 'study', l: 'Study', sub: 'Subject B' } } } });
    expect(addSubject('  Subject B ').ok).toBe(true);
    expect(addSubject('subject b').ok).toBe(false);
    expect(addSubject('   ').ok).toBe(false);
    for (let i = 0; i < 11; i++) addSubject(`S${i}`);
    expect(cfg().settings.subjects).toHaveLength(12);
    expect(addSubject('One more').ok).toBe(false);
    removeSubject('Subject B');
    expect(cfg().settings.subjects).not.toContain('Subject B');
    expect(bySubject(MON, MON)).toEqual([{ sub: 'Subject B', m: 60 }]);
  });
  it('the running timer can change subject, or have none', () => {
    setup();
    startRun(MON, at(MON, '19:30'));
    setRunSub(MON, 'Subject C');
    expect(readDay(MON).run?.sub).toBe('Subject C');
    setRunSub(MON, ' ');
    expect(readDay(MON).run?.sub).toBeUndefined();
  });
  it('starts the next session with the subject studied last, if it is still on the list', () => {
    setup(
      {
        [MON]: { t: { 'mon-study': { m: 60, k: 'study', l: 'Study', sub: 'Subject B' } } },
        '2026-11-17': {
          extra: [{ id: 'a', label: 'L', kind: 'study', mins: 30, s: '', e: '', done: true, sub: 'Subject C' }],
        },
      },
      (c) => {
        c.settings.subjects = ['Subject B', 'Subject C'];
      },
    );
    expect(lastSubject('2026-11-18')).toBe('Subject C');
    cfg().settings.subjects = ['Subject B'];
    expect(lastSubject('2026-11-18')).toBe('Subject B');
    cfg().settings.subjects = [];
    expect(lastSubject('2026-11-18')).toBe('');
  });
});
