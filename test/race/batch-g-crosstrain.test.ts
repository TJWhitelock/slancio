// Cross-training on easy goal-plan sessions (batch G; Tom's review, 28 Dec, item 10; the cross-training research of 28
// Dec, section 5: rules, changes 2, 3, 4, 5 and 7, conflicts and safety). "Do it as…" Ride · Swim · Row on an easy
// session of the goal's own activity, nothing picked, never on a long, hard, race or run/walk session. A swapped
// session is logged as the activity done: it counts in sessions done and that activity's minutes, and never in the
// goal activity's longest in the last 30 days. The two-sessions note after two weeks running; the fourth easy session
// on three-run half and marathon plans whose long run passes two hours; the short help. No reason or health claim,
// nothing automatic. Made-up data only.
import { fileURLToPath } from 'node:url';
import type { FunctionComponent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/app/components/sheets/frame.tsx', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  SheetPage: (p: { children?: unknown }) => p.children ?? null,
}));

const { cfg, readDay } = await import('../../src/app/lib/docs.ts');
const { cardioDone, cardioWeekOf, longestOf, runsNow } = await import('../../src/app/lib/exercise.ts');
const { crossHelp, doneByLine, floorAnswer, floorNote } = await import('../../src/app/lib/crosstrain.ts');
const A = await import('../../src/app/lib/actions.ts');
const { setUi } = await import('../../src/app/lib/ui.ts');
const { cleanCardio, defaultCardio, FOURTH_ID, swappable, weekPlan } = await import('../../src/shared/model/cardio.ts');
const { addD } = await import('../../src/shared/model/dates.ts');
const { saveCardio } = await import('../../src/shared/model/exerciseplan.ts');
const { buildGoal, fourthFits, fourthMins, fourthOn, swapActs } = await import('../../src/shared/model/goalplan.ts');
const { MON, useDocs } = await import('../fixtures.ts');
type Goal = import('../../src/shared/model/goalplan.ts').Goal;
type CardioPlan = import('../../src/shared/model/cardio.ts').CardioPlan;
type Day = import('../../src/shared/model/types.ts').Day;
type Cfg = import('../../src/shared/model/types.ts').Cfg;

const HALF: Goal = { dist: 'half', date: addD(MON, 7 * 15 + 6), days: [2, 4, 6], longDay: 6, from: 60, start: MON };
const plan = (g: Goal): CardioPlan => ({ ...defaultCardio(MON), own: true, goal: g });
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
/** The goal plan saved from MON, with these days' logs. */
const withPlan = (g: Goal, days: Record<string, Day> = {}): void =>
  useDocs(days, (c) => {
    Object.assign(c, ok(saveCardio(c, plan(g), MON)));
  });
const at = (t: string): void => {
  vi.setSystemTime(new Date(`${t}T12:00:00`));
  setUi({ date: t });
};
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

/** A week's easy goal session that can be swapped, and its long run. */
const weekOf = (g: Goal, monday: string) => {
  const w = weekPlan({ plan: plan(g), date: monday }),
    easy = w.sessions.find((s) => swappable(g, s)),
    long = w.sessions.find((s) => s.type === 'long' && /^g\d$/.test(s.id));
  if (!easy || !long) throw new Error(`no easy or long session the week of ${monday}`);
  return { w, easy, long };
};

describe('which sessions can be done as something else (rule 3)', () => {
  it('a run plan: Ride · Swim · Row; a ride plan: Swim · Row (never a run proposed inside one)', () => {
    expect(swapActs(HALF)).toEqual(['cycle', 'swim', 'row']);
    expect(swapActs({ dist: 'ride100' })).toEqual(['swim', 'row']);
    expect(swapActs({ dist: 'swim1500' })).toEqual(['cycle', 'row']);
  });
  it('easy sessions of the goal’s own activity only: never the long, hard or race session, nor a run/walk one', () => {
    const weeks = buildGoal(HALF).weeks;
    for (const wk of weeks.slice(0, 12)) {
      const w = weekPlan({ plan: plan(HALF), date: wk.monday });
      for (const s of w.sessions)
        expect(swappable(HALF, s), `${wk.monday} ${s.id} ${s.type}`).toBe(
          s.type === 'easy' && !s.hard && /^g\d$/.test(s.id),
        );
    }
    const easy = weekOf(HALF, MON).easy;
    expect(swappable(HALF, { ...easy, rw: true })).toBe(false);
    expect(swappable(HALF, { ...easy, act: 'cycle' })).toBe(false);
    expect(swappable(undefined, easy)).toBe(false);
  });
});

