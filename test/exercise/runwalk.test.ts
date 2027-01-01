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
  eventsLater,
  runWalkStarter,
  setFixed,
  toSuggested,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { ownMeta, ownTitle } from '../../src/app/lib/cardiowords.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { dismiss, emptyStore } from '../../src/shared/model/coach.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { MIN_FROM } from '../../src/shared/model/goalplan.ts';
import {
  cleanRunWalk,
  doneOnStage,
  finished,
  gapOffer,
  LAST_STAGE,
  longestRun,
  offerNext,
  parts,
  type RunWalk,
  sessionWords,
  stageFor,
  stageMins,
  toStage,
} from '../../src/shared/model/runwalk.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';
import { setRunAnswer } from '../runexp.ts';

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
    // Design B (1 Jan): "About 5" and "About 10 minutes" are one answer, "5 to 10 minutes", on stage 5.
    expect(['walk', '1', '5', '20', '30'].map((a) => stageFor(a as never))).toEqual([0, 1, 5, 10, null]);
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
  it('the answer puts the plan on its stage from today; 30 minutes or more is no ladder', () => {
    const p = own([]);
    expect(setRunAnswer(p, '5', null, MON).rw).toEqual({ stage: 5, since: MON });
    expect(setRunAnswer(p, '30', '1y', MON)).toMatchObject({ runAns: '30' });
    expect(setRunAnswer(p, '30', '1y', MON).rw).toBeUndefined();
    // Answers not complete change nothing.
    expect(setRunAnswer(p, '30', null, MON)).toBe(p);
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

// H2 (audit, 30 Dec): a run/walk starter isn't offered Train for something until the ladder reaches a 20-minute run
// (the goal plan's MIN_FROM); then a one-time card says so.
describe('an event, once the ladder reaches the goal plan’s start (H2)', () => {
  const plan = (rw: RunWalk) => withPlan(own([RW()], { rw }));
  const store = emptyStore();
  const ready = (c: Cfg, t: string, days: string[], st = store) =>
    cardioCards({ cfg: c, store: st, today: t, longest: null, rwDays: days }).filter((x) => x.id === 'cardio:rw:event');
  it('the longest unbroken run of a stage, from the ladder: 20 minutes first at stage 10 (the “About 20 minutes” answer)', () => {
    expect(longestRun(0)).toBe(0);
    expect(longestRun(1)).toBe(1);
    expect(longestRun(9)).toBe(15);
    expect(longestRun(10)).toBe(MIN_FROM);
    expect(longestRun(12)).toBe(30);
    expect(stageFor('20')).toBe(10);
    expect(longestRun(stageFor('5') ?? 0)).toBeLessThan(MIN_FROM);
  });
  it('a run/walk starter below the goal plan’s start: every stage under 10; not at 10, not off the ladder, not with a goal', () => {
    for (let s = 0; s < 10; s++) expect(runWalkStarter(own([RW()], { rw: { stage: s, since: MON } }))).toBe(true);
    expect(runWalkStarter(own([RW()], { rw: { stage: 10, since: MON } }))).toBe(false);
    expect(runWalkStarter(own([RW()], { rw: { stage: 12, since: MON } }))).toBe(false);
    // A ladder but no run/walk session in your own week: not on the run/walk start.
    expect(
      runWalkStarter(own([{ id: 'c1', act: 'run', day: 2, type: 'easy', mins: 20 }], { rw: { stage: 3, since: MON } })),
    ).toBe(false);
    // A suggested week with runs on the ladder is.
    expect(runWalkStarter({ ...defaultCardio(MON), acts: ['run'], rw: { stage: 1, since: MON } })).toBe(true);
    expect(runWalkStarter({ ...defaultCardio(MON), acts: ['cycle'] })).toBe(false);
    expect(runWalkStarter(undefined)).toBe(false);
  });
  it('no card below stage 10, however many sessions', () => {
    const t = addD(MON, 6),
      days = [MON, addD(MON, 2), addD(MON, 4)];
    for (let s = 0; s < 10; s++) expect(ready(plan({ stage: s, since: MON }), t, days)).toHaveLength(0);
  });
  it('stage 10: the card after the first session on it (a 20-minute run done), not before', () => {
    const c = plan({ stage: 10, since: MON }),
      t = addD(MON, 2);
    expect(ready(c, t, [])).toHaveLength(0);
    // A session from before the stage was set doesn't count.
    expect(ready(c, t, [addD(MON, -1)])).toHaveLength(0);
    const [card] = ready(c, t, [t]);
    expect(card).toMatchObject({
      id: 'cardio:rw:event',
      kind: 'cardio',
      title: 'You can set up an event now',
      body: 'Your run/walk sessions have a run of 20 minutes.',
      note: true,
      link: { label: 'Set up an event', open: 'goal' },
    });
    // Past stage 10, a 20-minute run is behind you: the card shows before a session on the new stage.
    expect(ready(plan({ stage: 11, since: t }), t, [])).toHaveLength(1);
  });
  it('once: dismissed, it never comes back, on this stage or any later one', () => {
    const c = plan({ stage: 10, since: MON }),
      t = addD(MON, 2),
      [card] = ready(c, t, [t]);
    if (!card) throw new Error('no card');
    const after = dismiss(store, card).store;
    expect(ready(c, t, [t], after)).toHaveLength(0);
    expect(ready(c, addD(t, 30), [t, addD(t, 2), addD(t, 4)], after)).toHaveLength(0);
    expect(ready(plan({ stage: 11, since: addD(t, 7) }), addD(t, 8), [addD(t, 8)], after)).toHaveLength(0);
    expect(ready(plan({ stage: 12, since: addD(t, 7) }), addD(t, 8), [addD(t, 8)], after)).toHaveLength(0);
  });
  it('not with "Back a stage?" after a gap, nor with "Stage 12 done" (which offers Train for something itself)', () => {
    const gap = plan({ stage: 11, since: MON });
    expect(cards(gap, addD(MON, 30), [addD(MON, 2), addD(MON, 9)]).map((x) => x.id)).toEqual(['cardio:rw:gap']);
    const end = plan({ stage: LAST_STAGE, since: MON });
    expect(cards(end, addD(MON, 6), [MON, addD(MON, 2), addD(MON, 4)]).map((x) => x.id)).toEqual(['cardio:rw:done']);
  });
  it('beside "Next stage?", after it', () => {
    const c = plan({ stage: 10, since: MON });
    expect(cards(c, addD(MON, 6), [MON, addD(MON, 2), addD(MON, 4)]).map((x) => x.id)).toEqual([
      'cardio:rw:next',
      'cardio:rw:event',
    ]);
  });
  it('no research claims or advice in its words', () => {
    const [card] = ready(plan({ stage: 10, since: MON }), MON, [MON]);
    if (!card) throw new Error('no card');
    expect(`${card.title} ${card.body}`).not.toMatch(/safe|research|recommend|should|great|well done|!/i);
  });
  // Review of H2, should-fix 1: "About 20 minutes" starts on stage 10, so the event was on offer from set-up.
  it('not for someone who answered “About 20 minutes”: they started on stage 10, with the event on offer', () => {
    const at = (stage: number) => withPlan(own([RW()], { rw: { stage, since: MON }, runAns: '20' }));
    expect(ready(at(10), addD(MON, 2), [addD(MON, 2)])).toHaveLength(0);
    expect(ready(at(11), addD(MON, 2), [addD(MON, 2)])).toHaveLength(0);
    // Any other answer that climbed there still gets it.
    const climbed = withPlan(own([RW()], { rw: { stage: 10, since: MON }, runAns: '1' }));
    expect(ready(climbed, addD(MON, 2), [addD(MON, 2)])).toHaveLength(1);
  });
  // Review of H2, should-fix 2 (owner's reviewer): a ride, pool swim or row is planned too, so Train for something stays
  // on offer (without the run distances) and no card is needed when running reaches 20 minutes.
  it('a ride, swim or row planned too: Train for something isn’t held back, and no card', () => {
    const ride = { id: 'c2', act: 'cycle' as const, day: 4, type: 'easy' as const, mins: 30 };
    for (let s = 0; s < 10; s++) {
      const c = own([RW(), ride], { rw: { stage: s, since: MON } });
      expect(runWalkStarter(c)).toBe(true);
      expect(eventsLater(c)).toBe(false);
    }
    expect(eventsLater(own([RW()], { rw: { stage: 3, since: MON } }))).toBe(true);
    // A suggested week: by its activities.
    for (const a of ['cycle', 'swim', 'row'] as const)
      expect(eventsLater({ ...defaultCardio(MON), acts: ['run', a], rw: { stage: 1, since: MON } }), a).toBe(false);
    expect(eventsLater({ ...defaultCardio(MON), acts: ['run'], rw: { stage: 1, since: MON } })).toBe(true);
    // A class or a walk isn't something Train for something plans.
    expect(
      eventsLater(
        own([RW(), { id: 'c2', act: 'class', day: 4, type: 'easy', cls: 'spin' }], { rw: { stage: 3, since: MON } }),
      ),
    ).toBe(true);
    expect(ready(withPlan(own([RW(), ride], { rw: { stage: 10, since: MON } })), addD(MON, 2), [addD(MON, 2)])).toEqual(
      [],
    );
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
