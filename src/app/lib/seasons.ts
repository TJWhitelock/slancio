// Seasonal fun (Phase J): which season it is in London, the Advent calendar's doors and what is behind each one.
// Doors open by date only, never by how the plan is going, and a missed door stays openable to the end of December.
// All content is plain data. Pure: pass the time in; nothing here reads the clock, the store or the DOM.
import { addD } from '../../shared/model/dates.ts';
import { DOORS } from '../../shared/model/rewards.ts';
import type { Skin } from './games/types.ts';

/* ---------- London dates ---------- */

const LONDON = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
/** The date in London at an instant, as "YYYY-MM-DD". Seasons and doors follow UK dates wherever the phone is. */
export function londonDate(at: Date): string {
  const p = Object.fromEntries(LONDON.formatToParts(at).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
/** A "YYYY-MM-DD" date is taken as already in London; an instant is converted. */
const asDate = (when: Date | string): string => (typeof when === 'string' ? when : londonDate(when));

/** Easter Sunday in a year (Gregorian calendar, the anonymous "Meeus/Jones/Butcher" method). */
export function easterSunday(year: number): string {
  const a = year % 19,
    b = Math.floor(year / 100),
    c = year % 100,
    d = Math.floor(b / 4),
    e = b % 4,
    f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4),
    k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7,
    m = Math.floor((a + 11 * h + 22 * l) / 451),
    month = Math.floor((h + l - 7 * m + 114) / 31),
    day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/* ---------- seasons ---------- */

export type SeasonId = 'newYear' | 'valentines' | 'easter' | 'summer' | 'halloween' | 'bonfire' | 'advent';
export interface Season {
  name: string;
  skin: Skin;
}
/** Each season's name and game skin. Labels are singular and lower case unless a name (see SkinItem). */
export const SEASONS: Readonly<Record<SeasonId, Season>> = {
  newYear: {
    name: 'New Year',
    skin: {
      id: 'newYear',
      name: 'Fresh page',
      emoji: '📓',
      items: [
        { label: 'firework', emoji: '🎆' },
        { label: 'sparkler', emoji: '🎇' },
        { label: 'party popper', emoji: '🎉' },
        { label: 'balloon', emoji: '🎈' },
        { label: 'clock', emoji: '🕛' },
        { label: 'notebook', emoji: '📓' },
        { label: 'star', emoji: '🌟' },
      ],
    },
  },
  valentines: {
    name: 'Valentine’s',
    skin: {
      id: 'valentines',
      name: 'Valentine’s',
      emoji: '💌',
      items: [
        { label: 'heart', emoji: '❤️' },
        { label: 'love letter', emoji: '💌' },
        { label: 'rose', emoji: '🌹' },
        { label: 'ribbon', emoji: '🎀' },
        { label: 'chocolate', emoji: '🍫' },
        { label: 'sparkling heart', emoji: '💖' },
      ],
    },
  },
  easter: {
    name: 'Easter',
    skin: {
      id: 'easter',
      name: 'Easter egg hunt',
      emoji: '🥚',
      items: [
        { label: 'egg', emoji: '🥚' },
        { label: 'chick', emoji: '🐣' },
        { label: 'rabbit', emoji: '🐇' },
        { label: 'tulip', emoji: '🌷' },
        { label: 'basket', emoji: '🧺' },
        { label: 'blossom', emoji: '🌸' },
      ],
    },
  },
  summer: {
    name: 'Summer',
    skin: {
      id: 'summer',
      name: 'Summer',
      emoji: '☀️',
      items: [
        { label: 'sun', emoji: '☀️' },
        { label: 'ice cream', emoji: '🍦' },
        { label: 'strawberry', emoji: '🍓' },
        { label: 'sunflower', emoji: '🌻' },
        { label: 'shell', emoji: '🐚' },
        { label: 'kite', emoji: '🪁' },
      ],
    },
  },
  halloween: {
    name: 'Halloween',
    skin: {
      id: 'halloween',
      name: 'Halloween',
      emoji: '🎃',
      items: [
        { label: 'pumpkin', emoji: '🎃' },
        { label: 'ghost', emoji: '👻' },
        { label: 'bat', emoji: '🦇' },
        { label: 'cobweb', emoji: '🕸️' },
        { label: 'sweet', emoji: '🍬' },
        { label: 'full moon', emoji: '🌕' },
      ],
    },
  },
  bonfire: {
    name: 'Bonfire Night',
    skin: {
      id: 'bonfire',
      name: 'Bonfire Night',
      emoji: '🎆',
      items: [
        { label: 'firework', emoji: '🎆' },
        { label: 'sparkler', emoji: '🎇' },
        { label: 'bonfire', emoji: '🔥' },
        { label: 'toffee apple', emoji: '🍎' },
        { label: 'glove', emoji: '🧤' },
        { label: 'hot chocolate', emoji: '☕' },
      ],
    },
  },
  advent: {
    name: 'Advent',
    skin: {
      id: 'advent',
      name: 'Advent',
      emoji: '🎄',
      items: [
        { label: 'present', emoji: '🎁' },
        { label: 'star', emoji: '⭐' },
        { label: 'snowflake', emoji: '❄️' },
        { label: 'bell', emoji: '🔔' },
        { label: 'sock', emoji: '🧦' },
        { label: 'Christmas tree', emoji: '🎄' },
        { label: 'snowman', emoji: '⛄' },
      ],
    },
  },
};

/** The season on a date in London, or null. New Year 1–7 Jan, Valentine's 10–14 Feb, Easter from Good Friday to
 *  Easter Monday, summer all August, Halloween 25–31 Oct, Bonfire Night 1–5 Nov, Advent 1–25 Dec. */
export function seasonOn(when: Date | string): SeasonId | null {
  const d = asDate(when),
    md = d.slice(5),
    easter = easterSunday(Number(d.slice(0, 4)));
  if (md >= '01-01' && md <= '01-07') return 'newYear';
  if (md >= '02-10' && md <= '02-14') return 'valentines';
  if (d >= addD(easter, -2) && d <= addD(easter, 1)) return 'easter';
  if (md.startsWith('08-')) return 'summer';
  if (md >= '10-25' && md <= '10-31') return 'halloween';
  if (md >= '11-01' && md <= '11-05') return 'bonfire';
  if (md >= '12-01' && md <= '12-25') return 'advent';
  return null;
}

/* ---------- the Advent calendar ---------- */

/** locked: its date has not come; open: ready to open (today's, or one missed); opened: opened before. */
export type DoorState = 'locked' | 'open' | 'opened';
/** Doors whose date has come, on a date in December (0 outside December). */
function doorsDue(d: string): number {
  return d.slice(5, 7) === '12' ? Math.min(DOORS, Number(d.slice(8, 10))) : 0;
}
/**
 * Every door's state, or null outside December (the calendar is put away). `opened` is that December's saved list of
 * opened doors. Door n opens on n December, London time, and stays openable to the end of the month. Nothing about the
 * plan is asked: doors are never earned.
 */
export function adventDoors(when: Date | string, opened: readonly number[]): { n: number; state: DoorState }[] | null {
  const d = asDate(when);
  if (d.slice(5, 7) !== '12') return null;
  const due = doorsDue(d),
    was = new Set(opened);
  return Array.from({ length: DOORS }, (_, i) => {
    const n = i + 1;
    return { n, state: n > due ? 'locked' : was.has(n) ? 'opened' : 'open' };
  });
}
/** The saved list after opening door n: sorted, each door once. A door whose date has not come is left shut. */
export function openDoor(when: Date | string, opened: readonly number[], n: number): number[] {
  const ok = Number.isInteger(n) && n >= 1 && n <= doorsDue(asDate(when));
  return [...new Set(ok ? [...opened, n] : opened)].sort((a, b) => a - b);
}
/** The December a time falls in (its year in London), for keeping each year's doors apart. */
export const adventYear = (when: Date | string): number => Number(asDate(when).slice(0, 4));
// Kept in the plan (cfg.rewards.advent): the helpers live in shared/model/rewards.ts, where validate.ts uses them too.
export { cleanDoors, DOORS, loadDoors, type SavedDoors, saveDoors } from '../../shared/model/rewards.ts';

/* ---------- what is behind the doors ---------- */

export type GameKind = 'catch' | 'pairs' | 'hunt';
export type Reward =
  | { kind: 'stamp'; id: string; label: string; emoji: string }
  | { kind: 'meal'; title: string }
  | { kind: 'fact'; text: string }
  | { kind: 'challenge'; text: string; optional: true }
  | { kind: 'treat'; id: string; label: string; emoji: string; text: string };
export interface Door {
  n: number;
  /** The short game played first. There is no way to fail it: the reward follows whatever happens. */
  game: GameKind;
  skin: Skin;
  reward: Reward;
  /** Christmas Day. */
  treat: boolean;
}

/** Seasonal stamps for the Logbook. Their ids get the year added (advent-2026-robin), so each December's are new. */
export const ADVENT_STAMPS: readonly { key: string; label: string; emoji: string }[] = [
  // The key stays as first stored ("advent-2026-robin"); the name says what the picture shows (J-int r1a #9).
  { key: 'robin', label: 'Bird', emoji: '🐦' },
  { key: 'star', label: 'Star', emoji: '⭐' },
  { key: 'snowflake', label: 'Snowflake', emoji: '❄️' },
  { key: 'candle', label: 'Candle', emoji: '🕯️' },
  { key: 'bell', label: 'Bell', emoji: '🔔' },
  { key: 'present', label: 'Present', emoji: '🎁' },
];
/** Vegetarian festive meal ideas, as short titles. Where a usual version isn't vegetarian (stock, ale), the title says
 *  which to use. */
export const MEAL_IDEAS: readonly string[] = [
  'Mushroom and chestnut Wellington',
  'Lentil and cranberry nut roast',
  'Spiced squash and chickpea tagine',
  'Red cabbage, apple and walnut salad',
  'Mushroom, chestnut and cranberry filo parcels',
  'Maple roast parsnips and white beans',
  'Sprouts with chestnuts and orange',
  'Leek and potato soup with vegetable stock',
];
/** True, gentle facts. No health claims. */
export const FUN_FACTS: readonly string[] = [
  'The first Christmas card was sent in 1843, commissioned by Sir Henry Cole.',
  'Norway has given London the Christmas tree in Trafalgar Square every year since 1947.',
  'Christmas crackers were invented in the 1840s by Tom Smith, a London sweet maker.',
  'Snow crystals usually have six sides, because of the way water molecules link up as they freeze.',
  'Reindeer are the only deer where the females usually grow antlers too.',
  'The first royal Christmas broadcast was made on the radio by King George V in 1932.',
  'Victorian postmen wore red coats and were nicknamed robins, which is one reason robins appear on Christmas cards.',
  'The first printed Advent calendars are usually credited to Gerhard Lang, a German printer, in the early 1900s.',
];
/** Small, optional things to try. Nothing to do with food amounts or exercise targets. */
export const CHALLENGES: readonly string[] = [
  'A ten-minute walk to spot festive lights',
  'Five minutes of gentle stretching',
  'Write down three good things from today',
  'Send a kind message to a friend',
  'Tidy one small space for five minutes',
];

const GAMES: readonly GameKind[] = ['catch', 'pairs', 'hunt'];
/** The list entry for the k-th door of its kind in a year. Each year starts six further on, so no door repeats within a
 *  December and, over the years, every meal idea and fun fact comes round. */
function pick<T>(list: readonly T[], k: number, year: number): T | undefined {
  return list.length ? list[(((k + year * 6) % list.length) + list.length) % list.length] : undefined;
}
/** What is behind door n (1 to 25) in a year's calendar: a game that rotates through the three, then a reward that
 *  rotates through stamp, meal idea, fun fact and mini challenge. Door 24 brings a reindeer stamp and door 25 is a
 *  Christmas Day treat. */
export function doorContent(n: number, year: number): Door {
  if (!Number.isInteger(n) || n < 1 || n > DOORS) throw new RangeError(`No door ${n}`);
  const game = GAMES[(n - 1) % GAMES.length] ?? 'catch',
    skin = SEASONS.advent.skin,
    round = Math.floor((n - 1) / 4);
  let reward: Reward;
  // Festive is a mode now (15 Dec), so door 24 brings a stamp of its own.
  if (n === 24) reward = { kind: 'stamp', id: `advent-${year}-eve`, label: 'Reindeer', emoji: '🦌' };
  else if (n === 25)
    reward = {
      kind: 'treat',
      id: `advent-${year}-25`,
      label: 'Christmas Day',
      emoji: '🎄',
      // Fable's Advent review: nothing claimed (every opened door could already be played again).
      text: 'Merry Christmas',
    };
  else {
    const slot = (n - 1) % 4;
    if (slot === 0) {
      const st = pick(ADVENT_STAMPS, round, year) ?? { key: '', label: '', emoji: '' };
      reward = { kind: 'stamp', id: `advent-${year}-${st.key}`, label: st.label, emoji: st.emoji };
    } else if (slot === 1) reward = { kind: 'meal', title: pick(MEAL_IDEAS, round, year) ?? '' };
    else if (slot === 2) reward = { kind: 'fact', text: pick(FUN_FACTS, round, year) ?? '' };
    else reward = { kind: 'challenge', text: pick(CHALLENGES, round, year) ?? '', optional: true };
  }
  return { n, game, skin, reward, treat: n === 25 };
}
