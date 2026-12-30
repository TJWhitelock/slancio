// Your own cardio week in words (running batch 1, owner 18 Dec): a session's name and second line, and the week in
// one line per activity.
import {
  type AbilityAct,
  type AbilityAnswer,
  type Activity,
  type CardioExtra,
  type CardioPlan,
  type CardioSession,
  COOL_DOWN,
  type HardSteps,
  type Planned,
  sessionName,
  WARM_UP,
} from '../../shared/model/cardio.ts';
import { DN, dayFull, dow, fmtS, hm, today } from '../../shared/model/dates.ts';
import {
  aboutKm,
  type Goal,
  goalAct,
  goalAmt,
  goalHm,
  goalRuns,
  type GoalWeek,
  lighterRuns,
  longWord,
} from '../../shared/model/goalplan.ts';
import { blockText, type RunAnswer, stageFor } from '../../shared/model/runwalk.ts';
import { numWord } from '../../shared/model/trainer.ts';
import type { CardioLog } from '../../shared/model/types.ts';
import { fmtDist } from './units.ts';

/**
 * The cardio's length on Settings' row (open point 4): one length when every activity has it ("30 min"); each
 * activity's own when they differ ("Run 30 min, Cycle 45 min"), a swim or row by the metre when set by distance.
 */
export function cardioLengths(p: Pick<CardioPlan, 'acts' | 'easyMins' | 'usual'>): string {
  const NAMES: Record<string, string> = { run: 'Run', cycle: 'Cycle', swim: 'Swim', row: 'Row' },
    sports = (['run', 'cycle', 'swim', 'row'] as const).filter((a) => p.acts.includes(a)),
    each = sports.map((a) => {
      const u = p.usual?.[a];
      if (u?.km != null) return a === 'swim' || a === 'row' ? `${Math.round(u.km * 1000)} m` : fmtDist(u.km);
      return `${u?.mins ?? p.easyMins} min`;
    });
  if (new Set(each).size <= 1) return each[0] ?? `${p.easyMins} min`;
  return sports.map((a, i) => `${NAMES[a]} ${each[i]}`).join(', ');
}

/** Review of cardio extras: a logged distance as the session's own unit: a swim or a row in metres (as their goals and
 *  plans; re-review S6), everything else as before (km or miles). The stored km is unchanged. */
export const logDist = (l: Pick<CardioLog, 'act' | 'km'>): string =>
  !l.km ? '' : l.act === 'row' || l.act === 'swim' ? `${Math.round(l.km * 1000)} m` : fmtDist(l.km);
/** Cardio extras (23 Dec, running list #30): a row's own split per 500 m, on a row logged with a time and a distance:
 *  "2:05 /500 m". Never a target, never compared. */
