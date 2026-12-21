// What the "Your health" answers change (backlog C1–C4, owner, 20 Dec; the plan's gates, every Recommended answer).
// Worked out from the answers as they are now, for what the app offers and suggests from today: the set-up steps, the
// calculator, the floors on a typed target, the cards on Train. Nothing that judges a day imports this file
// (test/data/health-boundary.test.ts): where an answer changes what a day counts (the calorie target, the switches
// for calories, weigh-ins and measurements, the cardio plan), the change is made through the existing dated setters,
// from the day it is made, so the days gone by keep what they had.
//
// Gates (from gatesOf):
// - stop: no split, suggested cardio, goals, run/walk start, coach or cardio cards; own-week sessions and logging still
//   work. Chest pain or faintness; supervised only; pregnant and told to limit exercise; ME/CFS; Eating, now (Q4).
//   Under six weeks after the birth: stop until then, walks stay (`until`).
// - easy: no hard cardio suggested; a hard session set by the person gets a "Make it easy / Keep" card. A condition or
//   medicine (Q3); pregnant.
// - noRun: 6 to 12 weeks after the birth: no runs suggested, gym Experience New or Back only, until the date.
// - noLoss: no "Lose fat"; typed targets held at 1,400 (women) / 1,900 with no override. Pregnant; breastfeeding
//   (unless "Offer Lose fat", after six weeks); Eating now or past; under 18; BMI under 18.5 (from the calculator).
// - hide: Eating, now: calories, weigh-ins, measurements and photos off and locked (Q12); Eating, in the past: off to
//   start with, each with its switch (Q5).
// - noGoUp: Eating, in the past, unless "Go up" cards are switched on (Q4); always under a stop.
// - hyper: "Stop just short of locking out." and "go up" waits for the top of the range twice.
// - lift8 (health review Q5, 21 Dec): question 3 or 4 Yes: gym sets of 8 reps or more, no long whole-body holds, a
//   10-minute cool-down and the breathing cue (splits.ts builds it; a prebuilt split is rebuilt from today).
// - asthma (health review Q9, 21 Dec): a hard session's warm-up is 10 minutes with a few short faster bits.
// - add: breastfeeding 330 kcal a day; 200 from the start of the last three months of pregnancy (Q13), on maintenance
//   and the floors.
import { addD, ageFrom, today as todayNow } from '../../shared/model/dates.ts';
import { cleanHealth, type Health, lift8Of } from '../../shared/model/healthanswers.ts';
import type { CalcAnswers, Settings } from '../../shared/model/types.ts';
import { dated } from './changes/dated.ts';
import * as exCh from './changes/exercise.ts';
import { exerciseOf } from '../../shared/model/exerciseplan.ts';
import { type CardioPlan, toSuggested } from '../../shared/model/cardio.ts';
import type { Card } from '../../shared/model/coach.ts';
import { cfg, save } from './docs.ts';
import { kcalCheck, kcalFloor, type KcalRule } from './kcalfloor.ts';
import { areaOn } from './areas.ts';
import { weightNow } from './eat.ts';
import * as w from './healthwords.ts';

export interface Gates {
  stop: boolean;
  /** A stop that ends by itself (under six weeks after the birth): the day it ends. Walks stay. */
  until: string | null;
  easy: boolean;
  /** No runs suggested, and gym Experience New or Back only, until this day (6 to 12 weeks after the birth). */
  noRun: string | null;
  noLoss: boolean;
  hide: 'now' | 'past' | null;
  noGoUp: boolean;
  hyper: boolean;
  /** Question 3 or 4 Yes: gym sets kept to 8 reps or more (splits.ts BuildOpts.lift8). */
  lift8: boolean;
  /** Asthma ticked: hard sessions say to warm up for 10 minutes with a few short faster bits. */
  asthma: boolean;
  /** Calories a day added to maintenance and the floors, now. */
  add: number;
  /** The first day of the last three months, while it is still to come: 200 more from then. */
  addFrom: string | null;
  /** Breastfeeding and six weeks on: "Offer Lose fat" is offered. */
  lossOffer: boolean;
  /** Pregnant, and the due month has passed: the 200 kcal has ended; the other pregnancy gates stay (the app doesn't
   *  assume the birth), and Settings › Health answers says so once. */
  duePassed: boolean;
  /** The stop under six weeks after the birth has ended by itself: nothing is rebuilt; one line says it can be. */
  stopEnded: boolean;
}
export const NO_GATES: Gates = {
  stop: false,
  until: null,
  easy: false,
  noRun: null,
  noLoss: false,
  hide: null,
  noGoUp: false,
  hyper: false,
  lift8: false,
  asthma: false,
  add: 0,
  addFrom: null,
  lossOffer: false,
  duePassed: false,
  stopEnded: false,
};
/** Breastfeeding, and the last three months of pregnancy: calories a day. */
export const FEED_KCAL = 330,
  LATE_KCAL = 200;

