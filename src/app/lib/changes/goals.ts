// Phase K changes: storing the goals, the end of a dated goal, the coach's cards (accept and dismiss) and the personal trainer's choice. Each stores a
// whole new plan; the actions in actions.ts add the Undo.
import { addD, clone, earlier, today, uid, wkStart } from '../../../shared/model/dates.ts';
import { legacyEdit } from '../../../shared/model/studyplans.ts';
import type { Cfg } from '../../../shared/model/types.ts';
import { cleanDate } from '../../../shared/model/validate.ts';
import * as C from '../coach.ts';
import { goalsState, storedCoach } from '../coaching.ts';
import { examOn } from '../dated.ts';
import { cfg, putPlan } from '../docs.ts';
import * as G from '../goals.ts';
import { withHistory } from '../history.ts';
import { cleanAnswers, type Answers, type SplitId } from '../trainer.ts';
import type { Length } from '../../../shared/model/library.ts';
import { chooseSplit } from '../../../shared/model/exerciseplan.ts';
import { compactIfDue } from './dated.ts';
import { done, refuse, type Outcome } from './outcome.ts';

/** What a change says when the goals were saved by a newer version of the app: they are never saved over. */
export const READ_ONLY = 'Your goals were saved by a newer version of Slancio. Update the app to change them.';
export const COACH_READ_ONLY =
  'Your trainer’s notes were saved by a newer version of Slancio. Update the app to change them.';

/** Stores a change to the goals (one of goals.ts's changes), and anything else that goes with it in the same save. */
export function changeGoals(
  f: (g: G.Goals, stored: boolean) => G.GoalChange,
  also?: (c: Cfg) => void,
  t = today(),
): Outcome {
  const st = goalsState();
  if (st.readOnly) return refuse(READ_ONLY);
  const r = f(st.goals, st.stored);
  if (!r.ok) return refuse(r.problem);
  const next = clone(cfg());
  next.goals = G.saveGoals(r.goals);
  also?.(next);
  // What goes with it can be dated (the exam date, I-int r4 #1): recorded from today in Phase I's history.
  putPlan(also ? withHistory(cfg(), next, t) : next);
  return done;
}

/** Records that a finished goal's card was shown on Today today, so after today it shows only in its own tab. Never
 *  refused loudly: there is nothing to tell anyone. */
export function markShownToday(area: G.Area, t = today()): void {
  const st = goalsState();
  if (st.readOnly) return;
  const r = G.markShown(st.goals, area, t, st.stored);
  if (!r.ok || JSON.stringify(G.saveGoals(r.goals)) === JSON.stringify(cfg().goals)) return;
  const next = clone(cfg());
  next.goals = G.saveGoals(r.goals);
  putPlan(next);
}

/** A training block of `weeks` whole weeks from the Monday of `start`'s week (8 weeks: "Week 1 of 8"). */
export const blockFrom = (start: string, weeks: number): G.DatedSpec => ({
  start: wkStart(start),
  end: addD(wkStart(start), weeks * 7 - 1),
});

/** Settings → Goals, training: ongoing (0), or a block of so many weeks. A block that is already running keeps its
 *  start and changes its length; otherwise it starts this week. */
export function setTrainingWeeks(weeks: number, t = today()): Outcome {
  return changeGoals(
    (g, stored) => {
      const cur = g.training;
      if (!weeks) return G.setOngoing(g, 'training', t, stored);
      if (!Number.isInteger(weeks) || weeks < 1 || weeks > G.MAX_WEEKS)
        return { ok: false, reason: 'bad-dates', problem: 'Choose how many weeks.' };
      const spec = blockFrom(cur.kind === 'dated' ? cur.start : t, weeks);
      if (cur.kind === 'dated' && cur.start === spec.start && cur.end === spec.end)
        return { ok: true, goals: g, undo: stored ? g : null };
      return G.setDated(g, 'training', spec, t, stored);
    },
    undefined,
    t,
  );
}

/** Settings → Goals: an area back to ongoing, or back to the dated goal it had (switching loses nothing). */
export const setOngoing = (area: G.Area, t = today()): Outcome =>
  changeGoals((g, stored) => G.setOngoing(g, area, t, stored), undefined, t);
export const restoreDated = (area: G.Area, t = today()): Outcome =>
  changeGoals((g, stored) => G.setDated(g, area, undefined, t, stored), undefined, t);

/** Study dated to the exam (settings.exam) from today, with a revision run-up; the exam date is set too when given.
 *  The exam date and the study goal's end are kept together (goals.ts README, data gap 6). */
export function setStudyExam(rawDate: string, t = today()): Outcome {
  const d = cleanDate(rawDate) ?? '';
  if (!d) return refuse('Choose the exam date');
  if (d < t) return refuse('Choose a date from today on');
  return changeGoals(
    (g, stored) => {
      const cur = g.study;
      if (cur.kind === 'dated' && cur.end === d) return { ok: true, goals: g, undo: stored ? g : null };
      return G.setDated(g, 'study', { start: earlier(t, d), end: d }, t, stored);
    },
    (c) => {
      // Phase L5: with study plans stored, the exam goes to the plans (L5 r1 #3).
      c.settings = legacyEdit(c.settings, { exam: d }, t, () => `e${uid().slice(1)}`) ?? c.settings;
    },
    t,
  );
}

/** Targets and dates → Exam: a new exam date moves the study goal's end with it (from today; past days keep theirs);
 *  clearing it makes study ongoing. Run after the exam sheet has saved. Nothing changes when they already agree. */
