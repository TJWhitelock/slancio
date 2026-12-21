// Backup, restore and profile files, as text. Handing a file to the phone is done by the caller.
import { addD, clone, later, today as todayNow } from '../../../shared/model/dates.ts';
import { withHistory, type DatedCfg } from '../../../shared/model/history.ts';
import { keepExams, plansStored, studyPlansOf, withStudyPlans } from '../../../shared/model/studyplans.ts';
import { cleanDocs, cleanName, cleanSetup } from '../../../shared/model/validate.ts';
import { allDocs, cfg, hasPlan, replaceDocs } from '../docs.ts';
import { buildIcs } from '../ics.ts';
import { planStart } from '../plan.ts';
import { goals } from '../coaching.ts';
import { effective } from '../goals.ts';
import { applyGates, gatesDue } from '../health.ts';

/** Files larger than this are refused before they are read. */
export const MAX_FILE = 5_000_000;

/** Everything: the plan and every logged day. */
export function backupText(today: string): string {
  return JSON.stringify({ app: 'plan-tracker', v: 1, exported: today, docs: allDocs() });
}
/** Only the plan (schedule, workouts, meals, targets), never the logged history, nor the plan's dated history (Phase
 *  I) or its goals and coach's store (Phase K): what the plan was on past days, the ledger of how they were judged,
 *  and the phases they had belong to this account's days. */
export function profileText(today: string): string {
  const doc = allDocs().cfg,
    c = doc ? { t: doc.t, data: { ...doc.data } as DatedCfg } : undefined;
  if (c) {
    delete c.data.history;
    // Phase K: the goals (with the days they were in place) and the coach's store (accepted weights, dismissed cards)
    // are about this account's days too. The trainer's answers stay: they describe the plan.
    delete c.data.goals;
    delete c.data.coach;
    // Phase J: banked weeks, opened doors and stamps are this account's too.
    delete c.data.rewards;
    // "My physio's exercises" (21 Dec): the person's own, never in a file made for someone else.
    delete c.data.physio;
    // A copy: the changes below are for the file only, never the plan in use.
    c.data.settings = { ...c.data.settings };
    // Phase L2: the person's name is theirs, and a plan to follow is set up as it is: the one who loads it has nothing
    // left to set up (Planner stays as the plan has it).
    c.data.settings.name = '';
    c.data.settings.lastName = '';
    // Sex is the person's own too (review, 15 Dec): never in a file made for someone else.
    delete c.data.settings.sex;
    // Nor the month and year of birth, nor the calculator's answers about the body (review, 17 Dec).
    delete c.data.settings.born;
    delete c.data.settings.calc;
    // Nor festive mode's switch (Fable's festive review).
    delete c.data.settings.festive;
    // Nor the "Your health" answers (20 Dec): the person's own, never in a file made for someone else.
    delete c.data.settings.health;
    // Nor Hide numbers: a personal choice, not part of a plan (review).
    delete c.data.settings.hideNumbers;
    // Nor the period switch (period review, 15 Dec).
    c.data.settings.show = { ...c.data.settings.show, period: false };
    const { flow: _flow, ...setup } = cleanSetup(c.data.settings.setup);
    c.data.settings.setup = { ...setup, todo: [], nudge: true };
  }
  return JSON.stringify(
    {
      app: 'plan-tracker',
      kind: 'setup',
      v: 1,
      exported: today,
      docs: { cfg: c },
    },
    null,
    1,
  );
}
export type Restored = { ok: true; kind: 'setup' | 'backup' } | { ok: false; problem: string };
/** Loads a backup (replacing everything) or a profile (replacing only the plan). Every field is cleaned first.
 *  Restoring a full backup is a deliberate step back to the backup as it was, its Phase J rewards included: the good
 *  weeks, doors and stamps are the backup's, so the Logbook's total can go down (the owner's decision, J-int r1b #7). A
 *  profile's plan applies from today: the plan's own history is kept and the change recorded in it, so the days gone
 *  by are judged as they were (a profile's own history, if it has one, is about someone else's days and is dropped). */
