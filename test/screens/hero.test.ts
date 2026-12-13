// Phase 13, Today properly: what is still open from earlier in the day, the exam line, and day one.
import { describe, expect, it } from 'vitest';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanBody } from '../../src/shared/model/validate.ts';
import { stillOpen, examLine } from '../../src/app/lib/today.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';

const MON = '2026-11-16'; // the starter plan's Monday: wake 07:00, work 09:00–17:30, gym 18:00–19:00, study 19:30–20:30
function setup(days: Record<string, Day> = {}, tweak: (c: Cfg) => void = () => {}) {
  const c = defaultCfg();
  c.settings.start = MON;
  tweak(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) }, ...months });
}
const labels = (d: string, t: string): string[] => stillOpen(d, t).map((x) => x.label);

describe('still open', () => {
  it('lists timed things whose time has passed and are not done, in time order', () => {
    setup();
    expect(labels(MON, '21:00')).toEqual(['Gym session', 'Study']);
    expect(labels(MON, '19:10')).toEqual(['Gym session']); // study hasn't started
    expect(labels(MON, '17:00')).toEqual([]);
  });
  it('leaves out markers and notes (wake, work, bed), done things and skipped things', () => {
    const c = defaultCfg();
    const study = c.schedule[1]?.find((b) => b.kind === 'study');
    if (!study) throw new Error('no study block');
    setup({ [MON]: { t: { [study.id]: { m: 60, k: 'study', l: 'Study' } } } });
    expect(labels(MON, '23:30')).toEqual(['Gym session']); // bed and work are markers; study is done
    setup({ [MON]: { gym: { choice: 'none' } } as Day });
    expect(labels(MON, '23:30')).toEqual(['Study']); // a rest day settles the gym block
  });
  it('leaves out a block skipped for today', () => {
    const c = defaultCfg();
    const study = c.schedule[1]?.find((b) => b.kind === 'study');
    if (!study) throw new Error('no study block');
    setup({ [MON]: { skip: { [study.id]: { to: '' } } } as unknown as Day });
    expect(labels(MON, '21:00')).toEqual(['Gym session']);
  });
  it('treats something with no end time as lasting 30 minutes', () => {
    setup({}, (c) => {
      c.schedule[1]?.push({ id: 'vit', s: '20:00', e: '', label: 'Vitamins', kind: 'routine' });
    });
    expect(labels(MON, '20:20')).not.toContain('Vitamins');
    expect(labels(MON, '20:30')).toContain('Vitamins');
  });
  it('leaves out "nice to do" things, but includes timed extras for the day', () => {
    setup(
      {
        [MON]: {
          extra: [
            { id: 'x1', s: '13:00', e: '13:30', label: 'Dentist', kind: 'routine' },
            { id: 'x2', s: '13:00', e: '13:30', label: 'Stretch', kind: 'optional' },
            { id: 'x3', s: '13:00', e: '13:30', label: 'Done thing', kind: 'routine', done: true },
          ],
        } as unknown as Day,
      },
      (c) => {
        c.schedule[1]?.push({ id: 'walk', s: '14:00', e: '14:30', label: 'Walk', kind: 'optional' });
      },
    );
    expect(labels(MON, '15:00')).toEqual(['Dentist']);
  });
  it('keeps a workout that was started but not finished as open', () => {
    setup({ [MON]: { gym: { choice: 'lowerA' } } as unknown as Day });
    expect(labels(MON, '21:00')).toContain('Gym session');
  });
  it('does not count something that runs past midnight as over before the day ends', () => {
    setup({}, (c) => {
      c.schedule[1]?.push({ id: 'late', s: '23:30', e: '00:30', label: 'Night shift', kind: 'routine' });
    });
    expect(labels(MON, '01:00')).not.toContain('Night shift'); // not even started
    expect(labels(MON, '23:45')).not.toContain('Night shift'); // happening now
  });
  it('is empty on a day off', () => {
    setup({ [MON]: { off: 'Sick day' } as Day });
    expect(labels(MON, '23:00')).toEqual([]);
  });
});

describe('the exam line', () => {
  it('says how long until the exam and how much study is done since the plan began', () => {
    const c = defaultCfg();
    const study = c.schedule[1]?.find((b) => b.kind === 'study');
    if (!study) throw new Error('no study block');
    setup({ [MON]: { t: { [study.id]: { m: 60, k: 'study', l: 'Study' } } } }, (x) => {
      x.settings.exam = '2026-12-29';
      x.settings.examName = 'Practice Exam';
    });
    expect(examLine('2026-11-17')).toBe('Practice Exam in 42 days · 1 h studied so far');
  });
  it('names it "Your exam" without a name, says "tomorrow" and "today", drops a zero, and is empty without a date', () => {
    setup({}, (x) => {
      x.settings.exam = '2026-11-18';
    });
    expect(examLine('2026-11-17')).toBe('Your exam is tomorrow'); // nothing studied yet: no "0 min" clause
    expect(examLine('2026-11-18')).toBe('Your exam is today');
    // Under ten days, in words (G review r1a #5).
    expect(examLine('2026-11-13')).toBe('Your exam in five days');
    expect(examLine('2026-11-19')).toBeNull();
    setup();
    expect(examLine('2026-11-17')).toBeNull();
  });
  it('is empty when study is switched off', () => {
    setup({}, (x) => {
      x.settings.exam = '2026-12-29';
      x.settings.track.study = false;
    });
    expect(examLine('2026-11-17')).toBeNull();
  });
});
