// Phase K, goals: each area (training, study, eating) is ongoing or dated. A training goal made dated in Settings over
// the plan's weeks gets exactly today's phases. Made-up data only.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { shapeFor } from '../../src/shared/model/defaults.ts';
import {
  EXAM_QUIET_DAYS,
  FINISH_OFFER_DAYS,
  cleanGoals,
  defaultGoals,
  effective,
  endState,
  finishCard,
  finishWith,
  headerLabel,
  NO_PHASE,
  lighterDue,
  loadGoals,
  markShown,
  phaseOn,
  saveGoals,
  setDated,
  setOngoing,
  standardPhases,
  studyPhases,
  todayLabel,
  areaLabel,
  goalOn,
  trainingPhase,
  undoGoals,
  weeksOf,
  type Dated,
  type Goals,
} from '../../src/app/lib/goals.ts';
import { MON } from '../fixtures.ts';

/** Deep-freezes a value so any attempt to change it throws in strict mode. */
function freeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    for (const v of Object.values(o)) freeze(v);
    Object.freeze(o);
  }
  return o;
}
describe('new plans are ongoing', () => {
  it('every area starts ongoing: no header, no phase, never a lighter week from the plan', () => {
    const g = defaultGoals();
    for (const a of ['training', 'study', 'eating'] as const) {
      expect(g[a]).toEqual({ kind: 'ongoing' });
      expect(headerLabel(g[a], MON)).toBeNull();
      expect(phaseOn(g[a], MON)).toBeNull();
      expect(phaseOn(g[a], MON)?.name ?? '').toBe('');
      expect(lighterDue(g[a], MON)).toBe(false);
    }
    expect(todayLabel(g, MON)).toBeNull();
  });
});

describe('the header label', () => {
  const twelve: Dated = { kind: 'dated', start: MON, end: addD(MON, 83) };
  it('whole weeks from a Monday: "Week 3 of 12"', () => {
    expect(weeksOf(twelve)).toBe(12);
    expect(headerLabel(twelve, addD(MON, 14))).toBe('Week 3 of 12');
    expect(headerLabel(twelve, addD(MON, 20))).toBe('Week 3 of 12');
    expect(headerLabel(twelve, addD(MON, -1))).toBe('Before week 1 of 12');
    expect(headerLabel(twelve, addD(MON, 83))).toBe('Week 12 of 12');
  });
  it('an end that is not a whole number of weeks (an exam on a Wednesday) counts days: "41 days to go"', () => {
    const exam: Dated = { kind: 'dated', start: '2026-12-08', end: '2027-03-03' };
    expect(headerLabel(exam, addD('2027-03-03', -41))).toBe('41 days to go');
    expect(headerLabel(exam, addD('2027-03-03', -1))).toBe('1 day to go');
    expect(headerLabel(exam, '2027-03-03')).toBe('Last day');
    expect(headerLabel(exam, '2026-12-01')).toBe('92 days to go');
  });
  it('a study goal counts down to the exam in study words', () => {
    const exam: Dated = { kind: 'dated', start: '2026-12-08', end: '2027-03-03' };
    expect(headerLabel(exam, '2026-12-01', 'study')).toBe('92 days to your exam');
    expect(headerLabel(exam, addD('2027-03-03', -1), 'study')).toBe('1 day to your exam');
    expect(headerLabel(exam, '2027-03-03', 'study')).toBe('Exam day');
    const g: Goals = { ...defaultGoals(), study: exam };
    expect(todayLabel(g, '2027-03-03')).toBe('Exam day');
  });
  it('nothing after the end: a finished goal is ongoing until something is chosen', () => {
    expect(headerLabel(twelve, addD(MON, 84))).toBeNull();
    expect(headerLabel(twelve, addD(MON, 400))).toBeNull();
  });
  it('Today uses training, then study, and says nothing when both are ongoing', () => {
    const g: Goals = { v: 1, training: { kind: 'ongoing' }, study: twelve, eating: { kind: 'ongoing' } };
    expect(todayLabel(g, addD(MON, 14))).toBe('Week 3 of 12');
    const both: Goals = { ...g, training: { kind: 'dated', start: MON, end: addD(MON, 27) } };
    expect(todayLabel(both, addD(MON, 14))).toBe('Week 3 of 4');
    expect(todayLabel(defaultGoals(), MON)).toBeNull();
  });
});

