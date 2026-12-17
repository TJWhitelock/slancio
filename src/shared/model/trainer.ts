// Phase K, the trainer's split chooser; since Phase L4 its splits are the prebuilt ones in splits.ts (2 to 6 days,
// Push, pull, legs 3 and 6 and a five-day mix included), not the programme templates. Answers in (days, experience,
// aim, gym or home, things to avoid); out comes a recommended split with a one-sentence reason, and every split as a
// card. Deterministic: the same answers always give the same result (splits.ts splitForDays). The coach's "days
// changed" card is about Pick a programme's programmes, so the old programme rule is kept for it (programmeFor).
// General guidance for healthy adults, not personal advice.
import {
  EXERCISES,
  GYM_ONLY,
  PROGRAMMES,
  buildProgramme,
  type Choice,
  type Length,
  type Level,
  type Place,
} from './programmes.ts';
import {
  type BuildOpts,
  buildSplit,
  SET_BANDS,
  SPLIT_KEYS,
  SPLITS as PREBUILT,
  type SplitKey,
  splitSets,
  splitsForDays,
  splitForDays,
} from './splits.ts';
import type { Exercise } from './types.ts';

/** A prebuilt split (splits.ts), or "Your own". */
export type SplitId = SplitKey | 'own';
export const SPLIT_IDS: readonly SplitId[] = [...SPLIT_KEYS, 'own'];
export type Aim = 'strength' | 'muscle' | 'general';
export interface Answers {
  /** Days a week, 2 to 6. */
  days: number;
  /** How long a session (Phase K). Kept with the answers; the prebuilt splits set their own length (L4). */
  length: Length;
  level: Level;
  aim: Aim;
  place: Place;
  /** Words for things to avoid ("lunges", "overhead"), matched against exercise names. Lower case. */
  avoid: string[];
  /** "Extra glute work" (16 Dec): a switch on any split, within the set caps (splits.ts addGlutes). */
  glutes?: boolean;
}

/** What skipping a day costs and how often each muscle is trained, for each split (exercise research §1.8, in its
 *  words; 16 Dec: facts only, never which split is better, and never "missed"). */
const FACTS: Record<SplitId, { ifSkip: string; perMuscle: string }> = {
  fb1: { ifSkip: "Next week's session picks it up", perMuscle: 'Once a week' },
  fb2: { ifSkip: 'Costs little', perMuscle: 'Twice a week' },
  fb3: { ifSkip: 'Costs little; every muscle comes round again soon', perMuscle: 'Three times a week' },
  ulfb3: { ifSkip: 'The full-body day still covers it', perMuscle: 'Twice a week' },
  ppl3: { ifSkip: 'That group waits until next week', perMuscle: 'Once a week' },
  ul4: { ifSkip: 'That half waits a few days', perMuscle: 'Twice a week' },
  ulppl5: { ifSkip: 'One session waits', perMuscle: 'Twice a week' },
  ppl6: { ifSkip: 'Each muscle still has its other session', perMuscle: 'Twice a week' },
  own: { ifSkip: 'Depends on your workouts', perMuscle: 'Depends on your workouts' },
};
/** How each split works, and its room for cardio (research §1.8 and §3.7 week templates), in a line each. */
const HOW: Record<SplitId, { how: string; cardio: string }> = {
  fb1: { how: 'One full-body workout a week.', cardio: 'Plenty of room for cardio on the other days.' },
  fb2: { how: 'Two full-body workouts, A and B.', cardio: 'Plenty of room for cardio on the days between.' },
  fb3: {
    how: 'Two full-body workouts, A and B, taken in turn.',
    cardio: 'One clear day for a hard cardio session, not the day after legs.',
  },
  ulfb3: {
    how: 'An upper-body day, a lower-body day, then a full-body day.',
    cardio: 'Room for cardio between, with only easy cardio the day after the lower day.',
  },
  ppl3: {
    how: 'Pushing muscles one day, pulling the next, then legs.',
    cardio: 'Room for cardio between, with only easy cardio the day after legs.',
  },
  ul4: {
    how: 'Two upper-body days and two lower-body days.',
    cardio: 'Room for cardio on the days between, easy the day after a lower day.',
  },
  ulppl5: {
    how: 'An upper and a lower day, then push, pull and legs.',
    cardio: 'Little room left for hard cardio.',
  },
  ppl6: { how: 'Push, pull and legs, twice through.', cardio: 'Little room left for cardio.' },
  own: { how: 'You choose the workouts and the days.', cardio: 'Depends on your workouts.' },
};
const nameOf = (id: SplitId): string => (id === 'own' ? 'Your own' : PREBUILT[id].name);

