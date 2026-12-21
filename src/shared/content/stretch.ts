// Stretch at the end of sessions (yoga batch C, owner 19 Dec: recommended answers Q9 and Q10). Four after-session
// routines, fixed and the same for everyone: After a run · After a ride or row · After legs · After upper body. Five
// stretches each, from the positions' library, held 30 seconds at a mild pull: 5 minutes is one hold a side (a stretch
// done on both sides at once holds 60 s), 10 minutes is two. The research (section 5): stretching after a session is
// for range of motion and nothing else shown, so nothing here says more; nothing is required, and no held-stretch
// routine is ever placed before a session (a hold opened just before one is 30 s at most). A session is matched to its
// routine by what it trains; a yoga or pilates class has none (it already held positions); anything else is the
// person's pick. The week's minutes per area are worked out from the planned sessions at the size chosen: a plain
// figure, never a log and never with a target (the research: the dose is a weekly total and stops paying past about
// 10 minutes a muscle, so the app says the number and nothing about it).
import { EXERCISES } from '../model/library.ts';
import { LEG_PATTERNS } from '../model/goalplan.ts';
import type { PoseKind } from './poses.ts';
import { type Routine, type Step, stepsOf } from './routines.ts';

export type AfterId = 'run' | 'ride' | 'legs' | 'upper';
export type StretchSize = 5 | 10;
export interface After {
  id: AfterId;
  name: string;
  /** Five stretches in order; `secs` 60 for one done on both sides at once. */
  steps: { pose: string; secs?: number }[];
}

export const AFTER: readonly After[] = [
  {
    id: 'run',
    name: 'After a run',
    steps: [
      { pose: 'calfwall' },
      { pose: 'hamlying' },
      { pose: 'quadchair' },
      { pose: 'sidelunge' },
      { pose: 'buttock' },
    ],
  },
  {
    id: 'ride',
    name: 'After a ride or row',
    steps: [
      { pose: 'lowlunge' },
      { pose: 'quadchair' },
      { pose: 'hamlying' },
      { pose: 'buttock' },
      { pose: 'chest', secs: 60 },
    ],
  },
  {
    id: 'legs',
    name: 'After legs',
    steps: [
      { pose: 'lowlunge' },
      { pose: 'hamlying' },
      { pose: 'buttock' },
      { pose: 'sidelunge' },
      { pose: 'calfwall' },
    ],
  },
  {
    id: 'upper',
    name: 'After upper body',
    steps: [
      { pose: 'chest', secs: 60 },
      { pose: 'armacross' },
      { pose: 'elbowup' },
      { pose: 'sidebend' },
      { pose: 'child', secs: 60 },
    ],
  },
];
export const afterFor = (id: string): After | null => AFTER.find((a) => a.id === id) ?? null;
/** The longest hold shown when a session is coming up (the research: over 60 s on a muscle before strength or speed
 *  work costs a little; the agreed line is 30 s a hold). */
export const CAP = 30;

/** As a routine, so "Anything to leave out?" swaps or leaves out exactly as it does in the yoga routines. */
const asRoutine = (a: After): Routine => ({
  id: a.id,
  kind: 'stretch',
  name: a.name,
  minutes: 5,
  when: '',
  steps: a.steps,
});

/** The steps as done: each two-sided stretch right then left (twice over at 10 minutes), what was swapped or left out
 *  in one line each, and every hold 30 s at most when `cap` (a session is coming up). */
export function stretchSteps(
  a: After,
  size: StretchSize,
  leave: readonly PoseKind[] = [],
  cap = false,
): { steps: Step[]; notes: string[] } {
  const { steps, notes } = stepsOf(asRoutine(a), leave),
    out: Step[] = [];
  // A stretch's steps (its sides) in a row; at 10 minutes the group is done twice.
  for (let i = 0; i < steps.length; ) {
    const pose = steps[i]?.pose;
    let j = i;
    while (j < steps.length && steps[j]?.pose === pose) j++;
    const group = steps.slice(i, j);
    for (let n = 0; n < (size === 10 ? 2 : 1); n++) out.push(...group.map((s) => ({ ...s })));
    i = j;
  }
  return { steps: cap ? out.map((s) => ({ ...s, secs: Math.min(s.secs, CAP) })) : out, notes };
}