export function rowSplit(l: Pick<CardioLog, 'act' | 'mins' | 'km'>): string | null {
  if (l.act !== 'row' || !l.mins || !l.km) return null;
  const s = Math.round((l.mins * 60 * 0.5) / l.km);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} /500 m`;
}

/** Your own week's names (running batch 1): "Run 10 km", "Ride 1 h 30 min", "Swim 1500 m", "Spin class". */
export function ownTitle(
  s: Pick<CardioSession, 'act' | 'type' | 'cls' | 'km' | 'mins' | 'rw' | 'name'> & { walkStage?: true },
): string {
  if (s.act === 'class' || s.act === 'walk' || s.act === 'other' || s.walkStage) return sessionName(s);
  if (s.rw) return 'Run/walk';
  // C12: a suggested week's intervals kept in your own week say what they are.
  if (s.type === 'intervals' || s.type === 'hills') return sessionName(s);
  const noun = { run: 'Run', cycle: 'Ride', swim: 'Swim', row: 'Row' }[s.act],
    amount = s.km
      ? s.act === 'swim' || s.act === 'row'
        ? `${Math.round(s.km * 1000)} m`
        : fmtDist(s.km)
      : s.mins
        ? hm(s.mins)
        : '';
  return amount ? `${noun} ${amount}` : noun;
}
/** A session in your own week, its second line: "Saturday · keep the same", "Any day · build", with how it's done. */
export function ownMeta(s: Pick<CardioSession, 'day' | 'any' | 'keep' | 'type' | 'act' | 'rw'>): string {
  if (s.rw) return [s.any ? 'Any day' : dayFull(s.day), 'your stage'].join(' · ');
  return [
    s.any ? 'Any day' : dayFull(s.day),
    s.act !== 'class' && (s.type === 'tempo' || s.type === 'intervals' || s.type === 'hills')
      ? 'hard effort'
      : s.act !== 'class' && s.type === 'long'
        ? 'long'
        : '',
    s.keep ? 'keep the same' : 'build',
  ]
    .filter(Boolean)
    .join(' · ');
}
/** C8: a walk's or an Other's name, with its time when it has one: "Walk 30 min", "Football". */
export function extraTitle(x: Pick<CardioExtra, 'act' | 'name' | 'mins'>): string {
  const n = sessionName({ act: x.act, type: 'easy', ...(x.name ? { name: x.name } : {}) });
  return x.mins ? `${n} ${hm(x.mins)}` : n;
}
/** C8: its days and, for an Other, how hard: "Every day", "Sunday · hard", "Mon, Wed, Fri · easy". */
export function extraMeta(x: Pick<CardioExtra, 'act' | 'type' | 'days'>): string {
  const order = (d: number): number => (d + 6) % 7,
    days = [...x.days].sort((a, b) => order(a) - order(b)),
    when =
      days.length === 7 ? 'Every day' : days.length === 1 ? dayFull(days[0] ?? 0) : days.map((d) => DN[d]).join(', ');
  return [when, x.act === 'other' ? (x.type === 'tempo' ? 'hard' : 'easy') : ''].filter(Boolean).join(' · ');
}
/** C12: a suggested session in set-up's read-only week: "Run 5 km · easy", "Long run 10 km", "Intervals · 6 × 400 m,
 *  90 s rest", "Run/walk · Stage 2". */
export function previewText(s: Pick<Planned, 'act' | 'type' | 'cls' | 'km' | 'mins' | 'rw' | 'name' | 'desc'>): string {
  if (s.rw) return `Run/walk · ${s.desc.split(':')[0] ?? ''}`.trim();
  const t = ownTitle(s);
  if (s.act === 'class' || s.act === 'walk' || s.act === 'other') return t;
  if (s.type === 'intervals' || s.type === 'hills') return `${sessionName(s)} · ${s.desc}`;
  if (s.type === 'long') return `Long ${t.charAt(0).toLowerCase()}${t.slice(1)}`;
  if (s.type === 'tempo') return s.mins ? `${sessionName(s)} ${hm(s.mins)}` : sessionName(s);
  return `${t} · ${s.type === 'recovery' ? 'very easy' : 'easy'}`;
}
/** C11 (R3): the week's totals in words, one line per activity: "Run · 15 km", "Ride · 1 h", "Swim · 1200 m",
 *  "Run/walk · 1 h 36 min, walks included". */
export function totalsLines(
  t: readonly { act: Activity; km: number; mins: number; name?: string; cls?: CardioSession['cls']; rw?: true }[],
): string[] {
  const NAME: Record<Activity, string> = {
    run: 'Run',
    cycle: 'Ride',
    swim: 'Swim',
    row: 'Row',
    class: 'Classes',
    walk: 'Walk',
    other: 'Other',
  };
  return t
    .filter((x) => x.km > 0 || x.mins > 0)
    .map((x) =>
      [
        // Review of C8–C11: an Other by its name, a class by its kind.
        x.act === 'other' && x.name
          ? x.name
          : x.act === 'class'
            ? sessionName({ act: 'class', type: 'easy', ...(x.cls ? { cls: x.cls } : {}) })
            : x.rw
              ? 'Run/walk'
              : NAME[x.act],
        x.km > 0 ? (x.act === 'swim' || x.act === 'row' ? `${Math.round(x.km * 1000)} m` : fmtDist(x.km)) : '',
        // F4, L2: run/walk minutes are the whole session's, the walks in them.
        x.mins > 0 ? `${hm(x.mins)}${x.rw ? ', walks included' : ''}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    );
}
/**
 * Your own week in one line (running batch 1, item 5): each activity once, its sessions added up only within that
 * activity and only when they're measured alike ("Run 10 km · Ride 1 h 30 min · 2 of 3 done"). Kilometres are never
 * added across activities.
 */
