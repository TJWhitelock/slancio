// Phase J's store: the banked good weeks, this December's opened Advent doors and what is kept for good (the Advent
// stamps and the festive accent). All of it lives in the plan (cfg.rewards, shared/model/rewards.ts), so it syncs with
// the account like the rest of the plan and two devices' copies are combined (merge.ts), never one lost.
//
// Rewards are saved on their own (save('cfg', REWARDS_PART)), never as a change to the whole plan: if another device
// has saved the plan since, its plan is taken and only the rewards are combined, so banking a week or opening a door
// never brings back an old plan (J-int r1b #2). And they are saved only once the server has confirmed the account in
// this visit, as every other rewards write: until then a door opened shows at once and is saved when it has.
import { today } from '../../shared/model/dates.ts';
import { REWARDS_PART } from '../../shared/model/merge.ts';
import {
  cleanDoors,
  cleanKept,
  cleanWeeks,
  loadDoors,
  loadWeeks,
  type Rewards,
  saveDoors,
  saveWeeks,
} from '../../shared/model/rewards.ts';
import { cfg, save } from './docs.ts';
import { emit, subscribe } from './events.ts';
import { adventYear, DOORS, doorContent, openDoor } from './seasons.ts';
import { HELD, lsDel, lsPut, readJson } from './storage.ts';
import { account, confirmed } from './sync.ts';

const rewards = (): Rewards => cfg().rewards ?? {};
const writable = (): Rewards => (cfg().rewards ??= {});

/** "Seasonal fun" in Settings: on unless switched off. Off hides the Today card and the Advent calendar; anything
 *  already earned stays in the Logbook. */
export const seasonalOn = (): boolean => cfg().settings.show.seasonal !== false;

/* ---------- good weeks ---------- */

/** The banked good weeks (Mondays), or null when a newer version of the app saved them (read-only here). */
export const savedWeeks = (): string[] | null => loadWeeks(rewards().weeks, today());
/**
 * Banks good weeks: `weeks` from goodWeeks(), added to what is banked, so the total never drops. Saved only when the
 * list grows, and only once the server has confirmed the account in this visit: a stale offline copy saved here would
 * later be sent over a newer plan from another device. Never over a newer version's list.
 */
export function bankWeeks(weeks: readonly string[]): void {
  const was = savedWeeks();
  if (!confirmed || was === null) return;
  const next = cleanWeeks([...was, ...weeks], today());
  if (next.length === was.length) return;
  writable().weeks = saveWeeks(next, today());
  save('cfg', REWARDS_PART);
}

/* ---------- Advent ---------- */

/**
 * Doors opened before the server confirmed the account in this visit, and what they keep, for the account the phone's
 * copy belonged to then. Shown at once, as if saved; saved once the account is confirmed (savedHeld), or dropped if
 * someone else turns out to be signed in. Kept on the phone too (storage HELD), so a reload before then doesn't forget
 * a door whose reward said it was in the Logbook (J-int r2 nit 2).
 */
type Held = { who: string; year: number; doors: number[]; kept: string[] };
let held: Held | null = readHeld();
function readHeld(): Held | null {
  const h = readJson(HELD);
  return typeof h.who === 'string' && h.who && typeof h.year === 'number' && Number.isInteger(h.year)
    ? { who: h.who, year: h.year, doors: cleanDoors(h.doors), kept: cleanKept(h.kept) }
    : null;
}
function hold(h: Held | null): void {
  held = h;
  if (h) lsPut(HELD, JSON.stringify(h));
  else lsDel(HELD);
}
/** What is held for the account on the phone now (nothing for anyone else). */
const heldNow = (): typeof held => (held && held.who === account ? held : null);

/** This December's opened doors (held ones included), or null when a newer version of the app saved them (read-only
 *  here). */
