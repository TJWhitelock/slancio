// Review fixes for C12–C16 (independent review, 19 Dec). Made-up data only.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { coachCards } from '../../src/app/lib/coaching.ts';
import {
  type CardioExtra,
  type CardioPlan,
  type CardioSession,
  clashes,
  defaultCardio,
  startRunsNow,
  toOwn,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import { chooseSplit } from '../../src/shared/model/exerciseplan.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const docs = useDocs;
const plan = (o: Partial<CardioPlan> = {}): CardioPlan => ({ ...defaultCardio(MON), ...o });
const long: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 };
const match: CardioExtra = { id: 'e1', act: 'other', name: 'Football', type: 'tempo', days: [3] };
const draft = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({ ...F.exDraft(), cardio: 'yes', ...p });

async function firstRun(): Promise<void> {
  docs();
  const { finishFirstRun } = await import('../../src/app/lib/firstrun.ts');
  F._resetFlowForTest();
  expect(
    await finishFirstRun(
      {
        first: 'Sam',
        last: 'Kerr',
        handle: '',
        sex: 'female',
        born: '1996-03',
        areas: { exercise: true, study: false, diet: false, planner: false },
        pic: null,
      },
      false,
      { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null },
    ),
  ).toBe(true);
}

describe('1. toOwn in the two waiting weeks keeps the runs', () => {
  it('built as if running had started, with runStart put back', () => {
    const p = plan({ perWeek: 3, runStart: addD(MON, 14), rw: { stage: 1, since: MON }, runAns: '1' }),
      o = toOwn({ plan: p, date: MON });
    expect(o.fixed.filter((s) => s.act === 'run')).toHaveLength(3);
    for (const s of o.fixed) expect(s.rw).toBe(true);
    expect(o.runStart).toBe(addD(MON, 14));
    // Still left out of the week until then.
    expect(weekPlan({ plan: o, date: MON }).sessions).toEqual([]);
    expect(weekPlan({ plan: o, date: addD(MON, 14) }).sessions).toHaveLength(3);
  });
});

describe('2. a move never lands on an Other’s day or next to a hard one', () => {
  it('rest includes the Others', () => {
    const iv: CardioSession = { id: 'c2', day: 0, act: 'run', type: 'intervals', fmt: 'i4x4' },
      cl = clashes(plan({ fixed: [long, iv], extra: [match] })).find((c) => c.id === 'c2');
    expect(cl?.moveTo).not.toBeNull();
    expect([2, 3, 4]).not.toContain(cl?.moveTo);
  });
});

describe('3. a move keeps to the days you can train; a gym move keeps off an Other’s day', () => {
  beforeEach(() => useDocs());
  it('Move to X never to a day turned off', () => {
    const iv: CardioSession = { id: 'c2', day: 0, act: 'run', type: 'intervals', fmt: 'i4x4' };
    expect(clashes(plan({ fixed: [long, iv], days: [0, 1, 2, 4, 5, 6] })).find((c) => c.id === 'c2')?.moveTo).not.toBe(
      3,
    );
    const d = draft({
        cardioWay: 'suggest',
        cardioActs: ['run'],
        cardioRun: '30',
        cardioRunFor: '3to12',
        cardioPer: 3,
        cardioUsual: { run: { km: 5 } },
        cardioList: [long, iv],
        cardioDays: [0, 1, 2, 4, 5, 6],
      }),
      fix = F.setupNotes(d).sessions.c2?.fix;
    expect(fix?.label).toMatch(/^Move to /);
    expect(fix?.label).not.toBe('Move to Wednesday');
  });
  it('the gym move never lands on a match day', () => {
    const d = draft({
      cardioWay: 'own',
      cardioList: [long],
      cardioRun: '30',
      cardioRunFor: '3to12',
      cardioExtra: [{ ...match, type: 'easy', days: [2] }],
      gym: true,
      lifts: 2,
      place: 'gym',
      equip: 'mix',
      level: 'some',
      aim: 'general',
      split: 'fb2',
      gymDays: [4, 5],
    });
    const fix = F.setupNotes(d).gym?.fix;
    expect(fix?.label ?? '').not.toContain('Tuesday');
  });
});

describe('4. the switch note names what goes', () => {
  it('any-day, run/walk and keep the same, each only when there', () => {
    const any: CardioSession = { id: 'c2', day: 2, act: 'swim', type: 'easy', mins: 30, any: true },
      rw: CardioSession = { id: 'c3', day: 4, act: 'run', type: 'easy', rw: true };
    expect(F.switchNote(draft({ cardioWay: 'own', cardioList: [long, any] }))).toBe(
      'Any-day sessions go when you switch.',
    );
    expect(F.switchNote(draft({ cardioWay: 'own', cardioList: [{ ...long, keep: true }, any] }))).toBe(
      'Any-day sessions and ‘keep the same’ go when you switch.',
    );
    expect(F.switchNote(draft({ cardioWay: 'own', cardioList: [rw, any, { ...long, keep: true }] }))).toBe(
      'Any-day sessions, run/walk sessions and ‘keep the same’ go when you switch.',
    );
    expect(F.switchNote(draft({ cardioWay: 'own', cardioList: [long] }))).toBeNull();
  });
});

describe('5. a hard Other’s clash has a note in set-up, without a fix', () => {
  beforeEach(() => useDocs());
  it('the day after a long run', () => {
    const d = draft({
        cardioWay: 'own',
        cardioList: [long],
        cardioRun: '30',
        cardioRunFor: '3to12',
        cardioExtra: [{ ...match, days: [0] }],
      }),
      n = F.setupNotes(d).sessions.e1;
    expect(n).toEqual({ text: 'Football the day after your long run.' });
  });
});

