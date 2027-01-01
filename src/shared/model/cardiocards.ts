// Phase L4, the cardio plan's suggestions as the coach's cards (coach.ts Card): the trainer suggests and the person
// accepts with one tap; nothing changes by itself (owner's decision, 8 Dec). A clash card offers to move the session
// (its label says where) or to make it easy (`alt`), and "Not now" keeps things as they are until something changes.
// Each accept hands back the plan changed from today through Phase I's dated history (state.record), with an Undo that
// puts back the exercise plan and the history as they were. Kind words in UK English; conventions are "a common
// approach". General guidance for healthy adults, not personal advice.
import { dayFull, dayName, diffD, wkStart } from './dates.ts';
import {
  buildGoal,
  byMetre,
  finishedFrom,
  fitWords,
  type Goal,
  goalAct,
  goalAmt,
  goalHm,
  MIN_FROM,
} from './goalplan.ts';
import { doneOnStage, finished, gapOffer, longestRun, offerNext, stageName, toStage } from './runwalk.ts';
import { numWord } from './trainer.ts';
import { blockWeek } from './cadence.ts';
import {
  type CardioPlan,
  type CardioSession,
  type Clash,
  clashes,
  easeFixed,
  extraSessions,
  type Longest,
  longStep,
  moveFixed,
  sessionName,
  shorterIn,
  shorterText,
  stepDown,
  distText,
  buildSteps,
  isHard,
  onRunWalk,
  plansOtherEvent,
} from './cardio.ts';
import {
  type Accepted,
  type Card,
  type CoachStore,
  emptyStore,
  loadCoach,
  type Refused,
  saveCoach,
  type State,
} from './coach.ts';
import { type ExercisePlan, loadExercise } from './exercise.ts';
import { cardioCalendar, cardioWeek, legsInWeek, legsOfPlan, weekFrom } from './exerciseplan.ts';
import {
  applyGymDays,
  goalKeyDays,
  moveFor,
  planKeyDays,
  shortWord,
  splitWord,
  swapFor,
  switchBack,
} from './gymdays.ts';
import type { Cfg } from './types.ts';

