// Progress: the 7-day weight average, change since week 1, lift trends and the one-line summary.
// Pure reads of the store.
import { lenAxis, unitsNow, weightAxis } from './units.ts';
import { anyHabit } from './habits.ts';
import { addD, diffD } from '../../shared/model/dates.ts';
import { allDays, body, readDay } from './docs.ts';
import { knownExercises } from './exercises.ts';
import { signed } from './home.ts';
import { trackingOn } from './dated.ts';
import { exerciseNames, liftSessions, type Pt } from './stats.ts';
import { setText } from './train.ts';

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Weigh-ins about once a week (each 5 to 9 days after the one before) with fewer than SPARSE in 7 days use the last
 *  LAST_N weigh-ins in 4 weeks. Read from the weigh-ins themselves, so a day's line never moves when the plan does. */
const SPARSE = 3,
  LAST_N = 4,
  WEEKLY_GAP = [5, 9] as const;
/** With weigh-ins about once a week up to ins[i], where its last 4 in 4 weeks start; null otherwise. */
function weeklyFrom(ins: readonly string[], i: number): number | null {
  const back4 = addD(ins[i] ?? '', -27);
  let b = Math.max(0, i - (LAST_N - 1));
  while ((ins[b] ?? '') < back4) b++;
  if (b >= i) return null;
  for (let k = b + 1; k <= i; k++) {
    const g = diffD(ins[k] ?? '', ins[k - 1] ?? '');
    if (g < WEEKLY_GAP[0] || g > WEEKLY_GAP[1]) return null;
  }
  return b;
}
/** Whether the latest trend point up to `to` is the last-4-weigh-ins kind, for its label (review r1 #3). */
export function weeklyTrend(to: string): boolean {
  const ins = allDays()
    .filter((d) => d <= to && (readDay(d).w ?? 0) > 0)
    .sort();
  const i = ins.length - 1;
  if (i < 0) return false;
  const lo = ins.findIndex((d) => d >= addD(ins[i] ?? '', -6));
  return i - lo + 1 < SPARSE && weeklyFrom(ins, i) != null;
}
/** Each weigh-in in the range, averaged with the other weigh-ins from the 7 days up to it (looking back before the
 *  range if needed), or with weekly weigh-ins the last 4 in 4 weeks. Single weigh-ins jump about; this line counts. */
export function rolling7(from: string, to: string): Pt[] {
  const ins = allDays()
    .filter((d) => d <= to && (readDay(d).w ?? 0) > 0)
    .sort();
  // A window that slides along the weigh-ins in date order, so long histories stay quick. Each window (7 days at most)
  // is added up afresh, so rounding never drifts from the plain definition.
  const out: Pt[] = [];
  let lo = 0;
  for (let i = 0; i < ins.length; i++) {
    const d = ins[i] ?? '',
      back = addD(d, -6);
    while ((ins[lo] ?? '') < back) lo++;
    if (d < from) continue;
    // Weigh-ins once a week (16 Dec): the trend is the last 4 weigh-ins in 4 weeks, as the weigh-ins page says.
    // Closer weigh-ins (and a week with 3 or more) are as before.
    const a = i - lo + 1 < SPARSE ? (weeklyFrom(ins, i) ?? lo) : lo;
    let sum = 0;
    for (let k = a; k <= i; k++) sum += readDay(ins[k] ?? '').w ?? 0;
    out.push({ x: diffD(d, from), y: r1(sum / (i - a + 1)) });
  }
  return out;
}

/** Waist and hips in the range as the change from the very first measurement, and the waist-to-hip ratio now and at
 *  the start (from the first and latest days with both). */
export function sinceFirst(
  from: string,
  to: string,
): { waist: Pt[]; hips: Pt[]; ratio: { now: number; was: number } | null } {
  const ms = body()
    .meas.filter((m) => m.d <= to)
    .sort((a, b) => a.d.localeCompare(b.d));
  const line = (k: 'waist' | 'hips'): Pt[] => {
    const has = ms.filter((m) => m[k] != null),
      base = has[0]?.[k];
    if (base == null) return [];
    return has.filter((m) => m.d >= from).map((m) => ({ x: diffD(m.d, from), y: r1((m[k] ?? 0) - base) }));
  };
  const both = ms.filter((m) => m.waist && m.hips),
    q = (m: (typeof both)[number] | undefined): number => Math.round(((m?.waist ?? 0) / (m?.hips ?? 1)) * 100) / 100;
  return {
    waist: line('waist'),
    hips: line('hips'),
    ratio: both.length ? { now: q(both[both.length - 1]), was: q(both[0]) } : null,
  };
}

