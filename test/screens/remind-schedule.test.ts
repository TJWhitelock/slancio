// Reminders from the plan (16 Dec, phase 1): the schedule the phone sends (kind and local time only). Made-up plan
// only.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { DAYS_AHEAD, eveningOffer, inQuiet, morningOffer, planSchedule, quietNight } from '../../src/app/lib/remind.ts';
import { needsSend } from '../../src/app/lib/notify.ts';
import { MON, useDocs } from '../fixtures.ts';
import { BUSY_HABITS_FROM } from '../../src/app/lib/habits.ts';
import type { Cfg } from '../../src/shared/model/types.ts';

describe('the schedule', () => {
  it('each workout with a time, and each day with something left; nothing else, for two weeks', () => {
    useDocs();
    const s = planSchedule(MON),
      w = s.filter(([, k]) => k === 'w').map(([at]) => at);
    // The test Monday's gym block at 18:00, in both weeks (the starter plan's other gym days come too).
    expect(w).toEqual(expect.arrayContaining([`${MON}T18:00`, `${addD(MON, 7)}T18:00`]));
    expect(w).not.toContain(`${MON}T19:30`);
    expect(w.length).toBe(new Set(w).size);
    // Workouts and days in the two weeks (each night's quiet hours, phase 3.4, run on to the morning after).
    expect(s.filter(([, k]) => k !== 'u').every(([at]) => at >= MON && at < addD(MON, DAYS_AHEAD))).toBe(true);
    expect(s).toContainEqual([MON, 'x']);
    // Only kind and time: no names.
    expect(JSON.stringify(s)).not.toMatch(/Gym|Study|Work/);
  });
  it('a workout done, or on a day off, is left out; a day off has nothing left', () => {
    useDocs();
    const before = planSchedule(MON).filter(([, k]) => k === 'w');
    useDocs({
      [MON]: { gym: { done: true } as never },
      [addD(MON, 7)]: { off: 'Holiday' },
    });
    const s = planSchedule(MON),
      w = s.filter(([, k]) => k === 'w').map(([at]) => at);
    expect(w).not.toContain(`${MON}T18:00`);
    expect(w.some((at) => at.startsWith(addD(MON, 7)))).toBe(false);
    expect(s).not.toContainEqual([addD(MON, 7), 'x']);
    expect(w.length).toBeLessThan(before.length);
  });
  // Audit change 3 (Tom, 28 Dec): no meal reminder once that meal is logged or ticked. Each day's meals done go as their
  // letters only (as the server names them), never what was eaten.
  it('meals logged or ticked go as "n" with their letters, that day only; none done sends nothing', () => {
    useDocs();
    expect(planSchedule(MON).filter(([, k]) => k === 'n')).toEqual([]);
    useDocs({
      [MON]: {
        meals: {
          lunch: { id: 'own', n: 'Soup', kcal: 300, p: 12, done: true },
          breakfast: { id: 'own', n: 'Oats', kcal: 300, p: 10, done: true },
          dinner: { id: 'own', n: 'Pasta', kcal: 500, p: 20, done: false },
          evesnack: { id: 'own', n: 'Fruit', kcal: 80, p: 1, done: true },
        },
      } as never,
    });
    const n = planSchedule(MON).filter(([, k]) => k === 'n');
    expect(n).toEqual([[`${MON}|b,l,me`, 'n']]);
    expect(JSON.stringify(n)).not.toMatch(/Soup|Oats|Fruit/);
  });
  // F1 (16 Dec, habits research): "something left" counts only what is owed that day, or the evening reminder comes
  // nearly every day and turns into a daily ping.
  const habitsOnly = (when?: { times: number } | { days: number[] }) => (c: Cfg) => {
    for (const k of Object.keys(c.schedule)) c.schedule[Number(k)] = [];
    c.settings.track = { ...c.settings.track, train: false, study: false, food: 'off', weight: false, body: false };
    c.settings.show = { ...c.settings.show, brisk: false };
    c.habits = [{ k: 'read', label: 'Read', ...(when ? { when } : {}) }];
  };
  it('a times-a-week habit not yet met, with nothing else open, leaves nothing left that day (F1)', () => {
    useDocs({}, habitsOnly({ times: 3 }));
    expect(planSchedule(MON).filter(([, k]) => k === 'x')).toEqual([]);
  });
  it('an every-day habit, or a chosen-days one on its day, not done yet is something left (F1)', () => {
    useDocs({}, habitsOnly());
    expect(planSchedule(MON)).toContainEqual([MON, 'x']);
    useDocs({}, habitsOnly({ days: [1] }));
    const x = planSchedule(MON).filter(([, k]) => k === 'x');
    expect(x).toContainEqual([MON, 'x']);
    expect(x).not.toContainEqual([addD(MON, 1), 'x']);
  });
  it('habits on each day’s list, ticked or not (Tom, 28 Dec: "at this time"), by key and day, never by name', () => {
    useDocs({ [MON]: { hab: { read: true } } as never }, habitsOnly());
    const h = planSchedule(MON).filter(([, k]) => k === 'h');
    // Ticked on Monday: still sent at its time that day, as every other day.
    expect(h).toContainEqual([`${MON}|read`, 'h']);
    expect(h).toContainEqual([`${addD(MON, 1)}|read`, 'h']);
    expect(h).toHaveLength(DAYS_AHEAD);
    expect(JSON.stringify(h)).not.toMatch(/Read/);
    // Chosen days: only on its days, ticked or not.
    useDocs({ [MON]: { hab: { read: true } } as never }, habitsOnly({ days: [1] }));
    const d = planSchedule(MON).filter(([, k]) => k === 'h');
    expect(d).toContainEqual([`${MON}|read`, 'h']);
    expect(d.some(([at]) => at.startsWith(`${addD(MON, 1)}|`))).toBe(false);
    // Ticked on a day not its own: not sent that day.
    useDocs({ [addD(MON, 1)]: { hab: { read: true } } as never }, habitsOnly({ days: [1] }));
    expect(planSchedule(MON).some(([at, k]) => k === 'h' && at.startsWith(`${addD(MON, 1)}|`))).toBe(false);
    // Times a week: every day until met; the day it is met included, ticked.
    useDocs({ [MON]: { hab: { read: true } } as never }, habitsOnly({ times: 1 }));
    const t = planSchedule(MON).filter(([, k]) => k === 'h');
    expect(t).toContainEqual([`${MON}|read`, 'h']);
    expect(t.some(([at]) => at.startsWith(`${addD(MON, 1)}|`))).toBe(false);
  });
  it('a Busy week, where habits are optional, sends no habit reminders (review of batch B, S2)', () => {
    const W = BUSY_HABITS_FROM;
    useDocs({}, (c) => {
      habitsOnly()(c);
      c.busy = [W];
    });
    const h = planSchedule(W).filter(([, k]) => k === 'h');
    expect(h.some(([at]) => at < addD(W, 7))).toBe(false);
    // The week after, not Busy: sent again.
    expect(h).toContainEqual([`${addD(W, 7)}|read`, 'h']);
  });
  it('a habit switched off Today is not sent', () => {
    useDocs({}, (c) => {
      habitsOnly()(c);
      c.settings.show = { ...c.settings.show, read: false };
    });
    expect(planSchedule(MON).filter(([, k]) => k === 'h')).toEqual([]);
  });
  it('a day off is sent as "o", so the morning and meal reminders keep quiet that day (F5)', () => {
    useDocs({ [addD(MON, 2)]: { off: 'Holiday' } });
    const s = planSchedule(MON);
    expect(s).toContainEqual([addD(MON, 2), 'o']);
    expect(s.filter(([, k]) => k === 'o')).toHaveLength(1);
  });
  it('a workout moved to another time that day goes at its new time', () => {
    useDocs({ [MON]: { at: { g: { s: '19:15', e: '20:15' } } } });
    expect(planSchedule(MON).filter(([, k]) => k === 'w')[0]).toEqual([`${MON}T19:15`, 'w']);
  });
});

