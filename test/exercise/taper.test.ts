// Phase 16b, easing training before the exam: in the two weeks up to the exam, a session fewer a week, a set fewer of
// each exercise, the same weights, and the freed session time added to study.
import { describe, expect, it } from 'vitest';
import { _setDocsForTest, cfg, readDay } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanBody, cleanCfg } from '../../src/shared/model/validate.ts';
import {
  examFortnight,
  exFor,
  freedStudy,
  sessionMinutes,
  target,
  taperWeek,
  weekStats,
} from '../../src/app/lib/plan.ts';
import { studyDueOn } from '../../src/app/lib/dated.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { weekChoices } from '../../src/app/lib/week.ts';
import type { Day } from '../../src/shared/model/types.ts';

// Plan from Monday 2 Nov 2026; exam on Friday 4 Dec. The fortnight is 21 Nov to 4 Dec: the weeks of 23 and 30 Nov.
const EXAM = '2026-12-04';
function setup(days: Record<string, Day> = {}, set: (c: ReturnType<typeof defaultCfg>) => void = () => {}) {
  const c = defaultCfg();
  c.settings.start = '2026-11-02';
  c.settings.exam = EXAM;
  c.settings.studyMin = 5;
  c.settings.lifts = 3;
  set(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) }, ...months });
}

/** A month's study target in minutes: each day's due study (dated.ts studyDueOn), less days off and days before the
 *  plan started. */
const monthDue = (from: string): number => {
  let target = 0;
  for (let x = from; x.slice(0, 7) === from.slice(0, 7); x = addD(x, 1)) {
    if (x < cfg().settings.start || readDay(x).off) continue;
    target += studyDueOn(x);
  }
  return Math.round(target);
};
/** The study due in November and December together, each month's target. */
const due = (): number => monthDue('2026-11-01') + monthDue('2026-12-01');

describe('the exam fortnight', () => {
  it('is the fourteen days up to and including the exam, only with an exam and the setting on', () => {
    setup();
    expect(examFortnight('2026-11-20')).toBeNull();
    expect(examFortnight('2026-11-21')).toBe(13);
    expect(examFortnight(EXAM)).toBe(0);
    expect(examFortnight('2026-12-05')).toBeNull();
    cfg().settings.taper = false;
    expect(examFortnight('2026-11-30')).toBeNull();
    cfg().settings.taper = true;
    cfg().settings.exam = '';
    expect(examFortnight('2026-11-30')).toBeNull();
  });
  it('eases a week when at least four of its days are in it', () => {
    setup();
    expect(taperWeek('2026-11-18')).toBe(false); // week of 16 Nov: Sat and Sun only
    expect(taperWeek('2026-11-25')).toBe(true);
    expect(taperWeek('2026-12-02')).toBe(true); // exam week: Mon to Fri
    cfg().settings.exam = '2026-12-01'; // the exam on a Tuesday: its week has only two days in the fortnight
    expect(taperWeek('2026-12-02')).toBe(false);
  });
  it('is on for new and older plans, and can be switched off', () => {
    const c = defaultCfg() as unknown as { settings: Record<string, unknown> };
    delete c.settings.taper;
    expect(cleanCfg(c).settings.taper).toBe(true);
    c.settings.taper = false;
    expect(cleanCfg(c).settings.taper).toBe(false);
  });
});