describe('phases and lighter weeks', () => {
  it('a new dated training goal gets the standard phases for its length', () => {
    const r = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 26 * 7 - 1) }, MON);
    if (!r.ok) throw new Error(r.problem);
    const t = r.goals.training as Dated;
    expect(t.phases).toEqual({ settleIn: 2, lighter: [9, 18] });
    expect(phaseOn(t, MON)?.name).toBe('Settle in');
    expect(phaseOn(t, addD(MON, 8 * 7))?.name).toBe('Lighter week');
    expect(lighterDue(t, addD(MON, 8 * 7 + 3))).toBe(true);
    expect(phaseOn(t, addD(MON, 9 * 7))?.name).toBe('Block 2');
  });
  it('up to 26 weeks, the standard phases are the app’s own plan shape', () => {
    for (let w = 4; w <= 26; w++)
      expect(standardPhases(w)).toEqual({ settleIn: shapeFor(w).settleIn, lighter: shapeFor(w).lighter });
  });
  it('longer goals get a lighter week every 6 to 8 weeks', () => {
    expect(standardPhases(52)).toEqual({ settleIn: 2, lighter: [8, 16, 24, 32, 40, 48] });
    for (let w = 4; w <= 104; w++) {
      const { lighter } = standardPhases(w),
        marks = [0, ...lighter];
      // Weeks of training between lighter weeks (and after the last, before the end) never run past 8.
      for (let k = 1; k < marks.length; k++) expect((marks[k] ?? 0) - (marks[k - 1] ?? 0) - 1).toBeLessThanOrEqual(8);
      expect(w - (marks[marks.length - 1] ?? 0)).toBeLessThanOrEqual(8 + (w <= 26 ? 1 : 0));
    }
    const r = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 52 * 7 - 1) }, MON);
    if (!r.ok) throw new Error(r.problem);
    const t = r.goals.training as Dated;
    expect(phaseOn(t, addD(MON, 7 * 7))?.name).toBe('Lighter week');
    expect(phaseOn(t, addD(MON, 30 * 7))?.name).toBe('Block 4');
    // Blocks past the third alternate the app's two exercise sets (blocks 1 and 3, then 2), so blk stays 1 to 3.
    expect(phaseOn(t, addD(MON, 30 * 7))?.blk).toBe(2);
    expect(phaseOn(t, addD(MON, 34 * 7))?.blk).toBe(3);
    expect(phaseOn(t, addD(MON, 50 * 7))?.blk).toBe(3);
  });
  it('a dated study goal gets a revision run-up at the end', () => {
    expect(studyPhases(12)).toEqual({ settleIn: 0, lighter: [], revision: 3 });
    expect(studyPhases(4)).toEqual({ settleIn: 0, lighter: [], revision: 1 });
    expect(studyPhases(10)).toEqual({ settleIn: 0, lighter: [], revision: 2 });
    expect(studyPhases(40)).toEqual({ settleIn: 0, lighter: [], revision: 4 });
    const r = setDated(defaultGoals(), 'study', { start: MON, end: addD(MON, 83) }, MON);
    if (!r.ok) throw new Error(r.problem);
    expect(phaseOn(r.goals.study, addD(MON, 8 * 7), 'study')?.name).toBe('Study weeks');
    expect(phaseOn(r.goals.study, addD(MON, 9 * 7), 'study')?.name).toBe('Revision');
    expect(phaseOn(r.goals.study, addD(MON, 8 * 7), 'study')?.name).not.toMatch(/Block/);
    expect(lighterDue(r.goals.study, addD(MON, 9 * 7))).toBe(false);
  });
  it('phases can be left out: no phase, no lighter week, the header still counts', () => {
    const r = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 55), phases: 'none' }, MON);
    if (!r.ok) throw new Error(r.problem);
    expect(r.goals.training).toEqual({ kind: 'dated', start: MON, end: addD(MON, 55), set: MON });
    expect(phaseOn(r.goals.training, addD(MON, 20))).toBeNull();
    expect(phaseOn(r.goals.training, addD(MON, 20))?.name ?? '').toBe('');
    expect(headerLabel(r.goals.training, addD(MON, 20))).toBe('Week 3 of 8');
  });
});

