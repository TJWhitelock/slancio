// Meditate techniques (yoga and meditation batch B, owner 19 Dec: recommended answers Q5 to Q8). An optional "Pick a
// technique" on the Meditate habit, six of them, most anchored first; each is a few plain steps read before Start, at
// 2, 5 or 10 minutes (the research: no technique has been shown best, so the list is in a fixed order and none is
// marked). A plain tick stays valid. Slow breathing has four counts, "Even: in 5, out 5" first (the NHS exercise counts
// to five in and out, with no holds) and box fourth, 2 or 5 minutes only, never shown first. Wind-down is read, then
// done: no timer. Nothing here says what a practice does for you: no stress, sleep, focus or healing words (the
// agreed rule: "A few quiet minutes"). Text written for the app, after section 4 of the reference, with the fact-
// check's changes ("Let each part rest", "If you drift, fine").

export type TechId = 'count' | 'slow' | 'scan' | 'sit' | 'walk' | 'winddown';
export interface Technique {
  id: TechId;
  name: string;
  /** One line under the name on the card, and on screen while it runs. */
  line: string;
  /** A short line under the name in the list, when it needs one. */
  meta?: string;
  /** Three to five steps, read before Start. */
  steps: string[];
  /** The one "if" line: what to do instead. */
  ifLine: string;
  /** Run with the timer (all but Wind-down, which is read, then done). */
  timed: boolean;
  /** Slow breathing: the breath pacer and its counts. */
  pacer?: true;
  /** Body scan: the part of the body to be on, as a word. */
  scan?: true;
}

export const TECHNIQUES: readonly Technique[] = [
  {
    id: 'count',
    name: 'Count the breath',
    line: 'Count your out-breaths, one to five, and start again.',
    steps: [
      'Sit comfortably. Close your eyes or rest them on one spot.',
      'Breathe as you normally do.',
      'Count each out-breath: one, two, up to five. Then back to one.',
      'Lost count? Everyone does. Start again at one.',
    ],
    ifLine: 'If watching your breath feels uncomfortable, count slow taps of a finger instead.',
    timed: true,
  },
  {
    id: 'slow',
    name: 'Slow breathing',
    line: 'Breathe in and out with the guide.',
    meta: 'Even 5·5 · Easier 4·4 · 4·6 · Box',
    steps: [
      'Sit, stand or lie down.',
      'Breathe in gently as the circle grows.',
      'Breathe out gently as it shrinks.',
      'Keep it soft. Slow, not big.',
    ],
    ifLine: 'If you feel light-headed or tingly, breathe normally. Try the easier count next time.',
    timed: true,
    pacer: true,
  },
  {
    id: 'scan',
    name: 'Body scan',
    line: 'Move your attention slowly from your feet to your head.',
    steps: [
      'Lie on your back or sit. Let your hands rest.',
      'Start at your feet. Notice what is there: warm, cool, heavy, nothing much.',
      'Move up when you are ready: legs, hips, belly, chest, hands, shoulders, face.',
      'You are only noticing. Nothing needs to change.',
      'Mind elsewhere? Come back to the part you were on.',
    ],
    ifLine: 'Skip any part you would rather leave.',
    timed: true,
    scan: true,
  },
  {
    id: 'sit',
    name: 'Just sit',
    line: 'Sit and feel your breathing. Come back when you drift.',
    steps: [
      'Sit upright but easy. Eyes closed or lowered.',
      'Find where you feel your breath most: nose, chest or belly.',
      'Rest your attention there. Let the breath do what it does.',
      'You will drift. Noticing that you have is the practice. Come back.',
    ],
    ifLine: 'Eyes open is fine. So is feeling your feet on the floor instead.',
    timed: true,
  },
  {
    id: 'walk',
    name: 'Slow walk',
    line: 'Walk slowly and feel your feet.',
    steps: [
      'Pick a short line indoors, or a quiet path.',
      'Stand a moment. Feel your weight in both feet.',
      'Walk slowly. Notice each foot lift, move and land.',
      'At the end, stop, turn, go again.',
    ],
    ifLine: 'Outdoors, keep your eyes up. Phone in your pocket.',
    timed: true,
  },
  {
    id: 'winddown',
    name: 'Wind-down',
    line: 'A few quiet minutes. Read this, then put your phone down.',
    meta: 'Read it, then put the phone down',
    steps: [
      'Lights low. Lie down or sit.',
      'For a minute or two, breathe in for four and out for six. Count in your head.',
      'Let your breathing go back to normal.',
      'Move your attention up your body, feet to face. Let each part rest.',
      'If you drift, fine. Either way you have had a quiet few minutes.',
    ],
    ifLine: 'Nothing to get right, and nothing to finish.',
    timed: false,
  },
];

export const techniqueFor = (id: string): Technique | null => TECHNIQUES.find((t) => t.id === id) ?? null;

/** The sizes offered (the agreed rule: 2, 5 and 10 minutes; the app never offers more). */
export const SIZES = [2, 5, 10] as const;

export type Breath = 'In' | 'Out' | 'Hold';
export interface Pattern {
  id: 'even' | 'easier' | 'longer' | 'box';
  label: string;
  /** Read out once at the start ("Breathe in for 5, out for 5"), not on every breath. */
  say: string;
  /** Each part of one breath, in seconds. */
  phases: { w: Breath; s: number }[];
  /** A line shown while the pattern is picked. */
  note?: string;
  /** Box: 2 or 5 minutes only. */
  sizes?: readonly number[];
}