/** "Tuesday, Thursday and Saturday": days Monday first. */
const andDays = (days: readonly number[]): string => {
  const xs = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(dayFull);
  return xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1) ?? ''}`;
};
/** "fifth": the easier week's place in its block (4 + 1 by default). */
const ORDINAL: Record<number, string> = { 3: 'third', 4: 'fourth', 5: 'fifth', 6: 'sixth', 7: 'seventh' };
const changed: Refused = { ok: false, reason: 'changed', problem: 'That has changed since. Have another look.' };
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
const noun = (s: Pick<CardioSession, 'act'>): string =>
  ({ run: 'run', cycle: 'ride', swim: 'swim', row: 'row', class: 'session', walk: 'walk', other: 'session' })[s.act];

/** The Monday of the week a date is in, on the plan's own cycle. */
const blockMonday = (p: CardioPlan, d: string): string => blockWeek(p.from, d, p.cadence).monday;
/** "10 km run", "Ride", "1500 m swim": a session by its activity and distance (running batch 1). */
const sessionTitleOf = (s: Pick<CardioSession, 'act' | 'km' | 'type' | 'cls'>): string =>
  s.act === 'class' ? sessionName(s) : `${s.km ? `${distText(s.act, s.km)} ` : ''}${noun(s)}`;
/** The cardio plan in a state, or null. */
const cardioIn = (c: Cfg): { plan: ExercisePlan; cardio: CardioPlan } | null => {
  const p = loadExercise(c.exercise).plan;
  return p?.cardio ? { plan: p, cardio: p.cardio } : null;
};
/** An accept that changes the cardio plan, if the session is still as the card saw it. */
function acceptWith(id: string, seen: string, change: (c: CardioPlan) => CardioPlan | null) {
  return (s: State): Accepted | Refused => {
    const cur = cardioIn(s.cfg),
      sess = cur?.cardio.fixed.find((x) => x.id === id);
    if (!cur || !sess || JSON.stringify(sess) !== seen) return changed;
    const nextCardio = change(cur.cardio);
    if (!nextCardio) return changed;
    const next = structuredClone(s.cfg);
    next.exercise = { ...structuredClone(cur.plan), cardio: nextCardio };
    const before = s.cfg as Cfg & { history?: unknown },
      recorded = s.record(before, next, s.today);
    return {
      ok: true,
      cfg: recorded,
      store: s.store,
      undo: {
        cfg: {
          exercise: structuredClone(before.exercise ?? null),
          history: structuredClone(before.history ?? null),
        },
        store: structuredClone(s.store),
      },
      touches: { cfg: true, store: false },
    };
  };
}

/** The words for a back-to-back clash. */
function words(cl: Clash, s: CardioSession, other: CardioSession | undefined): { title: string; body: string } {
  const name = sessionName(s),
    day = dayFull(s.day),
    move = cl.moveTo != null ? `Move ${lower(name)} to ${dayFull(cl.moveTo)}` : '',
    ease = cl.canEase ? `make ${day} an easy ${noun(s)}` : '',
    ask =
      move && ease
        ? `${move}, or ${ease}?`
        : move
          ? `${move}?`
          : ease
            ? `${ease.charAt(0).toUpperCase()}${ease.slice(1)}?`
            : '';
  if (cl.kind === 'back-to-back') {
    const [a, b] = [cl.day, cl.other].sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7)),
      rel = (cl.day + 6) % 7 === cl.other ? 'the day after' : 'the day before',
      o = other ? lower(sessionName(other)) : 'another hard session';
    return {
      title: `${dayFull(a ?? 0)} and ${dayFull(b ?? 0)} are both hard sessions`,
      body: `${name}: ${rel} ${/^[aeiou]/.test(o) ? 'an' : 'a'} ${o}. ${ask}`.trim(),
    };
  }
  // Clashes with legs have cards of their own (legsCard).
  return { title: `${name} on ${day}`, body: ask };
}

/**
 * C7 (Fable's D3; owner, 19 Dec): a fixed long or hard session next to legs, or on a legs day. The card offers, as
 * equal buttons: the workouts turned round on the same days ("Swap workouts: legs Monday, push Friday, pull
 * Saturday"), then the legs day's workout moved to a free day that keeps every rule, then "Keep it". Never moves or
 * eases the fixed session. Each accept changes the gym days through applyGymDays (the split and the planner together),
 * with an Undo putting both back.
 */
function legsCard(
  i: CardioCardInput,
  plan: ExercisePlan,
  cardio: CardioPlan,
  cl: Clash,
  s: CardioSession,
  /** Race plans 6a, B2: a goal plan's key run, by its name ("long run", "hard run"). */
  goalRun?: string,
): Card | null {
  const split = plan.split;
  if (!split) return null;
  // The legs as this week has them (re-check follow-up: a first week from a mid-week start moves them on).
  const legs = legsOfPlan(plan, weekFrom(i.cfg, i.today, plan)),
    days = split.weekdays,
    // C8: a hard Other's days are key days too, so a swap or a move never lands next to a match. B1: one set of key
    // days (a goal plan's key runs included), as the goal sheet and set-up read them.
    keys = planKeyDays(cardio),
    legsDay = cl.other,
    clear = cl.kind === 'before-legs' ? (s.day + 1) % 7 : cl.kind === 'after-legs' ? (s.day + 6) % 7 : s.day,
    // Owner, 19 Dec: the person's "No hard session the day before legs" wins while it's on.
    afterHard = cardio.noHardBeforeLegs,
    swap = swapFor(legs, days, keys, clear, afterHard),
    // Review of C5–C7: never onto a set-day cardio session's day, or a day turned off in Days you can train.
    blocked = [
      ...cardio.fixed.filter((x) => !x.any).map((x) => x.day),
      ...(cardio.days ? [0, 1, 2, 3, 4, 5, 6].filter((d) => !cardio.days?.includes(d)) : []),
    ],
    to = moveFor(legs, days, keys, legsDay, clear, blocked, afterHard),
    what = goalRun ?? lower(sessionName(s)),
    title = s.km && s.act !== 'class' ? `${distText(s.act, s.km)} ${what}` : what,
    seen = JSON.stringify([days, cardio.fixed]);
  const accept =
    (next: number[]) =>
    (st: State): Accepted | Refused => {
      const now = loadExercise(st.cfg.exercise).plan;
      if (!now?.split || !now.cardio || JSON.stringify([now.split.weekdays, now.cardio.fixed]) !== seen) return changed;
      const r = applyGymDays(st.cfg, next, st.today);
      if (!r.ok) return changed;
      const before = st.cfg as Cfg & { history?: unknown };
      return {
        ok: true,
        cfg: r.cfg,
        store: st.store,
        undo: {
          cfg: {
            exercise: structuredClone(before.exercise ?? null),
            history: structuredClone(before.history ?? null),
            schedule: structuredClone(before.schedule),
          },
          store: structuredClone(st.store),
        },
        touches: { cfg: true, store: false },
      };
    };
  const wordAt = (k: number): string => {
    const key = i.cfg.order[k % Math.max(1, i.cfg.order.length)] ?? '';
    return shortWord(i.cfg.workouts[key]?.name ?? '').toLowerCase();
  };
  const swapLabel = swap
    ? `Swap workouts: ${[...swap]
        .map((d, k) => ({ d, w: wordAt(k) }))
        .sort((a, b) => ((a.d + 6) % 7) - ((b.d + 6) % 7))
        .map((x) => `${x.w} ${dayFull(x.d)}`)
        .join(', ')}`
    : '';
  // B2 (mockup 2): in a goal plan, a legs workout moves as "Move legs to Sunday".
  const legsWord = wordAt(days.indexOf(legsDay)),
    moveLabel =
      to == null
        ? ''
        : goalRun && legsWord === 'legs'
          ? `Move legs to ${dayFull(to)}`
          : `Move ${dayFull(legsDay)}’s workout to ${dayFull(to)}`;
  const level = split.level,
    t =
      cl.kind === 'after-legs'
        ? {
            title: `Legs the day before your ${what}`,
            body: `${dayFull(legsDay)} is legs and ${dayFull(s.day)} is your ${title}.`,
          }
        : cl.kind === 'before-legs'
          ? {
              title: `Legs the day after your ${what}`,
              body: `${dayFull(s.day)} is your ${title} and ${dayFull(legsDay)} is legs.`,
            }
          : {
              title: `Legs on the same day as your ${what}`,
              body: `${dayFull(s.day)} has legs and your ${title}. ${
                level === 'new'
                  ? 'Both on one day is not suggested while you’re new to lifting.'
                  : `If you keep both: ${noun(s)} first, lift later, 6 hours apart.`
              }`,
            };
  const base = {
    id: `cardio:${cl.kind}:${s.id}`,
    kind: 'cardio' as const,
    title: t.title,
    body: t.body,
    sig: `${cl.kind}:${s.day}:${s.act}:${s.type}:${s.cls ?? ''}:${days.join('')}:${swap?.join('') ?? ''}:${to ?? ''}`,
  };
  if (!swap && to == null) return { ...base, accept: () => changed, note: true };
  const moved = to != null ? days.map((d) => (d === legsDay ? to : d)) : null;
  const first = swap
    ? { label: swapLabel, accept: accept(swap) }
    : { label: moveLabel, accept: accept(moved as number[]) };
  return {
    ...base,
    label: first.label,
    accept: first.accept,
    done: 'Gym days changed',
    ...(swap && moved ? { alt: { label: moveLabel, accept: accept(moved), done: 'Gym days changed' } } : {}),
    keep: 'Keep it',
  };
}

export interface CardioCardInput {
  cfg: Cfg;
  store: CoachStore;
  today: string;
  /** The longest session logged in the 30 days before today (cardio.ts longestBefore). */
  longest: Longest | null;
  /** A ceiling the person set for the long session, if any. */
  ceiling?: Longest;
  /** Running batch 2: the days a run/walk session was logged, the last 120 days, today included. */
  rwDays?: readonly string[];
  /** Running batch 2, goal plans: the last day a run was logged (the last 60 days, before today), and the longest
   *  run in minutes in the 30 days before today. */
  runs?: { last: string | null; longest: number | null };
}
/** The cardio plan's cards now: a clash for each fixed session that breaks a rule, and the long session's step after
 *  each block. Dismissed cards stay away while what they were worked out from is the same. */
export function cardioCards(i: CardioCardInput): Card[] {
  const cur = cardioIn(i.cfg);
  if (!cur) return [];
  if (cur.cardio.goal)
    return goalCards(i, cur.plan, cur.cardio, cur.cardio.goal).filter((c) => i.store.dismissed[c.id] !== c.sig);
  const out: Card[] = [];
  for (const cl of clashes(cur.cardio, legsInWeek(i.cfg, i.today, cur.plan))) {
    // A hard Other (a match) has the cards a hard class has, and is never moved or eased (its clash offers neither).
    const s =
      cur.cardio.fixed.find((x) => x.id === cl.id) ??
      extraSessions(cur.cardio.extra ?? []).find((x) => x.id === cl.id && x.day === cl.day);
    if (!s) continue;
    // C7: a clash with legs is answered on the gym side; the fixed session is the person's and is never moved or eased.
    if (cl.kind !== 'back-to-back') {
      const c = legsCard(i, cur.plan, cur.cardio, cl, s);
      if (c) out.push(c);
      continue;
    }
    // Back to back (owner, 19 Dec): the hard one may move or be eased, its distance kept; a long one never is.
    const longOne = !isHard(s),
      other = cl.otherId
        ? (cur.cardio.fixed.find((x) => x.id === cl.otherId) ??
          extraSessions(cur.cardio.extra ?? []).find((x) => x.id === cl.otherId))
        : undefined,
      seen = JSON.stringify(s),
      w = words(longOne ? { ...cl, moveTo: null, canEase: false } : cl, s, other),
      move =
        cl.moveTo != null && !longOne ? acceptWith(s.id, seen, (c) => moveFixed(c, s.id, cl.moveTo as number)) : null,
      ease = cl.canEase && !longOne ? acceptWith(s.id, seen, (c) => easeFixed(c, s.id)) : null;
    const base = {
      id: `cardio:${cl.kind}:${s.id}`,
      kind: 'cardio' as const,
      title: w.title,
      body: w.body,
      sig: `${cl.kind}:${s.day}:${s.act}:${s.type}:${s.cls ?? ''}:${cl.other}:${cl.moveTo ?? ''}`,
    };
    if (!move && !ease) out.push({ ...base, accept: () => changed, note: true });
    else if (move)
      out.push({
        ...base,
        label: `Move to ${dayName(cl.moveTo as number)}`,
        accept: move,
        ...(ease ? { alt: { label: 'Make it easy', accept: ease } } : {}),
      });
    else if (ease) out.push({ ...base, label: 'Make it easy', accept: ease });
  }
  // The plan changed mid-week (r1 #1): a fixed session of a later plan next to a hard one already planned this week.
  // Only a note, about the session itself (ids can repeat across a change, r2 #3), and only while its day is to come.
  const week = cardioWeek(i.cfg, i.today, i.longest);
  for (const cl of week?.across ?? []) {
    if (cl.date < i.today) continue;
    // O5: a session moved just this week is on the day the person chose for it, with Move… having said what's next to it.
    if (cur.cardio.moved?.includes(`${wkStart(cl.date)}:${cl.session.id}:${cl.session.day}`)) continue;
    const s = cl.session,
      [a, b] = [cl.day, cl.other].sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7));
    out.push({
      id: `cardio:week:${cl.date}:${s.id}`,
      kind: 'cardio',
      title: `${dayFull(a ?? 0)} and ${dayFull(b ?? 0)} are both hard sessions this week`,
      body: `Your cardio plan changed this week, so ${lower(sessionName(s))} on ${dayFull(s.day)} comes next to another hard session. ${cl.canEase ? 'Take it easy if you feel tired. ' : ''}From next week the plan's own days apply.`,
      sig: `week:${cl.date}:${s.type}:${cl.other}`,
      accept: () => changed,
      note: true,
    });
  }
  // Your own week (running batch 1): a kept session in an easier week is offered shorter (Q5), and a run more than
  // double the longest run in the last 30 days says so, with the usual next step as its button (Q11).
  if (cur.cardio.own && week) {
    for (const s of week.sessions) {
      if (s.date < i.today) continue;
      const sess = cur.cardio.fixed.find((x) => x.id === s.id);
      if (!sess) continue;
      const seen = JSON.stringify(sess),
        name = lower(sessionTitleOf(sess));
      const short = week.easier && sess.keep && !s.easier ? shorterText(sess) : null;
      if (short)
        out.push({
          id: `cardio:shorter:${week.monday}:${s.id}`,
          kind: 'cardio',
          title: 'Easier week',
          body: `Make ${dayFull(s.day)}’s ${name} ${short} this week?`,
          sig: `shorter:${week.monday}:${short}`,
          label: 'Make it shorter',
          accept: acceptWith(s.id, seen, (c) => shorterIn(c, week.monday, s.id)),
        });
      if (s.double) {
        const unit = (n: number): string => (s.double?.unit === 'km' ? distText(s.act, n) : `${n} min`),
          next = s.double.next;
        out.push({
          id: `cardio:double:${s.id}`,
          kind: 'cardio',
          title: `${dayFull(s.day)} ${noun(s)}`,
          body: `More than double your longest ${noun(s)} in the last 30 days (${unit(s.double.longest)}). ${unit(next)} is the usual next step.`,
          sig: `double:${s.double.unit}:${s.km ?? s.mins ?? ''}:${s.double.longest}`,
          label: `Make it ${unit(next)}`,
          accept: acceptWith(s.id, seen, (c) =>
            stepDown(c, s.id, s.double?.unit === 'km' ? { km: next } : { mins: next }),
          ),
        });
      }
    }
  }
  // C14 (owner, R5): a suggested week's fixed session with an amount, in an easier week, is offered shorter for that
  // week ("Make it 7.5 km") with keeping it ("Keep 10 km") shown equal; never shortened by itself.
  if (!cur.cardio.own && week?.easier) {
    const cadence = (cardioCalendar(cur.plan) ?? cur.cardio).cadence;
    for (const s of week.sessions) {
      if (s.date < i.today || !s.fixed || s.easier || s.rw) continue;
      const sess = cur.cardio.fixed.find((x) => x.id === s.id);
      const short = sess && !sess.rw ? shorterText(sess) : null;
      if (!sess || !short) continue;
      const now = sess.km ? distText(sess.act, sess.km) : `${sess.mins} min`;
      out.push({
        id: `cardio:easier:${week.monday}:${s.id}`,
        kind: 'cardio',
        title: `Easier week: make ${dayFull(s.day)}’s ${lower(sessionName(sess))} ${short}?`,
        body: `Every ${ORDINAL[cadence + 1] ?? 'fifth'} week is lighter. The rest of this week is already about a quarter shorter.`,
        sig: `easier:${week.monday}:${now}:${short}`,
        label: `Make it ${short}`,
        accept: acceptWith(s.id, JSON.stringify(sess), (c) => shorterIn(c, week.monday, s.id)),
        keep: `Keep ${now}`,
      });
    }
  }
  // Build sessions grow at a new block (item 7): one card for all of them, each about 10% within its longest.
  const grow = cur.cardio.own ? buildSteps(cardioCalendar(cur.plan) ?? cur.cardio, i.today, i.longest) : [];
  if (grow.length) {
    const seen = JSON.stringify(cur.cardio.fixed),
      said = grow.map((g) => {
        const s = cur.cardio.fixed.find((x) => x.id === g.id);
        if (!s) return '';
        const was = s.km ? distText(s.act, s.km) : `${s.mins} min`,
          to = g.km != null ? distText(s.act, g.km) : `${g.mins} min`;
        return `${s.any ? '' : `${dayFull(s.day)}’s `}${lower(sessionTitleOf({ ...s, km: undefined }))} ${was} to ${to}`;
      });
    out.push({
      id: 'cardio:grow',
      kind: 'cardio',
      title: 'Build a little?',
      body: `A new block starts this week. About 10% more on your build sessions, within your longest in the last month: ${said.filter(Boolean).join(', ')}.`,
      sig: `grow:${JSON.stringify(grow)}`,
      label: 'Build',
      accept: (s: State): Accepted | Refused => {
        const c = cardioIn(s.cfg);
        if (!c || JSON.stringify(c.cardio.fixed) !== seen) return changed;
        let next: CardioPlan = c.cardio;
        for (const g of grow) {
          const n = stepDown(next, g.id, g.km != null ? { km: g.km } : { mins: g.mins });
          if (!n) return changed;
          next = n;
        }
        // Taken this block: not offered again until the next.
        next = { ...next, grown: blockMonday(c.cardio, s.today) };
        const after = structuredClone(s.cfg);
        after.exercise = { ...structuredClone(c.plan), cardio: next };
        const before = s.cfg as Cfg & { history?: unknown };
        return {
          ok: true,
          cfg: s.record(before, after, s.today),
          store: s.store,
          undo: {
            cfg: {
              exercise: structuredClone(before.exercise ?? null),
              history: structuredClone(before.history ?? null),
            },
            store: structuredClone(s.store),
          },
          touches: { cfg: true, store: false },
        };
      },
    });
  }
  out.push(...runWalkCards(i, cur.plan, cur.cardio, week?.easier ?? false));
  // On the plan's calendar (the gym split's, when there is one), as the week reads it (r1 #9).
  // Not for your own week: its sessions say their own lengths, and "build" ones grow by the card above.
  const step = cur.cardio.own ? null : longStep(cardioCalendar(cur.plan) ?? cur.cardio, i.today, i.longest, i.ceiling);
  if (step) {
    const was = cur.cardio.longKm != null ? `${cur.cardio.longKm} km` : `${cur.cardio.longMins} min`,
      to = step.longKm != null ? `${step.longKm} km` : `${step.longMins} min`,
      seen = JSON.stringify([cur.cardio.longMins, cur.cardio.longKm ?? null]);
    out.push({
      id: 'cardio:long',
      kind: 'cardio',
      title: `Make your long session ${to}?`,
      body: `A new block starts this week. Going from ${was} to ${to} keeps the step to about 10%, within your longest session in the last month.`,
      sig: `long:${cur.cardio.longMins}:${cur.cardio.longKm ?? ''}:${to}`,
      label: `Make it ${to}`,
      accept: (s: State): Accepted | Refused => {
        const c = cardioIn(s.cfg);
        if (!c || JSON.stringify([c.cardio.longMins, c.cardio.longKm ?? null]) !== seen) return changed;
        const next = structuredClone(s.cfg);
        next.exercise = { ...structuredClone(c.plan), cardio: { ...structuredClone(c.cardio), ...step } };
        const before = s.cfg as Cfg & { history?: unknown };
        return {
          ok: true,
          cfg: s.record(before, next, s.today),
          store: s.store,
          undo: {
            cfg: {
              exercise: structuredClone(before.exercise ?? null),
              history: structuredClone(before.history ?? null),
            },
            store: structuredClone(s.store),
          },
          touches: { cfg: true, store: false },
        };
      },
    });
  }
  return out.filter((c) => i.store.dismissed[c.id] !== c.sig);
}
/** An accept that replaces the cardio plan with one worked out from it, if the plan is still as the card saw it. */
function acceptPlan(seen: string, change: (c: CardioPlan) => CardioPlan | null) {
  return (s: State): Accepted | Refused => {
    const cur = cardioIn(s.cfg);
    if (!cur || JSON.stringify(cur.cardio) !== seen) return changed;
    const nextCardio = change(cur.cardio);
    if (!nextCardio) return changed;
    const next = structuredClone(s.cfg);
    next.exercise = { ...structuredClone(cur.plan), cardio: nextCardio };
    const before = s.cfg as Cfg & { history?: unknown };
    return {
      ok: true,
      cfg: s.record(before, next, s.today),
      store: s.store,
      undo: {
        cfg: { exercise: structuredClone(before.exercise ?? null), history: structuredClone(before.history ?? null) },
        store: structuredClone(s.store),
      },
      touches: { cfg: true, store: false },
    };
  };
}
/**
 * Running batch 2 (#16–#18): a goal plan's cards. After race day, "Plan finished. What next?" (keep running at the
 * pre-plan level, or stop the plan; a new goal starts from Train for something). After two weeks with no run logged,
 * the plan rebuilt from your runs since, from this week, with the date check run again (shown once, as a card).
 */