export interface SplitCard {
  id: SplitId;
  name: string;
  /** How it works, in a line. */
  how: string;
  /** Room for cardio, in a line. */
  cardio: string;
  /** Each session's exercises, by name, in order (none for "Your own"). */
  workouts: { name: string; items: string[] }[];
  /** Sessions a week (for "Your own", the days answered). */
  days: number;
  suits: string;
  /** What skipping a day costs. */
  ifSkip: string;
  /** How often each muscle is trained in a week. */
  perMuscle: string;
  /** About how long a session is, in minutes, as the split is built for the person (0 for "Your own"). */
  sessionMins: number;
  /** The session names, in order (none for "Your own"). */
  sessions: string[];
  /** The weekdays the sessions usually fall on (0 Sunday to 6 Saturday). */
  weekdays: number[];
  notes: string[];
  /** Exercises in the split that match the things to avoid, with a swap that works the same muscles, if any. */
  avoid: { n: string; swap: string | null }[];
}
export interface Recommendation {
  pick: SplitId;
  /** The other splits with the same days a week as the pick (Push, pull, legs 3 beside Full body 3). */
  alts: SplitId[];
  reason: string;
  /** Days the split doesn't use, best spent walking or on cardio. */
  extra: number;
  cards: SplitCard[];
}

/* ---------- answers ---------- */
const DEFAULTS: Answers = { days: 3, length: 45, level: 'some', aim: 'general', place: 'gym', avoid: [] };
/** Answers from anywhere (a form, storage), made safe: unknown values take the defaults. */
export function cleanAnswers(raw: unknown): Answers {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>,
    days = typeof r.days === 'number' && Number.isFinite(r.days) ? Math.min(6, Math.max(1, Math.round(r.days))) : 3;
  const avoid = Array.isArray(r.avoid)
    ? [
        ...new Set(
          r.avoid
            .filter((x): x is string => typeof x === 'string')
            .map((x) => x.trim().toLowerCase())
            .filter((x) => x && x.length <= 40),
        ),
      ].slice(0, 20)
    : [];
  return {
    days,
    length: r.length === 30 || r.length === 60 ? r.length : 45,
    level: r.level === 'new' || r.level === 'experienced' ? r.level : 'some',
    aim: r.aim === 'strength' || r.aim === 'muscle' ? r.aim : DEFAULTS.aim,
    place: r.place === 'home' ? 'home' : 'gym',
    avoid,
    ...(r.glutes === true ? { glutes: true } : {}),
  };
}

/* ---------- alternatives ---------- */
export interface Alt {
  id: string;
  n: string;
  step: number;
  u?: 'sec';
  /** Paired only by filling the same slot: it works similar muscles rather than the same ones. */
  similar?: true;
}
let altMap: Map<string, Alt[]> | null = null;
/** Home exercises that are one movement in two forms: a dumbbell Romanian deadlift and its single-leg version are the
 *  same hinge. The only pairs added by hand. */
const SAME_MOVE: readonly [string, string][] = [['dbrdl', 'slrdl']];
/** Slot pairs that aren't close enough to offer: a good morning (hamstrings and lower back) and a single-leg hip
 *  thrust (glutes) only share the back extension's slot. */
const NOT_PAIRED: readonly [string, string][] = [['goodmorning', 'slhipthrust']];
const notPaired = (a: string, b: string): boolean =>
  NOT_PAIRED.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
/**
 * Pairs each gym exercise with the home version the programmes use in the same place in the same session, both ways.
 * Home exercises that fill the same slot (they stand in for the same gym exercise) are paired with each other too, so
 * someone training at home has swaps. That is the only "works the same muscles" data the app has (there are no muscle
 * tags), plus SAME_MOVE.
 */