describe('6. Start running in two weeks: exactly 14 days, and Start now undoes it', () => {
  beforeEach(() => useDocs());
  it('startRunsNow clears runStart and counts the easy weeks from today', () => {
    const p = plan({ runStart: addD(MON, 14), runFrom: addD(MON, 14), runLevel: 'new' }),
      now = startRunsNow(p, addD(MON, 3));
    expect(now.runStart).toBeUndefined();
    expect(now.runFrom).toBe(addD(MON, 3));
  });
  it('in set-up: runStart is today + 14 days', async () => {
    await firstRun();
    const d = draft({
      cardioWay: 'suggest',
      cardioActs: ['run'],
      cardioRun: '5',
      cardioPer: 2,
      gym: true,
      lifts: 2,
      place: 'gym',
      equip: 'mix',
      level: 'new',
      aim: 'general',
      split: 'fb2',
    });
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(F.startRunsLater(today())).toBeNull();
    const c = (cfg().exercise as { cardio?: CardioPlan }).cardio;
    expect(c?.runStart).toBe(addD(today(), 14));
  });
  it('the cardio plan says when runs start, with Start now', () => {
    const s = readFileSync(new URL('../../src/app/views/train/Cardio.tsx', import.meta.url), 'utf8');
    expect(s).toContain('<RunsStart p={p} save={save} />');
    expect(F.runsStartText(plan({ runStart: '2027-01-04' }), '2026-12-21')).toBe('Runs start Monday 4 Jan');
    expect(F.runsStartText(plan({ runStart: '2026-12-21' }), '2026-12-21')).toBeNull();
  });
});

describe('7. the suggested long run starts longer than a usual run', () => {
  it('the larger of the usual run and the plan’s starting long run', () => {
    const p = F.cardioFromDraft(
      draft({ cardioWay: 'suggest', cardioActs: ['run'], cardioPer: 3, cardioUsual: { run: { km: 5 } } }),
      defaultCardio(MON),
      MON,
    );
    const w = weekPlan({ plan: p, date: MON }),
      lng = w.sessions.find((s) => s.type === 'long'),
      easy = w.sessions.find((s) => s.type === 'easy');
    expect(easy?.km).toBe(5);
    expect(lng?.km ?? 0).toBeGreaterThan(5);
    // A long distance set before that's longer stays.
    expect(
      F.cardioFromDraft(
        draft({ cardioWay: 'suggest', cardioActs: ['run'], cardioPer: 3, cardioUsual: { run: { km: 5 } } }),
        { ...defaultCardio(MON), longKm: 12 },
        MON,
      ).longKm,
    ).toBe(12);
  });
});

describe('8 and 9. toOwn: longest passed in set-up; walks and Others kept outside the seven', () => {
  it('set-up passes longest to the preview and toOwn', () => {
    const s = readFileSync(new URL('../../src/app/lib/flow.ts', import.meta.url), 'utf8');
    expect(s.match(/longest: longestFor\(t\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });
  it('seven sessions and a walk every day: all seven listed, the walk kept as a walk', () => {
    const walk: CardioExtra = { id: 'e1', act: 'walk', type: 'easy', days: [0, 1, 2, 3, 4, 5, 6] },
      fixed: CardioSession[] = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
        id: `c${day + 1}`,
        day,
        act: 'cycle',
        type: 'easy',
      })),
      o = toOwn({ plan: plan({ perWeek: 7, fixed, extra: [walk] }), date: MON });
    expect(o.fixed).toHaveLength(7);
    expect(o.extra).toEqual([walk]);
  });
});

describe('10. still back: among the coach’s cards, read from the dated split', () => {
  it('coachCards shows it after 8 weeks of logged workouts at Back', () => {
    const days: Record<string, Day> = {};
    for (let w = 0; w < 8; w++)
      days[addD(MON, w * 7)] = { gym: { choice: 'push', done: true, sets: {} } } as unknown as Day;
    useDocs(days, (c: Cfg) => {
      const r = chooseSplit(c, { id: 'ppl3', level: 'back', weekdays: [1, 3, 5] }, MON);
      if (!r.ok) throw new Error(r.problem);
      Object.assign(c, r.cfg);
      c.trainer = { days: 3, length: 60, level: 'back', aim: 'general', place: 'gym', avoid: [] };
    });
    expect(coachCards(addD(MON, 56)).map((c) => c.id)).toContain('back:still');
  });
  it('backcard reads the split in place today (exerciseOn)', () => {
    const s = readFileSync(new URL('../../src/shared/model/backcard.ts', import.meta.url), 'utf8');
    expect(s).toContain('exerciseOn(i.cfg, i.today)');
  });
});

describe('11. bothNow cleared when Exercise is saved', () => {
  it('Start both now, then Exercise saved again: asked again', async () => {
    await firstRun();
    const d = draft({
      cardioWay: 'suggest',
      cardioActs: ['run'],
      cardioRun: '5',
      cardioPer: 2,
      gym: true,
      lifts: 2,
      place: 'gym',
      equip: 'mix',
      level: 'new',
      aim: 'general',
      split: 'fb2',
    });
    expect(F.saveArea('exercise', d)).toBeNull();
    F.startBothNow();
    expect(F.newToBoth()).toBe(false);
    expect(F.saveArea('exercise', { ...d, cardioPer: 3 })).toBeNull();
    expect(F.newToBoth()).toBe(true);
  });
});