export function followExam(t = today()): void {
  const st = goalsState();
  if (st.readOnly) return;
  // Phase L5: the exam that matters today across the study plans (L5 r1 #2), not the old field.
  const exam = examOn(t).exam,
    cur = st.goals.study;
  if (exam && exam >= t) {
    if (cur.kind === 'dated' && cur.end === exam) return;
    changeGoals((g, stored) => G.setDated(g, 'study', { start: earlier(t, exam), end: exam }, t, stored), undefined, t);
  } else if (!exam && cur.kind === 'dated' && cur.end >= t) setOngoing('study', t);
}

/** The end of a dated goal: run it again, or carry on with no end date ('new' opens the trainer or Goals instead). */
export const finishWith = (area: G.Area, choice: 'again' | 'ongoing', t = today()): Outcome =>
  changeGoals((g, stored) => G.finishWith(g, area, choice, t, stored), undefined, t);

/* ---------- the coach's cards ---------- */
/** Accepts a card: the plan and the coach's store as the card changes them (a plan change dated from today through
 *  Phase I's withHistory). Returns its Undo, which puts back only what the card changed, and only while nothing it
 *  would put back has changed since (coach.ts undoKey). */
export function acceptCard(
  card: C.Card,
  t = today(),
): { ok: true; undo: () => string | undefined } | { ok: false; problem: string } {
  const cs = storedCoach();
  if (cs.readOnly) return { ok: false, problem: COACH_READ_ONLY };
  compactIfDue(t);
  const r = card.accept({ cfg: clone(cfg()), store: cs.store, today: t, record: withHistory });
  if (!r.ok) return { ok: false, problem: r.problem };
  const next = r.cfg === cfg() ? clone(r.cfg) : r.cfg;
  // Stamped, so a merge with another device's copy from before it can tell which came last (K-int r2 #5).
  if (r.touches.store) next.coach = C.stamp(cs.store, r.store, t);
  putPlan(next);
  const key = C.undoKey(cfg(), storedCoach().store, r.undo);
  return {
    ok: true,
    undo: () => {
      if (C.undoKey(cfg(), storedCoach().store, r.undo) !== key) return "It has changed since, so it wasn't put back";
      const now = storedCoach().store,
        u = C.undoAccept({ cfg: clone(cfg()), store: now }, r.undo);
      // The Undo is stamped too, so another device's older copy never brings back what it took away.
      if (r.touches.store) u.cfg.coach = C.stamp(now, u.store, today());
      putPlan(u.cfg);
      return undefined;
    },
  };
}
/** A card's second way to accept (Phase L4: a cardio clash's "Make it easy" beside "Move to Wed"): applied and undone
 *  exactly as Accept is, with the card's own `alt.accept`. */
export function acceptAltCard(
  card: C.Card,
  t = today(),
): { ok: true; undo: () => string | undefined } | { ok: false; problem: string } {
  if (!card.alt) return { ok: false, problem: 'That has changed since. Have another look.' };
  return acceptCard({ ...card, accept: card.alt.accept }, t);
}
/** "Not now": the card stays away while what it was worked out from is the same. */
export function dismissCard(card: C.Card): Outcome {
  const cs = storedCoach();
  if (cs.readOnly) return refuse(COACH_READ_ONLY);
  const next = clone(cfg());
  next.coach = C.saveCoach(C.dismiss(cs.store, card).store);
  putPlan(next);
  return done;
}

/** First run phase 2: "These are right" on Today's check of a plan's old defaults, kept with the coach's dismissed
 *  cards (so every phone of the account hides it, and older apps keep it). */
export function dismissKey(key: string, sig: string): Outcome {
  const cs = storedCoach();
  if (cs.readOnly) return refuse(COACH_READ_ONLY);
  const next = clone(cfg());
  next.coach = C.saveCoach({ ...cs.store, dismissed: { ...cs.store.dismissed, [key]: sig } });
  putPlan(next);
  return done;
}

/* ---------- the personal trainer ---------- */
/**
 * Uses a split from the personal trainer or the split picker (Phase L4: the prebuilt splits of splits.ts, written into
 * the plan from today by exerciseplan.ts chooseSplit, on the weekdays given or the split's usual ones), the answers
 * kept for the coach, and training's goal, ongoing (weeks 0), a block of so many weeks from this week, or as it is
 * (weeks -1). "Your own" uses the split as last saved in its editor.
 */
export function applySplit(
  raw: Answers,
  id: SplitId,
  weeks: number,
  t = today(),
  weekdays?: number[],
  /** "Each workout lasts about" from set-up (Your week, D7); the one chosen before when left out. */
  length?: Length,
): Outcome {
  // Before the split changes: nothing at all is stored while the goals can't be.
  if (goalsState().readOnly) return refuse(READ_ONLY);
  const a = cleanAnswers(raw);
  compactIfDue(t);
  const r = chooseSplit(
    cfg(),
    {
      id,
      aim: a.aim,
      // "Help with a sport": the sport as answered (Running when none).
      sport: a.sport ?? 'run',
      level: a.level,
      place: a.place,
      equip: a.equip ?? 'mix',
      ...(a.place === 'home' && a.kit ? { kit: a.kit } : {}),
      ...(weekdays ? { weekdays: [...weekdays] } : {}),
      ...(length ? { length } : {}),
    },
    t,
  );
  if (!r.ok) return refuse(r.problem);
  putPlan(r.cfg);
  return changeGoals(
    (g, stored) =>
      // -1: keep training's goal as it is (the sheet's "Keep: ends …", r1a #7).
      weeks < 0
        ? { ok: true, goals: g, undo: stored ? g : null }
        : weeks
          ? G.setDated(g, 'training', blockFrom(t, weeks), t, stored)
          : G.setOngoing(g, 'training', t, stored),
    (c) => {
      c.trainer = a;
    },
    t,
  );
}
