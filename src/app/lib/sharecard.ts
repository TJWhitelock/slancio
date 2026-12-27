// Social, stage 2, in the app: your weekly card, built here from your own data and sent to the account, so the server
// never reads anyone's documents for anyone else. It holds only positives, for the areas switched on in "What I share":
// finished workouts (the last one's name and length), the heaviest set of each lift, the week's study target once hit
// (never "not yet", never hours), exams sat and plans finished once they happen, and the days the protein target was
// hit. Never weight, measurements or meals. Each day is read with the app's dated readers (dated.ts), so a change to
// the plan later in the week never changes a day already gone by.
//
// It is sent when it changes: once the account has loaded, a moment after a change made here, when the app comes back
// to the front, when the week turns, and when the switches change. Older app versions never send one.
//
// Also here: what Friends and a profile show of someone else's card (summaryLine, cardRows).
import { addD, dayFull, diffD, dow, fmtS, pd, today, wkStart } from '../../shared/model/dates.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import { examLabel } from '../../shared/model/studyplans.ts';
import {
  type Card,
  fitCard,
  cardText,
  filterCard,
  MAX_MINS,
  MAX_PLANS_SHOWN,
  MAX_REPS,
  MAX_TOPS,
  MAX_WORKOUTS,
  MAX_KG,
  MAX_SETS,
  type Share,
  type Top,
} from '../../shared/social.ts';
import { newBests } from './train.ts';
import { proteinWeek, trackingOn } from './dated.ts';
import { cfg, readDay } from './docs.ts';
import { onLocalChange } from './journal.ts';
import { classLabel, isWorkout, liftDone } from './plan.ts';
import { forgetShare, loadShare, sendCard, social } from './social.ts';
import { exerciseNames } from './stats.ts';
import { knownExercises } from './exercises.ts';
import { planDone, plansOn, planWeekTargets, studyPlans } from './studyplans.ts';
import { account, confirmed, whenAccountChanges, whenLoaded } from './sync.ts';

/** A workout's length from its start and finish ("HH:MM"; a finish before the start is past midnight), in minutes. */
function lengthOf(s?: string, e?: string): number {
  if (!s || !e) return 0;
  const m = (x: string): number => {
    const [h = 0, mm = 0] = x.split(':').map(Number);
    return h * 60 + mm;
  };
  const d = m(e) - m(s);
  return d >= 0 ? d : d + 1440;
}
/** The days of `now`'s week from Monday to `now`. */
const daysSoFar = (now: string): string[] => {
  const ws = wkStart(now);
  return Array.from({ length: diffD(now, ws) + 1 }, (_, i) => addD(ws, i));
};

/** Finished workouts and classes this week (training tracked that day), and the last one. */
function workoutsOf(days: string[]): Card['workouts'] {
  let n = 0,
    last: string | null = null;
  for (const d of days) {
    if (!trackingOn(d).train) continue;
    const g = readDay(d).gym;
    if (liftDone(d) || (g?.done && g.choice === CLASS_ID)) {
      n++;
      last = d;
    }
  }
  if (!n || !last) return undefined;
  const g = readDay(last).gym,
    // Names are not dated (the owner's rule): a workout shows by the name it has now.
    name = (g && isWorkout(g.choice) ? cardText(cfg().workouts[g.choice]?.name) : cardText(classLabel())) ?? 'Workout',
    mins = lengthOf(g?.s, g?.e),
    // The numbers worth kudos (combined review, 14 Dec): the sets logged, the new bests and the heaviest set. The set
    // is dropped by filterCard unless "Heaviest lifts" is shared too.
    lifted = liftDone(last) ? liftNumbers(last) : null;
  return {
    n: Math.min(n, MAX_WORKOUTS),
    last: {
      name,
      d: last,
      ...(mins >= 1 && mins <= MAX_MINS ? { mins } : {}),
      ...(lifted?.sets ? { sets: Math.min(lifted.sets, MAX_SETS) } : {}),
      ...(lifted?.bests ? { bests: Math.min(lifted.bests, MAX_TOPS) } : {}),
      ...(lifted?.best ? { best: lifted.best } : {}),
    },
  };
}

/** A workout's sets logged (a weight or reps), its new bests, and its heaviest set (then most reps): not timed holds. */
function liftNumbers(d: string): { sets: number; bests: number; best: Top | null } {
  const names = exerciseNames(),
    timed = new Set([...knownExercises()].filter(([, x]) => x.u === 'sec').map(([id]) => id));
  let sets = 0,
    best: Top | null = null;
  for (const [id, list] of Object.entries(readDay(d).gym?.sets ?? {})) {
    for (const x of list) {
      const w = x?.w ?? 0,
        r = x?.r ?? 0;
      if (w > 0 || r > 0) sets++;
      if (timed.has(id) || !(w > 0 && w <= MAX_KG && r >= 1 && r <= MAX_REPS)) continue;
      const name = cardText(names[id]);
      if (name && (!best || w > best.w || (w === best.w && r > best.r)))
        best = { name, w: Math.round(w * 100) / 100, r };
    }
  }
  return { sets, bests: newBests(d).length, best };
}

