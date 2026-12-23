// Combining this phone's unsaved changes with a newer copy saved from another device.
// A month of logs is merged day by day: days changed on this phone keep this phone's version,
// every other day takes the other device's version. Settings and the body log are kept whole
// from this phone, and the person is told. When only the plan's rewards changed here (Phase J),
// the other device's plan is taken and the two devices' rewards are combined.

import { type CoachStore, cleanCoach, loadCoach, mergeCoach } from './coach.ts';
import { cleanGoals, type Goals, mergeGoals } from './goals.ts';
import { cleanExercise, isPlan } from './exercise.ts';
import { type DatedCfg, withHistory } from './history.ts';
import { cleanPhysio, mergePhysio } from './physio.ts';
import { mergeRewards } from './rewards.ts';
import { cleanExamPace, cleanTopics, MAX_TOPICS, plansStored, withStudyPlans } from './studyplans.ts';
import type { Cfg } from './types.ts';
import { newerWork } from './work.ts';

/** '*' means the whole document changed here (an undo of a whole document, a restore, or an older change with no detail). */
export const WHOLE = '*';
/** The plan's rewards (good weeks banked, Advent doors opened) are all that changed here: saved apart from the rest of
 *  the plan, so banking a week or opening a door never sends this phone's copy of the plan over another device's. */
export const REWARDS_PART = 'rewards';

export interface Merged {
  data: unknown;
  how: 'days' | 'mine';
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function mergeDoc(name: string, mine: unknown, theirs: unknown, dirty: readonly string[] | undefined): Merged {
  if (name.startsWith('m-') && isObj(mine) && isObj(theirs) && dirty?.length && !dirty.includes(WHOLE)) {
    const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const d of Object.keys(theirs)) out[d] = theirs[d];
    for (const d of dirty) {
      if (Object.hasOwn(mine, d)) out[d] = mine[d];
      else delete out[d];
    }
    return { data: { ...out }, how: 'days' };
  }
  // Only the rewards changed here (J-int r1b #2): the other device's plan, its edits and history included, with both
  // devices' rewards.
  if (name === 'cfg' && isObj(mine) && isObj(theirs) && dirty?.length && dirty.every((x) => x === REWARDS_PART))
    return { data: withRewardsOf(mine as unknown as Cfg, theirs as unknown as Cfg), how: 'days' };
  return { data: mine, how: 'mine' };
}

/** This phone's topics and exam figures with the other device's added (mergePlan). */
function mergeStudyExtras(mine: Cfg['settings'], theirs: Cfg['settings']): Cfg['settings'] {
  const ids = new Set((mine.studyPlans ?? []).map((p) => p.id)),
    topics = cleanTopics(mine.topics),
    pace = cleanExamPace(mine.examPace);
  for (const [p, list] of Object.entries(cleanTopics(theirs.topics))) {
    if (!ids.has(p)) continue;
    const have = topics[p] ?? [];
    topics[p] = [...have, ...list.filter((x) => !have.some((y) => y.toLowerCase() === x.toLowerCase()))].slice(
      0,
      MAX_TOPICS,
    );
  }
  for (const [p, exams] of Object.entries(cleanExamPace(theirs.examPace))) {
    if (!ids.has(p)) continue;
    pace[p] = { ...exams, ...(pace[p] ?? {}) };
  }
  const out = { ...mine };
  if (Object.keys(topics).length) out.topics = topics;
  else delete out.topics;
  if (Object.keys(pace).length) out.examPace = pace;
  else delete out.examPace;
  return out;
}

/** The other device's plan, whole, with this phone's rewards combined into it. */
export function withRewardsOf(mine: Cfg, theirs: Cfg): Cfg {
  const out = JSON.parse(JSON.stringify(theirs)) as Cfg,
    r = mergeRewards(mine.rewards, theirs.rewards);
  if (Object.keys(r).length) out.rewards = r;
  else delete out.rewards;
  return out;
}

/**
 * This phone's plan kept over another device's newer one (Phase I): the other device's dated history is the truth
 * about the days gone by, so it is kept, and this phone's plan is recorded in it as a change from today. Days since the
 * other device's change are then judged by the plan they had, never re-judged by this phone's older copy.
 */