function buildAlts(): Map<string, Alt[]> {
  const m = new Map<string, Alt[]>();
  const add = (a: Exercise, b: Exercise, similar = false): void => {
    const list = m.get(a.id) ?? [];
    if (!list.some((x) => x.id === b.id))
      list.push({ id: b.id, n: b.n, step: b.step, ...(b.u ? { u: b.u } : {}), ...(similar ? { similar: true } : {}) });
    m.set(a.id, list);
  };
  for (const p of Object.values(PROGRAMMES)) {
    const c: Choice = { id: p.id, lifts: p.sessions.length },
      gym = buildProgramme(c, 60, 'gym'),
      home = buildProgramme(c, 60, 'home');
    if (!gym || !home) continue;
    for (const k of gym.order)
      (gym.workouts[k]?.items ?? []).forEach((g, i) => {
        const h = home.workouts[k]?.items[i];
        if (h && h.id !== g.id) {
          add(g, h);
          add(h, g);
        }
      });
  }
  const byId = new Map<string, Exercise>();
  for (const p of Object.values(PROGRAMMES))
    for (const place of ['gym', 'home'] as const)
      for (const w of Object.values(buildProgramme({ id: p.id, lifts: p.sessions.length }, 60, place)?.workouts ?? {}))
        for (const e of w.items) byId.set(e.id, e);
  // Same slot: everything that stands in for one gym exercise can stand in for each other (copied first, since the
  // lists grow as they are paired).
  for (const [id, list] of [...m].map(([k, v]) => [k, [...v]] as const)) {
    if (!GYM_ONLY.includes(id)) continue;
    for (const a of list)
      for (const b of list) {
        const x = byId.get(a.id),
          y = byId.get(b.id);
        if (x && y && x.id !== y.id && !GYM_ONLY.includes(x.id) && !GYM_ONLY.includes(y.id) && !notPaired(x.id, y.id))
          add(x, y, true);
      }
  }
  // Phase L4: library lifts only the prebuilt splits use (the deadlift, the standing overhead press, the bent-over
  // row) pair with their home version, as the programmes' lifts do.
  for (const [id, e] of Object.entries(EXERCISES)) {
    if (byId.has(id) || !e.home) continue;
    const h = byId.get(e.home) ?? EXERCISES[e.home];
    if (!h) continue;
    const x: Exercise = { id, n: e.n, sets: 3, lo: 8, hi: 12, w: null, step: e.step },
      y: Exercise = byId.get(e.home) ?? { id: e.home, n: h.n, sets: 3, lo: 8, hi: 12, w: null, step: h.step };
    add(x, y);
    add(y, x);
  }
  for (const [a, b] of SAME_MOVE) {
    const x = byId.get(a),
      y = byId.get(b);
    if (x && y) {
      add(x, y);
      add(y, x);
    }
  }
  return m;
}
/** Exercises that can stand in for one, from the programmes' gym and home versions. At home, only those that need no
 *  gym. Empty when there are none. */
export function alternatives(id: string, place: Place = 'gym'): Alt[] {
  altMap ??= buildAlts();
  return (altMap.get(id) ?? []).filter((x) => place === 'gym' || !GYM_ONLY.includes(x.id)).map((x) => ({ ...x }));
}
/** Whether an exercise name matches any of the things to avoid. */
export const avoids = (name: string, avoid: readonly string[]): boolean =>
  avoid.some((w) => w && name.toLowerCase().includes(w.toLowerCase()));

/* ---------- the cards ---------- */
/** "A", "A and B", "A, B and C". */
const list = (xs: string[]): string =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
function card(id: SplitId, a: Answers): SplitCard {
  const def = id === 'own' ? null : PREBUILT[id],
    days = def ? def.days : a.days,
    built = def ? buildSplit(def.id, opts(a)) : null,
    ws = built ? built.order.map((k) => built.workouts[k]).filter((w) => !!w) : [],
    extra = Math.max(0, a.days - days);
  const out: SplitCard = {
    id,
    name: nameOf(id),
    days,
    suits: def ? def.suits : 'Anyone',
    ...FACTS[id],
    ...HOW[id],
    workouts: ws.map((w) => ({ name: w.name, items: w.items.map((e) => e.n) })),
    sessionMins: ws.length ? Math.round(ws.reduce((n, w) => n + (w.mins ?? 0), 0) / ws.length / 5) * 5 : 0,
    sessions: ws.map((w) => w.name),
    weekdays: def ? [...def.weekdays] : [],
    notes: [],
    avoid: [],
  };
  if (id === 'own') out.notes.push('Start from a ready-made split, then add, remove and move exercises and days.');
  if (extra) out.notes.push(`Plus ${dayWord(extra)} of brisk walking or cardio.`);
  if (def && a.place === 'home')
    out.notes.push(
      'At home the split uses dumbbell and bodyweight versions. A doorway pull-up bar helps with pulling.',
    );
  const seen = new Set<string>();
  for (const w of ws)
    for (const e of w.items) {
      if (seen.has(e.id) || !avoids(e.n, a.avoid)) continue;
      seen.add(e.id);
      const swap = alternatives(e.id, a.place).find((x) => !avoids(x.n, a.avoid));
      out.avoid.push({ n: e.n, swap: swap?.n ?? null });
    }
  // At home many exercises have no swap in the app yet: say so rather than leave a gap.
  const none = out.avoid.filter((x) => !x.swap).map((x) => x.n);
  if (a.place === 'home' && none.length)
    out.notes.push(
      `At home the app has no swap yet for ${list(none)}, so leave ${none.length > 1 ? 'them' : 'it'} out.`,
    );
  return out;
}

