// Running batch 2 (owner, 18 Dec 17:58, the recommended answers): the run/walk start. The app's own ladder of 12
// stages (research §1.3.4, a design choice by rule: the longest unbroken run grows by a minute or by half, whichever
// is larger, never by more than 5 minutes), in time, not distance, and with no week numbers: a stage is a session
// recipe done as many times as the person likes, so nobody is ever behind. Each session is a 5-minute walk, the
// run/walk block and a 5-minute walk, all at talking effort. Below stage 1, brisk walking. After three sessions on a
// stage, "Stay on this stage" and "Next stage" are offered as equals; the stage can be moved either way at any time.
// Not called Couch to 5K, and no badges. Pure: nothing here changes a plan by itself.
import { addD, diffD } from './dates.ts';

/** A stage's run/walk block: the runs in minutes, in order, with `walk` minutes between them. */
interface Block {
  runs: number[];
  walk: number;
}
const rep = (n: number, m: number): number[] => Array.from({ length: n }, () => m);
/** Stage 0 is brisk walking; 1 to 12 the ladder (research §1.3.4's table). */
export const LADDER: readonly Block[] = [
  { runs: [], walk: 0 },
  { runs: rep(8, 1), walk: 2 },
  { runs: rep(6, 2), walk: 2 },
  { runs: rep(5, 3), walk: 2 },
  { runs: rep(4, 4), walk: 2 },
  { runs: rep(4, 5), walk: 2 },
  { runs: rep(3, 7), walk: 2 },
  { runs: rep(2, 10), walk: 2 },
  { runs: [12, 10], walk: 2 },
  { runs: [15, 10], walk: 2 },
  { runs: [20, 5], walk: 2 },
  { runs: [25], walk: 2 },
  { runs: [30], walk: 2 },
];
export const LAST_STAGE = 12;
/** The 5-minute walks at each end (they're the warm-up and cool-down: running batch 3, item 16). */
export const EDGE_WALK = 5;
/** Brisk walking before the ladder: up to 30 minutes (design choice, in line with the UK CMO advice). */
export const WALK_MINS = 30;
/** Sessions on a stage before "Stay" and "Next stage" are offered (Q1: three). */
export const SESSIONS_TO_OFFER = 3;

/** One part of a session: walking or running, for so many minutes. */
export interface Part {
  k: 'walk' | 'run';
  m: number;
}
export const clampStage = (n: number): number => Math.min(LAST_STAGE, Math.max(0, Math.round(n)));
/** A session's parts in order: a walk, the block, a walk (stage 0: one brisk walk). */
export function parts(stage: number): Part[] {
  const s = clampStage(stage),
    b = LADDER[s] as Block;
  if (!b.runs.length) return [{ k: 'walk', m: WALK_MINS }];
  const out: Part[] = [{ k: 'walk', m: EDGE_WALK }];
  b.runs.forEach((m, i) => {
    if (i) out.push({ k: 'walk', m: b.walk });
    out.push({ k: 'run', m });
  });
  out.push({ k: 'walk', m: EDGE_WALK });
  return out;
}
/** A session's minutes in all. */
export const stageMins = (stage: number): number => parts(stage).reduce((n, p) => n + p.m, 0);
/** Minutes of running in a session. */
export const runMins = (stage: number): number =>
  parts(stage)
    .filter((p) => p.k === 'run')
    .reduce((n, p) => n + p.m, 0);
const times = (n: number): string => (n === 2 ? 'twice' : `${n} times`);
/** The block in a few words: "run 5 min, walk 2 min, 4 times", "run 12 min, walk 2 min, run 10 min", "run 30 min". */
export function blockText(stage: number): string {
  const s = clampStage(stage),
    b = LADDER[s] as Block;
  if (!b.runs.length) return `brisk walk, ${WALK_MINS} min`;
  if (b.runs.length === 1) return `run ${b.runs[0]} min`;
  if (b.runs.every((m) => m === b.runs[0])) return `run ${b.runs[0]} min, walk ${b.walk} min, ${times(b.runs.length)}`;
  return b.runs.map((m) => `run ${m} min`).join(`, walk ${b.walk} min, `);
}
/** The whole session in words, read before starting (Q2: text first). */
export function sessionWords(stage: number): string {
  const s = clampStage(stage);
  if (s === 0)
    return `Walk briskly for up to ${WALK_MINS} minutes, at a pace where you could still talk. About ${WALK_MINS} min.`;
  const b = blockText(s);
  return `Walk ${EDGE_WALK} min to warm up. Then ${b}. Walk ${EDGE_WALK} min to finish. About ${stageMins(s)} min. Run at a pace where you could chat in full sentences.`;
}
/** "Stage 5" or "Brisk walking". */
export const stageName = (stage: number): string => (clampStage(stage) === 0 ? 'Brisk walking' : `Stage ${stage}`);

/** Where the answer to the starting question puts a person (research §1.4): walking first, stage 1, 5, 7 or 10, or
 *  no ladder (30 minutes or more). */
