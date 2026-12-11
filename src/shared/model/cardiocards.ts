// Phase L4, the cardio plan's suggestions as the coach's cards (coach.ts Card): the trainer suggests and the person
// accepts with one tap; nothing changes by itself (owner's decision, 8 Dec). A clash card offers to move the session
// (its label says where) or to make it easy (`alt`), and "Not now" keeps things as they are until something changes.
// Each accept hands back the plan changed from today through Phase I's dated history (state.record), with an Undo that
// puts back the exercise plan and the history as they were. Kind words in UK English; conventions are "a common
// approach". General guidance for healthy adults, not personal advice.
import { dayFull, dayName } from './dates.ts';
import {
  type CardioPlan,
  type CardioSession,
  type Clash,
  clashes,
  easeFixed,
  type Longest,
  longStep,
  moveFixed,
  sessionName,
} from './cardio.ts';
import type { Accepted, Card, CoachStore, Refused, State } from './coach.ts';
import { type ExercisePlan, loadExercise } from './exercise.ts';
import { cardioCalendar, cardioWeek, legsDays } from './exerciseplan.ts';
import type { Cfg } from './types.ts';

const changed: Refused = { ok: false, reason: 'changed', problem: 'That has changed since. Have another look.' };
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
const noun = (s: Pick<CardioSession, 'act'>): string =>
  ({ run: 'run', cycle: 'ride', swim: 'swim', row: 'row', class: 'session' })[s.act];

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

/** The words for a clash. */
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
      body: `${name} ${rel} ${/^[aeiou]/.test(o) ? 'an' : 'a'} ${o} is tough to recover from. ${ask}`.trim(),
    };
  }
  if (cl.kind === 'before-legs')
    return {
      title: `${name} the day before legs`,
      body: `A hard session the day before heavy legs makes both harder to recover from. ${ask}`.trim(),
    };
  if (cl.kind === 'after-legs')
    return {
      title: `${name} the day after legs`,
      body: `Your legs are still tired the day after heavy legs, so ${lower(name)} on ${day} is harder than it needs to be. ${ask}`.trim(),
    };
  return {
    title: `Keep 3 hours between ${lower(name)} and legs`,
    body: `${name} and heavy legs on ${day} are less than 3 hours apart. A common approach is at least 3 hours apart, or different days.`,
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
}
/** The cardio plan's cards now: a clash for each fixed session that breaks a rule, and the long session's step after
 *  each block. Dismissed cards stay away while what they were worked out from is the same. */
export function cardioCards(i: CardioCardInput): Card[] {
  const cur = cardioIn(i.cfg);
  if (!cur) return [];
  const out: Card[] = [];
  for (const cl of clashes(cur.cardio, legsDays(cur.plan))) {
    const s = cur.cardio.fixed.find((x) => x.id === cl.id);
    if (!s) continue;
    const other = cl.otherId ? cur.cardio.fixed.find((x) => x.id === cl.otherId) : undefined,
      seen = JSON.stringify(s),
      w = words(cl, s, other),
      move = cl.moveTo != null ? acceptWith(s.id, seen, (c) => moveFixed(c, s.id, cl.moveTo as number)) : null,
      ease = cl.canEase ? acceptWith(s.id, seen, (c) => easeFixed(c, s.id)) : null;
    const base = {
      id: `cardio:${cl.kind}:${s.id}`,
      kind: 'cardio' as const,
      title: w.title,
      body: w.body,
      sig: `${cl.kind}:${s.day}:${s.act}:${s.type}:${s.cls ?? ''}:${cl.other}:${cl.moveTo ?? ''}`,
    };
    if (cl.kind === 'too-close' || (!move && !ease)) out.push({ ...base, accept: () => changed, note: true });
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
  // On the plan's calendar (the gym split's, when there is one), as the week reads it (r1 #9).
  const step = longStep(cardioCalendar(cur.plan) ?? cur.cardio, i.today, i.longest, i.ceiling);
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
/** The words for a fixed session more than 10% longer than the longest in the last 30 days (research §6, [17]). */
export const BIG_JUMP = 'This is a big jump from your longest recent session. A smaller step is usually safer.';
