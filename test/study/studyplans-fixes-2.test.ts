// Phase L5 review r2 (L5-logic-r2.md): the ledger keeps which exam a frozen day had; the timer's own block keeps an
// earlier tick; the same time logged twice on a ticked block counts once; the Study minimum with no plans says so. Made-up data only ("Practice Exam", "Part A", "Spanish").
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { setStudyMinutes, startRun, stopRun, tick, tickExtra } from '../../src/app/lib/changes/day.ts';
import * as S from '../../src/app/lib/changes/study.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { ledgerJudge } from '../../src/app/lib/dated.ts';
import { cleanHistory, compactHistory, type DatedCfg, historyOf, withHistory } from '../../src/app/lib/history.ts';
import { studyOn } from '../../src/app/lib/study.ts';
import * as U from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanDay } from '../../src/shared/model/validate.ts';
import { MON, useDocs as setDocs } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
const at = (d: string, hm: string): number => new Date(`${d}T${hm}:00`).getTime();
const setNow = (d: string, hm = '12:00'): void => {
  vi.setSystemTime(new Date(`${d}T${hm}:00`));
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  setNow(MON);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the ledger keeps no exam names or ids: nothing reads them', () => {
  it('compaction writes none, and a stored ledger’s are dropped on load', () => {
    setDocs({}, (c) => {
      c.settings.exam = D(20);
      c.settings.examName = 'Practice Exam';
    });
    const c = withHistory(cfg(), { ...structuredClone(cfg()), settings: { ...cfg().settings, lifts: 4 } }, D(1));
    const out = compactHistory(c, ledgerJudge(D(30)), { from: MON, today: D(30), target: 0 }) as DatedCfg;
    const ledger = historyOf(out)?.ledger as Record<string, unknown> | undefined;
    expect(ledger?.exam).toBeDefined();
    expect(ledger && 'examRefs' in ledger).toBe(false);
    const ok = { from: MON, until: D(14), days: {}, targets: {}, weeks: {} };
    const loaded = cleanHistory({
      v: 1,
      changes: [],
      ledger: { ...ok, examRefs: { [MON]: ['p1', 'e1', '', 'Study'] } },
    });
    expect(Object.keys((loaded as { ledger?: object })?.ledger ?? {})).not.toContain('examRefs');
  });
});

describe('nits', () => {
  const block = (c: Cfg): void => {
    c.schedule[1] = [{ id: 's', s: '18:00', e: '21:00', label: 'Study', kind: 'study' }];
  };
  it('#4 the timer started on a block already ticked adds to it, never replaces it', () => {
    setDocs({}, block);
    tick(MON, 's');
    setStudyMinutes(MON, 's', 90);
    startRun(MON, at(MON, '19:00'), 's');
    expect(readDay(MON).run?.had).toBe(1);
    stopRun(MON, at(MON, '19:20'));
    expect(studyOn(MON)).toBe(110);
    // Ticked by hand while it ran (not before): the timer's time in place of the tick, as before.
    setDocs({}, block);
    startRun(MON, at(MON, '19:00'), 's');
    expect(readDay(MON).run?.had).toBeUndefined();
    tick(MON, 's');
    stopRun(MON, at(MON, '19:20'));
    expect(studyOn(MON)).toBe(20);
  });
  it('#4 the same for study added to the day: done before the timer started, it is added to', () => {
    const x = { id: 'x', label: 'Spanish', kind: 'study' as const, mins: 30, s: '07:00', e: '07:30' };
    setDocs({ [MON]: { extra: [{ ...x, done: true }] } });
    startRun(MON, at(MON, '07:30'), 'x');
    stopRun(MON, at(MON, '07:50'));
    expect(readDay(MON).extra?.[0]).toMatchObject({ mins: 50, s: '07:00', e: '07:50', done: true });
    // Marked done while it ran: the timer's time in its place.
    setDocs({ [MON]: { extra: [x] } });
    startRun(MON, at(MON, '07:30'), 'x');
    tickExtra(MON, 'x');
    stopRun(MON, at(MON, '07:50'));
    expect(readDay(MON).extra?.[0]).toMatchObject({ mins: 20, s: '07:30', e: '07:50', done: true });
  });
  it('#4 the flag is stored as 1 only', () => {
    expect(cleanDay({ run: { at: at(MON, '18:00'), had: 1 } }).run).toEqual({ at: at(MON, '18:00'), had: 1 });
    expect(cleanDay({ run: { at: at(MON, '18:00'), had: true } }).run).toEqual({ at: at(MON, '18:00') });
  });
  it('#5 the same time logged twice on a ticked block counts once', () => {
    setDocs({}, block);
    setNow(MON, '23:00');
    tick(MON, 's');
    S.logStudy(MON, 60, '18:00');
    S.logStudy(MON, 60, '18:00');
    expect(studyOn(MON)).toBe(180);
    setDocs({}, block);
    tick(MON, 's');
    setStudyMinutes(MON, 's', 90);
    S.logStudy(MON, 60, '19:00');
    expect(studyOn(MON)).toBe(150);
  });
  it('#6 the Study minimum with no plans says there are none', () => {
    setDocs();
    S.savePlans([], MON);
    U.setUi({ date: MON });
    A.setNumSetting('studyMin', '3');
    expect(U.toastMsg).toBe('No study plans yet: add one in Study');
    expect(cfg().settings.studyPlans).toEqual([]);
  });
});