function goalCards(i: CardioCardInput, plan: ExercisePlan, c: CardioPlan, g: Goal): Card[] {
  // 6b: a ride or swim plan's own sessions are rides or swims.
  const act = goalAct(g.dist),
    seen = JSON.stringify(c),
    others = c.fixed.filter((x) => x.act !== act);
  const doneFrom = finishedFrom(g);
  // Race plans 6a, B3: the split the plan switched from, offered back first (accepting "What next?" ends the goal,
  // and with it what the split was).
  const back = doneFrom && i.today >= doneFrom ? splitBack(plan, g) : null;
  if (back && i.store.dismissed[back.id] !== back.sig) return [back];
  if (doneFrom && i.today >= doneFrom) {
    const keep = (x: CardioPlan): CardioPlan => {
      const { goal: _g, ...rest } = x;
      let n = others.length;
      const runs: CardioSession[] = [...g.days]
        .filter((d) => !others.some((o) => !o.any && o.day === d))
        .map((d) => ({
          id: `c${++n}`,
          day: d,
          act,
          type: d === g.longDay ? 'long' : 'easy',
          // A swim's or a row's sessions by the metre (its longest, and 400 m on the other days).
          ...(byMetre(act)
            ? { km: (d === g.longDay ? g.from : 400) / 1000 }
            : { mins: d === g.longDay ? g.from : act === 'cycle' ? 45 : 30 }),
          keep: true,
        }));
      return {
        ...rest,
        own: true,
        fixed: [...structuredClone(others), ...runs].slice(0, 7),
        perWeek: Math.max(1, others.length + runs.length),
      };
    };
    return [
      {
        id: 'cardio:goal:done',
        kind: 'cardio',
        title: 'Plan finished. What next?',
        // What "these runs" are: the plan's run days, with the long run back at its length before the plan.
        body:
          act === 'run'
            ? `Runs on ${andDays(g.days)}, with a ${goalHm(g.from)} long run.`
            : act === 'cycle'
              ? `Rides on ${andDays(g.days)}, with a ${goalHm(g.from)} long ride.`
              : act === 'row'
                ? `Rows on ${andDays(g.days)}, with a ${goalAmt(g, g.from)} long row.`
                : `Swims on ${andDays(g.days)}, with a ${goalAmt(g, g.from)} long swim.`,
        sig: `done:${g.date}`,
        // Race plans 6a (A): three equal choices, the middle one opening Train for something.
        label:
          act === 'run'
            ? 'Keep these runs as my week'
            : act === 'cycle'
              ? 'Keep these rides as my week'
              : act === 'row'
                ? 'Keep these rows as my week'
                : 'Keep these swims as my week',
        accept: acceptPlan(seen, keep),
        link: { label: 'Train for something else', open: 'goal', mid: true },
        alt: {
          label: act === 'run' ? 'Stop the running plan' : 'Stop the plan',
          accept: acceptPlan(seen, (x) => {
            const { goal: _g, ...rest } = x;
            return { ...rest, own: true, fixed: structuredClone(others), perWeek: Math.max(1, others.length) };
          }),
        },
      },
    ];
  }
  // Race plans 6a, B2 (mockup 2): legs next to a key run, or on its day, is the C7 card: swap the workouts, move the
  // legs day to a free day, or keep it, all equal. The run never moves; Undo puts back the split and the planner.
  const notes: Card[] = g.date && g.date < i.today ? [] : goalLegsCards(i, plan, c, g);
  const runs = i.runs;
  // 6b: the rebuild after two weeks with no run reads runs only, so a ride or swim plan has none.
  if (act !== 'run') return notes;
  // A race day gone by: nothing to rebuild towards (review); "What next?" follows after the easy weeks.
  if (g.date && g.date < wkStart(i.today)) return notes;
  if (!runs || diffD(i.today, g.start) < 14 || (runs.last && diffD(i.today, runs.last) <= 14)) return notes;
  const from = Math.max(MIN_FROM, runs.longest ?? MIN_FROM),
    next: Goal = { ...g, from, start: wkStart(i.today) },
    b = buildGoal(next),
    fit = fitWords(next, b);
  const base = {
    id: 'cardio:goal:gap',
    kind: 'cardio' as const,
    title: 'Rebuild your plan?',
    sig: `gap:${runs.last ?? ''}:${wkStart(i.today)}`,
  };
  // Short or far: the choices are in Train for something, so the card points there (review #8).
  if (b.fit === 'far' || b.fit === 'short')
    return [
      ...notes,
      {
        ...base,
        body: `No runs logged in the last two weeks. ${fit ?? ''} Open Train for something to choose.`.replace(
          /\s+/g,
          ' ',
        ),
        accept: () => changed,
        note: true,
      },
    ];
  return [
    ...notes,
    {
      ...base,
      body: `No runs logged in the last two weeks. Rebuilt from this week, your long runs start at ${from} min.${fit ? ` ${fit}` : ''}`,
      label: 'Rebuild the plan',
      accept: acceptPlan(seen, (x) => ({ ...x, goal: next })),
    },
  ];
}
/** B3: what "Back to Push, pull, legs?" offers when a goal plan switched the split (1 or 2 gym days) and the split is
 *  still the one it used: the old split's name, its days and the one in use now; null otherwise. Also asked when the
 *  plan is stopped (review). */
