// Running batch 2, part A (owner 18 Dec; recommended answers): the run/walk start. The starting question puts a new
// runner on the ladder (walking first, stage 1, 5, 7 or 10, or no ladder at 30 minutes); after three sessions on a
// stage, "Stay" and "Next stage" are offered as equals (Q1); the timer works from the clock (Q2); a gap offers a stage
// back; stage 12 done asks what next. Made-up data only.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import {
  type CardioPlan,
  type CardioSession,
  cleanCardio,
  defaultCardio,
  setFixed,
  toSuggested,
  weekPlan,
  withRunAnswer,
} from '../../src/shared/model/cardio.ts';
import { ownMeta, ownTitle } from '../../src/app/lib/cardiowords.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { emptyStore } from '../../src/shared/model/coach.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import {
  cleanRunWalk,
  doneOnStage,
  finished,
  gapOffer,
  LAST_STAGE,
  offerNext,
  parts,
  type RunWalk,
  sessionWords,
  stageFor,
  stageMins,
  toStage,
  whereAt,
} from '../../src/shared/model/runwalk.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

const RW = (o: Partial<CardioSession> = {}): CardioSession => ({
  id: 'c1',
  act: 'run',
  day: 2,
  type: 'easy',
  rw: true,
  ...o,
});
function own(fixed: CardioSession[], o: Partial<CardioPlan> = {}): CardioPlan {
  return { ...defaultCardio(MON), own: true, fixed, perWeek: fixed.length, ...o };
}
function withPlan(p: CardioPlan): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.goals = defaultGoals();
  const r = saveCardio(c, p, MON);
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
}
const cards = (c: Cfg, today: string, rwDays: string[]) =>
  cardioCards({ cfg: c, store: emptyStore(), today, longest: null, rwDays }).filter((x) =>
    x.id.startsWith('cardio:rw:'),
  );

describe('the ladder', () => {
  it('every stage is a walk, the block and a walk; stage 0 is one brisk walk', () => {
    expect(parts(0)).toEqual([{ k: 'walk', m: 30 }]);
    expect(parts(1)[0]).toEqual({ k: 'walk', m: 5 });
    expect(parts(1).at(-1)).toEqual({ k: 'walk', m: 5 });
    expect(parts(1).filter((p) => p.k === 'run')).toHaveLength(8);
    expect(parts(LAST_STAGE).filter((p) => p.k === 'run')).toEqual([{ k: 'run', m: 30 }]);
    for (let s = 1; s <= LAST_STAGE; s++) expect(stageMins(s)).toBeLessThanOrEqual(45);
  });
  it('the session in words says the warm-up, the block, the finish and the pace', () => {
    const w = sessionWords(5);
    expect(w).toMatch(/^Walk 5 min to warm up\./);
    expect(w).toContain('Walk 5 min to finish.');
    expect(w).toContain('chat in full sentences');
    expect(sessionWords(0)).toContain('Walk briskly');
  });
  it('the starting question: walking first, 1, 5, 7, 10, or no ladder at 30 minutes', () => {
    expect(['walk', '1', '5', '10', '20', '30'].map((a) => stageFor(a as never))).toEqual([0, 1, 5, 7, 10, null]);
  });
  it('the timer works from the clock: the part now, the time left, halfway, done', () => {
    expect(whereAt(1, 0)).toMatchObject({ part: { k: 'walk', m: 5 }, at: 0, left: 300, half: false });
    expect(whereAt(1, 301)).toMatchObject({ part: { k: 'run', m: 1 }, at: 1, left: 59 });
    const total = stageMins(1) * 60;
    expect(whereAt(1, total / 2).half).toBe(true);
    expect(whereAt(1, total)).toMatchObject({ done: true, part: null });
    expect(whereAt(1, -5).at).toBe(0);
  });
});