export function activityLine(p: CardioPlan, done?: { n: number; of: number }): string {
  const by = new Map<Activity, CardioSession[]>();
  for (const s of p.fixed) by.set(s.act, [...(by.get(s.act) ?? []), s]);
  const parts = [...by.entries()].map(([act, list]) => {
    if (act === 'class') return list.length === 1 ? ownTitle(list[0] as CardioSession) : `${list.length} classes`;
    const km = list.every((x) => x.km) ? list.reduce((t, x) => t + (x.km ?? 0), 0) : null,
      mins = km == null && list.every((x) => x.mins && !x.km) ? list.reduce((t, x) => t + (x.mins ?? 0), 0) : null,
      one = ownTitle({ act, type: 'easy', ...(km != null ? { km } : mins != null ? { mins } : {}) });
    return km != null || mins != null || list.length === 1 ? one : `${one} ×${list.length}`;
  });
  return [...parts, done?.of ? `${done.n} of ${done.of} done` : ''].filter(Boolean).join(' · ');
}

/**
 * Running batch 2 #19 and batch 3 #23: the lines on an easy or long session's screen. The effort (talk test), "Start
 * slower for the first 5 minutes", and "Keep walking for a few minutes" after a long run. None for hard sessions (they
 * carry their own steps), classes, or run/walk (its words say it all).
 */
/** Race plans 6a, B4 (owner, 21 Dec, Recommended): a goal plan's key run (its long run or hard session) on a day with
 *  a gym session, on the session's sheet only (never on Today). */
export const KEY_RUN_LINE = 'Run first today. Lift later, 6 hours or more apart.';
export function keyRunLine(
  s: Pick<CardioSession, 'act' | 'type'> & { id: string; key?: boolean },
  gymToday: boolean,
): string | null {
  return gymToday &&
    s.act === 'run' &&
    s.key &&
    /^g\d$/.test(s.id) &&
    (s.type === 'long' || s.type === 'tempo' || s.type === 'intervals')
    ? KEY_RUN_LINE
    : null;
}
/**
 * Race plans 6b, G (mockup 8, Recommended): a hard session's steps on its sheet, the last one "if you like": "10 min
 * easy · 3 pick-ups · 6 × 400 m, 90 s rest · 5 min easy, if you like". Never a gate (Done as planned works without
 * them). The plan page's two switches hide the easy start with its pick-ups, or the easy minutes after. Only for a
 * hard session with its own content (intervals, hills, the plan's tempo); null for your own week's hard effort, a
 * class, the race, or with both switched off.
 */