export function splitBackOffer(
  plan: ExercisePlan | null | undefined,
  g: Goal,
): {
  was: NonNullable<NonNullable<Goal['gym']>['was']>;
  title: string;
  body: string;
  keep: string;
  name: string;
} | null {
  const was = g.gym?.was,
    cur = plan?.split;
  if (!was || !cur || cur.id === was.id) return null;
  const name = splitWord(was.id);
  return {
    was,
    name,
    title: `Back to ${name}?`,
    body: `${andDays(was.weekdays)}, as before the plan.`,
    keep: `Keep ${lower(splitWord(cur.id))}`,
  };
}
/** B3: "Back to Push, pull, legs?" once the plan is finished: the old split on its old days (the planner's gym blocks
 *  with it), or keep the one the plan used, as equal choices. */
function splitBack(plan: ExercisePlan, g: Goal): Card | null {
  const o = splitBackOffer(plan, g),
    cur = plan.split;
  if (!o || !cur) return null;
  const seen = JSON.stringify([cur.id, cur.weekdays]),
    was = o.was;
  return {
    id: 'cardio:goal:split',
    kind: 'cardio',
    title: o.title,
    body: o.body,
    sig: `split:${g.date ?? ''}:${was.id}:${was.weekdays.join('')}`,
    label: 'Switch back',
    done: `${o.name} is back`,
    keep: o.keep,
    accept: (st: State): Accepted | Refused => {
      const now = loadExercise(st.cfg.exercise).plan?.split;
      if (!now || JSON.stringify([now.id, now.weekdays]) !== seen) return changed;
      const r = switchBack(st.cfg, was, st.today, st.record);
      if (!r.ok) return changed;
      const before = st.cfg as Cfg & { history?: unknown };
      return {
        ok: true,
        cfg: r.cfg,
        store: st.store,
        undo: {
          cfg: {
            exercise: structuredClone(before.exercise ?? null),
            history: structuredClone(before.history ?? null),
            schedule: structuredClone(before.schedule),
            workouts: structuredClone(before.workouts),
            order: [...before.order],
            retired: structuredClone(before.retired),
            settings: structuredClone(before.settings),
          },
          store: structuredClone(st.store),
        },
        touches: { cfg: true, store: false },
      };
    },
  };
}
/** B2: a goal plan's legs clashes, one card for each key run with legs the day before it, on its day, or (a hard run,
 *  with "No hard session the day before legs" on) the day after it, through the C7 card. A long run the day before
 *  legs is only a soft note (Tom, 1 Jan). */