/** The first day of the last three months for a due month: the first of the month three before it ("2027-06" gives
 *  1 March 2027). */
export function lateFrom(due: string): string {
  const y = Number(due.slice(0, 4)),
    m = Number(due.slice(5, 7)) - 3,
    yy = m < 1 ? y - 1 : y,
    mm = m < 1 ? m + 12 : m;
  return `${yy}-${String(mm).padStart(2, '0')}-01`;
}
/** The first day after the due month: the 200 kcal ends then. */
export function lateEnd(due: string): string {
  const y = Number(due.slice(0, 4)),
    m = Number(due.slice(5, 7)) + 1;
  return m > 12 ? `${y + 1}-01-01` : `${y}-${String(m).padStart(2, '0')}-01`;
}
/** BMI for a height in cm and a weight in kg, or null. */
export const bmiFor = (height: number | null | undefined, weight: number | null | undefined): number | null =>
  height && weight && height > 0 && weight > 0 ? weight / (height / 100) ** 2 : null;
/** BMI from the calculator's kept height, with the latest weigh-in when there is one, else the weight it kept. */
const bmiOf = (c: CalcAnswers | undefined, kg?: number | null): number | null =>
  c ? bmiFor(c.height, kg && kg > 0 ? kg : c.weight) : null;

/** Who the answers are about: sex, born and the calculator's answers; `exercise` false while Exercise is off (a
 *  hidden "told to limit exercise" then does nothing). */
type Person = Pick<Settings, 'sex' | 'born' | 'calc'> & { exercise?: boolean };
/** The gates for these answers, on day `t`. Blank is not said and changes nothing (Q2). `kg`: the latest weigh-in. */
export function gatesOf(raw: Health | null | undefined, p: Person, t: string, kg?: number | null): Gates {
  const h = cleanHealth(raw) ?? { v: 1 },
    female = p.sex === 'female',
    pregnant = female && h.baby === 'pregnant',
    had = female && h.baby === 'had',
    // Six weeks and twelve weeks after the birth, at the latest (said as a range, so counted from its near end).
    six = had && h.ago && h.agoOn ? (h.ago === 'u6' ? addD(h.agoOn, 42) : h.agoOn) : null,
    twelve =
      had && h.ago && h.agoOn
        ? h.ago === 'u6'
          ? addD(h.agoOn, 84)
          : h.ago === 'w6'
            ? addD(h.agoOn, 42)
            : h.agoOn
        : null,
    until = six && t < six ? six : null,
    noRun = !until && twelve && t < twelve ? twelve : null,
    sixOn = had && !!six && t >= six,
    feeding = had && h.feed === true,
    age = p.born ? ageFrom(p.born, t) : null,
    bmi = bmiOf(p.calc, kg),
    late = pregnant && h.due ? lateFrom(h.due) : null,
    end = pregnant && h.due ? lateEnd(h.due) : null,
    stop =
      h.chest === true ||
      h.told === true ||
      h.mecfs === true ||
      (pregnant && h.limit === true && p.exercise !== false) ||
      h.eat === 'now';
  return {
    stop: stop || !!until,
    until: stop ? null : until,
    easy: h.cond === true || h.meds === true || pregnant,
    noRun,
    noLoss:
      pregnant ||
      (feeding && !(h.lossOk && sixOn)) ||
      h.eat === 'now' ||
      h.eat === 'past' ||
      (age != null && age < 18) ||
      (bmi != null && bmi < 18.5),
    hide: h.eat === 'now' ? 'now' : h.eat === 'past' ? 'past' : null,
    noGoUp: stop || !!until || (h.eat === 'past' && !h.goUp),
    hyper: h.hyper === true,
    lift8: lift8Of(h),
    asthma: h.asthma === true,
    add: (feeding ? FEED_KCAL : 0) + (late && end && t >= late && t < end ? LATE_KCAL : 0),
    addFrom: late && t < late ? late : null,
    lossOffer: feeding && sixOn,
    duePassed: !!end && t >= end,
    stopEnded: !stop && had && h.ago === 'u6' && !!six && t >= six,
  };
}
/** What the app adds to the answers when it builds a split (health review Q5). */
export const buildCtx = (): { lift8: boolean } => ({ lift8: gatesNow().lift8 });
/** The gates for the plan's answers now. */
export const gatesNow = (t = todayNow()): Gates => {
  const s = cfg().settings;
  return gatesOf(s.health, { ...s, exercise: areaOn('exercise') }, t, weightNow(t));
};
/** What the floors on a typed target add, from the gates. */
export const kcalRule = (g: Gates): KcalRule => ({ add: g.add, hold: g.noLoss });
/** The rule for the plan's answers now. */
export const kcalRuleNow = (t = todayNow()): KcalRule => kcalRule(gatesNow(t));
/** The lowest calorie target, under "no loss target": the line under Aim says it. */
export const holdFloor = (g: Gates, sex: Settings['sex']): number => kcalFloor(sex, kcalRule(g)).check;