describe('a swapped session is logged as the activity done (rule 5; change 3, with change 2)', () => {
  it('done, in sessions done and in the ride’s minutes, and never the run’s longest in the last 30 days', () => {
    const { easy } = weekOf(HALF, addD(MON, 7));
    withPlan(HALF);
    at(easy.date);
    expect(A.logCardio(easy.date, { id: easy.id, act: 'cycle', type: 'easy' }, { mins: 100, km: null })).toBe(true);
    expect(cardioDone(easy.date, easy.id)).toBe(true);
    const later = addD(easy.date, 3);
    // The run's longest is untouched by a 100-minute ride; the ride's is it.
    expect(runsNow(later).longest).toBeNull();
    expect(longestOf(later, 'run')).toBeNull();
    expect(longestOf(later, 'cycle')).toBe(100);
    // On its own activity's line.
    expect(doneByLine(cardioWeekOf(easy.date)?.sessions ?? [])).toBe('Ride · 1 h 40 min');
  });
  it('the log sheet’s “Save as a ride” ticks it off as a ride: the run’s longest stays as it was (the guard)', () => {
    const { easy } = weekOf(HALF, addD(MON, 7));
    withPlan(HALF);
    at(easy.date);
    expect(A.logSwap(easy.date, easy, 'cycle', 90)).toBe(true);
    expect(readDay(easy.date).cardio).toEqual([{ id: easy.id, act: 'cycle', type: 'easy', mins: 90 }]);
    expect(longestOf(addD(easy.date, 2), 'run')).toBeNull();
    expect(longestOf(addD(easy.date, 2), 'cycle')).toBe(90);
  });
});

describe('the two-sessions note (change 4)', () => {
  const T = addD(MON, 28);
  /** Two weeks before T, each with the easy session done as a ride and only the long run run. */
  const swaps = (runBoth = false, swapIn: number[] = [14, 7]): Record<string, Day> => {
    const days: Record<string, Day> = {};
    for (const back of [14, 7]) {
      const { w, easy, long } = weekOf(HALF, addD(T, -back));
      days[long.date] = { cardio: [{ id: long.id, act: 'run', type: 'long', mins: long.mins }] } as Day;
      if (swapIn.includes(back))
        days[easy.date] = { cardio: [{ id: easy.id, act: 'cycle', type: 'easy', mins: easy.mins }] } as Day;
      if (runBoth) {
        const other = w.sessions.find((s) => /^g\d$/.test(s.id) && s.id !== long.id && s.id !== easy.id);
        if (other)
          days[other.date] = { cardio: [{ id: other.id, act: 'run', type: other.type, mins: other.mins }] } as Day;
      }
    }
    return days;
  };
  it('after two weeks running with swaps and fewer than two runs done: one line, two equal answers', () => {
    withPlan(HALF, swaps());
    at(T);
    expect(floorNote(T)).toEqual({
      line: 'Two runs a week keep this plan on its steps.',
      keep: 'Keep swapping',
      both: 'Run both',
    });
  });
  it('one week of it, two runs done, or no swap at all: nothing said', () => {
    withPlan(HALF, swaps(false, [7]));
    expect(floorNote(T)).toBeNull();
    withPlan(HALF, swaps(true));
    expect(floorNote(T)).toBeNull();
    withPlan(HALF, swaps(false, []));
    expect(floorNote(T)).toBeNull();
  });
  it('answered, it goes, and comes back only after two more such weeks; the plan and its weeks are untouched (M2)', () => {
    withPlan(HALF, swaps());
    at(addD(T, 2));
    const before = JSON.stringify({ e: cfg().exercise, h: (cfg() as { history?: unknown }).history }),
      week = JSON.stringify(cardioWeekOf(addD(T, 2)));
    floorAnswer(HALF, addD(T, 2));
    expect(floorNote(addD(T, 2))).toBeNull();
    // The weeks before the answer don't bring it back.
    expect(floorNote(addD(T, 7))).toBeNull();
    // Kept outside the dated plan: no plan change, the week as it was ("Your plan changed on …" never shows).
    expect(JSON.stringify({ e: cfg().exercise, h: (cfg() as { history?: unknown }).history })).toBe(before);
    expect(JSON.stringify(cardioWeekOf(addD(T, 2)))).toBe(week);
    expect(cardioWeekOf(addD(T, 2))?.changed).toBeUndefined();
  });
  it('a planned fourth ride done as a ride is no swap (S1)', () => {
    const MAR: Goal = {
        dist: 'marathon',
        date: addD(MON, 7 * 20 + 6),
        days: [2, 4, 6],
        longDay: 6,
        from: 100,
        start: MON,
        fourth: 'cycle',
      },
      weeks = buildGoal(MAR).weeks.filter((w) => fourthOn(MAR, w.monday)),
      [w1, w2] = [weeks[0]?.monday ?? MON, weeks[1]?.monday ?? MON],
      days: Record<string, Day> = {};
    expect(addD(w1, 7)).toBe(w2);
    for (const m of [w1, w2]) {
      const w = weekPlan({ plan: plan(MAR), date: m }),
        f = w.sessions.find((x) => x.id === FOURTH_ID),
        long = w.sessions.find((x) => x.type === 'long');
      if (!f || !long) throw new Error('no fourth or long');
      days[f.date] = { cardio: [{ id: f.id, act: 'cycle', type: 'easy', mins: f.mins }] } as Day;
      days[long.date] = { cardio: [{ id: long.id, act: 'run', type: 'long', mins: long.mins }] } as Day;
    }
    withPlan(MAR, days);
    expect(floorNote(addD(w2, 7))).toBeNull();
  });
});

