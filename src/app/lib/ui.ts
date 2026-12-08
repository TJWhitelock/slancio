// Screen state (which tab, which day, which sheet is open) and the small messages shown over it.
// None of this is the person's data, and only which sections are open is kept between visits.
import { today } from '../../shared/model/dates.ts';
import type { MacKey } from '../../shared/model/defaults.ts';
import type { Slot } from '../../shared/model/types.ts';
import { emit } from './events.ts';
import type { Range } from './stats.ts';
export type { Range } from './stats.ts';
import { UI_KEY, lsGet, lsPut } from './storage.ts';

export type Tab = 'today' | 'study' | 'gym' | 'food' | 'progress' | 'more';
/** Which bottom sheet is open, and what it is about. */
export type Sheet =
  | {
      k:
        | 'dayOff'
        | 'addStudy'
        | 'logStudy'
        | 'mfp'
        | 'food'
        | 'changeSession'
        | 'restore'
        | 'signOut'
        | 'deleteAll'
        | 'resetPlan';
    }
  /** A block of the weekly schedule: on the day on screen, or on `weekday` when opened from the schedule editor. */
  | { k: 'block'; id: string; weekday?: number }
  /** Something added to the day on screen only. */
  | { k: 'extra' | 'moveStudy'; id: string }
  | { k: 'addItem'; weekday?: number }
  /** The morning weigh-in for day `d`. */
  | { k: 'weigh'; d: string }
  /** One of your own habits, or null to add one. */
  | { k: 'habit'; id: string | null }
  | { k: 'meal' | 'ate'; slot: Slot }
  /** The exercise or meal option at position i in the workout or meal slot being edited. */
  | { k: 'exercise' | 'mealOption'; i: number }
  | { k: 'backup'; text: string }
  /** "How to do it" for an exercise, with its form cue, and the sheet to go back to when it was opened from one. */
  | { k: 'demo'; id: string; name: string; cue?: string; back?: Sheet };
/** Changes whenever a different sheet opens, so its form starts fresh. (The backup text is left out: it can be long.) */
export const sheetKey = (s: Sheet): string => JSON.stringify(s.k === 'backup' ? { k: s.k } : s);
export interface Ui {
  tab: Tab;
  date: string;
  open: Record<string, boolean>;
  range: Range;
  macro: MacKey;
  sheet: Sheet | null;
  editingWeekday: number;
  editingWorkout: string;
  editingSlot: Slot;
  morePage: string | null;
  progressView: 'stats' | 'body';
  /** Today shows one day, or the week as a grid. */
  todayView: 'day' | 'week';
  gymStep: number;
  gymShowAll: boolean;
}
export const ui: Ui = {
  tab: 'today',
  date: today(),
  open: {},
  range: '1m',
  macro: 'p',
  sheet: null,
  editingWeekday: 1,
  editingWorkout: 'lowerA',
  editingSlot: 'breakfast',
  morePage: null,
  progressView: 'stats',
  todayView: 'day',
  gymStep: 0,
  gymShowAll: false,
};

/* ---------- open and closed sections ---------- */
const KEEP = (k: string): boolean => k.startsWith('td-') || k === 'rules' || k === 'tips' || k === 'howto';
try {
  const o = JSON.parse(lsGet(UI_KEY) ?? '{}') as Record<string, unknown>;
  for (const k of Object.keys(o)) if (KEEP(k) && /^[a-z0-9-]{1,40}$/i.test(k)) ui.open[k] = !!o[k];
} catch {
  /* ignore */
}
export function toggleOpen(key: string, current: boolean): void {
  ui.open[key] = !current;
  if (KEEP(key)) {
    const o: Record<string, boolean> = {};
    for (const k of Object.keys(ui.open)) if (KEEP(k)) o[k] = !!ui.open[k];
    lsPut(UI_KEY, JSON.stringify(o));
  }
  emit();
}
export const isOpen = (key: string, def = false): boolean => (ui.open[key] === undefined ? def : !!ui.open[key]);

/* ---------- moving around ---------- */
export function setUi(patch: Partial<Ui>): void {
  Object.assign(ui, patch);
  emit();
}
export function go(tab: Tab, sub: string | null = null): void {
  ui.tab = tab;
  ui.morePage = tab === 'more' ? sub : null;
  try {
    if (location.hash !== `#${tab}`) history.replaceState(null, '', `#${tab}`);
  } catch {
    /* ignore */
  }
  try {
    window.scrollTo(0, 0);
  } catch {
    /* ignore */
  }
  emit();
}
export const openSheet = (s: Sheet | null): void => {
  errMsg = '';
  setUi({ sheet: s });
};
export const closeSheet = (): void => {
  errMsg = '';
  setUi({ sheet: null });
};

/* ---------- passing messages, with an optional Undo ---------- */
export let toastMsg = '';
/** When set, the message carries an Undo button that runs this. It may return a message saying why it did nothing. */
export let toastUndo: (() => string | undefined) | null = null;
let toastT: ReturnType<typeof setTimeout> | undefined;
/** A short message at the bottom. `ms` keeps a longer message up for longer (it defaults to 2.6 s, 7 s with Undo). */
export function toast(m: string, undo?: () => string | undefined, ms?: number): void {
  toastMsg = m;
  toastUndo = undo ?? null;
  emit();
  clearTimeout(toastT);
  toastT = setTimeout(
    () => {
      toastMsg = '';
      toastUndo = null;
      emit();
    },
    ms ?? (undo ? 7000 : 2600),
  );
}
export function runUndo(): void {
  const u = toastUndo;
  toastUndo = null;
  if (u) toast(u() || 'Put back');
}

/* ---------- problems with what was typed ---------- */
/** Shown next to the form (and read out), not just as a passing message. */
export let errMsg = '',
  errAt = '';
export function fail(m: string, at = 'sheet'): void {
  errMsg = m;
  errAt = at;
  buzz([20, 40, 20]);
  if (at === 'sheet' && !ui.sheet) toast(m); // no form open to show it beside
  emit();
}
export function clearFail(): void {
  if (errMsg) {
    errMsg = '';
    emit();
  }
}
export function buzz(p: number | number[] = 12): void {
  try {
    navigator.vibrate?.(p);
  } catch {
    /* ignore */
  }
}

/* ---------- the rest timer between sets ---------- */
export const rest = { end: 0, total: 0 };
export function startRest(sec: number): void {
  rest.total = sec;
  rest.end = Date.now() + sec * 1000;
  emit();
}
export function stopRest(): void {
  if (rest.end) {
    rest.end = 0;
    emit();
  }
}
export function addRest(sec: number): void {
  if (rest.end) {
    rest.end += sec * 1000;
    rest.total += sec;
    emit();
  }
}