/* ---------- the calorie target, from today ---------- */
/** The calorie target these answers want from the one the plan has: the calories they add (only the difference from
 *  what was added before, once), and never under the floor. Null when it stays as it is. */
export function kcalWanted(kcal: number, h: Health | undefined, g: Gates, sex: Settings['sex']): number | null {
  if (!(kcal > 0)) return null;
  const had = h?.added ?? 0,
    r = kcalRule(g),
    f = kcalFloor(sex, r);
  let next = kcal + (g.add - had);
  if (kcalCheck(next, sex, r) === 'stop') next = f.stop;
  return next === kcal ? null : next;
}
/** Whether the plan's target or the calories recorded as added are out of step with the answers (on opening). */
export function foodDue(t = todayNow()): boolean {
  const s = cfg().settings;
  if (!s.health) return false;
  const g = gatesOf(s.health, s, t);
  return kcalWanted(s.kcal, s.health, g, s.sex) !== null || (s.kcal > 0 ? g.add : 0) !== (s.health.added ?? 0);
}
/** Puts the calorie target in step with the answers, from today (dated: days gone by keep theirs), and records what
 *  is added. The caller saves (or this does, when `andSave`). */
export function applyFood(t = todayNow(), andSave = true): void {
  const s = cfg().settings;
  if (!s.health) return;
  const g = gatesOf(s.health, s, t),
    next = kcalWanted(s.kcal, s.health, g, s.sex);
  if (next !== null)
    dated(() => {
      cfg().settings.kcal = next;
    });
  const h = cfg().settings.health as Health,
    added = cfg().settings.kcal > 0 ? g.add : 0;
  if (added) h.added = added;
  else delete h.added;
  if (andSave) save('cfg');
}
/** A target typed or worked out by the person is their own number: what the answers add now is counted as in it. */
export function markAdded(t = todayNow()): void {
  const s = cfg().settings;
  if (!s.health) return;
  const add = s.kcal > 0 ? gatesOf(s.health, s, t).add : 0;
  if (add) s.health.added = add;
  else delete s.health.added;
}

/* ---------- the calculator ---------- */
/** The aims offered: no "Lose fat" while the targets are held. */
export const aimsFor = (
  g: Gates,
  body?: { height?: number | null; weight?: number | null },
): ('lose' | 'keep' | 'gain')[] => (noLossFor(g, body) ? ['keep', 'gain'] : ['lose', 'keep', 'gain']);
/** No loss target from the gates, or from a height and weight being typed (BMI under 18.5, before anything is kept). */
export const noLossFor = (g: Gates, body?: { height?: number | null; weight?: number | null }): boolean => {
  const b = bmiFor(body?.height, body?.weight);
  return g.noLoss || (b != null && b < 18.5);
};
/** What the calculator adds from the answers now: calories on maintenance and the floors, and the hold. */
export const calcHealth = (t = todayNow()): { extra: number; hold: boolean } => {
  const g = gatesNow(t);
  return { extra: g.add, hold: g.noLoss };
};

/* ---------- the "What changes" preview, and saving ---------- */
/** The switches the preview can show: under Eating, in the past (off to start with), and "Offer Lose fat" while
 *  breastfeeding, from six weeks on. */