describe('the end of a dated goal', () => {
  const g: Goals = {
    v: 1,
    training: { kind: 'dated', start: MON, end: addD(MON, 27), phases: { settleIn: 1, lighter: [] } },
    study: { kind: 'ongoing' },
    eating: { kind: 'ongoing' },
  };
  const after = addD(MON, 30);
  it('running, then finished with three choices; carrying on ongoing is the default', () => {
    expect(endState(g.training, addD(MON, -2))).toEqual({ state: 'upcoming', starts: MON });
    expect(endState(g.training, addD(MON, 27))).toEqual({ state: 'running', daysLeft: 0 });
    const e = endState(g.training, after);
    expect(e).toEqual({
      state: 'finished',
      ended: addD(MON, 27),
      title: 'Block finished, nice work',
      choices: ['again', 'new', 'ongoing'],
      default: 'ongoing',
      offer: true,
    });
    expect(endState(g.training, addD(MON, 27 + FINISH_OFFER_DAYS))).toMatchObject({ offer: true });
    expect(endState(g.training, addD(MON, 28 + FINISH_OFFER_DAYS))).toMatchObject({ offer: false });
    expect(endState(g.study, after)).toEqual({ state: 'ongoing' });
  });
  it('if nothing is chosen, it is ongoing: no header, no phase, and the dates are kept', () => {
    expect(effective(g.training, after)).toEqual({ kind: 'ongoing', was: g.training });
    expect(effective(g.training, addD(MON, 27))).toBe(g.training);
    expect(phaseOn(effective(g.training, after), after)).toBeNull();
  });
  it('run again: the same length and phases from this week', () => {
    const r = finishWith(freeze(structuredClone(g)), 'training', 'again', '2026-12-17');
    if (!r.ok) throw new Error(r.problem);
    expect(r.goals.training).toEqual({
      kind: 'dated',
      start: '2026-12-14',
      end: '2027-01-10',
      set: '2026-12-17',
      phases: { settleIn: 1, lighter: [] },
    });
    expect(r.undo).toEqual(g);
  });
  it('run again on a goal that ended mid-week keeps its length in days from today', () => {
    const exam: Goals = { ...g, study: { kind: 'dated', start: '2026-11-18', end: '2026-12-02' } };
    const r = finishWith(exam, 'study', 'again', '2026-12-09');
    if (!r.ok) throw new Error(r.problem);
    expect(r.goals.study).toEqual({ kind: 'dated', start: '2026-12-09', end: '2026-12-23', set: '2026-12-09' });
  });
  it('carry on ongoing keeps the dates, so switching back restores them', () => {
    const r = finishWith(g, 'training', 'ongoing', after);
    if (!r.ok) throw new Error(r.problem);
    expect(r.goals.training).toEqual({ kind: 'ongoing', was: { ...g.training, stopped: after } });
  });
  it('pick new is the chooser: setDated or setOngoing from there', () => {
    const r = finishWith(g, 'training', 'new', after);
    expect(r).toMatchObject({ ok: false, reason: 'pick-new' });
  });
  it('choices are refused before the end', () => {
    expect(finishWith(g, 'training', 'again', addD(MON, 3))).toMatchObject({ ok: false, reason: 'not-finished' });
    expect(finishWith(g, 'study', 'ongoing', after)).toMatchObject({ ok: false, reason: 'not-finished' });
  });
});