describe('the fourth easy session (change 5; running row 20)', () => {
  const MAR: Goal = {
    dist: 'marathon',
    date: addD(MON, 7 * 20 + 6),
    days: [2, 4, 6],
    longDay: 6,
    from: 100,
    start: MON,
  };
  it('asked on three-run half and marathon plans whose long run passes two hours, nowhere else', () => {
    expect(fourthFits(MAR)).toBe(true);
    expect(fourthFits({ ...MAR, days: [1, 2, 4, 6] })).toBe(false);
    expect(fourthFits({ ...HALF, dist: '10k' })).toBe(false);
    // A half's long run reaches two hours and no more.
    expect(fourthFits(HALF)).toBe(buildGoal(HALF).weeks.some((w) => (w.long ?? 0) > 120));
    // Kept only where it is asked.
    expect(cleanCardio(plan({ ...MAR, fourth: 'cycle' }))?.goal?.fourth).toBe('cycle');
    expect(cleanCardio(plan({ ...MAR, days: [1, 2, 4, 6], fourth: 'cycle' }))?.goal?.fourth).toBeUndefined();
  });
  it('in the build and hold weeks whose long run passes two hours: an easy session of the one picked', () => {
    const g: Goal = { ...MAR, fourth: 'swim' },
      weeks = buildGoal(g).weeks;
    let seen = 0;
    for (const wk of weeks) {
      const w = weekPlan({ plan: plan(g), date: wk.monday }),
        f = w.sessions.find((s) => s.id === FOURTH_ID),
        due = (wk.kind === 'build' || wk.kind === 'hold') && (wk.long ?? 0) > 120;
      expect(!!f, `${wk.monday} ${wk.kind} ${wk.long}`).toBe(due);
      expect(!!fourthOn(g, wk.monday)).toBe(due);
      if (f) {
        seen++;
        expect(f).toMatchObject({ act: 'swim', type: 'easy', mins: wk.easy, hard: false });
        // Never on a run's day.
        expect(w.sessions.filter((s) => s.day === f.day)).toHaveLength(1);
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(fourthMins(g)).toBe(weeks.find((w) => (w.long ?? 0) > 120)?.easy);
  });
  it('a mid-week change to the plan keeps one fourth session in the week (review, M2)', () => {
    const g: Goal = { ...MAR, fourth: 'cycle' },
      wk = buildGoal(g).weeks.find((w) => fourthOn(g, w.monday))?.monday ?? MON;
    useDocs({}, (c) => {
      Object.assign(c, ok(saveCardio(c, plan(g), MON)));
    });
    const before = cardioWeekOf(wk)?.sessions.filter((s) => s.id === FOURTH_ID) ?? [];
    expect(before).toHaveLength(1);
    // Pick-ups switched on the day after the fourth session (re-review S3): that session is in the days before the
    // change, so the plan from then must not place it again.
    const on = addD(before[0]?.date ?? wk, 1);
    expect(on > (before[0]?.date ?? '')).toBe(true);
    const c1 = ok(saveCardio(cfg(), plan({ ...g, pickups: true }), on));
    useDocs({}, (c) => {
      Object.assign(c, c1);
    });
    const after = cardioWeekOf(wk);
    expect(after?.changed).toBe(on);
    expect(after?.sessions.filter((s) => s.id === FOURTH_ID)).toHaveLength(1);
    expect(after?.sessions.find((s) => s.id === FOURTH_ID)?.date).toBe(before[0]?.date);
  });
  it('No fourth session, or no answer: none (nothing assumed)', () => {
    const wk = buildGoal(MAR).weeks.find((w) => w.kind === 'build' && (w.long ?? 0) > 120)?.monday ?? MON;
    for (const g of [MAR, { ...MAR, fourth: 'none' as const }])
      expect(weekPlan({ plan: plan(g), date: wk }).sessions.some((s) => s.id === FOURTH_ID)).toBe(false);
  });
});

describe('words', () => {
  const BANNED = /\b(rests?|protects?|easier on|kinder to|safe|safer|knees?|joints?|injur(y|ies)|recover(y)?)\b/i;
  it('the help says what stays, what can be swapped and what can’t, and gives no reason or health claim', () => {
    expect(crossHelp(HALF)).toBe(
      'Your other cardio stays in your week. An easy session can be done as a ride, swim or row for the same time and effort. The long and hard sessions stay as they are.',
    );
    expect(crossHelp({ ...HALF, dist: 'ride50' })).toContain('done as a swim or row');
    for (const s of [crossHelp(HALF), 'Two runs a week keep this plan on its steps.']) expect(s).not.toMatch(BANNED);
  });
});

describe('the log sheet (change 2)', () => {
  const sheet = async (d: string, id: string): Promise<string> => {
    const { createElement } = await import('react'),
      { renderToStaticMarkup } = await import('react-dom/server'),
      m = (await import(
        /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/cardio.tsx', import.meta.url))
      )) as { CardioLogSheet: FunctionComponent<{ d: string; id: string }> };
    return renderToStaticMarkup(createElement(m.CardioLogSheet, { d, id }));
  };
  it('an easy session: “Do it as…” Ride · Swim · Row, nothing picked, and Done as planned stays', async () => {
    const { easy } = weekOf(HALF, MON);
    withPlan(HALF);
    at(easy.date);
    const h = await sheet(easy.date, easy.id);
    expect(h).toContain('Do it as… (optional)');
    for (const n of ['Ride', 'Swim', 'Row']) expect(h).toMatch(new RegExp(`aria-pressed="false">${n}</button>`));
    expect(h).not.toContain('aria-pressed="true"');
    expect(h).toContain('Done as planned');
  });
  it('the long session: no “Do it as…”', async () => {
    const { long } = weekOf(HALF, MON);
    withPlan(HALF);
    at(long.date);
    expect(await sheet(long.date, long.id)).not.toContain('Do it as');
  });
  it('once swapped, it reads as done as a ride, and is changed as a ride', async () => {
    const { easy } = weekOf(HALF, MON);
    withPlan(HALF, { [easy.date]: { cardio: [{ id: easy.id, act: 'cycle', type: 'easy', mins: 40 }] } as Day });
    at(easy.date);
    const h = await sheet(easy.date, easy.id);
    expect(h).toContain('Done as a ride.');
    expect(h).not.toContain('Do it as');
    expect(h).toContain('Not done after all');
  });
});