export function mergePlan(mine: Cfg, theirs: Cfg, today: string): Cfg {
  const next = JSON.parse(JSON.stringify(mine)) as DatedCfg;
  delete next.history;
  // Phase K: an older copy from before goals takes the other device's goals and coach's store, so the move to goals
  // (and the day it was made, which past days are read by) isn't made a second time.
  if (next.goals === undefined && theirs.goals !== undefined) next.goals = JSON.parse(JSON.stringify(theirs.goals));
  if (next.coach === undefined && theirs.coach !== undefined) next.coach = JSON.parse(JSON.stringify(theirs.coach));
  // With goals on both, the other device's are the truth for the past and this phone's choice applies from today; the
  // coach's stores are combined (r1b #2). When the other device's goals or coach's store are another version (a newer
  // app), they are kept as they are and this phone's are dropped: this version can't read them to combine them, and
  // its own must never overwrite them (K-int r2 #2). Another version's on this phone only is left as it is.
  const gm = cleanGoals(next.goals),
    gt = cleanGoals(theirs.goals);
  if (gt && gt.v !== 1) next.goals = JSON.parse(JSON.stringify(theirs.goals));
  else if (gm?.v === 1 && gt?.v === 1) next.goals = mergeGoals(gm as Goals, gt as Goals, today);
  const ct = theirs.coach === undefined ? undefined : cleanCoach(theirs.coach),
    cm = next.coach === undefined ? null : loadCoach(next.coach);
  if (ct && ct.v !== 1) next.coach = JSON.parse(JSON.stringify(theirs.coach));
  else if (cm && ct) next.coach = mergeCoach(cm, ct as CoachStore);
  // Phase L4: the exercise plan merges as the rest of the plan does (this phone's from today, the other device's dated
  // history for the days gone by), except that an older copy from before it was chosen takes the other device's
  // (once stored it is never removed, so none here means this phone never had one), and another version on the other
  // device is kept as it is: this version can't read it, and must never overwrite it.
  // Versions 1 and 2 are both this app's (16 Dec: 2 is a plan with a split added later), so only a version this app
  // can't read counts as another one (review: `v !== 1` let every version-2 plan overwrite this phone's).
  const et = cleanExercise(theirs.exercise);
  if (et && (next.exercise === undefined || !isPlan(et))) next.exercise = JSON.parse(JSON.stringify(theirs.exercise));
  // Phase L5: an older copy from before the study plans were stored takes the other device's plans (with the single
  // target and exam kept in step), as with the goals above: its own single target and exam are what the other
  // device's plans were made from, so keeping them would undo that device's plans from today.
  if (!plansStored(next.settings) && plansStored(theirs.settings)) {
    // Their paused plans come with their plans (review): ids of plans this copy never had would be dropped.
    if (theirs.settings.pausedPlans?.length)
      next.settings = { ...next.settings, pausedPlans: [...theirs.settings.pausedPlans] };
    if (theirs.settings.studyMonth && Object.keys(theirs.settings.studyMonth).length)
      next.settings = { ...next.settings, studyMonth: { ...theirs.settings.studyMonth } };
    next.settings = withStudyPlans(next.settings, JSON.parse(JSON.stringify(theirs.settings.studyPlans)), today);
  }
  // Phase L3: likewise an older copy from before the work hours were stored takes the other device's: its weekly
  // "Work" blocks are what they were made from, and once stored the hours are never removed. Another version on the
  // other device (a newer app) is kept as it is: this version can't read it, and must never overwrite it (screens r1).
  if (theirs.settings.work != null && (next.settings.work == null || newerWork(theirs.settings.work)))
    next.settings.work = JSON.parse(JSON.stringify(theirs.settings.work));
  // "My physio's exercises" (21 Dec): a phone that never had a list takes the other device's; another version there is
  // kept as it is (and one on this phone only stays). With a list on both, each entry is merged on its own (review):
  // both phones' entries kept, the one changed last where both have it, and a removal not undone by an older copy.
  const pt = cleanPhysio(theirs.physio),
    pm = cleanPhysio(next.physio);
  if (pt && (pm === undefined || pt.v !== 1)) next.physio = JSON.parse(JSON.stringify(theirs.physio));
  else if (pt && pm?.v === 1) next.physio = mergePhysio(pm, pt);
  // Study round two (review, 23 Dec): the other device's topics and hours needed are kept, not overwritten: each plan's
  // topics are both lists together (this phone's first), and an exam's figures this phone lacks are the other's. As
  // with the rewards, nothing added on either device is lost; only plans this phone still has keep them.
  next.settings = mergeStudyExtras(next.settings, theirs.settings);
  // Phase J: nothing banked, opened or kept on either device is lost.
  if (next.rewards !== undefined || theirs.rewards !== undefined)
    next.rewards = mergeRewards(next.rewards, theirs.rewards);
  return withHistory(theirs, next, today);
}
