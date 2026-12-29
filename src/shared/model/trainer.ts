// Phase K, the trainer's split chooser; since Phase L4 its splits are the prebuilt ones in splits.ts (2 to 6 days,
// Push, pull, legs 3 and 6 and a five-day mix included), not the programme templates. Answers in (days, experience,
// aim, gym or home, things to avoid); out comes a recommended split with a one-sentence reason, and every split as a
// card. Deterministic: the same answers always give the same result (splits.ts splitForDays).
// General guidance for healthy adults, not personal advice.
import {
  allowedAt,
  cleanKit,
  EXERCISES,
  type Equip,
  type Ex,
  GYM_ONLY,
  HOME_STANDIN,
  type HomeKit,
  hasNeed,
  LIBRARY_IDS,
  type Length,
  libEx,
  type Level,
  type Pattern,
  type Place,
} from './library.ts';
import {
  type AimSport,
  type BuildOpts,
  type BuiltSplit,
  buildSplit,
  MAJOR,
  OLDER,
  liftLevel,
  SET_BANDS,
  SPLIT_KEYS,
  SPLITS as PREBUILT,
  type SplitKey,
  splitsForDays,
  splitForDays,
  storedSport,
  weeklySets,
  worksOf,
} from './splits.ts';
export { liftLevel, OLDER } from './splits.ts';

/** A prebuilt split (splits.ts), or "Your own". */
export type SplitId = SplitKey | 'own';
export const SPLIT_IDS: readonly SplitId[] = [...SPLIT_KEYS, 'own'];
export type Aim = 'strength' | 'muscle' | 'general' | 'run';
export interface Answers {
  /** Days a week, 2 to 6. */
  days: number;
  /** How long a session: set-up's "Each workout lasts about" (Your week, 27 Dec, D7). */
  length: Length;
  level: Level;
  aim: Aim;
  /** "Help with a sport" (21 Dec): which sport, with the sport aim only; left out for Running (an answer from "Help my
   *  running" reads as Running). */
  sport?: Exclude<AimSport, 'run'>;
  place: Place;
  /** The kit wanted at the gym (owner, 18 Dec 23:08): free weights, machines, or a mix (the default). */
  equip?: Equip;
  /** What there is at home (home-kit plan, 20 Dec): [] is Nothing. Left out at home: a plan from before it was asked,
   *  read as dumbbells and a bench and built as it always was (owner's answer 9). */
  kit?: HomeKit[];
  /** Words for things to avoid ("lunges", "overhead"), matched against exercise names. Lower case. */
  avoid: string[];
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
/** The name inside a sentence, without the days it already says ("Full body, 3 days" → "Full body"). */
const spoken = (name: string): string => name.replace(/, \d days?$/, '');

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
  /** The shortest and longest session as built for the person, in minutes ([0, 0] for "Your own"): what every place
   *  that gives a split's length says (minsWords), as Your week and Your programme give each session's own. */
  sessionRange: [number, number];
  /** The session names, in order (none for "Your own"). */
  sessions: string[];
  /** The most sets any one exercise has, as built for the person (0 for "Your own"): Your training week's line under
   *  How long (batch D). */
  topSets: number;
  /** The weekdays the sessions usually fall on (0 Sunday to 6 Saturday). */
  weekdays: number[];
  notes: string[];
  /** What the split honestly gives where it can't reach the usual sets for the person's level, or works each lift
   *  once a week (fix 12, 18 Dec); null otherwise. Also the first note. */
  honest: string | null;
  /** Exercises in the split that match the things to avoid, with a swap that works the same muscles, if any. */
  avoid: { n: string; swap: string | null }[];
  /** "Help my running" (19 Dec): the lifts that take heavier sets, in one line. */
  heavier?: string;
  /** From the home kit (section 4): what the kit can't give, as facts, at most three. */
  gaps?: string[];
  /** Team or Racket sport on one day a week (the team-racket plan Q3): the sport's own work has no room. */
  sportNote?: string;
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
    length: r.length === 30 || r.length === 60 || r.length === 75 ? r.length : 45,
    level: r.level === 'new' || r.level === 'back' || r.level === 'experienced' ? r.level : 'some',
    aim: r.aim === 'strength' || r.aim === 'muscle' || r.aim === 'run' ? r.aim : DEFAULTS.aim,
    ...(storedSport(r.aim, r.sport) ? { sport: storedSport(r.aim, r.sport) } : {}),
    place: r.place === 'home' ? 'home' : 'gym',
    ...(r.equip === 'free' || r.equip === 'machine' ? { equip: r.equip } : {}),
    ...(cleanKit(r.kit) ? { kit: cleanKit(r.kit) as HomeKit[] } : {}),
    avoid,
  };
}