describe('the finished card: once on Today, then in Train or Study, for a fortnight', () => {
  const g: Goals = {
    v: 1,
    training: { kind: 'dated', start: MON, end: addD(MON, 27), phases: { settleIn: 1, lighter: [] } },
    study: { kind: 'dated', start: MON, end: addD(MON, 30) },
    eating: { kind: 'ongoing' },
  };
  const after = addD(MON, 32);
  it('shows on Today until it has been shown there on an earlier day', () => {
    const card = finishCard(g, 'training', after, 'today');
    expect(card).toEqual({
      area: 'training',
      title: 'Block finished, nice work',
      choices: ['again', 'new', 'ongoing'],
      notNow: 'ongoing',
    });
    const seen = markShown(freeze(structuredClone(g)), 'training', after);
    if (!seen.ok) throw new Error(seen.problem);
    expect(seen.undo).toEqual(g);
    // The same day it can show again (the screen redraws); from the next day, not on Today.
    expect(finishCard(seen.goals, 'training', after, 'today')).not.toBeNull();
    expect(finishCard(seen.goals, 'training', addD(after, 1), 'today')).toBeNull();
    // Still in Train for the rest of the fortnight, then nowhere.
    expect(finishCard(seen.goals, 'training', addD(after, 1), 'train')).not.toBeNull();
    expect(finishCard(seen.goals, 'training', addD(MON, 27 + FINISH_OFFER_DAYS), 'train')).not.toBeNull();
    expect(finishCard(seen.goals, 'training', addD(MON, 28 + FINISH_OFFER_DAYS), 'train')).toBeNull();
    // Only in the area's own tab.
    expect(finishCard(seen.goals, 'training', addD(after, 1), 'study')).toBeNull();
  });
  it('a study goal waits out the quiet days, then asks "How did it go?" in Study, with no praise (ranked list 11)', () => {
    const end = g.study.kind === 'dated' ? g.study.end : '';
    for (let i = 1; i <= EXAM_QUIET_DAYS; i++) expect(finishCard(g, 'study', addD(end, i), 'study'), `${i}`).toBeNull();
    const day4 = addD(end, EXAM_QUIET_DAYS + 1);
    expect(finishCard(g, 'study', day4, 'study')).toMatchObject({
      title: 'How did it go?',
      choices: ['new', 'ongoing'],
    });
    expect(finishCard(g, 'study', day4, 'train')).toBeNull();
    expect(finishCard(g, 'study', addD(end, EXAM_QUIET_DAYS + FINISH_OFFER_DAYS), 'study')).not.toBeNull();
    expect(finishCard(g, 'study', addD(end, EXAM_QUIET_DAYS + FINISH_OFFER_DAYS + 1), 'study')).toBeNull();
    expect(endState(g.study, day4, 'study')).toMatchObject({ state: 'finished', title: 'How did it go?' });
  });
  it('"Not now" is carrying on ongoing: the card is gone everywhere', () => {
    const card = finishCard(g, 'training', after, 'train');
    if (!card) throw new Error('no card');
    const r = finishWith(g, 'training', card.notNow, after);
    if (!r.ok) throw new Error(r.problem);
    for (const where of ['today', 'train', 'study'] as const)
      expect(finishCard(r.goals, 'training', after, where)).toBeNull();
  });
  it('marking it shown before the end is refused, so it can’t hide the card', () => {
    expect(markShown(g, 'training', addD(MON, 10))).toMatchObject({ ok: false, reason: 'not-finished' });
    expect(markShown(g, 'training', addD(MON, 27))).toMatchObject({ ok: false, reason: 'not-finished' });
    expect(finishCard(g, 'training', after, 'today')).not.toBeNull();
  });
  it('a finished goal put away can’t be brought back as it was (the card would come back): new dates instead', () => {
    const on = finishWith(g, 'training', 'ongoing', after);
    if (!on.ok) throw new Error(on.problem);
    expect(setDated(on.goals, 'training', undefined, MON)).toMatchObject({ ok: false, reason: 'finished' });
    // One stopped before its end comes back exactly.
    const mid = setOngoing(g, 'training', addD(MON, 10));
    if (!mid.ok) throw new Error(mid.problem);
    const back = setDated(mid.goals, 'training', undefined, addD(MON, 12));
    if (!back.ok) throw new Error(back.problem);
    expect(back.goals.training).toEqual({ ...g.training, set: addD(MON, 12) });
    // Put away the day after its end: refused too.
    const late = setOngoing(g, 'training', addD(MON, 28));
    if (!late.ok) throw new Error(late.problem);
    expect(setDated(late.goals, 'training', undefined, addD(MON, 29))).toMatchObject({ reason: 'finished' });
    // Put away on its last day: it comes back.
    const last = setOngoing(g, 'training', addD(MON, 27));
    if (!last.ok) throw new Error(last.problem);
    expect(setDated(last.goals, 'training', undefined, addD(MON, 27)).ok).toBe(true);
  });
  it('the day shown on Today is stored and cleaned', () => {
    const seen = markShown(g, 'training', after);
    if (!seen.ok) throw new Error(seen.problem);
    expect((seen.goals.training as Dated).shown).toBe(after);
    expect(cleanGoals(JSON.parse(JSON.stringify(seen.goals)))).toEqual(seen.goals);
    const bad = cleanGoals({ ...seen.goals, training: { ...seen.goals.training, shown: 'soon' } });
    expect(bad?.training).toEqual(g.training);
  });
});