function goalLegsCards(i: CardioCardInput, plan: ExercisePlan, c: CardioPlan, g: Goal): Card[] {
  const legs = new Set(legsInWeek(i.cfg, i.today, plan).map((l) => l.day)),
    act = goalAct(g.dist),
    out: Card[] = [];
  // 6b: a swim plan's sessions don't load the legs.
  if (act === 'swim') return out;
  for (const k of goalKeyDays(g)) {
    const before = (k.day + 6) % 7,
      after = (k.day + 1) % 7,
      cl: Clash | null = legs.has(before)
        ? { kind: 'after-legs', id: `g${k.day}`, day: k.day, other: before, moveTo: null, canEase: false }
        : legs.has(k.day)
          ? { kind: 'legs-same-day', id: `g${k.day}`, day: k.day, other: k.day, moveTo: null, canEase: false }
          : !k.long && c.noHardBeforeLegs && legs.has(after)
            ? { kind: 'before-legs', id: `g${k.day}`, day: k.day, other: after, moveTo: null, canEase: false }
            : null;
    if (!cl) continue;
    const s: CardioSession = { id: cl.id, day: k.day, act, type: k.long ? 'long' : 'tempo' },
      card = legsCard(i, plan, c, cl, s, k.name);
    if (card) out.push(card);
  }
  return out;
}
/** H2: "You can set up an event now", and the one sig it ever has (so a dismissal is for good). */
const EVENT_CARD = 'cardio:rw:event',
  EVENT_SIG = 'ready';