/** The heaviest set of each lift this week (then the most reps at that weight), in the order first done. Sets with no
 *  weight and timed holds are not lifts' top sets. */
function topsOf(days: string[]): Card['tops'] {
  const names = exerciseNames(),
    timed = new Set([...knownExercises()].filter(([, x]) => x.u === 'sec').map(([id]) => id)),
    best = new Map<string, { w: number; r: number }>();
  for (const d of days) {
    if (!trackingOn(d).train || !liftDone(d)) continue;
    for (const [id, sets] of Object.entries(readDay(d).gym?.sets ?? {})) {
      if (timed.has(id)) continue;
      for (const x of sets) {
        const w = x?.w ?? 0,
          r = x?.r ?? 0;
        if (!(w > 0 && w <= MAX_KG && r >= 1 && r <= MAX_REPS)) continue;
        const b = best.get(id);
        if (!b || w > b.w || (w === b.w && r > b.r)) best.set(id, { w: Math.round(w * 100) / 100, r });
      }
    }
  }
  const out: NonNullable<Card['tops']> = [];
  for (const [id, b] of best) {
    const name = cardText(names[id]);
    if (name && out.length < MAX_TOPS) out.push({ name, ...b });
  }
  return out.length ? out : undefined;
}

/** The study plans that have hit this week's target so far (study tracked today), by their names now. */
function plansHit(now: string): string[] {
  if (!trackingOn(now).study) return [];
  const ws = wkStart(now),
    targets = planWeekTargets(now);
  return plansOn(now)
    .filter((p) => (targets[p.id] ?? 0) > 0 && planDone(p.id, ws, now) >= (targets[p.id] ?? 0))
    .map((p) => cardText(p.name) ?? 'Study');
}

/** Exams sat this week up to today (each on its own day's plans, study tracked that day), named as they are now; a
 *  plan's last exam finishes the plan. */
function examsDone(days: string[]): NonNullable<Card['names']>['done'] {
  const now = studyPlans(),
    out: NonNullable<NonNullable<Card['names']>['done']> = [];
  for (const d of days) {
    if (!trackingOn(d).study) continue;
    for (const p of plansOn(d))
      for (const e of p.exams) {
        if (e.date !== d || out.length >= MAX_PLANS_SHOWN) continue;
        const plan = now.find((x) => x.id === p.id) ?? p,
          exam = plan.exams.find((x) => x.id === e.id) ?? e,
          planName = cardText(plan.name) ?? cardText(examLabel(p, e)) ?? 'Study',
          examName = exam.name ? cardText(exam.name) : null,
          end = !p.exams.some((x) => x.date > d);
        out.push({
          plan: planName,
          ...(examName ? { exam: examName } : {}),
          ...(end ? { end: true as const } : {}),
          d,
        });
      }
  }
  return out.length ? out : undefined;
}

/** The days this week, up to today, the protein target was hit (macros tracked that day, each day's own target). */
function proteinOf(now: string): Card['protein'] {
  const ws = wkStart(now),
    days = proteinWeek(ws, now).days.filter((x) => x.ok && x.d <= now && trackingOn(x.d).food === 'mfp').length;
  return days ? { days } : undefined;
}

/** Your card for the week of `now`, with only the areas switched on in `on`, and only what has happened. */
export function buildCard(on: Share, now: string = today()): Card {
  const days = daysSoFar(now),
    c: Card = { week: wkStart(now) };
  if (on.workouts) {
    const w = workoutsOf(days);
    if (w) c.workouts = w;
  }
  if (on.tops) {
    const t = topsOf(days);
    if (t) c.tops = t;
  }
  if (on.target || on.names) {
    const hit = plansHit(now);
    if (on.target && hit.length) c.target = true;
    const done = on.names ? examsDone(days) : undefined;
    if (on.names && ((on.target && hit.length) || done))
      c.names = {
        ...(on.target && hit.length ? { hit: hit.slice(0, MAX_PLANS_SHOWN) } : {}),
        ...(done ? { done } : {}),
      };
  }
  if (on.protein) {
    const p = proteinOf(now);
    if (p) c.protein = p;
  }
  // Never larger than the account takes.
  return fitCard(filterCard(c, on));
}

/* ---------- what is shown of a card ---------- */
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** The week's dates: "23–29 Nov", or "30 Nov – 6 Dec" across two months. */
export function weekDates(week: string): string {
  const end = addD(week, 6);
  return pd(week).getMonth() === pd(end).getMonth()
    ? `${pd(week).getDate()}–${fmtS(end)}`
    : `${fmtS(week)} – ${fmtS(end)}`;
}
/** A day this week as people say it: "today", "yesterday", or the day's name. */
const dayWord = (d: string, now: string): string =>
  d === now ? 'today' : d === addD(now, -1) ? 'yesterday' : dayFull(dow(d));