describe('the past never changes', () => {
  it('a dated goal set with a start in the past leaves the days before it was set as they were', () => {
    const today = addD(MON, 70);
    expect(trainingPhase(defaultGoals(), addD(MON, 40))).toEqual(NO_PHASE);
    const r = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 7 * 12 - 1) }, today);
    if (!r.ok) throw new Error(r.problem);
    expect((r.goals.training as Dated).set).toBe(today);
    expect(trainingPhase(r.goals, addD(MON, 40))).toEqual(NO_PHASE);
    expect(trainingPhase(r.goals, today)).toEqual(phaseOn(r.goals.training, today));
    // The same goal replaced later: its days stay with it.
    const next = setDated(r.goals, 'training', { start: addD(MON, 77), end: addD(MON, 7 * 20 - 1) }, addD(MON, 75));
    if (!next.ok) throw new Error(next.problem);
    expect(trainingPhase(next.goals, addD(MON, 72))).toEqual(phaseOn(r.goals.training, addD(MON, 72)));
    expect(trainingPhase(next.goals, addD(MON, 40))).toEqual(NO_PHASE);
  });
  it('every earlier goal is kept, however many: no cap ever drops a past day', () => {
    let g: Goals = defaultGoals();
    for (let k = 0; k < 25; k++) {
      const r = setDated(g, 'training', { start: addD(MON, k * 7), end: addD(MON, k * 7 + 27) }, addD(MON, k * 7));
      if (!r.ok) throw new Error(r.problem);
      g = r.goals;
    }
    expect(g.before?.training).toHaveLength(24);
    expect(g.before?.training?.[0]?.spans).toEqual([[MON, addD(MON, 7)]]);
    expect(trainingPhase(g, addD(MON, 3))).toMatchObject({ name: 'Settle in' });
    expect(cleanGoals(JSON.parse(JSON.stringify(g)))).toEqual(g);
    // A kept goal with no good span covers no days, so it is dropped.
    const bad = cleanGoals({
      ...g,
      before: { training: [{ kind: 'dated', start: MON, end: addD(MON, 27), spans: [[addD(MON, 9), MON]] }, 'x'] },
    });
    expect((bad as Goals).before).toBeUndefined();
  });
  it('fifty switches between ongoing and the same goal: one entry, and the first days keep their phase', () => {
    let today = MON;
    const r0 = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 83) }, today);
    if (!r0.ok) throw new Error(r0.problem);
    let g = r0.goals;
    today = addD(today, 21);
    const day = addD(MON, 14),
      was = trainingPhase(g, day);
    expect(was.name).toBe('Block 1');
    for (let k = 0; k < 50; k++) {
      const r = k % 2 ? setDated(g, 'training', undefined, today) : setOngoing(g, 'training', today);
      if (!r.ok) throw new Error(String(k));
      g = r.goals;
      today = addD(today, 1);
    }
    expect(trainingPhase(g, day)).toEqual(was);
    expect(g.before?.training).toHaveLength(1);
    // Days it was away read no phase; days it was back read its phase.
    expect(trainingPhase(g, addD(MON, 21))).toEqual(NO_PHASE);
    expect(trainingPhase(g, addD(MON, 22))).toEqual(phaseOn(r0.goals.training, addD(MON, 22)));
  });
  it('a goal put away the day it was set, or set only after its end, keeps no entry', () => {
    const r = setDated(defaultGoals(), 'study', { start: MON, end: addD(MON, 27) }, addD(MON, 40));
    if (!r.ok) throw new Error(r.problem);
    const a = setOngoing(r.goals, 'study', addD(MON, 41));
    if (!a.ok) throw new Error(a.problem);
    expect(a.goals.before).toBeUndefined();
    const t = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 27) }, MON);
    if (!t.ok) throw new Error(t.problem);
    const b = setOngoing(t.goals, 'training', MON);
    if (!b.ok) throw new Error(b.problem);
    expect(b.goals.before).toBeUndefined();
  });
  it('study keeps its own earlier goals: past labels stay after it is stopped or replaced', () => {
    const r = setDated(defaultGoals(), 'study', { start: MON, end: addD(MON, 83) }, MON);
    if (!r.ok) throw new Error(r.problem);
    const today = addD(MON, 70),
      d1 = addD(MON, 10),
      d2 = addD(MON, 66),
      labels = [todayLabel(r.goals, d1), todayLabel(r.goals, d2)];
    expect(labels).toEqual(['Week 2 of 12', 'Week 10 of 12']);
    const o = setOngoing(r.goals, 'study', today);
    const n = setDated(r.goals, 'study', { start: today, end: addD(today, 30) }, today);
    if (!o.ok || !n.ok) throw new Error('refused');
    for (const g of [o.goals, n.goals]) {
      expect([todayLabel(g, d1), todayLabel(g, d2)]).toEqual(labels);
      expect(areaLabel(g, 'study', d1)).toBe('Week 2 of 12');
    }
    expect(o.goals.before?.study?.[0]?.spans).toEqual([[MON, today]]);
    expect(o.goals.before?.training).toBeUndefined();
  });
  it('two goals with the same start but different ends are kept apart', () => {
    const a = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 83), phases: 'none' }, MON);
    if (!a.ok) throw new Error(a.problem);
    const b = setDated(a.goals, 'training', { start: MON, end: addD(MON, 55), phases: 'none' }, addD(MON, 20));
    if (!b.ok) throw new Error(b.problem);
    const c = setOngoing(b.goals, 'training', addD(MON, 30));
    if (!c.ok) throw new Error(c.problem);
    expect(todayLabel(c.goals, addD(MON, 10))).toBe('Week 2 of 12');
    expect(todayLabel(c.goals, addD(MON, 25))).toBe('Week 4 of 8');
    expect(c.goals.before?.training).toHaveLength(2);
  });
  it('a goal stored with no day set, put away, keeps its past days after saving and loading', () => {
    // Goals stored before `set` existed have none: their span starts at '' ("always").
    const old: Goals = {
      ...defaultGoals(),
      training: { kind: 'dated', start: MON, end: addD(MON, 83), phases: { settleIn: 2, lighter: [4, 8] } },
    };
    const r = setOngoing(old, 'training', addD(MON, 40));
    if (!r.ok) throw new Error(r.problem);
    expect(r.goals.before?.training?.[0]?.spans).toEqual([['', addD(MON, 40)]]);
    const loaded = loadGoals(JSON.parse(JSON.stringify(saveGoals(r.goals)))).goals;
    expect(loaded).toEqual(r.goals);
    expect(trainingPhase(loaded, addD(MON, 22))).toMatchObject({ name: 'Lighter week', light: true });
    expect(todayLabel(loaded, addD(MON, 22))).toBe('Week 4 of 12');
  });
  it('the header for a past day reads the training goal in place that day', () => {
    const r = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 83) }, MON);
    if (!r.ok) throw new Error(r.problem);
    const o = setOngoing(r.goals, 'training', addD(MON, 30));
    if (!o.ok) throw new Error(o.problem);
    expect(todayLabel(o.goals, addD(MON, 15))).toBe('Week 3 of 12');
    expect(todayLabel(o.goals, addD(MON, 30))).toBeNull();
    expect(goalOn(o.goals, 'training', addD(MON, 15))?.start).toBe(MON);
    expect(goalOn(o.goals, 'training', addD(MON, 30))).toBeNull();
  });
});

