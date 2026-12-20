// Set-up rework C16 (Fable's M8; the approved mockup, screen 14): "Back after 3 months or more" is never moved on by
// the app. Once 8 or more weeks since the split started have a logged workout, one card asks whether it still fits,
// with Some and Keep shown equal; taking it rebuilds the workouts at Some on the same days (the swaps made go, and the
// card says so). Never applied without a tap; once per split. Apart from coach.ts so it can rebuild the split.
import type { Accepted, Card, CoachInput, Refused, State } from './coach.ts';
import { wkStart } from './dates.ts';
import { chooseSplit, exerciseOf, exerciseOn } from './exerciseplan.ts';
import type { Cfg, Day } from './types.ts';

/** Weeks with a logged workout before the card is shown. */
export const BACK_WEEKS = 8;
const changed: Refused = { ok: false, reason: 'changed', problem: 'That has changed since. Have another look.' };
/** A workout logged that day: finished, or a set with reps. */
const logged = (d: Day | null | undefined): boolean =>
  !!d?.gym && (!!d.gym.done || Object.values(d.gym.sets ?? {}).some((xs) => xs?.some((x) => (x?.r ?? 0) > 0)));

/** "Still back after a break?" (C16), or nothing. */
export function stillBack(i: Pick<CoachInput, 'cfg' | 'days' | 'dayOf' | 'today' | 'store'>): Card[] {
  // The split in place today, as dated (review of C12–C16): a change from a later week leaves today's card as it was.
  const sp = exerciseOn(i.cfg, i.today)?.split;
  // Ready-made splits only: "Your own" was picked by the person and isn't rebuilt by a level.
  if (!sp || sp.id === 'own' || sp.level !== 'back') return [];
  const weeks = new Set(i.days.filter((d) => d >= sp.from && d <= i.today && logged(i.dayOf(d))).map((d) => wkStart(d)))
    .size;
  if (weeks < BACK_WEEKS) return [];
  const seen = JSON.stringify(sp),
    card: Card = {
      id: 'back:still',
      kind: 'sets',
      title: 'Still back after a break?',
      body: `${weeks} weeks of workouts logged at Back after 3 months or more. Changing to Some rebuilds your workouts; swaps you made go.`,
      // Once per split: put away with Keep, it stays away while this split is in place.
      sig: `${sp.id}:${sp.from}`,
      label: 'Some',
      keep: 'Keep',
      done: 'Experience: Some',
      accept: (st: State): Accepted | Refused => {
        const now = exerciseOf(st.cfg).plan?.split;
        if (!now || JSON.stringify(now) !== seen) return changed;
        const r = chooseSplit(st.cfg, { id: now.id, level: 'some', weekdays: [...now.weekdays] }, st.today);
        if (!r.ok) return changed;
        const next: Cfg = r.cfg;
        if (next.trainer && typeof next.trainer === 'object')
          next.trainer = { ...(next.trainer as Record<string, unknown>), level: 'some' };
        const before = st.cfg as Cfg & { history?: unknown };
        return {
          ok: true,
          cfg: next,
          store: st.store,
          undo: {
            cfg: {
              workouts: structuredClone(before.workouts),
              order: [...before.order],
              retired: structuredClone(before.retired),
              settings: { lifts: before.settings.lifts, progPlace: before.settings.progPlace },
              history: structuredClone(before.history ?? null),
              exercise: structuredClone(before.exercise ?? null),
              trainer: structuredClone(before.trainer ?? null),
            },
            store: structuredClone(st.store),
          },
          touches: { cfg: true, store: false },
        };
      },
    };
  return i.store.dismissed[card.id] === card.sig ? [] : [card];
}