/** Whether anything has been logged yet: a tick, a meal, a set, a habit, a weigh-in, totals, study, a measurement or
 *  a photo. Choices alone (a skipped block, a picked meal) don't count. */
export function hasAnyData(): boolean {
  const b = body();
  if (b.meas.length || b.photos.length) return true;
  return allDays().some((d) => {
    const r = readDay(d);
    return !!(
      Object.keys(r.t ?? {}).length ||
      Object.values(r.meals ?? {}).some((m) => m?.done) ||
      r.gym?.done ||
      Object.keys(r.gym?.sets ?? {}).length ||
      anyHabit(r, d) ||
      r.brisk ||
      r.w ||
      r.mfp ||
      r.food?.length ||
      (r.extra ?? []).some((e) => e.done)
    );
  });
}

/** Every lift done in the range: its best set there, how its top weight (or seconds, or reps) changed from the first
 *  session in the range to the last, and its recent tops for a small trend line. */
export function liftTrends(
  from: string,
  to: string,
  n = 6,
): { id: string; name: string; best: string; up: string | null; pts: number[] }[] {
  const names = exerciseNames(),
    sess = liftSessions(),
    units = new Map([...knownExercises()].map(([id, x]) => [id, x.u] as const));
  // Lifts with no name at all (removed before names were kept, in Phase 17) are left out.
  const ids = Object.keys(names);
  return ids.flatMap((id) => {
    const list = (sess[id] ?? []).filter((x) => x.d >= from && x.d <= to).sort((a, b) => a.d.localeCompare(b.d));
    if (!list.length) return [];
    const u = units.get(id),
      byW = list.some((x) => x.top > 0),
      val = (x: (typeof list)[number]): number => (byW ? x.top : x.reps);
    const best = list.reduce((b, x) => (x.top > b.top || (x.top === b.top && x.reps > b.reps) ? x : b)),
      a = list[0],
      z = list[list.length - 1];
    let up: string | null = null;
    if (a && z && list.length > 1) {
      const diff = val(z) - val(a);
      up = byW
        ? signed(diff, ' kg')
        : diff === 0
          ? 'No change'
          : `${diff > 0 ? '+' : '−'}${Math.abs(diff)}${u === 'sec' ? ' s' : ' reps'}`;
    }
    return [
      { id, name: names[id] ?? id, best: setText(best.top || null, best.reps, u), up, pts: list.slice(-n).map(val) },
    ];
  });
}

/** What moved in the range, in one plain sentence, or null when there is nothing to compare yet. Pass the range's
 *  rolling7 line if it is already worked out. */
export function summary(from: string, to: string, r7?: Pt[]): string | null {
  const ms = body()
    .meas.filter((m) => m.d >= from && m.d <= to)
    .sort((a, b) => a.d.localeCompare(b.d));
  const parts: string[] = [];
  // In the person's units (Settings → Units, 16 Dec); stone and pounds say a change in pounds.
  const say = (
    label: string,
    a: number | undefined,
    b: number | undefined,
    ax: { of: (v: number) => number; unit: string },
  ): void => {
    if (a == null || b == null) return;
    const c = r1(ax.of(b) - ax.of(a));
    if (c !== 0) parts.push(`${label} ${c < 0 ? 'down' : 'up'} ${Math.abs(c)}${ax.unit}`);
  };
  // Only what the person tracks: measurements with body on, weight with weigh-ins on.
  const tr = trackingOn(to);
  if (tr.body)
    for (const [k, l] of [
      ['waist', 'waist'],
      ['hips', 'hips'],
    ] as const) {
      const has = ms.filter((m) => m[k] != null);
      if (has.length > 1) say(l, has[0]?.[k] ?? undefined, has[has.length - 1]?.[k] ?? undefined, lenAxis());
    }
  if (tr.weight) {
    const w = r7 ?? rolling7(from, to);
    const wu = unitsNow().w;
    if (w.length > 1) say('weight', w[0]?.y, w[w.length - 1]?.y, weightAxis(wu === 'st' ? 'lb' : wu));
  }
  if (!parts.length) return null;
  const text = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `${(text ?? '').charAt(0).toUpperCase()}${(text ?? '').slice(1)}.`;
}