/** A gym workout's routine, by what its lifts train: three in five or more leg lifts is legs, a quarter or less is
 *  upper body; a mix (a full-body day) is left to the person. Lifts the library doesn't know aren't counted. */
export function afterForWorkout(items: readonly { id: string }[]): AfterId | null {
  const known = items
    .map((e) => (Object.hasOwn(EXERCISES, e.id) ? EXERCISES[e.id]?.pattern : undefined))
    .filter((p): p is NonNullable<typeof p> => !!p && p !== 'trunk');
  if (!known.length) return null;
  const legs = known.filter((p) => LEG_PATTERNS.has(p)).length / known.length;
  return legs >= 0.6 ? 'legs' : legs <= 0.25 ? 'upper' : null;
}
/** A cardio session's routine: a run; a ride, row or spin class. A yoga or pilates class has no stretch step ('none').
 *  Anything else (a swim, a walk, another class) is the person's pick (null). */
export function afterForCardio(s: { act: string; cls?: string | undefined }): AfterId | 'none' | null {
  if (s.act === 'run') return 'run';
  if (s.act === 'cycle' || s.act === 'row') return 'ride';
  if (s.act === 'class') return s.cls === 'spin' ? 'ride' : s.cls === 'yoga' || s.cls === 'pilates' ? 'none' : null;
  return null;
}

/** Each position's area, for the week's minutes (the routines' stretches and the positions they can be swapped for). */
const AREA: Readonly<Record<string, string>> = {
  calfwall: 'Calves',
  hamlying: 'Hamstrings',
  seatfold: 'Hamstrings',
  hamstep: 'Hamstrings',
  halffold: 'Hamstrings',
  quadchair: 'Fronts of thighs',
  quad: 'Fronts of thighs',
  sidelunge: 'Inner thighs',
  butterfly: 'Inner thighs',
  buttock: 'Buttocks',
  kneehug: 'Buttocks',
  lowlunge: 'Fronts of hips',
  highlunge: 'Fronts of hips',
  child: 'Hips',
  chest: 'Chest',
  armacross: 'Shoulders',
  elbowup: 'Backs of arms',
  sidebend: 'Sides',
};
const AREAS = [
  'Calves',
  'Hamstrings',
  'Fronts of thighs',
  'Inner thighs',
  'Buttocks',
  'Fronts of hips',
  'Hips',
  'Chest',
  'Shoulders',
  'Backs of arms',
  'Sides',
] as const;

/** The seconds a week on each area (each side), from the week's sessions' routines at the size chosen, with what is
 *  left out taken out. Only areas with time, in a fixed order. */
export function areaWeek(
  sessions: readonly AfterId[],
  size: StretchSize,
  leave: readonly PoseKind[] = [],
): { area: string; secs: number }[] {
  const by = new Map<string, number>();
  for (const id of sessions) {
    const a = afterFor(id);
    if (!a) continue;
    // One side's holds (a stretch done on both sides at once counts whole).
    for (const s of stretchSteps(a, size, leave).steps) {
      const area = AREA[s.pose];
      if (area && s.side !== 'left') by.set(area, (by.get(area) ?? 0) + s.secs);
    }
  }
  return AREAS.filter((x) => (by.get(x) ?? 0) > 0).map((area) => ({ area, secs: by.get(area) ?? 0 }));
}
/** "About 30 s", "About 1½ min": seconds under a minute, then minutes to the nearest half. The number and its unit
 *  never part on a narrow screen (a no-break space). */
export function minsWords(secs: number): string {
  if (secs < 60) return `About ${secs}\u00a0s`;
  const half = Math.round(secs / 30) / 2,
    whole = Math.floor(half);
  return `About ${half % 1 ? `${whole}½` : whole}\u00a0min`;
}