// Review (16 Dec): the server stops the evening reminder after a week with no schedule (F2), so an unchanged one is
// sent again once a day by anyone still using the app.
describe('sending the schedule again', () => {
  const at = Date.parse('2026-12-08T12:00:00Z'),
    body = '["a",[]]',
    stored = `${at}\n${body}`;
  it('not when it is the same and sent within the day', () => {
    expect(needsSend(stored, body, at + 3_600_000)).toBe(false);
  });
  it('when it is the same but a day old, when it changed, or when nothing (or junk, or an older copy) is stored', () => {
    expect(needsSend(stored, body, at + 2 * 86_400_000)).toBe(true);
    expect(needsSend(stored, '["a",[["2026-12-08","x"]]]', at + 60_000)).toBe(true);
    for (const s of ['', body, `junk\n${body}`]) expect(needsSend(s, body, at), s).toBe(true);
    // A clock put back: sent again rather than waiting.
    expect(needsSend(stored, body, at - 60_000)).toBe(true);
  });
});

// Phase 2 (16 Dec): the Reminders page says how many could come on a busy day, from this phone's switches and the
// plan's next two weeks. Friends notifications aren't counted (they come when people do things).
// Phase 3.4 (16 Dec): one quiet period a night, from the Planner: an hour before "Go to bed" until "Wake up". (The
// test Monday has neither; the other days are the starter plan's: bed 22:30, up at 7 on weekdays and 8 at weekends.)
describe('quiet hours', () => {
  const TUE = addD(MON, 1),
    plannerOff = (c: Cfg) => {
      if (c.settings.setup) c.settings.setup.planner = false;
    },
    bedTue = (t: string) => (c: Cfg) => {
      for (const b of c.schedule[2] ?? []) if (b.label === 'Go to bed') b.s = t;
    };
  it('each night from the Planner: an hour before bed until waking', () => {
    useDocs();
    const q = planSchedule(MON).filter(([, k]) => k === 'q' || k === 'u');
    // The night before, from midnight (Monday's waking isn't a Planner time, so 07:00); Monday night likewise 22:00
    // to 07:00; Tuesday night from the Planner; Friday night into a Saturday lie-in.
    expect(q.slice(0, 6)).toEqual([
      [`${MON}T00:00`, 'q'],
      [`${MON}T07:00`, 'u'],
      [`${MON}T22:00`, 'q'],
      [`${TUE}T07:00`, 'u'],
      [`${TUE}T21:30`, 'q'],
      [`${addD(MON, 2)}T07:00`, 'u'],
    ]);
    expect(q).toContainEqual([`${addD(MON, 5)}T08:00`, 'u']);
    expect(q.filter(([, k]) => k === 'q')).toHaveLength(DAYS_AHEAD + 1);
    expect(quietNight(TUE)).toEqual({ from: `${TUE}T21:30`, until: `${addD(MON, 2)}T07:00`, planner: true });
  });
  it('with the Planner off, or no bedtime, 22:00 to 07:00', () => {
    useDocs({}, plannerOff);
    expect(quietNight(TUE)).toEqual({ from: `${TUE}T22:00`, until: `${addD(MON, 2)}T07:00`, planner: false });
    expect(quietNight(MON).planner).toBe(false);
  });
  it('a bedtime after midnight starts quiet hours an hour before it, still that night', () => {
    useDocs({}, bedTue('00:30'));
    expect(quietNight(TUE).from).toBe(`${TUE}T23:30`);
    expect(planSchedule(MON)).toContainEqual([`${TUE}T23:30`, 'q']);
    // Waking before quiet hours would start (bed at 05:30, so from 04:30; up at 04:00): the fixed hours, never an
    // empty night.
    useDocs({}, (c) => {
      bedTue('05:30')(c);
      for (const b of c.schedule[3] ?? []) if (b.label === 'Wake up') b.s = '04:00';
    });
    expect(quietNight(TUE)).toEqual({ from: `${TUE}T22:00`, until: `${addD(MON, 2)}T07:00`, planner: false });
  });
  it('Planner times are used only when both days have them', () => {
    useDocs({}, (c) => {
      for (const k of [3]) c.schedule[k] = (c.schedule[k] ?? []).filter((b) => b.label !== 'Wake up');
    });
    expect(quietNight(TUE).planner).toBe(false);
    expect(quietNight(addD(MON, 2)).planner).toBe(true);
  });
  // Tom, 28 Dec: nothing pre-filled. What the plan knows is offered as a labelled choice; without it, nothing.
  it('the evening check-in offers 90 minutes before bed, and nothing without the Planner’s bedtime', () => {
    useDocs();
    expect(eveningOffer(TUE)).toBe('21:00');
    useDocs({}, bedTue('23:30'));
    expect(eveningOffer(TUE)).toBe('22:00');
    useDocs({}, plannerOff);
    expect(eveningOffer(TUE)).toBeNull();
  });
  it('the morning one offers the Planner’s waking time that day, and nothing without one', () => {
    useDocs();
    expect(morningOffer(addD(MON, 2))).toBe('07:00');
    expect(morningOffer(MON)).toBeNull();
    useDocs({}, plannerOff);
    expect(morningOffer(addD(MON, 2))).toBeNull();
  });
});