/** Review of H2: a goal plan started answers "You can set up an event now" (as Got it does), however it was set up, so
 *  stopping the plan later never brings the card back. The state as it was when already answered. */
export function eventAnswered(c: Cfg): Cfg {
  const store = loadCoach(c.coach) ?? emptyStore();
  if (store.dismissed[EVENT_CARD] === EVENT_SIG) return c;
  const next = structuredClone(c);
  next.coach = saveCoach({ ...store, dismissed: { ...store.dismissed, [EVENT_CARD]: EVENT_SIG } });
  return next;
}
const timesWord = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${numWord(n)} times`);
/**
 * Running batch 2: the run/walk ladder's cards. After three sessions on a stage (three more after a "Stay"), "Stay on
 * stage N" and the next stage as equal buttons (Q1); in an easier week the ladder holds its stage, so nothing is
 * offered. After a gap, a stage back (the stay-put option is "Not now"). After three sessions on stage 12, what next.
 */
function runWalkCards(i: CardioCardInput, _plan: ExercisePlan, c: CardioPlan, easier: boolean): Card[] {
  const rw = c.rw;
  // C9: a suggested week's runs are all run/walk sessions while on the ladder.
  if (!rw || !onRunWalk(c)) return [];
  const days = (i.rwDays ?? []).filter((d) => d <= i.today),
    done = doneOnStage(rw, days, i.today),
    seen = JSON.stringify(c),
    out: Card[] = [];
  // The gap counts from the last session on this stage: moving stage (the card, or by hand) answers it (review #1).
  const last = [...days].sort().at(-1) ?? null,
    back = gapOffer(rw.stage, last && last < i.today && last >= rw.since ? last : null, i.today);
  if (back != null && last) {
    const weeks = Math.round(diffD(i.today, last) / 7);
    out.push({
      id: 'cardio:rw:gap',
      kind: 'cardio',
      title: 'Back a stage?',
      body: `It’s been about ${weeks <= 1 ? 'a week' : `${numWord(weeks)} weeks`} since your last run. Start back at stage ${back}?`,
      sig: `gap:${last}:${back}`,
      label: `Start at stage ${back}`,
      accept: acceptPlan(seen, (x) => (x.rw ? { ...x, rw: toStage(x.rw, back, i.today) } : null)),
    });
  } else if (finished(rw, done)) {
    const as30 = (x: CardioSession, keep: boolean): CardioSession => {
      const { rw: _r, ...rest } = x;
      return { ...rest, type: 'easy', mins: 30, ...(keep ? { keep: true as const } : {}) };
    };
    out.push({
      id: 'cardio:rw:done',
      kind: 'cardio',
      title: 'Stage 12 done',
      body: 'You’ve run 30 minutes three times. What next? Keep your 30-minute runs, let one build towards 5 km, or train for something.',
      sig: `done:${rw.since}`,
      label: 'Keep 30-minute runs',
      accept: acceptPlan(seen, (x) => {
        const { rw: _r, ...rest } = x;
        return { ...rest, fixed: x.fixed.map((s) => (s.rw ? as30(s, true) : structuredClone(s))) };
      }),
      alt: {
        label: 'Build one run',
        accept: acceptPlan(seen, (x) => {
          const { rw: _r, ...rest } = x;
          let first = true;
          return {
            ...rest,
            fixed: x.fixed.map((s) => {
              if (!s.rw) return structuredClone(s);
              const out = as30(s, !first);
              first = false;
              return out;
            }),
          };
        }),
      },
      // Race plans 6a (A): the third equal choice opens Train for something.
      link: { label: 'Train for something', open: 'goal' },
    });
  } else if (offerNext(rw, done, easier)) {
    const next = rw.stage + 1;
    out.push({
      id: 'cardio:rw:next',
      kind: 'cardio',
      title: 'Next stage?',
      body: `You’ve done ${stageName(rw.stage).toLowerCase()} ${timesWord(done)}. What next?`,
      sig: `next:${rw.stage}:${rw.since}:${rw.stayed ?? 0}`,
      label: `Go to stage ${next}`,
      accept: acceptPlan(seen, (x) => (x.rw ? { ...x, rw: toStage(x.rw, next, i.today) } : null)),
      alt: {
        label: rw.stage ? `Stay on stage ${rw.stage}` : 'Keep walking',
        accept: acceptPlan(seen, (x) => (x.rw ? { ...x, rw: { ...x.rw, stayed: done } } : null)),
      },
    });
  }
  // H2 (audit, 30 Dec): Train for something starts from a MIN_FROM-minute long run, so it isn't offered below that
  // (cardio.ts eventsLater). Once a session on a stage with a run that long is done (or the stage is past the first
  // such one), a card says so, once: the same sig every time, so dismissing it keeps it away for good. Not with a gap
  // card (a stage back is offered), nor with "Stage 12 done" (it has Train for something itself). Not when the event
  // was on offer all along (review of H2): "About 20 minutes" started on stage 10, or a ride, swim or row is planned.
  const run = longestRun(rw.stage);
  if (
    back == null &&
    !finished(rw, done) &&
    run >= MIN_FROM &&
    (done > 0 || longestRun(rw.stage - 1) >= MIN_FROM) &&
    c.runAns !== '20' &&
    !plansOtherEvent(c)
  )
    out.push({
      id: EVENT_CARD,
      kind: 'cardio',
      title: 'You can set up an event now',
      body: `Your run/walk sessions have a run of ${run} minutes.`,
      sig: EVENT_SIG,
      accept: () => changed,
      note: true,
      link: { label: 'Set up an event', open: 'goal' },
    });
  return out.filter((x) => i.store.dismissed[x.id] !== x.sig);
}
/** The words for a fixed session longer than the cap (cardio.ts capOf; research §6, [17]), with
 *  the usual next step (R36: never "safe" or "safer"). */
export const bigJump = (next: string): string =>
  `This is a big jump from your longest recent session. The usual next step is ${next}.`;