export function restoreFrom(txt: string, today = todayNow()): Restored {
  const bad: Restored = { ok: false, problem: 'That is not a valid setup or backup file' };
  if (txt.length > MAX_FILE) return bad;
  let o: { app?: unknown; kind?: unknown; docs?: unknown } | null;
  try {
    o = JSON.parse(txt) as typeof o;
  } catch {
    return bad;
  }
  if (!o || typeof o !== 'object' || o.app !== 'plan-tracker' || !o.docs) return bad;
  const c = cleanDocs(o.docs);
  if (!c.cfg) return bad;
  const setup = o.kind === 'setup';
  if (setup) {
    const loaded = c.cfg.data as DatedCfg;
    delete loaded.history;
    delete loaded.goals;
    delete loaded.coach;
    delete loaded.rewards;
    // Health answers are the person's own (20 Dec): a profile file never brings any. Nor a physio list (21 Dec).
    delete loaded.settings.health;
    delete loaded.physio;
    if (hasPlan()) {
      // The plan's start and exam stay as they are: past weeks are judged from them, and a setup file is a plan to
      // follow from today (I-int r2 #6). Its goals and coach's store stay too (Phase K): past days keep their phases,
      // as they keep their history.
      const cur = cfg();
      loaded.settings.start = cur.settings.start;
      loaded.settings.exam = cur.settings.exam;
      loaded.settings.examName = cur.settings.examName;
      // Phase L5: the file's study plans (names, colours, targets) with the account's exams, never the file's (the
      // exam dates are the person's own, as the single exam above). Plans from before stay as they were.
      if (plansStored(cur.settings) || plansStored(loaded.settings))
        loaded.settings = withStudyPlans(
          loaded.settings,
          keepExams(studyPlansOf(loaded.settings), studyPlansOf(cur.settings)),
          today,
        );
      // Phase L6 (L6 r1 #6): so are the person's diet type, allergens and meal times: a setup file is someone's plan,
      // not what this person eats. The foods to avoid and other answers come with the file.
      loaded.settings.diet = cur.settings.diet;
      loaded.settings.mealPrefs = {
        ...loaded.settings.mealPrefs,
        diet: cur.settings.diet,
        allergens: [...cur.settings.mealPrefs.allergens],
      };
      loaded.settings.mealTimes = clone(cur.settings.mealTimes);
      // Phase L3: so are their work hours, when they have stored them (a setup file's are someone else's job).
      if (cur.settings.work != null) loaded.settings.work = clone(cur.settings.work);
      // Phase L2: so are their name and how far they have set up.
      loaded.settings.name = cleanName(cur.settings.name);
      loaded.settings.lastName = cleanName(cur.settings.lastName);
      // And their sex, or none: a file's never replaces it (review, 15 Dec).
      if (cur.settings.sex) loaded.settings.sex = cur.settings.sex;
      else delete loaded.settings.sex;
      // And their month and year of birth (set once, 17 Dec), and the calculator's answers about their body.
      if (cur.settings.born) loaded.settings.born = cur.settings.born;
      else delete loaded.settings.born;
      if (cur.settings.calc) loaded.settings.calc = clone(cur.settings.calc);
      else delete loaded.settings.calc;
      if (cur.settings.festive !== undefined) loaded.settings.festive = cur.settings.festive;
      else delete loaded.settings.festive;
      // And their health answers, or none: a file's never replaces them (20 Dec).
      if (cur.settings.health) loaded.settings.health = clone(cur.settings.health);
      else delete loaded.settings.health;
      loaded.settings.setup = cleanSetup(cur.settings.setup);
      if (cur.goals !== undefined) loaded.goals = cur.goals;
      if (cur.coach !== undefined) loaded.coach = cur.coach;
      // Phase J: so are the banked good weeks, the opened doors and the stamps (the total never drops).
      if (cur.rewards !== undefined) loaded.rewards = cur.rewards;
      // And their physio list, or none (21 Dec).
      if (cur.physio !== undefined) loaded.physio = clone(cur.physio);
      c.cfg = { ...c.cfg, data: withHistory(cur, loaded, today) };
    }
  }
  replaceDocs(c, setup);
  // Health answers (review): the plan loaded follows the answers from today (past days keep what they had).
  if (gatesDue(today)) applyGates(today);
  return { ok: true, kind: setup ? 'setup' : 'backup' };
}
/** The weekly schedule as a calendar file, repeating until training's dated goal ends, or for 12 weeks from today
 *  while training is ongoing (or once the goal has ended): the old plan length no longer ends anything (r1a #5). */
export function calendarText(today: string, now: Date): string {
  const g = effective(goals(today).training, today),
    from = later(planStart(), today),
    end = g.kind === 'dated' ? g.end : '';
  return buildIcs(cfg(), from, end > from ? end : addD(from, 12 * 7), now);
}