export type RunAnswer = 'walk' | '1' | '5' | '10' | '20' | '30';
export const RUN_ANSWERS: readonly { v: RunAnswer; l: string }[] = [
  { v: 'walk', l: 'I’d rather start with walking' },
  { v: '1', l: 'A minute or two' },
  { v: '5', l: 'About 5 minutes' },
  { v: '10', l: 'About 10 minutes' },
  { v: '20', l: 'About 20 minutes' },
  { v: '30', l: '30 minutes or more' },
];
export const RUN_QUESTION = 'How long can you run without stopping, at a pace where you could chat?';
/** C9 (owner, 19 Dec): the one follow-up for "30 minutes or more" (R9: New under 3 months, Some 3–12, Lots a year). */
export type RunFor = 'lt3' | '3to12' | '1y';
export const RUN_FOR_QUESTION = 'Running regularly for';
export const RUN_FOR: readonly { v: RunFor; l: string }[] = [
  { v: 'lt3', l: 'Under 3 months' },
  { v: '3to12', l: '3–12 months' },
  { v: '1y', l: 'A year or more' },
];
/** The stage an answer starts on, or null for no ladder. */
export function stageFor(a: RunAnswer): number | null {
  return a === 'walk' ? 0 : a === '1' ? 1 : a === '5' ? 5 : a === '10' ? 7 : a === '20' ? 10 : null;
}

/** The ladder as the plan keeps it: the stage, the day it was set, and how many sessions on it were already offered
 *  "Stay" (so the offer comes back after three more). */
export interface RunWalk {
  stage: number;
  since: string;
  stayed?: number;
  /** "Beeps at each change" (Q2: off until switched on). */
  beeps?: true;
}
/**
 * After a gap (research §1.9.2, a design choice): days since the last run/walk session. Up to 7: the same stage.
 * 8–14: one stage back offered. 15–28: two back. 29–56: half the stage, rounded down. Over 8 weeks: back to the
 * start of the ladder you chose (stage 1, or brisk walking from it). Null when nothing is offered.
 */
export function gapOffer(stage: number, lastRun: string | null, today: string): number | null {
  if (!lastRun) return null;
  const gap = diffD(today, lastRun),
    s = clampStage(stage);
  if (gap <= 7 || s <= 1) return null;
  const to = gap <= 14 ? s - 1 : gap <= 28 ? s - 2 : gap <= 56 ? Math.floor(s / 2) : 1;
  const out = Math.max(1, to);
  return out < s ? out : null;
}
/** The sessions on the current stage: days since it was set with a run/walk session logged (one a day counts). */
export function doneOnStage(rw: RunWalk, loggedDays: readonly string[], today: string): number {
  return new Set(loggedDays.filter((d) => d >= rw.since && d <= today)).size;
}
/** Whether "Stay" and "Next stage" are offered now: three sessions on the stage (three more after a "Stay"), not the
 *  last stage, and not in an easier week (the ladder holds its stage then). */
export function offerNext(rw: RunWalk, done: number, easier: boolean): boolean {
  return !easier && rw.stage < LAST_STAGE && done >= (rw.stayed ?? 0) + SESSIONS_TO_OFFER;
}
/** Whether the ladder is finished: three sessions on stage 12. */
export const finished = (rw: RunWalk, done: number): boolean => rw.stage >= LAST_STAGE && done >= SESSIONS_TO_OFFER;
/** The plan's ladder moved to a stage, counting afresh from today. */
export const toStage = (rw: RunWalk, stage: number, today: string): RunWalk => ({
  stage: clampStage(stage),
  since: today,
  ...(rw.beeps ? { beeps: true as const } : {}),
});
/** A stored ladder, made safe, or undefined. */
export function cleanRunWalk(raw: unknown): RunWalk | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.stage !== 'number' || !Number.isFinite(r.stage)) return undefined;
  if (typeof r.since !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.since) || addD(r.since, 0) !== r.since)
    return undefined;
  const out: RunWalk = { stage: clampStage(r.stage), since: r.since };
  if (typeof r.stayed === 'number' && Number.isInteger(r.stayed) && r.stayed > 0 && r.stayed < 1000)
    out.stayed = r.stayed;
  if (r.beeps === true) out.beeps = true;
  return out;
}

/** Where a timed session is, from when it started (Q2: worked out from the clock, never counted by ticks). */
export interface Now {
  /** The part now, its number (from 0) and the seconds left in it; null once the session is over. */
  part: Part | null;
  at: number;
  left: number;
  /** Past half the session's time. */
  half: boolean;
  done: boolean;
}
export function whereAt(stage: number, elapsedSec: number): Now {
  return whereIn(parts(stage), elapsedSec);
}
/** Race plans 6b, F2: a long run with walk breaks as timed parts: run and walk in turn from the start, the last part
 *  cut to fit the run's minutes. */
export function walkParts(mins: number, [run, walk]: readonly [number, number]): Part[] {
  const out: Part[] = [];
  let left = Math.max(0, Math.round(mins));
  while (left > 0 && out.length < 400) {
    const k: Part['k'] = out.length % 2 ? 'walk' : 'run',
      m = Math.min(left, k === 'run' ? run : walk);
    out.push({ k, m });
    left -= m;
  }
  return out;
}
/** Where a timed session of these parts is, from when it started. */
export function whereIn(ps: readonly Part[], elapsedSec: number): Now {
  const total = ps.reduce((n, p) => n + p.m * 60, 0);
  let t = Math.max(0, elapsedSec);
  for (let i = 0; i < ps.length; i++) {
    const len = (ps[i] as Part).m * 60;
    if (t < len)
      return { part: ps[i] as Part, at: i, left: Math.ceil(len - t), half: elapsedSec >= total / 2, done: false };
    t -= len;
  }
  return { part: null, at: ps.length, left: 0, half: true, done: true };
}