export function openedDoors(now: Date): number[] | null {
  const year = adventYear(now),
    saved = loadDoors(rewards().advent, year),
    h = heldNow();
  return saved && h?.year === year ? cleanDoors([...saved, ...h.doors]) : saved;
}
/** The ids kept (held ones included). */
export const kept = (): string[] => cleanKept([...cleanKept(rewards().kept), ...(heldNow()?.kept ?? [])]);
/** The festive accent colour can be picked in Appearance once door 24 has been opened (any December). */
export const festiveUnlocked = (): boolean => kept().includes('festive');

/** What opening door n keeps for good: its stamp (or Christmas Day's), or the festive accent. */
function keeps(n: number, year: number): string[] {
  const r = doorContent(n, year).reward;
  return r.kind === 'stamp' || r.kind === 'treat' ? [r.id] : r.kind === 'accent' ? ['festive'] : [];
}
/** Stores a year's doors and kept ids into the plan, if that adds anything, and saves only the rewards. */
function store(year: number, doors: readonly number[], add: readonly string[]): void {
  const was = loadDoors(rewards().advent, year),
    a = rewards().advent as { v?: number; year?: number } | undefined;
  // Never over a newer version's doors, nor a later December's.
  const doorsOk = was !== null && !(a?.v === 1 && typeof a.year === 'number' && a.year > year),
    nextDoors = doorsOk ? cleanDoors([...(was ?? []), ...doors]) : [],
    hadKept = cleanKept(rewards().kept),
    nextKept = cleanKept([...hadKept, ...add]);
  const moreDoors = doorsOk && nextDoors.length > (was ?? []).length,
    moreKept = nextKept.length > hadKept.length;
  if (!moreDoors && !moreKept) return;
  const r = writable();
  if (moreDoors) r.advent = saveDoors(year, nextDoors);
  if (moreKept) r.kept = nextKept;
  save('cfg', REWARDS_PART);
}
/** Saves the doors held while the account was unconfirmed, once it is (for the same account only). */
export function savedHeld(): void {
  if (!held || !confirmed) return;
  const h = heldNow();
  hold(null);
  if (h) store(h.year, h.doors, h.kept);
}
// Any change in the app (the account confirmed among them) is a chance to save what is held.
subscribe(savedHeld);
/** For unit tests: forget anything held. */
export function _dropHeldForTest(): void {
  hold(null);
}
/**
 * Opens door n (after its game, whatever happened in it). Only a door whose date has come opens; one opened before
 * changes nothing. False when it can't be opened, or the saved doors are a newer version's. Before the account is
 * confirmed in this visit the door shows as opened at once and is saved once it is (see `held`).
 */
export function openAdventDoor(now: Date, n: number): boolean {
  const doors = openedDoors(now);
  if (!doors) return false;
  const year = adventYear(now),
    next = openDoor(now, doors, n);
  if (!next.includes(n)) return false;
  const had = kept(),
    add = keeps(n, year).filter((id) => !had.includes(id));
  if (next.length === doors.length && !add.length) return true;
  if (!confirmed) {
    const h = heldNow();
    hold({
      who: account,
      year,
      doors: cleanDoors([...(h?.year === year ? h.doors : []), n]),
      kept: cleanKept([...(h?.kept ?? []), ...add]),
    });
    emit();
    return true;
  }
  store(year, next, add);
  return true;
}

export interface AdventStamp {
  id: string;
  /** The door's date. */
  d: string;
  label: string;
  emoji: string;
}
/** The Advent stamps kept, oldest first, each dated by its door, for the Logbook. */
export function adventStamps(): AdventStamp[] {
  const out: AdventStamp[] = [];
  for (const id of kept()) {
    const m = /^advent-(\d{4})-[a-z0-9]+$/.exec(id);
    if (!m) continue;
    const year = Number(m[1]);
    for (let n = 1; n <= DOORS; n++) {
      const r = doorContent(n, year).reward;
      if ((r.kind === 'stamp' || r.kind === 'treat') && r.id === id) {
        out.push({ id, d: `${year}-12-${String(n).padStart(2, '0')}`, label: r.label, emoji: r.emoji });
        break;
      }
    }
  }
  return out.sort((a, b) => a.d.localeCompare(b.d));
}