describe('training in the fortnight', () => {
  it('a lift fewer a week (never below one), and its time goes to study', () => {
    setup();
    const before = weekStats('2026-11-18'),
      during = weekStats('2026-11-25');
    expect(before.liftTarget).toBe(3);
    expect(during.liftTarget).toBe(2);
    expect(sessionMinutes()).toBe(60); // the starter plan's gym blocks are an hour
    expect(before.studyTarget).toBe(5);
    expect(during.studyTarget).toBe(6);
    cfg().settings.lifts = 1;
    expect(weekStats('2026-11-25').liftTarget).toBe(1);
    expect(weekStats('2026-11-25').studyTarget).toBe(5);
    cfg().settings.lifts = 3;
    cfg().settings.studyMin = 0; // no study target: nothing to add to
    expect(weekStats('2026-11-25').studyTarget).toBe(0);
  });
  it("doesn't turn the dropped lift into a class", () => {
    setup({}, (c) => {
      c.settings.pilates = 3; // more classes wanted than there is room for
    });
    const before = weekStats('2026-11-18').classTarget;
    expect(weekStats('2026-11-25').classTarget).toBe(before); // the class target is the same as any other week
  });
  it('a set fewer of each exercise, and the weights hold', () => {
    setup({
      '2026-11-16': {
        gym: {
          choice: 'lowerA',
          done: true,
          sets: {
            hipthrust: [
              { w: 40, r: 12 },
              { w: 40, r: 12 },
              { w: 40, r: 12 },
            ],
          },
        },
      },
    });
    const ex = (d: string) => exFor('lowerA', d).find((e) => e.id === 'hipthrust');
    const e = ex('2026-11-18');
    expect(e).toBeDefined();
    if (!e) return;
    expect(ex('2026-11-25')?.sets).toBe(Math.max(1, e.sets - 1));
    // Phase K: the weight never goes up by itself (the coach's card suggests it), so outside the fortnight it is
    // last time's too; in the fortnight it says why it holds.
    expect(target(e, '2026-11-18')).toMatchObject({ up: false, w: 40, txt: 'Stay at 40 kg' });
    expect(target(e, '2026-11-25')).toMatchObject({
      up: false,
      w: 40,
      txt: 'Keep 40 kg: exam fortnight, no increases',
    });
    cfg().settings.taper = false;
    expect(target(e, '2026-11-25')).toMatchObject({ up: false, w: 40, txt: 'Stay at 40 kg' });
    expect(ex('2026-11-25')?.sets).toBe(e.sets);
    cfg().settings.taper = true;
    // A heavier weight accepted from the coach's card (K-int r1b #6) is used before the fortnight, held in it, and
    // used again once the exam is over, or with easing switched off.
    cfg().coach = { v: 1, dismissed: {}, next: { hipthrust: { w: 42.5, on: '2026-11-17' } }, lighter: [] };
    expect(target(e, '2026-11-18')).toMatchObject({ up: true, w: 42.5, by: 2.5, coach: true });
    expect(target(e, '2026-11-25')).toMatchObject({
      up: false,
      w: 40,
      txt: 'Keep 40 kg: exam fortnight, no increases',
    });
    expect(target(e, '2026-12-07')).toMatchObject({ up: true, w: 42.5, coach: true });
    cfg().settings.taper = false;
    expect(target(e, '2026-11-25')).toMatchObject({ up: true, w: 42.5, coach: true });
  });
});

describe('study in the fortnight', () => {
  it('the extra study counts towards the study due', () => {
    setup();
    const on = due();
    cfg().settings.taper = false;
    expect(on - due()).toBe(120); // an hour more in each of the two exam weeks
  });
});