export function hardSteps(
  s: Pick<Planned, 'act' | 'type' | 'desc' | 'hard' | 'fmt'> & { id?: string },
  steps: HardSteps | undefined,
): string | null {
  if (!s.hard || s.id === 'race' || !['run', 'cycle', 'swim', 'row'].includes(s.act)) return null;
  const main = s.type === 'intervals' || s.type === 'hills' ? !!s.fmt : s.type === 'tempo' && /steady/.test(s.desc);
  if (!main || (steps?.noStart && steps?.noAfter)) return null;
  return [
    ...(steps?.noStart ? [] : [`${WARM_UP} min easy`, '3 pick-ups']),
    s.desc,
    ...(steps?.noAfter ? [] : [`${COOL_DOWN} min easy, if you like`]),
  ].join(' · ');
}
export function easyLines(s: Pick<CardioSession, 'act' | 'type' | 'rw'> & { id?: string; km?: number }): string[] {
  // 6b: a ride or swim event's day has no running lines.
  if (s.id === 'race' && s.act !== 'run') return [];
  // Race day (running #27, §2.11): the warm-up and the start, by distance.
  if (s.id === 'race')
    return (s.km ?? 0) <= 10
      ? [
          'Jog easily for 10 minutes first, with a few short pick-ups.',
          'Hold back for the first km; build from halfway.',
        ]
      : [
          'A few easy minutes first is enough.',
          'Start at an effort where you can speak in sentences. If the first few km feel easy, that is right.',
          'Drink when you’re thirsty. More than that isn’t better.',
        ];
  if (s.act === 'class' || s.act === 'walk' || s.act === 'other' || s.rw) return [];
  if (!['easy', 'long', 'recovery'].includes(s.type ?? 'easy')) return [];
  return [
    'You can chat in full sentences.',
    'Start slower for the first 5 minutes.',
    ...(s.type === 'long' && (s.act === 'run' || s.act === 'cycle')
      ? [s.act === 'run' ? 'Keep walking for a few minutes after.' : 'Spin easily for a few minutes after.']
      : []),
  ];
}