/** Slow breathing's counts (Q6): shown in this order, none picked. Box is never first and never longer than 5 minutes. */
export const PATTERNS: readonly Pattern[] = [
  {
    id: 'even',
    label: 'Even: in 5, out 5',
    say: 'Breathe in for 5, out for 5',
    phases: [
      { w: 'In', s: 5 },
      { w: 'Out', s: 5 },
    ],
  },
  {
    id: 'easier',
    label: 'Easier: in 4, out 4',
    say: 'Breathe in for 4, out for 4',
    phases: [
      { w: 'In', s: 4 },
      { w: 'Out', s: 4 },
    ],
  },
  {
    id: 'longer',
    label: 'Longer out: in 4, out 6',
    say: 'Breathe in for 4, out for 6',
    phases: [
      { w: 'In', s: 4 },
      { w: 'Out', s: 6 },
    ],
  },
  {
    id: 'box',
    label: 'Box: in 3, hold 3, out 3, hold 3',
    say: 'Breathe in for 3, hold for 3, out for 3, hold for 3',
    phases: [
      { w: 'In', s: 3 },
      { w: 'Hold', s: 3 },
      { w: 'Out', s: 3 },
      { w: 'Hold', s: 3 },
    ],
    note: 'Sit upright for this one. Hold gently, throat and shoulders soft. If a hold feels like a strain, breathe normally.',
    sizes: [2, 5],
  },
];

export const patternFor = (id: string): Pattern | null => PATTERNS.find((p) => p.id === id) ?? null;

/** The sizes a technique offers, with a breathing count when one is picked. */
export const sizesFor = (t: Technique, p?: Pattern | null): readonly number[] =>
  t.timed ? (t.pacer && p?.sizes ? p.sizes : SIZES) : [];

const cycle = (p: Pattern): number => p.phases.reduce((n, x) => n + x.s, 0);

/** The practice's length in seconds: with a pacer, rounded up to whole breaths, so it ends on an out-breath. */
export function practiceSecs(mins: number, p?: Pattern | null): number {
  const s = Math.round(mins * 60);
  if (!p) return s;
  const c = cycle(p);
  return Math.ceil(s / c) * c;
}

/** Where the breath is `t` seconds in: the word, the count (1 up to the part's length) and the part's length. */
export function breathAt(p: Pattern, t: number): { w: Breath; n: number; s: number } {
  let x = Math.max(0, Math.floor(t)) % cycle(p);
  for (const ph of p.phases) {
    if (x < ph.s) return { w: ph.w, n: x + 1, s: ph.s };
    x -= ph.s;
  }
  const first = p.phases[0] ?? { w: 'In' as const, s: 1 };
  return { w: first.w, n: 1, s: first.s };
}

/** The ring's move `t` seconds in: grow on In, shrink on Out, and a hold stays where the part before it left it, full
 *  after In and empty after Out (review: box's first hold shrank it). */
export function ringAt(p: Pattern, t: number): 'grow' | 'shrink' | 'holdFull' | 'holdEmpty' {
  let x = Math.max(0, Math.floor(t)) % cycle(p),
    prev: Breath = p.phases.at(-1)?.w ?? 'Out';
  for (const ph of p.phases) {
    if (x < ph.s) {
      if (ph.w === 'In') return 'grow';
      if (ph.w === 'Out') return 'shrink';
      return prev === 'In' ? 'holdFull' : 'holdEmpty';
    }
    x -= ph.s;
    prev = ph.w;
  }
  return 'grow';
}

/** The lead-in before a practice starts, in seconds (the research: "Settle in", 10 seconds). */
export const SETTLE = 10;

/**
 * Where a practice is, `el` seconds after Start: settling in (its seconds left), on (seconds left, seconds in), or done.
 * Never below 0: a phone that was out of view past the end just shows the end.
 */
export function practiceAt(el: number, total: number): { k: 'settle' | 'on' | 'done'; left: number; at: number } {
  const e = Math.max(0, el);
  if (e < SETTLE) return { k: 'settle', left: Math.ceil(SETTLE - e), at: 0 };
  const at = Math.min(total, Math.floor(e - SETTLE));
  return at >= total ? { k: 'done', left: 0, at: total } : { k: 'on', left: total - at, at };
}

/** Body scan's stops, feet to face (the research: three for 2 minutes, seven for 5 and 10). */
const SCAN_SHORT = ['Feet and legs', 'Hips, belly and chest', 'Hands, shoulders and face'] as const;
const SCAN_LONG = ['Feet', 'Legs', 'Hips', 'Belly and chest', 'Hands and arms', 'Shoulders and neck', 'Face'] as const;
/** The part to be on, `at` seconds into a body scan of `mins` minutes: the time split evenly across the stops. */
export function scanPart(mins: number, at: number): string {
  const parts: readonly string[] = mins <= 2 ? SCAN_SHORT : SCAN_LONG,
    i = Math.floor((Math.max(0, at) / Math.max(1, mins * 60)) * parts.length);
  return parts[Math.min(parts.length - 1, i)] ?? '';
}