describe('moving on (Q1)', () => {
  const rw: RunWalk = { stage: 3, since: MON };
  const days = [MON, addD(MON, 2), addD(MON, 4)];
  it('three sessions on a stage offers the next; one a day counts; days before the stage do not', () => {
    expect(doneOnStage(rw, [...days, MON, addD(MON, -1)], addD(MON, 6))).toBe(3);
    expect(offerNext(rw, 2, false)).toBe(false);
    expect(offerNext(rw, 3, false)).toBe(true);
    expect(offerNext(rw, 3, true)).toBe(false); // an easier week holds the stage
    expect(offerNext({ ...rw, stayed: 3 }, 5, false)).toBe(false); // after "Stay": three more
    expect(offerNext({ ...rw, stayed: 3 }, 6, false)).toBe(true);
    expect(offerNext({ stage: LAST_STAGE, since: MON }, 9, false)).toBe(false);
    expect(finished({ stage: LAST_STAGE, since: MON }, 3)).toBe(true);
  });
  it('a gap offers a stage back: none within a week; one, two, half, then stage 1', () => {
    const t = addD(MON, 100);
    expect(gapOffer(8, addD(t, -7), t)).toBeNull();
    expect(gapOffer(8, addD(t, -10), t)).toBe(7);
    expect(gapOffer(8, addD(t, -20), t)).toBe(6);
    expect(gapOffer(8, addD(t, -40), t)).toBe(4);
    expect(gapOffer(8, addD(t, -70), t)).toBe(1);
    expect(gapOffer(1, addD(t, -70), t)).toBeNull();
    expect(gapOffer(8, null, t)).toBeNull();
  });
  it('moving keeps the beeps and counts afresh', () => {
    expect(toStage({ stage: 3, since: MON, stayed: 3, beeps: true }, 4, addD(MON, 9))).toEqual({
      stage: 4,
      since: addD(MON, 9),
      beeps: true,
    });
    expect(toStage(rw, 99, MON).stage).toBe(LAST_STAGE);
  });
  it('a stored ladder is made safe', () => {
    expect(cleanRunWalk({ stage: 40, since: MON, stayed: 3, beeps: true, x: 1 })).toEqual({
      stage: LAST_STAGE,
      since: MON,
      stayed: 3,
      beeps: true,
    });
    expect(cleanRunWalk({ stage: 2, since: '2026-02-31' })).toBeUndefined();
    expect(cleanRunWalk({ stage: 'x', since: MON })).toBeUndefined();
    expect(cleanRunWalk(null)).toBeUndefined();
  });
});

describe('in the plan', () => {
  it('the answer puts the plan on its stage from today; 30 minutes or more is no ladder; asked once', () => {
    const p = own([]);
    expect(withRunAnswer(p, '5', MON).rw).toEqual({ stage: 5, since: MON });
    expect(withRunAnswer(p, '30', MON)).toMatchObject({ runAns: '30' });
    expect(withRunAnswer(p, '30', MON).rw).toBeUndefined();
    const once = withRunAnswer(p, 'walk', MON);
    expect(withRunAnswer(once, '10', addD(MON, 3))).toBe(once);
    expect(withRunAnswer(p, undefined, MON)).toBe(p);
  });
  it('a run/walk session reads its stage: "Run/walk", the day and "your stage", the minutes from the stage', () => {
    expect(ownTitle(RW())).toBe('Run/walk');
    expect(ownMeta(RW())).toBe('Tuesday · your stage');
    const w = weekPlan({ plan: own([RW()], { rw: { stage: 4, since: MON } }), date: MON });
    const s = w.sessions.find((x) => x.id === 'c1');
    expect(s?.mins).toBe(stageMins(4));
    expect(s?.desc).toContain('Stage 4');
  });
  it('kept as stored: run only, no amounts; the ladder and answer made safe; kept by "Suggest a week" (C9)', () => {
    const raw = own([RW({ km: 5, mins: 20 }), { id: 'c2', act: 'cycle', day: 4, type: 'easy', rw: true }], {
      rw: { stage: 2, since: MON },
      runAns: '1',
    });
    const c = cleanCardio(raw);
    expect(c?.fixed[0]).toMatchObject({ rw: true });
    expect(c?.fixed[0]?.km).toBeUndefined();
    expect(c?.fixed[0]?.mins).toBeUndefined();
    expect(c?.fixed[1]?.rw).toBeUndefined();
    expect(c?.rw).toEqual({ stage: 2, since: MON });
    expect(c?.runAns).toBe('1');
    const s = toSuggested(raw);
    // C9: a suggested week's runs follow the ladder, so it stays; the run/walk sessions go with the list.
    expect(s.rw).toEqual({ stage: 2, since: MON });
    expect(s.runAns).toBe('1'); // asked once
    expect(s.fixed.some((x) => x.rw)).toBe(false);
  });
  it('setFixed takes a run/walk session', () => {
    const r = setFixed(own([], { rw: { stage: 1, since: MON } }), RW());
    expect(r.ok).toBe(true);
  });
});