const LEVEL_WORDS: Record<Level, string> = {
  new: 'new to lifting',
  some: 'some experience',
  experienced: 'plenty of experience',
};
const NUM_WORDS = [
  'no',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
];
/** A whole number in words for a sentence ("three"), up to twenty; digits above that. */
export const numWord = (n: number): string => (Number.isInteger(n) && n >= 0 ? (NUM_WORDS[n] ?? String(n)) : String(n));
/** "one day", "two days": numbers of days in words. */
const dayWord = (n: number): string => (n === 1 ? 'one day' : `${numWord(n)} days`);
/** ", and the other day suits walking or cardio", or nothing. */
const restOf = (extra: number): string =>
  extra === 1
    ? ', and the other day suits walking or cardio'
    : extra
      ? `, and the other ${dayWord(extra)} suit walking or cardio`
      : '';
function reasonFor(pick: SplitKey, a: Answers, extra: number): string {
  const days = numWord(a.days),
    lead = `With ${days} days a week and ${LEVEL_WORDS[a.level]}`,
    name = PREBUILT[pick].name;
  switch (pick) {
    case 'fb1':
      return `With one day a week, ${name} works every big muscle in one full session, which keeps strength going.`;
    case 'fb2':
      return `With ${days} days a week, ${name} works every muscle twice a week and meets the NHS strength guidance.`;
    case 'fb3':
      return a.level === 'new' && extra
        ? `You're new to lifting, so ${name} is plenty to start with on ${days} days a week${restOf(extra)}.`
        : `With ${days} days a week, ${name} works each muscle three times a week, and a skipped day costs little.`;
    case 'ulppl5':
      return `${lead}, ${name} works each muscle twice a week over five focused sessions.`;
    case 'ppl6':
      return `${lead}, ${name} works each muscle twice a week with one focus a day.`;
    default:
      return `${lead}, ${name} works each muscle twice a week in focused sessions${restOf(extra)}.`;
  }
}

/** The recommended split (splits.ts splitForDays), the others for the same days, why, and every card. */
export function recommend(answers: Answers): Recommendation {
  const a = cleanAnswers(answers),
    pick = splitForDays(a.days, a.level),
    extra = Math.max(0, a.days - PREBUILT[pick].days);
  return {
    pick,
    alts: splitsForDays(a.days, a.level).slice(1),
    reason: reasonFor(pick, a, extra),
    extra,
    cards: SPLIT_IDS.map((id) => card(id, a)),
  };
}

/** Choosing a split. Any split may be chosen; one that isn't the recommendation comes with an honest note saying how
 *  it differs, in kind words. */
