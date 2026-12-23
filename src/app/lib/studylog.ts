// Phase L5: where a study session goes when it is logged (owner's rules, 10 Dec 15:18). Pure: no store reads.
// - A planned study block is a time WINDOW, not an amount. A session inside it marks it done with what really
//   happened ("Studied 2 h · 18:00–20:00"), never "1 h left" on the block: what is left is only ever counted against
//   the plan's target (studyplans.ts planProgress).
// - A session (the timer's, or time logged by hand with its start) that overlaps a planned study block of its plan
//   attaches to that block. Otherwise it becomes its own row on the day's timeline at its real start and finish
//   ("Practice Exam · 21:10–21:55 · 45 min").
// - The 25/5 timer (owner approved; research: scheduled breaks): 25 minutes of study, 5 of break, a longer break of 15
//   after every fourth study part; or 15/3 or 45/10 (study round two). Only the study parts count as study; the row
//   keeps the real start and finish.
import { pad, uid } from '../../shared/model/dates.ts';
import { fig } from './words.ts';
import { MAX_EXTRA } from '../../shared/model/defaults.ts';
import type { StudyType } from '../../shared/model/studyplans.ts';
import type { Day } from '../../shared/model/types.ts';

/** A study session to log: its real start and finish (HH:MM; a finish before the start is past midnight), the
 *  minutes studied, its plan, subject, and the block or extra study it was started for (if any). */
export interface Session {
  s: string;
  e: string;
  m: number;
  p?: string;
  sub?: string;
  id?: string;
  /** What it was started for already held study when it started: add to it, never replace it (L5 r2 #4). */
  had?: boolean;
  /** Study round two: what kind of study it was, and its topic, if said. */
  ty?: StudyType;
  tp?: string;
}
/** A planned study window on the day: a block of the weekly plan (not skipped), or study added to the day. */
export interface Window {
  id: string;
  from: 'block' | 'extra';
  s: string;
  e: string;
  /** Its length in minutes, for a window with a start and no finish. */
  m: number;
  /** Its plan (already worked out: the block's own, or the day's first plan). */
  p: string;
  label: string;
}
export type Placed = { day: Day; to: 'block' | 'extra' | 'session'; id: string } | null;