/** Today in London: the account's weeks are London's (cards.ts weekNow), wherever the phone is. */
const LONDON = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const londonToday = (): string => {
  const p = Object.fromEntries(LONDON.formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};
/** Someone's card if it is this week's (London's), else null: a card held from before Monday midnight, until the next
 *  load, is nothing this week. */
export const thisWeeksCard = (c: Card | null | undefined, week: string = wkStart(londonToday())): Card | null =>
  c && c.week === week ? c : null;
/** Friends' one line for someone you follow: "3 workouts this week · study target hit", or "Not sharing yet". */
export function summaryLine(held: Card | null | undefined, week?: string): string {
  const c = thisWeeksCard(held, week);
  if (!c) return 'Not sharing yet';
  const parts: string[] = [];
  if (c.workouts) parts.push(`${plural(c.workouts.n, 'workout', 'workouts')} this week`);
  if (c.target) parts.push('study target hit');
  if (c.protein) parts.push(`protein target hit ${plural(c.protein.days, 'day', 'days')}`);
  if (!parts.length) {
    const done = c.names?.done?.[0];
    if (done) parts.push(done.end ? `finished ${done.plan}` : `exam done: ${done.exam ?? done.plan}`);
    else if (c.tops) parts.push(`top sets for ${plural(c.tops.length, 'lift', 'lifts')}`);
  }
  return parts.length ? capital(parts.join(' · ')) : 'Not sharing yet';
}

export interface CardRow {
  title: string;
  sub?: string;
  /** Top sets: one line per lift. */
  lines?: string[];
}
/** A card's rows on someone's profile, in order: workouts, top sets, the study target, exams and plans finished, and
 *  protein. `now` is today, for "today" and "yesterday". */
export function cardRows(c: Card, now: string = today()): CardRow[] {
  const rows: CardRow[] = [];
  if (c.workouts) {
    const l = c.workouts.last;
    rows.push({
      title: plural(c.workouts.n, 'workout', 'workouts'),
      sub: `Last: ${l.name}${l.mins ? ` · ${l.mins} min` : ''}, ${dayWord(l.d, now)}`,
    });
  }
  if (c.tops) rows.push({ title: 'Top sets', lines: c.tops.map((t) => `${t.name} · ${t.w} kg × ${t.r}`) });
  if (c.target) {
    const hit = c.names?.hit;
    rows.push({ title: 'Hit this week’s study target ✓', ...(hit?.length ? { sub: hit.join(' · ') } : {}) });
  }
  for (const x of c.names?.done ?? []) {
    const day = capital(dayWord(x.d, now));
    rows.push(
      x.end
        ? { title: `Finished ${x.plan}`, sub: x.exam ? `${x.exam}, ${day}` : day }
        : { title: `Exam done: ${x.exam ?? x.plan}`, sub: x.exam ? `${x.plan}, ${day}` : day },
    );
  }
  if (c.protein)
    rows.push({
      title: 'Protein target hit',
      sub: `${plural(c.protein.days, 'day', 'days')} this week`,
    });
  return rows;
}

/* ---------- sending it ---------- */
/** The card last sent from this phone in this visit (as sent), so an unchanged card isn't sent again. */
let sent = '',
  timer: ReturnType<typeof setTimeout> | undefined,
  sending = false,
  again = false;
/** Sends your card if it has changed: only once the account has confirmed who is signed in, and only once "What I
 *  share" has been saved (until then nothing is shared, so nothing is sent). */
export async function publish(): Promise<void> {
  if (!confirmed || !account || typeof fetch === 'undefined') return;
  if (sending) {
    again = true;
    return;
  }
  sending = true;
  try {
    if (social.share === undefined) await loadShare();
    const on = social.share;
    if (!on) return;
    // London's day, as the account counts weeks (a phone abroad would otherwise send the wrong week near midnight).
    const card = buildCard(on, londonToday()),
      body = JSON.stringify(card);
    if (body === sent) return;
    if ((await sendCard(card)) === true) sent = body;
  } finally {
    sending = false;
    if (again) {
      again = false;
      publishSoon();
    }
  }
}
/** Sends the card a moment from now, so a burst of changes is one send. */
export function publishSoon(ms = 3000): void {
  clearTimeout(timer);
  timer = setTimeout(() => void publish(), ms);
}
let week = '';
/** Starts sending: after the account loads, after changes made here, when the app comes back, and as the week turns. */
export function startSharing(): void {
  // Each load asks again what is shared (it may have been changed on another device).
  whenLoaded(() => {
    forgetShare();
    publishSoon(500);
  });
  onLocalChange(() => publishSoon());
  whenAccountChanges(() => {
    sent = '';
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') publishSoon(1000);
  });
  setInterval(() => {
    const w = wkStart(londonToday());
    if (w !== week) {
      week = w;
      publishSoon(0);
    }
  }, 60_000);
}
/** After "What I share" is saved: send at once (switches changed). */
export function publishNow(): void {
  sent = '';
  publishSoon(0);
}
