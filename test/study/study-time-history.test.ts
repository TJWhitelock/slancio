// Review of 0f6f5f80 (must-fix): a study time set, or cleared, after set-up must not rewrite days gone by. A study block
// with no room is marked so when it is placed (noRoom), never worked out later from "no start, and a study time is
// set"; and the study time is saved dated, with the blocks. Made-up plans; the clock is pinned.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setStudyTimes } from '../../src/app/lib/changes/setup.ts';
import { blocksFor, studyPlanned } from '../../src/app/lib/dated.ts';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { type StudyPlan, withStudyPlans } from '../../src/shared/model/studyplans.ts';
import type { Block, Cfg } from '../../src/shared/model/types.ts';
import { cleanBody } from '../../src/shared/model/validate.ts';

const MON = '2027-01-04',
  WED = '2027-01-06';
const chem: StudyPlan = {
  id: 'ch',
  name: 'Chemistry',
  shade: 0,
  target: 'daily',
  week: 0,
  days: [60, 60, 60, 60, 60, 60, 60],
  exams: [],
};
const at = (iso: string): void => {
  vi.setSystemTime(new Date(iso));
};
function plan(block: (d: number) => Block, studyAt?: string): void {
  const c: Cfg = defaultCfg();
  c.settings.start = MON;
  c.settings.track = { ...c.settings.track, study: true };
  c.settings = withStudyPlans(c.settings, [chem], MON);
  if (studyAt) c.settings.setup = { ...(c.settings.setup ?? {}), studyAt } as Cfg['settings']['setup'];
  for (let d = 0; d < 7; d++) c.schedule[d] = [...(c.schedule[d] ?? []).filter((b) => b.kind !== 'study'), block(d)];
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) } });
}
const chemOn = (d: string) => blocksFor(d).base.filter((b) => b.kind === 'study');
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

describe('a study time changed after set-up leaves days gone by as they were', () => {
  it('set on Wednesday: Monday’s any-time Chemistry stays planned (60 min)', () => {
    at(`${MON}T08:00:00`);
    plan((d) => ({ id: `c${d}`, s: '', e: '', label: 'Chemistry', kind: 'study', m: 60, p: 'ch', by: 'setup' }));
    expect(studyPlanned(MON)).toBe(60);
    at(`${WED}T08:00:00`);
    expect(setStudyTimes({ wk: '16:00' }).ok).toBe(true);
    expect(chemOn(MON).map((b) => b.s)).toEqual(['']);
    expect(studyPlanned(MON)).toBe(60);
    // From Wednesday, at a time (16:00, or round the day's work).
    expect(chemOn(WED).map((b) => b.s)).toEqual([expect.stringMatching(/^\d\d:\d\d$/)]);
  });
  it('cleared on Wednesday: Monday’s no-room Chemistry stays off (it had no room that day)', () => {
    at(`${MON}T08:00:00`);
    plan(
      (d) => ({
        id: `c${d}`,
        s: '',
        e: '',
        label: 'Chemistry',
        kind: 'study',
        m: 60,
        p: 'ch',
        by: 'setup',
        noRoom: true,
      }),
      '16:00',
    );
    expect(chemOn(MON)).toEqual([]);
    at(`${WED}T08:00:00`);
    expect(setStudyTimes({ wk: '' }).ok).toBe(true);
    expect(chemOn(MON)).toEqual([]);
    expect(studyPlanned(MON)).toBe(0);
    // From Wednesday, any time that day.
    expect(chemOn(WED).map((b) => b.s)).toEqual(['']);
  });
  it('a set-up block made "any time" in the weekday editor shows on a study-time day', () => {
    at(`${MON}T08:00:00`);
    plan(
      (d) => ({ id: `c${d}`, s: '', e: '', label: 'Chemistry', kind: 'study', m: 60, p: 'ch', by: 'setup' }),
      '16:00',
    );
    expect(chemOn(MON).map((b) => b.label)).toEqual(['Chemistry']);
  });
});