describe('switching between ongoing and dated loses nothing', () => {
  const dated: Dated = { kind: 'dated', start: MON, end: addD(MON, 83), phases: { settleIn: 2, lighter: [6] } };
  const g: Goals = { v: 1, training: dated, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
  it('dated → ongoing → dated gives back the same goal from today, and the days it ran keep their phases', () => {
    const a = setOngoing(freeze(structuredClone(g)), 'training', addD(MON, 20));
    if (!a.ok) throw new Error(a.problem);
    expect(a.goals.training).toEqual({ kind: 'ongoing', was: { ...dated, stopped: addD(MON, 20) } });
    expect(a.goals.before).toEqual({
      training: [{ kind: 'dated', start: MON, end: addD(MON, 83), phases: dated.phases, spans: [['', addD(MON, 20)]] }],
    });
    const b = setDated(a.goals, 'training', undefined, addD(MON, 30));
    if (!b.ok) throw new Error(b.problem);
    expect(b.goals.training).toEqual({ ...dated, set: addD(MON, 30) });
    // Before it stopped: its phases. While it was away: none. Back from today: its phases again.
    expect(trainingPhase(b.goals, addD(MON, 15))).toEqual(phaseOn(dated, addD(MON, 15)));
    expect(trainingPhase(b.goals, addD(MON, 25))).toEqual(NO_PHASE);
    expect(trainingPhase(b.goals, addD(MON, 30))).toEqual(phaseOn(dated, addD(MON, 30)));
  });
  it('the other areas are untouched', () => {
    const a = setOngoing(g, 'training', addD(MON, 20));
    if (!a.ok) throw new Error(a.problem);
    expect(a.goals.study).toEqual(g.study);
    expect(a.goals.eating).toEqual(g.eating);
  });
  it('dated with nothing to restore needs dates', () => {
    expect(setDated(defaultGoals(), 'training', undefined, MON)).toMatchObject({ ok: false, reason: 'bad-dates' });
  });
  it('every change gives an undo that puts back exactly what was there', () => {
    const a = setOngoing(g, 'training', addD(MON, 20));
    if (!a.ok) throw new Error(a.problem);
    expect(undoGoals(a.undo)).toEqual(g);
    // With no stored goals, undo removes them again: a new plan's goals come back.
    const b = setOngoing(defaultGoals(), 'training', MON, false);
    if (!b.ok) throw new Error(b.problem);
    expect(b.undo).toBeNull();
    expect(undoGoals(b.undo)).toEqual(defaultGoals());
  });
  it('setting the same thing again is still a change with an undo (nothing is lost)', () => {
    const a = setOngoing(defaultGoals(), 'study', MON);
    if (!a.ok) throw new Error(a.problem);
    expect(a.goals).toEqual(defaultGoals());
    expect(a.undo).toEqual(defaultGoals());
  });
  it('inputs are never changed', () => {
    const frozen = freeze(structuredClone(g));
    expect(() => setOngoing(frozen, 'training', MON)).not.toThrow();
    expect(() => setDated(frozen, 'study', { start: MON, end: addD(MON, 30) }, MON)).not.toThrow();
    expect(() => finishWith(frozen, 'training', 'again', addD(MON, 100))).not.toThrow();
    expect(frozen).toEqual(g);
  });
});

describe('eating is ongoing only, for now', () => {
  it('refuses a date for eating', () => {
    const r = setDated(defaultGoals(), 'eating', { start: MON, end: addD(MON, 30) }, MON);
    expect(r).toMatchObject({ ok: false, reason: 'eating-ongoing' });
  });
  it('a stored dated eating goal loads as ongoing', () => {
    const raw = {
      v: 1,
      training: { kind: 'ongoing' },
      study: { kind: 'ongoing' },
      eating: { kind: 'dated', start: MON, end: addD(MON, 30) },
    };
    expect(cleanGoals(raw)?.eating).toEqual({ kind: 'ongoing' });
  });
});

describe('bad dates are refused', () => {
  it.each([
    ['end before start', { start: MON, end: addD(MON, -1) }],
    ['not a date', { start: 'soon', end: addD(MON, 30) }],
    ['impossible date', { start: '2026-02-30', end: '2026-05-01' }],
    ['over two years', { start: MON, end: addD(MON, 7 * 105) }],
  ])('%s', (_, spec) => {
    expect(setDated(defaultGoals(), 'training', spec, MON)).toMatchObject({ ok: false, reason: 'bad-dates' });
  });
});

describe('storing goals: versioned and junk-tolerant', () => {
  it('junk or nothing stored reads as a new plan’s goals, and can be saved', () => {
    for (const raw of [undefined, null, 3, 'x', [], {}, { v: 1 }]) {
      const r = loadGoals(raw);
      expect(r.readOnly).toBe(false);
      expect(r.goals.eating).toEqual({ kind: 'ongoing' });
    }
    expect(loadGoals(undefined)).toEqual({ goals: defaultGoals(), stored: false, readOnly: false });
  });
  it('a newer version is read as a new plan’s goals but marked read-only: never save over it', () => {
    const r = loadGoals({ v: 2, anything: true });
    expect(r.readOnly).toBe(true);
    expect(r.goals).toEqual(defaultGoals());
    // Any version but 1 is unknown: read-only too.
    for (const v of ['2', 'one', null, 1.5]) expect(loadGoals({ v }).readOnly).toBe(true);
  });
  it('validators keep another version exactly as it is, never downgraded', () => {
    const newer = { v: 2, training: { kind: 'x' }, future: [1, 2] };
    expect(cleanGoals(newer)).toBe(newer);
    expect(cleanGoals({ v: '2' })).toEqual({ v: '2' });
  });
  it('bad parts are cleaned one area at a time', () => {
    const raw = {
      v: 1,
      training: { kind: 'dated', start: MON, end: 'later', phases: { settleIn: 2, lighter: [9] } },
      study: {
        kind: 'dated',
        start: MON,
        end: addD(MON, 83),
        phases: { settleIn: -4, lighter: ['x', 3, 3, 99], revision: 2 },
      },
      eating: 'ongoing',
    };
    const g = cleanGoals(raw);
    expect(g?.training).toEqual({ kind: 'ongoing' });
    expect(g?.study).toEqual({
      kind: 'dated',
      start: MON,
      end: addD(MON, 83),
      phases: { settleIn: 0, lighter: [3], revision: 2 },
    });
    expect(g?.eating).toEqual({ kind: 'ongoing' });
  });
  it('an ongoing goal keeps a valid "was", and drops a broken one', () => {
    const was = { kind: 'dated', start: MON, end: addD(MON, 27) };
    expect(cleanGoals({ v: 1, training: { kind: 'ongoing', was } })?.training).toEqual({ kind: 'ongoing', was });
    expect(cleanGoals({ v: 1, training: { kind: 'ongoing', was: { kind: 'dated' } } })?.training).toEqual({
      kind: 'ongoing',
    });
  });
  it('save then load round-trips', () => {
    const r = setDated(defaultGoals(), 'study', { start: MON, end: '2027-03-03' }, MON);
    if (!r.ok) throw new Error(r.problem);
    expect(loadGoals(JSON.parse(JSON.stringify(saveGoals(r.goals))))).toEqual({
      goals: r.goals,
      stored: true,
      readOnly: false,
    });
  });
});