/** A week of the plan in a few words: "Long run 70 min", "Easier week · long run 45 min", "Race day". */
export function weekWords(w: GoalWeek, g?: Pick<Goal, 'dist' | 'top'>): string {
  // 6b: a ride or swim plan's weeks by their own names, a swim's in metres.
  const act = g ? goalAct(g.dist) : 'run';
  if (w.kind === 'race') return act === 'run' ? 'Race week' : 'Event week';
  if (w.kind === 'after')
    return act === 'run'
      ? 'Easy runs after the race'
      : act === 'cycle'
        ? 'Easy rides after the event'
        : act === 'row'
          ? 'Easy rows after the event'
          : 'Easy swims after the event';
  // F1: "(about 32 km)" beside a marathon long run capped at 32 km at the person's own pace.
  const km = g ? aboutKm(g, w.long) : null,
    long =
      w.long != null
        ? `${g ? longWord(g) : 'long run'} ${g ? goalAmt(g, w.long) : goalHm(w.long)}${km ? ` (about ${fmtDist(km)})` : ''}`
        : '';
  const lead =
    w.kind === 'easier' ? 'Easier week' : w.kind === 'taper' ? 'Easing off' : w.kind === 'base' ? 'Easy week' : '';
  const s = [lead, long].filter(Boolean).join(' · ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
/** The cardio plan's line while running waits (review of C12–C16): "Runs start Monday 4 Jan", or null. */
export function runsStartText(p: Pick<CardioPlan, 'runStart'>, t = today()): string | null {
  return p.runStart && p.runStart > t ? `Runs start ${dayFull(dow(p.runStart))} ${fmtS(p.runStart)}` : null;
}

/**
 * Race plans 6a, D2 (mockup 5, Recommended): what a lighter week holds at its step, all steps so far in one body:
 * the gym first (accessories out and main lifts at 2 sets; then one gym session), then the runs ("Runs stay the
 * same." before step 3).
 */
export function lighterWords(g: Goal, d: string, step: number, gymDays: number): string {
  const out: string[] = [];
  if (gymDays >= 1 && step >= 1)
    out.push(
      step >= 2 && gymDays >= 2
        ? `One gym session instead of ${numWord(gymDays)}, with accessories out and main lifts at 2 sets.`
        : 'Gym accessories are out and main lifts are at 2 sets.',
    );
  if (step < 3) {
    out.push('Runs stay the same.');
    return out.join(' ');
  }
  const before = goalRuns(g, d),
    after = lighterRuns(before, step),
    gone = before.find((r) => r.kind === 'easy' && !after.some((x) => x.day === r.day));
  // Only a week that had an easy run says what happened to it (review).
  if (gone) out.push(`${dayFull(gone.day)}’s easy run comes out.`);
  else if (before.some((r) => r.kind === 'easy')) out.push('Easy runs are a third shorter.');
  const hard = after.find((r) => r.kind === 'hard');
  if (step >= 4 && hard)
    out.push(
      hard.hard === 'intervals'
        ? `${dayFull(hard.day)}’s hard run has half the repeats.`
        : `${dayFull(hard.day)}’s hard run has half the hard minutes.`,
    );
  if (step >= 5 && after.some((r) => r.kind === 'long')) out.push('The long run is a third shorter.');
  return out.join(' ');
}

/** A logged session's activity as one word ("Ride", "Class"): for one done without being planned. */
export const actName = (a: Activity): string =>
  ({ run: 'Run', cycle: 'Ride', swim: 'Swim', row: 'Row', walk: 'Walk', other: 'Other', class: 'Class' })[a];
/** The line under each answer to the run question (batch D, Tom's review item 9), from the code: where it puts you
 *  (the run/walk stage's block, as runwalk.ts has it), or ordinary runs. Set-up's Cardio page and the session sheet. */
export function runMeta(a: RunAnswer): string {
  const st = stageFor(a);
  if (st == null) return 'Ordinary runs from the start';
  return st === 0 ? 'Brisk walks first, then run/walk' : `Run/walk: ${blockText(st)}`;
}
/** M7 (F2): the run question for a ride, a swim and a row (a swim's easy pace: no chatting in the water), its answers
 *  and its follow-up for 30 minutes or more, with the run's three answers (RUN_FOR). */
export const ABILITY_Q: Record<AbilityAct, string> = {
  cycle: 'How long can you ride without stopping, at a pace where you could chat?',
  swim: 'How long can you swim without stopping, at an easy pace?',
  row: 'How long can you row without stopping, at a pace where you could chat?',
};
export const ABILITY_LABEL: Record<AbilityAct, string> = {
  cycle: 'How long you can ride',
  swim: 'How long you can swim',
  row: 'How long you can row',
};
export const ABILITY_VERB: Record<AbilityAct, string> = { cycle: 'riding', swim: 'swimming', row: 'rowing' };
export const ABILITY_FOR_Q: Record<AbilityAct, string> = {
  cycle: 'Riding regularly for',
  swim: 'Swimming regularly for',
  row: 'Rowing regularly for',
};
export const ABILITY_WORDS: readonly { v: AbilityAnswer; l: string }[] = [
  { v: '5', l: 'Less than 10 minutes' },
  { v: '10', l: '10 to 20 minutes' },
  { v: '20', l: '20 to 30 minutes' },
  { v: '30', l: '30 minutes or more' },
];
/** The line under each answer: under 30 minutes holds hard sessions back for the plan's six weeks (a long one still
 *  comes). */
export const abilityMeta = (a: AbilityAnswer): string | undefined =>
  a === '30' ? undefined : 'No hard sessions for the first six weeks';
/** "How hard" on set-up's Add a session (batch D, Tom's review item 11: Recommended), one line each from the built
 *  rules: every set session keeps its day free of weights and other cardio (flow.ts setDaysOf); a long one is the
 *  week's long session (none is suggested beside it, weekPlan) and a hard one counts in the week's hard sessions; both
 *  keep legs off the day before (and after, while the cardio plan's setting is on), where the days allow (placeInDays).
 *  A swim doesn't load the legs, so no legs rule is said for it. */
export function howLine(how: 'easy' | 'long' | 'tempo', act: Activity | null, afterHard: boolean): string {
  if (how === 'easy') return 'Only its day is kept free of weights and other cardio.';
  const legs =
    act === 'swim'
      ? ''
      : ` No legs the day before${afterHard || how === 'long' ? ' or after' : ''}, where there’s room.`;
  return `${how === 'long' ? 'The week’s long session.' : 'One of the week’s hard sessions.'}${legs}`;
}