describe('more cases', () => {
  it('training switched off: nothing to ease, and no extra study', () => {
    setup({}, (c) => {
      c.settings.track.train = false;
    });
    expect(examFortnight('2026-11-30')).toBeNull();
    expect(taperWeek('2026-11-25')).toBe(false);
    expect(weekStats('2026-11-25').studyTarget).toBe(5);
  });
  it('two eased weeks whatever day the exam falls on', () => {
    const weeks = ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07'];
    for (const [exam, eased] of [
      ['2026-11-30', ['2026-11-16', '2026-11-23']], // Monday: the two weeks before
      ['2026-12-03', ['2026-11-23', '2026-11-30']], // Thursday: the week before and the exam week
      ['2026-12-06', ['2026-11-23', '2026-11-30']], // Sunday
    ] as const) {
      setup({}, (c) => {
        c.settings.exam = exam;
      });
      expect(
        weeks.filter((w) => taperWeek(w)),
        exam,
      ).toEqual(eased);
    }
  });
  it('days off leaving one gym day, or a plan with no gym, keep their one or none and add no study', () => {
    const off: Record<string, Day> = {};
    for (const d of ['2026-11-23', '2026-11-25', '2026-11-27', '2026-11-28']) off[d] = { off: 'Holiday' };
    setup(off);
    expect(weekStats('2026-11-25')).toMatchObject({ liftTarget: 1 });
    expect(weekStats('2026-11-25').studyTarget).toBe(2); // four days off: 3 of 7 days' worth of 5 h, to the half hour
    setup({}, (c) => {
      for (const k of Object.keys(c.schedule))
        c.schedule[Number(k)] = (c.schedule[Number(k)] ?? []).filter((b) => b.kind !== 'gym');
    });
    expect(weekStats('2026-11-25')).toMatchObject({ liftTarget: 0, studyTarget: 5 });
  });
  it('a lighter week inside the fortnight still has just one set fewer', () => {
    setup({}, (c) => {
      c.settings.weeks = 8; // lighter week 4: the week of 23 Nov
    });
    const all = exFor('lowerA', '2026-11-18').find((e) => e.id === 'hipthrust')?.sets ?? 0;
    expect(exFor('lowerA', '2026-11-25').find((e) => e.id === 'hipthrust')?.sets).toBe(all - 1);
  });
  it('with no weight logged, says to do the same as last time', () => {
    setup({
      '2026-11-16': { gym: { choice: 'lowerA', done: true, sets: { hipthrust: [{ r: 12 }, { r: 12 }, { r: 12 }] } } },
    });
    const e = exFor('lowerA', '2026-11-25').find((x) => x.id === 'hipthrust');
    if (!e) throw new Error('no hip thrust');
    expect(target(e, '2026-11-25')).toMatchObject({ txt: 'Same as last time: exam fortnight', up: false });
  });
  it('session length is the average of timed gym blocks', () => {
    setup({}, (c) => {
      c.schedule[1] = [{ id: 'a', s: '18:00', e: '19:30', label: 'Gym', kind: 'gym' }];
      c.schedule[3] = [{ id: 'b', s: '07:00', e: '07:30', label: 'Gym', kind: 'gym' }];
      c.schedule[5] = [{ id: 'c', s: '18:00', e: '', label: 'Gym', kind: 'gym' }];
      c.schedule[6] = [];
      c.schedule[0] = [];
    });
    expect(sessionMinutes()).toBe(60);
  });
  it('an eased week from 21 Dec 2026 adds no study, before or after the exam (ranked list 1, 17 Dec)', () => {
    setup({}, (c) => {
      c.settings.exam = '2026-12-31'; // so the whole eased week is before the exam
    });
    const m = monthDue('2026-12-01'),
      jan = monthDue('2027-01-01');
    // December's two eased weeks (from 21 Dec, dated.ts FREED_STUDY_UNTIL) keep 5 h a week, as do the days after.
    cfg().settings.taper = false;
    expect(m - monthDue('2026-12-01')).toBe(0);
    expect(jan - monthDue('2027-01-01')).toBe(0);
    cfg().settings.taper = true;
    expect(weekStats('2026-12-23').studyTarget).toBe(5);
  });
  it('an exam before the plan, or in its first week, eases no week of the plan', () => {
    setup({}, (c) => {
      c.settings.exam = '2026-10-30';
    });
    expect(taperWeek('2026-11-04')).toBe(false);
    expect(weekStats('2026-11-04').liftTarget).toBe(3);
    cfg().settings.exam = '2026-11-04'; // Wednesday of week one: only three of its days are in the fortnight
    expect(examFortnight('2026-11-04')).toBe(0);
    expect(taperWeek('2026-11-04')).toBe(false);
    expect(weekStats('2026-11-04').liftTarget).toBe(3);
  });
  it('a day off before the exam takes no share: the study due still gains the whole freed time', () => {
    setup({ '2026-12-01': { off: 'Sick day' } }, (c) => {
      c.settings.exam = '2026-12-03';
    });
    const on = due();
    cfg().settings.taper = false;
    expect(on - due()).toBe(120);
  });
  it('no freed time (and no "a session fewer") when no session is dropped', () => {
    setup({}, (c) => {
      c.settings.lifts = 1;
    });
    expect(taperWeek('2026-11-25')).toBe(true);
    expect(freedStudy('2026-11-25')).toBe(0);
  });
});

describe('the week choices on Progress (G review r1a #9)', () => {
  it('say what an exam week really holds: a workout fewer and the freed time as study, busy or not', () => {
    setup();
    const [normal, busy] = weekChoices('2026-12-02');
    // Not the settings (3 workouts, 5 h): the exam week's own targets.
    expect(normal?.meta).toBe('2 workouts · 6 h study');
    // Busy: still only the one workout fewer, and half the ordinary study plus the freed hour, rounded to a half hour.
    expect(busy?.meta).toBe('2 workouts · 3 h 30 study');
    // An ordinary week: the plan as set, and busy as a workout fewer and half the study.
    const [n2, b2] = weekChoices('2026-11-11');
    expect(n2?.meta).toBe('3 workouts · 5 h study');
    expect(b2?.meta).toBe('2 workouts · 2 h 30 study');
  });
});