export interface Switches {
  kcal: boolean;
  weigh: boolean;
  body: boolean;
  goUp: boolean;
  loss: boolean;
}
export type SwitchKey = keyof Switches;
export interface Preview {
  lines: string[];
  switches: SwitchKey[];
  note: string | null;
}
/** Which areas the questions are for: training with Exercise, the rest with Exercise or Nutrition. */
export interface Areas {
  exercise: boolean;
  diet: boolean;
}
/** What changes for these answers, in plain lines, never naming anything back (Mockup 2). Empty: nothing changes. */
export function previewOf(h: Health, p: Person, t: string, a: Areas): Preview {
  const g = gatesOf(h, p, t),
    lines: string[] = [],
    switches: SwitchKey[] = [];
  if (a.exercise) {
    if (g.until) lines.push(w.stopUntil(g.until));
    else if (g.stop) lines.push(w.STOP);
    else {
      if (g.easy) lines.push(w.EASY);
      if (g.lift8) lines.push(w.SETS8);
      if (g.noRun) lines.push(w.noRunUntil(g.noRun));
    }
    if (g.hyper && !g.stop) lines.push(w.HYPER);
    if (g.stopEnded) lines.push(w.SET_UP_AGAIN);
  }
  if (g.hide === 'now') lines.push(w.HIDE_NOW);
  if (a.diet && g.noLoss) lines.push(w.noLoss(g.hide ? null : holdFloor(g, p.sex)));
  if (a.diet && g.add) lines.push(w.addFrom(g.add, null));
  if (a.diet && g.addFrom) lines.push(w.addFrom(LATE_KCAL, g.addFrom.slice(0, 7)));
  if (g.hide === 'past') {
    switches.push(...(a.diet ? (['kcal'] as const) : []), 'weigh', 'body');
    if (a.exercise && !g.stop) switches.push('goUp');
  }
  if (a.diet && g.lossOffer) switches.push('loss');
  return {
    lines,
    switches,
    note: g.hide === 'now' ? w.HIDE_NOW_NOTE : g.hide === 'past' ? w.HIDE_PAST_NOTE : null,
  };
}
/** The switches as they start: under Eating, in the past, off the first time it is said, else as the plan has them. */
export function switchesFor(h: Health | null | undefined): Switches {
  const s = cfg().settings,
    pastBefore = cleanHealth(h)?.eat === 'past';
  return {
    kcal: pastBefore ? s.track.kcal : false,
    weigh: pastBefore ? s.track.weight : false,
    body: pastBefore ? s.track.body : false,
    goUp: !!cleanHealth(h)?.goUp,
    loss: !!cleanHealth(h)?.lossOk,
  };
}
/** A draft's answers, ready to store: "How long ago?" dated the day it was said (kept when unchanged), the switches'
 *  "Go up" and "Offer Lose fat" in, and what was already added kept so it is changed only by the difference. */
export function answersFrom(d0: Health, sw: Switches, t: string): Health {
  const was = cleanHealth(cfg().settings.health),
    // A follow-up whose question isn't shown is dropped: the pregnancy answers on a plan that doesn't say female, and
    // "told to limit exercise" while Exercise is off (review).
    d: Health =
      cfg().settings.sex !== 'female'
        ? (({ baby: _b, limit: _l, due: _d, ago: _a, agoOn: _o, feed: _f, lossOk: _k, ...r }) => r)(d0)
        : areaOn('exercise')
          ? d0
          : (({ limit: _l, ...r }) => r)(d0);
  const agoOn = d.ago ? (was?.ago === d.ago && was.agoOn ? was.agoOn : t) : undefined;
  return (
    cleanHealth({
      ...d,
      ...(agoOn ? { agoOn } : {}),
      goUp: sw.goUp || undefined,
      lossOk: sw.loss || undefined,
      ...(was?.added ? { added: was.added } : {}),
    }) ?? { v: 1 }
  );
}
/** Stores the answers (not dated) and makes what they change from today, through the dated setters: the calorie
 *  target, and the switches for calories, weigh-ins and measurements. */
export function saveHealth(h0: Health, sw: Switches, t = todayNow()): void {
  const s = cfg().settings,
    was = s.health?.added,
    // What the answers before had added stays recorded, so the target changes by the difference only (Clear takes it
    // back, say).
    // When they were saved, so two phones' real answers merge to the newer (review).
    h: Health = { ...(was && h0.added === undefined ? { ...h0, added: was } : h0), at: Date.now() };
  s.health = h;
  applyFood(t, false);
  const g = gatesOf(h, { ...s, exercise: areaOn('exercise') }, t, weightNow(t)),
    tr = s.track;
  // Eating, now: off and locked (Q12). Eating, in the past: as the switches say (Q5).
  const want =
    g.hide === 'now'
      ? { kcal: false, weight: false, body: false }
      : g.hide === 'past'
        ? { kcal: sw.kcal, weight: sw.weigh, body: sw.body }
        : null;
  if (want && (want.kcal !== tr.kcal || want.weight !== tr.weight || want.body !== tr.body))
    dated(() => {
      Object.assign(cfg().settings.track, want);
    });
  applyTraining(g, t);
  save('cfg');
}