/* ---------- alternatives ---------- */
export interface Alt {
  id: string;
  n: string;
  step: number;
  u?: 'sec';
  /** The same movement, but it works different main muscles (a back extension for a Romanian deadlift). */
  similar?: true;
}
const sameSet = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((x) => b.includes(x));
/**
 * Exercises that can stand in for one (fix 8, 18 Dec): the others in the library with the same movement pattern
 * (library.ts), and its home version either way. Its own home version comes first, then the lifts whose home version it is, then the rest with the same
 * kit, then the others. One that works different main muscles is marked `similar`. At home, only those that need no
 * gym. Empty for an exercise not in the library.
 */
export function alternatives(id: string, place: Place = 'gym', kit?: readonly HomeKit[]): Alt[] {
  const me = libEx(id);
  if (!me) return [];
  if (place === 'home' && kit) return homeAlternatives(id, me, kit);
  const mine = worksOf(id).primary,
    // At the gym the same pattern comes first (its twin, then the same kit, then any); a home twin in another pattern
    // last. At home its own home version leads.
    rank = (x: string, e: Readonly<Ex>): number => {
      const twin = x === me.home || e.home === id;
      if (place === 'home') return x === me.home ? 0 : e.pattern === me.pattern ? 1 : 2;
      if (e.pattern !== me.pattern) return 3;
      return twin ? 0 : e.kit === me.kit ? 1 : 2;
    };
  return (
    LIBRARY_IDS.filter((x) => x !== id)
      .map((x) => [x, EXERCISES[x]] as const)
      // The same pattern, or its home twin either way (at home a lat pulldown becomes a row: no bar to hang from).
      .filter(
        (p): p is readonly [string, Readonly<Ex>] =>
          !!p[1] && (p[1].pattern === me.pattern || p[0] === me.home || p[1].home === id),
      )
      // The home kit's own entries are offered by the kit (home-kit plan): gym plans and their swaps stay as they were.
      .filter(([x, e]) => !e.hk && (place === 'gym' || !GYM_ONLY.includes(x)))
      .sort((a, b) => rank(a[0], a[1]) - rank(b[0], b[1]))
      .map(([x, e]) => ({
        id: x,
        n: e.n,
        step: e.step,
        ...(e.sec ? { u: 'sec' as const } : {}),
        ...(sameSet(worksOf(x).primary, mine) ? {} : { similar: true as const }),
      }))
  );
}
/** At home from the kit (home-kit plan): the others with the same movement (or its stand-in: a row for a pull-down)
 *  that the kit allows, weighted ones first, then the rest in library order (a ladder easiest first). */
function homeAlternatives(id: string, me: Readonly<Ex>, kit: readonly HomeKit[]): Alt[] {
  const mine = worksOf(id).primary,
    stand: Pattern | undefined = HOME_STANDIN[me.pattern],
    rank = (e: Readonly<Ex>): number => (e.pattern === me.pattern ? 0 : 2) + (e.bw ? 1 : 0);
  return LIBRARY_IDS.filter((x) => x !== id && allowedAt(x, kit))
    .map((x) => [x, EXERCISES[x]] as const)
    .filter(
      (p): p is readonly [string, Readonly<Ex>] => !!p[1] && (p[1].pattern === me.pattern || p[1].pattern === stand),
    )
    .sort((a, b) => rank(a[1]) - rank(b[1]))
    .map(([x, e]) => ({
      id: x,
      n: e.n,
      step: e.step,
      ...(e.sec ? { u: 'sec' as const } : {}),
      ...(sameSet(worksOf(x).primary, mine) ? {} : { similar: true as const }),
    }));
}
/** Whether an exercise name matches any of the things to avoid. */
export const avoids = (name: string, avoid: readonly string[]): boolean =>
  avoid.some((w) => w && name.toLowerCase().includes(w.toLowerCase()));