describe('the cards', () => {
  const plan = (rw: RunWalk) => withPlan(own([RW()], { rw }));
  it('three sessions on a stage: "Next stage?", the next stage and "Stay" as equals; Stay brings it back after three more', () => {
    const c = plan({ stage: 3, since: MON }),
      t = addD(MON, 6),
      days = [MON, addD(MON, 2), addD(MON, 4)];
    expect(cards(c, t, days.slice(0, 2))).toHaveLength(0);
    const card = cards(c, t, days)[0];
    expect(card).toMatchObject({ id: 'cardio:rw:next', title: 'Next stage?', label: 'Go to stage 4' });
    expect(card?.alt?.label).toBe('Stay on stage 3');
    if (!card?.alt) throw new Error('no card');
    const go = card.accept({ cfg: c, store: emptyStore(), today: t, record: (_a, b) => b });
    if (!go.ok) throw new Error(go.problem);
    expect((go.cfg.exercise as { cardio: CardioPlan }).cardio.rw).toEqual({ stage: 4, since: t });
    const stay = card.alt.accept({ cfg: c, store: emptyStore(), today: t, record: (_a, b) => b });
    if (!stay.ok) throw new Error(stay.problem);
    const c2 = stay.cfg;
    expect((c2.exercise as { cardio: CardioPlan }).cardio.rw).toMatchObject({ stage: 3, stayed: 3 });
    expect(cards(c2, t, days)).toHaveLength(0);
  });
  it('after a gap: "Back a stage?" and a stage back', () => {
    const c = plan({ stage: 6, since: MON }),
      t = addD(MON, 30),
      card = cards(c, t, [addD(MON, 2), addD(MON, 9)])[0];
    expect(card).toMatchObject({ id: 'cardio:rw:gap', title: 'Back a stage?', label: 'Start at stage 4' });
  });
  it('moving back answers the gap: no new card counts from before the move', () => {
    const c = plan({ stage: 6, since: MON }),
      t = addD(MON, 30),
      days = [addD(MON, 2), addD(MON, 9)],
      card = cards(c, t, days)[0];
    const r = card?.accept({ cfg: c, store: emptyStore(), today: t, record: (_a, b) => b });
    if (!r?.ok) throw new Error('refused');
    expect((r.cfg.exercise as { cardio: CardioPlan }).cardio.rw).toEqual({ stage: 4, since: t });
    expect(cards(r.cfg, addD(t, 1), days)).toHaveLength(0);
  });
  it('stage 12 done three times: keep 30-minute runs, build one, or train for something (three equal choices)', () => {
    const c = plan({ stage: LAST_STAGE, since: MON }),
      t = addD(MON, 6),
      card = cards(c, t, [MON, addD(MON, 2), addD(MON, 4)])[0];
    expect(card).toMatchObject({
      id: 'cardio:rw:done',
      title: 'Stage 12 done',
      label: 'Keep 30-minute runs',
      alt: { label: 'Build one run' },
      link: { label: 'Train for something', open: 'goal' },
    });
    expect(card?.link?.mid).toBeUndefined();
    const r = card?.accept({ cfg: c, store: emptyStore(), today: t, record: (_a, b) => b });
    if (!r?.ok) throw new Error('refused');
    const cp = (r.cfg.exercise as { cardio: CardioPlan }).cardio;
    expect(cp.rw).toBeUndefined();
    expect(cp.fixed[0]).toMatchObject({ mins: 30, keep: true });
    expect(cp.fixed[0]?.rw).toBeUndefined();
  });
  it('no cards without a run/walk session', () => {
    const c = withPlan(
      own([{ id: 'c1', act: 'run', day: 2, type: 'easy', mins: 20 }], { rw: { stage: 3, since: MON } }),
    );
    expect(cards(c, addD(MON, 6), [MON, addD(MON, 2), addD(MON, 4)])).toHaveLength(0);
  });
});

describe('easy-session lines (#19, #23)', () => {
  it('easy and long sessions say the effort and to start slower; long runs and rides add the after line', async () => {
    const { easyLines } = await import('../../src/app/lib/cardiowords.ts');
    expect(easyLines({ act: 'run', type: 'easy' })).toEqual([
      'You can chat in full sentences.',
      'Start slower for the first 5 minutes.',
    ]);
    expect(easyLines({ act: 'run', type: 'long' }).at(-1)).toBe('Keep walking for a few minutes after.');
    expect(easyLines({ act: 'cycle', type: 'long' }).at(-1)).toBe('Spin easily for a few minutes after.');
    expect(easyLines({ act: 'run', type: 'tempo' })).toEqual([]);
    expect(easyLines({ act: 'class', type: 'easy' })).toEqual([]);
    expect(easyLines({ act: 'run', type: 'easy', rw: true })).toEqual([]);
    expect(easyLines({ id: 'race', act: 'run', type: 'long', km: 5 })[1]).toBe(
      'Hold back for the first km; build from halfway.',
    );
    expect(easyLines({ id: 'race', act: 'run', type: 'long', km: 42.2 })).toHaveLength(3);
  });
});