/* ---------- training, from today ---------- */
/** The cardio plan these gates want, from the one the plan has (null: it stays as it is):
 * - a stop: your own week only (the sessions the person set, and walks and Others), no "Train for something", no
 *   run/walk start and no running start date;
 * - 6 to 12 weeks after the birth: no runs suggested (a suggested week without Run, your own week when nothing else is
 *   left; a running goal goes);
 * - nothing hard suggested (easyOnly) while easy, and again once it isn't. */
export function cardioWanted(c: CardioPlan, g: Gates): CardioPlan | null {
  const n: CardioPlan = structuredClone(c);
  if (g.stop) {
    n.own = true;
    delete n.goal;
    delete n.rw;
    delete n.runStart;
  } else if (g.noRun) {
    if (n.goal) delete n.goal;
    delete n.rw;
    if (!n.own) {
      n.acts = n.acts.filter((a) => a !== 'run');
      if (!n.acts.length) n.own = true;
    }
  }
  if (g.easy && !g.stop) n.easyOnly = true;
  else delete n.easyOnly;
  return JSON.stringify(n) === JSON.stringify(c) ? null : n;
}
/** A prebuilt split built for the other answer to question 3 or 4 (Q5): it is built again from today. */
const rebuild8 = (s: { id: string; lift8?: true } | undefined, g: Gates): boolean =>
  !g.stop && !!s && s.id !== 'own' && !!s.lift8 !== g.lift8;
/** Makes what the gates change in training, from today, through the exercise plan's dated setters: a split the app
 *  suggested goes under a stop (one the person built stays: sessions they add still work), and the cardio plan as
 *  cardioWanted says. */
export function applyTraining(g: Gates, t = todayNow()): void {
  const { plan, readOnly } = exerciseOf(cfg());
  if (!plan || readOnly) return;
  if (g.stop && plan.split && plan.split.id !== 'own') exCh.clearSplitNow(t);
  else if (rebuild8(plan.split, g)) exCh.chooseSplit({ id: plan.split?.id ?? 'fb3' }, t);
  const cur = exerciseOf(cfg()).plan?.cardio,
    next = cur ? cardioWanted(cur, g) : null;
  if (next) exCh.saveCardio(next, t);
}
/** The coach's cards as the gates allow: none under a stop; no "go up" (more weight, or a longer long session) while
 *  "go up" cards are off; and the "Make it easy / Keep" cards first while nothing hard is suggested. */
export function cardsAllowed(cards: Card[], g: Gates, easy: Card[] = []): Card[] {
  if (g.stop) return [];
  const kept = g.noGoUp ? cards.filter((c) => c.kind !== 'progression' && c.id !== 'cardio:long') : cards;
  return g.easy ? [...easy, ...kept] : kept;
}

/* ---------- the gates kept, after an import, a sync or on opening (review) ---------- */
/** Whether the plan as stored breaks a gate: the calorie target, the switches locked under Eating, now, a suggested
 *  split under a stop, or the cardio plan. */
export function gatesDue(t = todayNow()): boolean {
  const s = cfg().settings;
  if (!s.health) return false;
  const g = gatesNow(t),
    tr = s.track;
  if (foodDue(t)) return true;
  if (g.hide === 'now' && (tr.kcal || tr.weight || tr.body)) return true;
  const { plan, readOnly } = exerciseOf(cfg());
  if (!plan || readOnly) return false;
  if (g.stop && plan.split && plan.split.id !== 'own') return true;
  if (rebuild8(plan.split, g)) return true;
  return !!plan.cardio && cardioWanted(plan.cardio, g) !== null;
}
/** Puts the plan in step with the answers, from today through the dated setters: past days keep what they had. */
export function applyGates(t = todayNow()): void {
  const s = cfg().settings;
  if (!s.health) return;
  applyFood(t, false);
  const g = gatesNow(t),
    tr = s.track;
  if (g.hide === 'now' && (tr.kcal || tr.weight || tr.body))
    dated(() => {
      Object.assign(cfg().settings.track, { kcal: false, weight: false, body: false });
    });
  applyTraining(g, t);
  save('cfg');
}
/** Whether a run can be added in the cardio editor: not under a goal (its runs come from it), nor 6 to 12 weeks after
 *  the birth. */
export const runsOffered = (g: Gates, goal: boolean): boolean => !goal && !g.noRun;
/** "Suggest a week for me" from your own week, without Run 6 to 12 weeks after the birth (your own week stays when
 *  nothing else is left). */
export function suggestedFor(p: CardioPlan, g: Gates): CardioPlan {
  const n = toSuggested(p);
  if (!g.noRun) return n;
  const acts = n.acts.filter((a) => a !== 'run');
  return acts.length ? { ...n, acts } : p;
}
