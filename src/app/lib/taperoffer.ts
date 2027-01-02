// The exam taper as an offer (ranked list 1, 17 Dec). Easing training before an exam is never applied by itself: for
// each exam coming up, Study asks once, "Ease training before the exam?", Ease or Keep as it is. The answer sets the
// one switch (Settings › Study's "Ease training before the exam", from today, so a fortnight gone by stays as it was)
// and is kept with the plan (the coach's dismissed keys), so every phone of the account knows it was asked.
// A plan that already had easing on, from before it was an offer, is asked the same way: nothing changes until the
// person answers. Moving the exam to another date asks again.
// Asked only while training is tracked, and only for an exam 3 days away or more (easing then still has a week to work
// with). One question at a time: the nearest exam not yet answered.
import { diffD, today } from '../../shared/model/dates.ts';
import { examLabel } from '../../shared/model/studyplans.ts';
import { storedCoach } from './coaching.ts';
import { examOn, trackingOn } from './dated.ts';
import { plansOn } from './studyplans.ts';

/** What easing does to study, in the one sentence the card on Study, Settings › Study and the Exercise tab all say
 *  (final walk W6): an eased week drops a gym session and a set of each, and the week's study target stays as it was
 *  (dated.ts weekStats; nothing freed goes to study). */
export const EASE_STUDY = 'Your study hours stay the same.';
/** The fewest days to the exam for the question to be asked. */
export const OFFER_FROM_DAYS = 3;

export interface TaperOffer {
  /** The coach's dismissed key for this exam ("taper:<plan id>:<exam id>"). */
  key: string;
  /** The exam's date: the answer is kept against it, so a moved exam is asked about again. */
  date: string;
  /** "Maths", or the exam's own name. */
  label: string;
  days: number;
  /** Easing is on now (a plan from before it was an offer). */
  on: boolean;
  /** More than one exam is coming up: the one switch covers them all, so the card says so. */
  many: boolean;
}

export const taperKey = (planId: string, examId: string): string => `taper:${planId}:${examId}`;

/** The question to ask on Study, or null. */
export function taperOffer(t: string = today()): TaperOffer | null {
  if (!trackingOn(t).train) return null;
  const asked = storedCoach().store.dismissed,
    // As the plan has it today: a change dated for a later week doesn't count yet.
    on = examOn(t).taper;
  let best: TaperOffer | null = null,
    ahead = 0;
  for (const p of plansOn(t))
    for (const e of p.exams) {
      const days = diffD(e.date, t),
        key = taperKey(p.id, e.id);
      if (days >= 0) ahead++;
      if (days < OFFER_FROM_DAYS || asked[key] === e.date) continue;
      if (!best || e.date < best.date) best = { key, date: e.date, label: examLabel(p, e), days, on, many: false };
    }
  return best ? { ...best, many: ahead > 1 } : null;
}