/* ---------- the cards ---------- */
/** "A", "A and B", "A, B and C". */
const list = (xs: string[]): string =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
/** What the app adds to the answers when it builds: 65 and over, from the birth date, for the home kit's starts. */
export interface BuildCtx {
  older?: boolean;
  /** "Each workout lasts about" (Your week, D7): the cards built to fit it, so their minutes are the real ones. */
  length?: Length;
}
/** A home plan from the kit (not one from before the kit was asked). */
const fromKit = (a: Answers): boolean => a.place === 'home' && !!a.kit;
/** Movements left out at home, as the gap line says them. Leg extensions, flyes and abduction are covered by the one-leg
 *  and push-up work (section 4), so they aren't named. Racket sport's outward shoulder turns (the team-racket plan 2.5)
 *  are named when the kit has neither dumbbells nor bands, where the card has room (with nothing at all it hasn't). */
const LEFT_WORDS: Partial<Record<Pattern, string>> = {
  lateral: 'side shoulders',
  biceps: 'biceps',
  triceps: 'triceps',
  vpush: 'overhead pressing',
  hinge: 'the hip hinge',
  kneeflex: 'leg curls',
  reardelt: 'rear shoulders',
  thrust: 'hip thrusts',
  calf: 'calf raises',
  calfbent: 'calf raises',
  cuff: 'outward shoulder turns',
};
/**
 * The gap lines under a home plan's workouts (section 4 and 8, the approved mockups): facts, each only when true, at
 * most three, never advice to buy anything. In order: the sport aim without weights, its light hinge, nothing to pull
 * on (or no bar), no weights for the legs, no bench for pressing, and what is left out.
 */
export function gapLines(
  kit: readonly HomeKit[],
  built: Pick<BuiltSplit, 'workouts' | 'order' | 'left'>,
  a: Answers,
): string[] {
  const has = (k: HomeKit) => kit.includes(k),
    weight = hasNeed(kit, 'weight'),
    ids = built.order.flatMap((k) => (built.workouts[k]?.items ?? []).map((e) => e.id)),
    out: string[] = [];
  if (a.aim === 'run' && !weight && (a.level === 'some' || a.level === 'experienced'))
    out.push(
      'This aim’s research used heavy weights. Without them, one-leg versions are the heaviest option, and the effect on your sport is likely to be smaller.',
    );
  if (
    a.aim === 'run' &&
    ids.some((x) => EXERCISES[x]?.pattern === 'hinge' && EXERCISES[x]?.bw && !EXERCISES[x]?.needs?.length)
  )
    out.push('The hinge here is light without a weight.');
  if (!has('bar') && !has('bands') && !weight && !has('rucksack'))
    out.push(
      'Nothing to pull on here, so the pull is a towel row hold and a floor raise. Your back gets less work than your chest.',
    );
  else if (!has('bar')) out.push('No pull-down without a bar. Rows take its place.');
  if (!weight && !has('rucksack')) out.push('Without weights, legs progress by harder versions on one leg.');
  if (has('dumbbells') && !has('bench')) out.push('Without a bench, pressing is from the floor.');
  const left = [...new Set((built.left ?? []).flatMap((p) => LEFT_WORDS[p] ?? []))];
  if (left.length) out.push(`Left out at home: ${list(left)}.`);
  return out.slice(0, 3);
}
/** A split's length in words (Tom's review, 28 Dec: one source): "about 55 to 60 min", or "about 65 min" when every
 *  session is as long. */
export const minsWords = ([lo, hi]: readonly [number, number]): string =>
  lo === hi ? `about ${hi} min` : `about ${lo} to ${hi} min`;