export function choose(answers: Answers, id: SplitId): { card: SplitCard; recommended: boolean; note: string | null } {
  const a = cleanAnswers(answers),
    r = recommend(a),
    c = card(id, a);
  if (id === r.pick) return { card: c, recommended: true, note: null };
  const name = nameOf(id),
    days = id === 'own' ? null : PREBUILT[id].days,
    out: string[] = [];
  if (id === 'own')
    out.push('You choose the workouts. The app says if a muscle gets very few or very many sets a week.');
  if (days != null && days > a.days)
    out.push(
      `${name} needs ${numWord(days)} days and you have ${numWord(a.days)}, so some sessions would wait until the next week.`,
    );
  if (days != null && days < a.days)
    out.push(
      `${name} uses ${numWord(days)} of your ${numWord(a.days)} days, which still meets the NHS guidance; the other days suit walking or cardio.`,
    );
  // Facts, never a ranking (research §1.8, H): at the same weekly sets the split makes little difference to growth.
  // For strength, practising a lift twice a week does help (§1.3.4), so that's said with a strength aim.
  if (id === 'ppl3')
    out.push(
      `${name} works each muscle once a week, so a skipped day leaves that group until next week.${a.aim === 'strength' ? ' For strength, practising each movement more than once a week helps.' : ''}`,
    );
  if (id === 'ppl6' && a.level !== 'experienced')
    out.push(
      `${name} is six days a week, leaving one rest day and little room for cardio.${a.level === 'new' ? " When you're new to lifting, three full-body days are plenty to start with." : ''}`,
    );
  if ((id === 'ul4' || id === 'ulppl5' || id === 'ulfb3') && a.level === 'new')
    out.push(`${name} usually suits people with some experience; three full-body days are plenty to start with.`);
  if (!out.length) out.push(`${name} works with your ${numWord(a.days)} days too.`);
  return { card: c, recommended: false, note: out.join(' ') };
}

/* ---------- the programmes, for the coach's "days changed" card ---------- */
/** Pick a programme's programmes that match a split of Phase K's chooser, by programme id. The coach's days card
 *  suggests the version of one of these for a new number of days; it is about programmes, not the prebuilt splits. */
export const PROGRAMME_SPLITS: Readonly<Record<string, string>> = {
  fb2: 'Full Body 2',
  fb3: 'Full Body 3',
  ul4: 'Upper/Lower 4',
};
/** Phase K's rule for programmes: two days Full Body 2, three (or new to lifting) Full Body 3, else Upper/Lower 4,
 *  with the days it doesn't use for walking or cardio. The programme to build, its name and the reason. */
export function programmeFor(answers: Answers): { template: Choice; name: string; reason: string } {
  const a = cleanAnswers(answers),
    id = a.days <= 2 ? 'fb2' : a.days === 3 || a.level === 'new' ? 'fb3' : 'ul4',
    lifts = id === 'fb2' ? 2 : id === 'fb3' ? 3 : 4,
    extra = Math.max(0, a.days - lifts),
    name = PROGRAMME_SPLITS[id] ?? id,
    days = numWord(a.days),
    lead = `With ${days} days a week and ${LEVEL_WORDS[a.level]}`,
    reason =
      id === 'fb2'
        ? `With ${days} days a week, ${name} works every muscle twice a week and meets the NHS strength guidance.`
        : id === 'fb3'
          ? a.level === 'new' && extra
            ? `You're new to lifting, so ${name} is plenty to start with on ${days} days a week${restOf(extra)}.`
            : `With ${days} days a week, ${name} works each muscle two or three times a week, and a skipped day costs little.`
          : `${lead}, ${name} works each muscle twice a week in focused sessions${restOf(extra)}.`;
  return { template: extra ? { id, lifts, cardio: extra } : { id, lifts }, name, reason };
}

/** The weekly sets said once above the choice (Fable's review: the same whichever split is picked, which is the
 *  research's point): "About 10 hard sets for each main muscle a week at your level." */
/** The builder's options from the answers. */
const opts = (a: Answers): BuildOpts => ({
  aim: a.aim,
  level: a.level,
  place: a.place,
  ...(a.glutes ? { glutes: true } : {}),
});
/**
 * The switch's fact for a split (16 Dec): the glutes' hard sets a week as it is, and whether "Extra glute work" adds any.
 * It adds nothing where the split already gives them about the most for the level, or the sessions are full.
 */
export function gluteSets(id: SplitKey, a: Answers): { sets: number; adds: boolean } {
  const off = splitSets(id, { ...opts(a), glutes: false }).glutes,
    on = splitSets(id, { ...opts(a), glutes: true }).glutes;
  return { sets: Math.round(a.glutes ? on : off), adds: on > off };
}
export function weeklySetsLine(a: Pick<Answers, 'level' | 'aim'>): string {
  const b = SET_BANDS[a.level];
  return `About ${a.aim === 'muscle' ? b.muscleAim : b.aim} hard sets for each main muscle a week at your level, whichever you pick.`;
}