// Phase 3.3 (16 Dec): a weigh-in day not yet weighed is sent as 'g', so the morning reminder can say so.
describe('a time in quiet hours (ranked list 4, 17 Dec)', () => {
  it('counts across midnight, from the start up to waking (not including it)', () => {
    const q = { from: '2026-11-16T21:30', until: '2026-11-17T07:00' };
    for (const t of ['21:30', '23:59', '00:00', '06:59']) expect(inQuiet(t, q), t).toBe(true);
    for (const t of ['21:29', '07:00', '12:00']) expect(inQuiet(t, q), t).toBe(false);
  });
  it('and a night that starts after midnight', () => {
    const q = { from: '2026-11-17T00:30', until: '2026-11-17T08:00' };
    expect(inQuiet('00:30', q)).toBe(true);
    expect(inQuiet('23:00', q)).toBe(false);
    expect(inQuiet('08:00', q)).toBe(false);
  });
});

describe('weigh-in days', () => {
  it('the plan’s weigh-in days (Mon, Wed, Fri), not once weighed, not on a day off, not with weight off', () => {
    useDocs();
    const g = (s = planSchedule(MON)) => s.filter(([, k]) => k === 'g').map(([at]) => at);
    expect(g().slice(0, 3)).toEqual([MON, addD(MON, 2), addD(MON, 4)]);
    useDocs({ [MON]: { w: 61 } as never, [addD(MON, 2)]: { off: 'Holiday' } });
    expect(g()).not.toContain(MON);
    expect(g()).not.toContain(addD(MON, 2));
    expect(g()).toContain(addD(MON, 4));
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, weight: false };
    });
    expect(g()).toEqual([]);
  });
});

