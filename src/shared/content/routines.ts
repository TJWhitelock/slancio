// Ready-made routines (yoga batch A, owner 19 Dec: recommended answers). The agreed rule changes from "no app-composed
// flows" to "ready-made routines": a small fixed set, the same for everyone, chosen by the owner, never built or changed
// from anyone's data, never offered for pain, and no flowing sequences (each step is a position held still). The only
// change a person makes is "Anything to leave out?": a position of a kind they leave out is swapped for a fixed easier
// one, or skipped, and the routine says so in one plain line.
import { type PoseKind, positionFor } from './poses.ts';

export type RoutineKind = 'yoga' | 'stretch';
export interface Routine {
  id: string;
  kind: RoutineKind;
  name: string;
  /** The minutes it says it takes (the holds and the changes between them, worked out in `minutesOf`). */
  minutes: number;
  /** One line on when it fits. */
  when: string;
  /** Before bed is floor only: no swap may stand someone up. */
  floorOnly?: true;
  /** Positions in order; a two-sided one is done right then left. `secs` is the hold, 30 when left out. */
  steps: { pose: string; secs?: number }[];
}

/** A step as the player shows it. */
export interface Step {
  pose: string;
  secs: number;
  side?: 'right' | 'left';
}

/** Each hold is 30 seconds ("about 5 slow breaths"), with about 10 seconds to move between positions. */
export const HOLD = 30;
export const CHANGE = 10;

const s = (pose: string, secs?: number): { pose: string; secs?: number } => (secs ? { pose, secs } : { pose });

const R: Routine[] = [
  {
    id: 'standing',
    kind: 'yoga',
    name: 'Standing',
    minutes: 5,
    when: 'Any time you have five minutes and a bit of space.',
    steps: [s('standtall'), s('sidebend'), s('halffold'), s('warrior2'), s('treetoes')],
  },
  {
    id: 'desk',
    kind: 'yoga',
    name: 'At a desk or chair',
    minutes: 5,
    when: 'In a break from sitting, with a chair to hand.',
    steps: [s('seatside'), s('chest'), s('kneehug'), s('calfwall')],
  },
  {
    id: 'floor',
    kind: 'yoga',
    name: 'On the floor',
    minutes: 10,
    when: 'With a mat or a rug and ten minutes.',
    steps: [
      s('easysit'),
      s('child'),
      s('sphinx'),
      s('lowlunge'),
      s('dog'),
      s('seatfold'),
      s('butterfly'),
      s('bridge'),
      s('kneeschest'),
      s('hamlying'),
      s('rest', 90),
    ],
  },
  {
    id: 'afterrun',
    kind: 'yoga',
    name: 'After a run',
    minutes: 10,
    when: 'After a run or a walk, once you’ve got your breath back.',
    steps: [
      s('calfwall'),
      s('quadchair'),
      s('hamstep'),
      s('lowlunge'),
      s('dog'),
      s('child'),
      s('butterfly'),
      s('kneeschest'),
      s('rest', 90),
    ],
  },
  {
    id: 'afterlift',
    kind: 'yoga',
    name: 'After lifting',
    minutes: 10,
    when: 'At the end of a gym session.',
    steps: [
      s('chest'),
      s('sidebend'),
      s('child'),
      s('sphinx'),
      s('lowlunge'),
      s('dog'),
      s('seatfold'),
      s('butterfly'),
      s('hamlying'),
      s('rest', 90),
    ],
  },
  {
    id: 'bed',
    kind: 'yoga',
    name: 'Before bed',
    minutes: 10,
    when: 'In the evening, all on the floor.',
    floorOnly: true,
    steps: [
      s('easysit'),
      s('child'),
      s('lowlunge'),
      s('seatfold'),
      s('butterfly'),
      s('kneeschest'),
      s('hamlying'),
      s('wall', 90),
      s('rest', 120),
    ],
  },
  {
    id: 'whole',
    kind: 'yoga',
    name: 'Whole body',
    minutes: 20,
    when: 'When you have twenty minutes and a mat.',
    steps: [
      s('standtall'),
      s('sidebend'),
      s('halffold'),
      s('warrior2'),
      s('chairpose'),
      s('sidelunge'),
      s('treetoes'),
      s('highlunge'),
      s('calfwall'),
      s('easysit'),
      s('child'),
      s('sphinx'),
      s('lowlunge'),
      s('dog'),
      s('seatfold'),
      s('butterfly'),
      s('bridge'),
      s('kneeschest'),
      s('hamlying'),
      s('rest', 90),
    ],
  },
];

export const ROUTINES: readonly Routine[] = R;
export const routineFor = (id: string): Routine | null => R.find((r) => r.id === id) ?? null;

/** Fixed easier swaps for a left-out kind (Q4): tried in order; the first with nothing left out is used. */
const SWAPS: Readonly<Record<string, readonly string[]>> = {
  fold: ['halffold'],
  dog: ['halffold', 'seatfold'],
  child: ['seatfold'],
  lowlunge: ['highlunge'],
  lowlungeup: ['highlunge'],
  cobra: ['sphinx'],
  hamlying: ['seatfold', 'hamstep'],
  wall: ['butterfly'],
  rest: ['easysit'],
  kneeschest: ['kneehug'],
  buttock: ['kneehug'],
  quad: ['quadchair'],
  tree: ['treetoes'],
};

/** The steps as done, with each two-sided position as two steps, and the lines saying what was swapped or left out. */
export function stepsOf(r: Routine, leave: readonly PoseKind[] = []): { steps: Step[]; notes: string[] } {
  const out: Step[] = [],
    notes: string[] = [],
    ok = (id: string): boolean => {
      const p = positionFor(id);
      return !!p && !p.kinds.some((k) => leave.includes(k)) && (!r.floorOnly || p.place === 'floor');
    };
  // A swap stays in the routine's own places (a floor routine never stands you up) and never repeats a position the
  // routine already has, except as the closing rest (review).
  const places = new Set(r.steps.map((x) => positionFor(x.pose)?.place)),
    used = new Set<string>();
  for (const [n, st] of r.steps.entries()) {
    const p = positionFor(st.pose);
    if (!p) continue;
    let id: string | null = st.pose;
    if (!ok(id)) {
      // The closing rest may repeat an earlier position (Sit tall for Rest on your back).
      const closing = n === r.steps.length - 1,
        later = new Set(r.steps.slice(n + 1).map((x) => x.pose));
      id =
        (SWAPS[st.pose] ?? []).find(
          (x) => ok(x) && places.has(positionFor(x)?.place) && (closing || (!used.has(x) && !later.has(x))),
        ) ?? null;
      const line = id ? `${p.name} is swapped for ${positionFor(id)?.name ?? ''}.` : `${p.name} is left out.`;
      if (!notes.includes(line)) notes.push(line);
    }
    if (id) used.add(id);
    if (!id) continue;
    const q = positionFor(id);
    const secs = st.secs ?? HOLD;
    if (q?.sides) out.push({ pose: id, secs, side: 'right' }, { pose: id, secs, side: 'left' });
    else out.push({ pose: id, secs });
  }
  return { steps: out, notes };
}

/** The minutes a list of steps takes: the holds and a change between each. */
export function minutesOf(steps: readonly Step[]): number {
  const secs = steps.reduce((n, x) => n + x.secs, 0) + Math.max(0, steps.length - 1) * CHANGE;
  return Math.round(secs / 60);
}