function card(id: SplitId, a: Answers, ctx: BuildCtx = {}): SplitCard {
  const def = id === 'own' ? null : PREBUILT[id],
    days = def ? def.days : a.days,
    built = def ? buildSplit(def.id, opts(a, ctx)) : null,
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
    sessionRange: ws.length
      ? [Math.min(...ws.map((w) => w.mins ?? 0)), Math.max(...ws.map((w) => w.mins ?? 0))]
      : [0, 0],
    sessions: ws.map((w) => w.name),
    topSets: Math.max(0, ...ws.flatMap((w) => w.items.map((e) => e.sets))),
    weekdays: def ? [...def.weekdays] : [],
    notes: [],
    honest: built && def ? honestLine(def.id, built, a) : null,
    avoid: [],
  };
  if (out.honest) out.notes.push(out.honest);
  const heavy = [...new Set(ws.flatMap((w) => w.items.filter((e) => e.lo === 5 && e.hi === 8).map((e) => e.n)))],
    // From the home kit with no weights (section 8): the harder one-leg sets.
    harder = fromKit(a)
      ? [...new Set(ws.flatMap((w) => w.items.filter((e) => e.lo === 6 && e.hi === 10).map((e) => e.n)))]
      : [];
  if (id === 'fb1' && a.aim === 'run' && (a.sport === 'team' || a.sport === 'racket'))
    out.sportNote = 'One day a week has room for the shared leg work only.';
  if (a.aim === 'run' && heavy.length) out.heavier = `Heavier sets of 5 to 8 reps: ${list(heavy)}.`;
  else if (a.aim === 'run' && harder.length) out.heavier = `Harder sets of 6 to 10 reps: ${list(harder)}.`;
  if (id === 'own') out.notes.push('Start from a ready-made split, then add, remove and move exercises and days.');
  if (extra) out.notes.push(`Plus ${dayWord(extra)} of brisk walking or cardio.`);
  if (built && fromKit(a)) {
    const g = gapLines(a.kit ?? [], built, a);
    if (g.length) out.gaps = g;
  }
  const seen = new Set<string>();
  for (const w of ws)
    for (const e of w.items) {
      if (seen.has(e.id) || !avoids(e.n, a.avoid)) continue;
      seen.add(e.id);
      const swap = alternatives(e.id, a.place, fromKit(a) ? a.kit : undefined).find((x) => !avoids(x.n, a.avoid));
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

/** The honest figure (fix 12, 18 Dec; the owner chose the line on the card): Push, pull, legs, 3 days works each lift
 *  once a week; a one- or two-day split that falls more than 2 sets short of the person's usual weekly sets says what
 *  it gives. New lifters are left out: they start at 2 sets on purpose, with a card for a third (fix 4). */
function honestLine(id: SplitKey, built: NonNullable<ReturnType<typeof buildSplit>>, a: Answers): string | null {
  if (id === 'ppl3') return 'Each lift once a week, in focused sessions.';
  if (a.level === 'new' || PREBUILT[id].days > 2) return null;
  const band = SET_BANDS[a.level],
    target = a.aim === 'muscle' ? band.muscleAim : band.aim,
    w = weeklySets(built.workouts, built.order, built.lifts),
    avg = MAJOR.reduce((n, m) => n + w[m], 0) / MAJOR.length;
  if (avg >= target - 2) return null;
  const about = `About ${numWord(Math.max(1, Math.round(avg)))} hard sets for each main muscle a week.`;
  return id === 'fb1'
    ? `${about} Enough to hold strength; building is slower than on two or three days.`
    : `${about} Building is slower than on three or more days.`;
}

/** The kit choices, in the order shown (owner, 18 Dec 23:08). */
/** "Which sport?" (21 Dec; the sport-aim research 8.5 and its fact-check's wording): each answer says what it sets. */
export const SPORT_CHOICES: readonly { v: AimSport; l: string; meta: string }[] = [
  { v: 'run', l: 'Running', meta: 'General fitness reps, heavier sets on one or two leg lifts, calf raises' },
  { v: 'cycle', l: 'Cycling', meta: 'General fitness reps, heavier sets on one or two leg lifts' },
  // Team and Racket sport name their own work now it is built (22 Dec, the team-racket plan 2.2: the research's
  // fact-checked wording). Every kind named is in every plan for that sport but one day a week, whose card says so.
  {
    v: 'team',
    l: 'Team sport',
    meta: 'General fitness reps, heavier sets on one or two leg lifts, plus hamstring, inner-thigh and side-to-side work',
  },
  {
    v: 'racket',
    l: 'Racket sport',
    meta: 'General fitness reps, heavier sets on one or two leg lifts, plus shoulder, trunk and side-to-side work',
  },
  {
    v: 'other',
    l: 'Something else',
    meta: 'General fitness reps, heavier sets on one or two leg lifts. Not tailored to one sport.',
  },
];
export const EQUIPS: readonly { v: Equip; l: string }[] = [
  { v: 'free', l: 'Free weights' },
  { v: 'machine', l: 'Machines' },
  { v: 'mix', l: 'Mix' },
];

const LEVEL_WORDS: Record<Level, string> = {
  new: 'new to lifting',
  back: 'a gentler start',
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
    name = spoken(PREBUILT[pick].name);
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
export function recommend(answers: Answers, age?: number | null, length?: Length): Recommendation {
  const c = cleanAnswers(answers),
    a = { ...c, level: liftLevel(c.level, age) },
    pick = splitForDays(a.days, a.level),
    extra = Math.max(0, a.days - PREBUILT[pick].days);
  return {
    pick,
    alts: splitsForDays(a.days, a.level).slice(1),
    reason: reasonFor(pick, a, extra),
    extra,
    cards: SPLIT_IDS.map((id) =>
      card(id, a, { ...(age != null && age >= OLDER ? { older: true } : {}), ...(length ? { length } : {}) }),
    ),
  };
}

/** Choosing a split. Any split may be chosen; one that isn't the recommendation comes with an honest note saying how
 *  it differs, in kind words. */
export function choose(
  answers: Answers,
  id: SplitId,
  /** The split's saved length (Your week, D7): the card's minutes as the workouts are built. */
  length?: Length,
  /** The person's age: at 65 and over the card is built as the plan will be (the gentler level, review 3). */
  age?: number | null,
): { card: SplitCard; recommended: boolean; note: string | null } {
  const a = cleanAnswers(answers),
    r = recommend(a, age),
    c = card(
      id,
      { ...a, level: liftLevel(a.level, age) },
      {
        ...(age != null && age >= OLDER ? { older: true } : {}),
        ...(length ? { length } : {}),
      },
    );
  if (id === r.pick) return { card: c, recommended: true, note: null };
  const name = spoken(nameOf(id)),
    days = id === 'own' ? null : PREBUILT[id].days,
    out: string[] = [];
  if (id === 'own')
    out.push('You choose the workouts. The app says if a muscle gets very few or very many sets a week.');
  if (days != null && days > a.days)
    out.push(
      `${name} needs ${numWord(days)} days and you have ${numWord(a.days)}, so some sessions would wait until the next week.`,
    );
  // The NHS and UK CMOs ask for strength work on two or more days a week, so a one-day split doesn't claim it.
  if (days != null && days < a.days)
    out.push(
      days >= 2
        ? `${name} uses ${numWord(days)} of your ${numWord(a.days)} days, which still meets the NHS guidance; the other days suit walking or cardio.`
        : `${name} uses one of your ${numWord(a.days)} days; the other days suit walking or cardio.`,
    );
  // Facts, never a ranking (research §1.8, H): at the same weekly sets the split makes little difference to growth.
  // For strength, practising a lift twice a week does help (§1.3.4), so with a strength aim the note says how strength
  // programmes are usually set out, as a fact, not a claim.
  if (id === 'ppl3')
    out.push(
      `${name} works each muscle once a week, so a skipped day leaves that group until next week.${a.aim === 'strength' ? ' Strength programmes usually practise each lift more than once a week.' : ''}`,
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

/** The builder's options from the answers. */
const opts = (a: Answers, ctx: BuildCtx = {}): BuildOpts => ({
  aim: a.aim,
  ...(a.aim === 'run' && a.sport ? { sport: a.sport } : {}),
  level: a.level,
  place: a.place,
  ...(a.equip ? { equip: a.equip } : {}),
  ...(fromKit(a) ? { kit: a.kit } : {}),
  ...(ctx.older ? { older: true } : {}),
  ...(ctx.length ? { length: ctx.length } : {}),
});
/** The weekly sets said once above the choice (Fable's review: the same whichever split is picked, which is the
 *  research's point): "About 10 hard sets for each main muscle a week at your level." */
export function weeklySetsLine(a: Pick<Answers, 'level' | 'aim'>, age?: number | null): string {
  const lv = liftLevel(a.level, age),
    b = SET_BANDS[lv];
  return `About ${a.aim === 'muscle' ? b.muscleAim : b.aim} hard sets for each main muscle a week ${lv !== a.level ? 'at 65 and over' : 'at your level'}, whichever you pick.`;
}
/**
 * "Why this?" under a suggested split (owner, 23 Dec, point 6): how often it trains each muscle at that many workouts a
 * week, beside the research's twice a week or more when it reaches it, then the sets for the level (weeklySetsLine).
 */
export function splitWhy(
  c: Pick<SplitCard, 'days' | 'perMuscle'>,
  a: Pick<Answers, 'level' | 'aim'>,
  age?: number | null,
): string {
  const n = c.days,
    often = c.perMuscle.toLowerCase(),
    known = /^(twice|three times|once)/.test(often),
    twice = /^(twice|three times)/.test(often),
    freq = !known
      ? ''
      : `At ${n} ${n === 1 ? 'workout' : 'workouts'} a week it trains each muscle ${often}${twice ? ', and twice a week or more is what the research suggests' : ''}.`;
  return [freq, weeklySetsLine(a, age)].filter(Boolean).join(' ');
}