// Phase 3.2 (16 Dec): study blocks with a time, not done, as 'y'; 3 a day at most.
describe('study blocks', () => {
  const y = () =>
    planSchedule(MON)
      .filter(([, k]) => k === 'y')
      .map(([at]) => at);
  it('each study block with a time, not done yet; 3 a day at most', () => {
    useDocs();
    expect(y()).toContain(`${MON}T19:30`);
    useDocs({ [MON]: { t: { s: true } } as never });
    expect(y()).not.toContain(`${MON}T19:30`);
    useDocs({}, (c) => {
      c.schedule[1] = ['08:00', '10:00', '12:00', '14:00'].map((t, i) => ({
        id: `s${i}`,
        s: t,
        e: '',
        label: 'Study',
        kind: 'study',
      }));
    });
    expect(y().filter((at) => at.startsWith(MON))).toEqual([`${MON}T08:00`, `${MON}T10:00`, `${MON}T12:00`]);
    // The first one ticked: the fourth doesn't take its place (3 blocks a day, not 3 still to do).
    useDocs({ [MON]: { t: { s0: true } } as never }, (c) => {
      c.schedule[1] = ['08:00', '10:00', '12:00', '14:00'].map((t, i) => ({
        id: `s${i}`,
        s: t,
        e: '',
        label: 'Study',
        kind: 'study',
      }));
    });
    expect(y().filter((at) => at.startsWith(MON))).toEqual([`${MON}T10:00`, `${MON}T12:00`]);
    // Study not tracked: none.
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, study: false };
    });
    expect(y()).toEqual([]);
    useDocs({}, (c) => {
      c.schedule[1] = ['08:00', '10:00', '12:00', '14:00'].map((t, i) => ({
        id: `s${i}`,
        s: t,
        e: '',
        label: 'Study',
        kind: 'study',
      }));
    });
  });
});