/** Minutes since midnight. */
const at = (t: string): number => {
  const [h = 0, m = 0] = t.split(':').map(Number);
  return h * 60 + m;
};
const clock = (n: number): string => {
  const x = ((Math.round(n) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`;
};
/** A span in minutes since the day's midnight, a finish at or before the start being the next day. */
function span(s: string, e: string, m: number): [number, number] | null {
  if (!s) return null;
  const a = at(s);
  if (!e) return m > 0 ? [a, a + m] : null;
  const b = at(e);
  // A finish the same as the start is the same minute (a session under a minute), never a whole day (L5 r1 #9).
  return [a, b > a ? b : b === a ? a + Math.max(1, m) : b + 1440];
}
/** Minutes two spans share. */
const overlap = (x: [number, number], y: [number, number]): number =>
  Math.max(0, Math.min(x[1], y[1]) - Math.max(x[0], y[0]));

/** The finish of a session that started at `s` and ran `m` minutes. */
export const endOf = (s: string, m: number): string => clock(at(s) + m);
/** The clock time of a moment (ms since 1970), in the phone's time. */
export const clockAt = (ms: number): string => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** "Log time": the start it suggests, `m` minutes before now (not before midnight: logged time is today's). */
export function logStart(nowMs: number, m: number): string {
  const d = new Date(nowMs),
    n = d.getHours() * 60 + d.getMinutes() - Math.round(m);
  return clock(Math.max(0, n));
}

/** The window a session attaches to: the one it was started for, if still planned; otherwise the planned window of
 *  its plan (any plan when it has none) it overlaps most (the earlier on a tie). Null: it is a session of its own. */
export function windowFor(ses: Session, windows: readonly Window[]): Window | null {
  if (ses.id) {
    const w = windows.find((x) => x.id === ses.id);
    if (w) return w;
  }
  const me = span(ses.s, ses.e, ses.m);
  if (!me) return null;
  let best: Window | null = null,
    most = 0;
  for (const w of windows) {
    if (ses.p && w.p !== ses.p) continue;
    const sp = span(w.s, w.e, w.m),
      n = sp ? overlap(me, sp) : 0;
    if (n > most || (n === most && n > 0 && best && at(w.s) < at(best.s))) {
      best = w;
      most = n;
    }
  }
  return best;
}
/** The earlier start and later finish of two sessions in one window (the window's own day). */
function widen(s1: string, e1: string, s2: string, e2: string): [string, string] {
  const a = span(s1, e1, 0),
    b = span(s2, e2, 0);
  if (!a || !b) return [s2, e2];
  return [clock(Math.min(a[0], b[0])), clock(Math.max(a[1], b[1]))];
}

/**
 * The day with a session logged (a copy; the record given is not changed):
 * - on the window it attaches to (the timer's, or a time logged by hand: plan = intention, log = what happened):
 *   - a block not yet ticked is ticked with the real minutes, start and finish;
 *   - a block already holding study never loses it (L5 r1 #5): a timed session there takes this one too (minutes
 *     added, but never more than the span from the earlier start to the later finish, so sessions that overlap don't
 *     count twice); a plain tick (no times) keeps its minutes and adds these, never more than the block's window
 *     and the session span together (L5 r2 #5), and stays without times. The one exception: the block the timer was
 *     started for, ticked by hand while it ran (not before), takes the timer's time in place of the tick;
 *   - study added to the day (the one the session was started for, done or not, or one not yet done that it overlaps)
 *     is marked done with the real minutes, at its real times; the one the timer was started for, already done when
 *     it started, takes the session too, as a timed tick does;
 * - otherwise, as a session of its own: study done at its real start and finish, with its plan, named after it.
 * Null when it needs a new row and the day already holds MAX_EXTRA things added to it.
 */
export function placeSession(rec: Day, ses: Session, windows: readonly Window[], planName: string): Placed {
  const day = JSON.parse(JSON.stringify(rec)) as Day,
    m = Math.max(1, Math.round(ses.m)),
    // Study added to the day that the session was started for, even if marked done while it ran.
    chosen = ses.id ? day.extra?.find((y) => y.id === ses.id && y.kind === 'study') : undefined,
    w = chosen ? null : windowFor(ses, windows),
    // Only a plan chosen for the session is stored: without one, it counts for its block's plan or the day's first
    // (studyplans.ts planOfTick), as study logged before Phase L5 does.
    p = ses.p;
  if (w?.from === 'block') {
    const t = (day.t ??= {}),
      was = t[w.id]?.k === 'study' ? t[w.id] : undefined,
      timed = !!was?.s && !!was.e,
      // The timer's own block, ticked by hand while it ran (not before it started): the timer's time in place of the
      // tick.
      fresh = !was || (!timed && ses.id === w.id && !ses.had),
      sub = ses.sub || was?.sub,
      plan = p ?? was?.p,
      ty = ses.ty ?? was?.ty,
      tp = withTopic(was?.tp, ses.tp);
    if (fresh)
      t[w.id] = {
        m,
        k: 'study',
        l: w.label,
        ...(sub ? { sub } : {}),
        ...(p ? { p } : {}),
        s: ses.s,
        e: ses.e,
        ...(ses.ty ? { ty: ses.ty } : {}),
        ...(ses.tp ? { tp: [ses.tp] } : {}),
      };
    else if (timed && was?.s && was.e) {
      const [s, e] = widen(was.s, was.e, ses.s, ses.e),
        sp = span(s, e, 0),
        most = sp ? sp[1] - sp[0] : 1440;
      t[w.id] = {
        m: Math.min(1440, Math.max(was.m, Math.min(was.m + m, most))),
        k: 'study',
        l: w.label,
        ...(sub ? { sub } : {}),
        ...(plan ? { p: plan } : {}),
        s,
        e,
        ...(ty ? { ty } : {}),
        ...(tp.length ? { tp } : {}),
      };
    } else if (was) {
      // A plain tick (the window, no times): never more than the window and the session together span, so the same
      // time logged twice counts once (L5 r2 #5).
      const win = span(w.s, w.e, w.m),
        me = span(ses.s, ses.e, m),
        most = win && me ? Math.max(win[1], me[1]) - Math.min(win[0], me[0]) : 1440;
      t[w.id] = {
        ...was,
        m: Math.min(1440, Math.max(was.m, Math.min(was.m + m, most))),
        ...(sub ? { sub } : {}),
        ...(plan ? { p: plan } : {}),
        ...(ty ? { ty } : {}),
        ...(tp.length ? { tp } : {}),
      };
    }
    return { day, to: 'block', id: w.id };
  }
  const x = chosen ?? (w ? day.extra?.find((y) => y.id === w.id) : undefined);
  if (x) {
    if (x === chosen && ses.had && x.done && x.s && x.e) {
      // Done before the timer started for it: the timer's time is added, as on a block (L5 r2 #4), never more than
      // the span from the earlier start to the later finish.
      const [s, e] = widen(x.s, x.e, ses.s, ses.e),
        sp = span(s, e, 0);
      x.mins = Math.min(1440, Math.max(x.mins, Math.min(x.mins + m, sp ? sp[1] - sp[0] : 1440)));
      x.s = s;
      x.e = e;
    } else {
      x.mins = m;
      x.s = ses.s;
      x.e = ses.e;
    }
    x.done = true;
    if (ses.sub) x.sub = ses.sub;
    if (p) x.p = p;
    if (ses.ty) x.ty = ses.ty;
    const tps = withTopic(x.tp, ses.tp);
    if (tps.length) x.tp = tps;
    return { day, to: 'extra', id: x.id };
  }
  if ((day.extra ?? []).length >= MAX_EXTRA) return null;
  const id = uid();
  (day.extra ??= []).push({
    id,
    label: planName,
    mins: m,
    kind: 'study',
    s: ses.s,
    e: ses.e,
    done: true,
    ...(ses.sub ? { sub: ses.sub } : {}),
    ...(p ? { p } : {}),
    ...(ses.ty ? { ty: ses.ty } : {}),
    ...(ses.tp ? { tp: [ses.tp] } : {}),
  });
  return { day, to: 'session', id };
}

/** A block's or study's topics with one more session's (each once, in order): a second topic keeps the first. */
const withTopic = (had: readonly string[] | undefined, tp: string | undefined): string[] =>
  [...(had ?? []), ...(tp ? [tp] : [])].filter((x, i, a) => a.indexOf(x) === i).slice(0, 10);

/* ----- words ----- */
/** A range of times, "18:00–20:00". */
export const range = (s: string, e: string): string => (s && e ? `${s}–${e}` : s);
/** A block or study done, as it shows once done: "Studied 2 h · 18:00–20:00" (without times: "Studied 2 h"). */
export const studiedText = (m: number, s?: string, e?: string): string =>
  `Studied ${fig(m)}${s && e ? ` · ${range(s, e)}` : ''}`;
/* ----- the 25/5 timer ----- */
export const POM = { study: 25, rest: 5, long: 15, rounds: 4 } as const;
/** The timer's presets (study round two, AR 33): 15, 25 (the default) and 45 minutes of study, with breaks of 3, 5
 *  and 10, and a long break of 15 after about 90 minutes of study (AR 32): after 6, 4 and 2 parts. */
export type PomLen = 15 | 25 | 45;
export const POM_LENS: readonly PomLen[] = [15, 25, 45];
export const POM_SET: Readonly<Record<PomLen, { rest: number; rounds: number }>> = {
  15: { rest: 3, rounds: 6 },
  25: { rest: POM.rest, rounds: POM.rounds },
  45: { rest: 10, rounds: 2 },
};
/** What "Add 5 minutes" adds to a study part. */
export const PLUS_MIN = 5;
export interface PomNow {
  phase: 'study' | 'break' | 'long';
  /** Which study part this is, or the last one done (1, 2, ...). */
  part: number;
  /** Milliseconds left in this phase. */
  left: number;
  /** Milliseconds of study so far (breaks left out). */
  studied: number;
}
/** Where a timer with breaks is after `ms` milliseconds: `len` minutes a study part (25 when not given), and `plus`
 *  the study parts lengthened by "Add 5 minutes" (a part once for each 5 minutes). */
export function pomAt(ms: number, len: PomLen = 25, plus: readonly number[] = []): PomNow {
  const { rest, rounds } = POM_SET[len] ?? POM_SET[25];
  let r = Math.max(0, ms) / 60000,
    studied = 0;
  for (let part = 1; ; part++) {
    const study = len + PLUS_MIN * plus.filter((x) => x === part).length,
      long = part % rounds === 0,
      brk = long ? POM.long : rest,
      out = (phase: PomNow['phase'], left: number, s: number): PomNow => ({
        phase,
        part,
        left: Math.round(left * 60000),
        studied: Math.round(s * 60000),
      });
    if (r < study) return out('study', study - r, studied + r);
    r -= study;
    studied += study;
    if (r < brk) return out(long ? 'long' : 'break', brk - r, studied);
    r -= brk;
  }
}
/** The whole minutes of study a timer with breaks has counted after `ms` milliseconds. */
export const pomMinutes = (ms: number, len: PomLen = 25, plus: readonly number[] = []): number =>
  Math.round(pomAt(ms, len, plus).studied / 60000);
