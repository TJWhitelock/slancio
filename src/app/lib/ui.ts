// Screen state (which tab, which day, which sheet is open) and the small messages shown over it.
// None of this is the person's data, and only which sections are open is kept between visits.
import { today } from '../../shared/model/dates.ts';
import type { MacKey } from '../../shared/model/defaults.ts';
import type { NumSetting, Slot } from '../../shared/model/types.ts';
import { emit } from './events.ts';
import type { Range } from './stats.ts';
export type { Range } from './stats.ts';
import { UI_KEY, lsGet, lsPut } from './storage.ts';
import { keepRest, keepStep, restOf, stepOf } from './clock.ts';

/** The five tabs, and 'more' (Settings, which opens over them: see go()). */
export type Tab = 'today' | 'study' | 'gym' | 'food' | 'progress' | 'more';
/** One of the five tabs: what is on screen, or under Settings. */
export type TabName = Exclude<Tab, 'more'>;
/** Which bottom sheet is open, and what it is about. */
export type Sheet =
  | {
      /** 'add' is Today's add button: the ways of adding to the day on screen. */
      k:
        | 'add'
        | 'dayOff'
        | 'addStudy'
        | 'logStudy'
        | 'mfp'
        | 'food'
        | 'changeSession'
        /** Workout mode's Finish with sets still to do: it asks first. */
        | 'finish'
        | 'restore'
        | 'signOut'
        | 'deleteAll'
        | 'resetPlan'
        /** Logging the body: a weigh-in, or the Body log page (from Progress's body charts and Today's + button). */
        | 'body';
    }
  /** A block of the weekly schedule: on the day on screen, or on `weekday` when opened from the schedule editor. */
  | { k: 'block'; id: string; weekday?: number }
  /** Workout mode's "···": form tips for exercise `id`, editing the workout, swapping or cancelling it. */
  | { k: 'workoutMenu'; id: string }
  /** The "···" menu of a schedule row on Today: skip or move it today, or go on to edit it for every week. */
  | { k: 'blockMenu'; id: string }
  /** Deleting a schedule block from every week, from a swipe: it asks first, as the row menu's Delete does. */
  | { k: 'deleteBlock'; id: string }
  /** Settings: one target, the class's name or the goal (SettingSheet). */
  | { k: 'setting'; key: SettingKey }
  /** Settings: the plan's start and length, the exam, a new study subject, saving the week to the calendar. */
  | { k: 'plan' | 'exam' | 'subject' | 'calendar' }
  /** Settings → Schedule: copy weekday's blocks to another day. */
  | { k: 'copyDay'; weekday: number }
  /** Settings → Meals: the planned meal for `slot` on `weekday`. */
  | { k: 'mealPick'; weekday: number; slot: Slot }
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
  /** The picker (a calendar, a list of choices) of field `id` on a page: set-up, the study timer. */
  | { k: 'pick'; id: string }
  /** What a screen's charts or numbers mean, behind its info button (one helper line per screen, review L6). */
  | { k: 'about'; title: string; lines: string[] }
  /** "How to do it" for an exercise, with its form cue, and the sheet to go back to when it was opened from one. */
  | { k: 'demo'; id: string; name: string; cue?: string; back?: Sheet };
/** What a one-value Settings sheet can change (see sheets/settings.tsx). */
export type SettingKey = NumSetting | 'className' | 'goal';
/** Changes whenever a different sheet opens, so its form starts fresh. (The backup text is left out: it can be long.) */
export const sheetKey = (s: Sheet): string => JSON.stringify(s.k === 'backup' ? { k: s.k } : s);
export interface Ui {
  /** The tab on screen, or under Settings while Settings is open. */
  tab: TabName;
  /** Settings is open, over the tabs, on its hub (morePage null) or on one of its pages. */
  settings: boolean;
  date: string;
  open: Record<string, boolean>;
  range: Range;
  macro: MacKey;
  sheet: Sheet | null;
  editingWeekday: number;
  editingWorkout: string;
  editingSlot: Slot;
  morePage: string | null;
  /** Progress shows the week as a grid (first), the trends, or the forms for logging the body. */
  progressView: 'week' | 'stats';
  /** Which exercise of the workout is on screen. */
  gymStep: number;
  /** Workout mode is open: the day's workout full screen, over Train, with no tabs (see openWorkout). */
  workout: boolean;
}
export const ui: Ui = {
  tab: 'today',
  settings: false,
  date: today(),
  open: {},
  range: '1m',
  macro: 'p',
  sheet: null,
  editingWeekday: 1,
  editingWorkout: 'lowerA',
  editingSlot: 'breakfast',
  morePage: null,
  progressView: 'week',
  // Today's workout comes back at the exercise that was on screen (kept beside the workout clock).
  gymStep: stepOf(today()) ?? 0,
  workout: false,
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
// Settings, its pages and each open sheet are entries in the browser's history, so the phone's back gesture (and the
// browser's Back) closes the sheet, then the page, then Settings, and only then leaves the app. Tabs are not: switching
// tab replaces the entry, as tab bars do. The hash names where you are (#food, #more, #more/habits), so a reload or a
// saved link opens the same place.

/** Pages, by their key: Settings pages (#more/habits), and the pages that live in a tab (TAB_PAGES). */
export const PAGES: Record<string, string> = {
  track: 'What you track',
  schedule: 'Schedule',
  workouts: 'Workouts',
  programme: 'Pick a programme',
  meals: 'Meals',
  mealplan: 'Meal ideas',
  shopping: 'Shopping list',
  targets: 'Targets and dates',
  habits: 'Habits',
  notify: 'Reminders',
  data: 'Backup and export',
  privacy: 'Privacy',
  guide: 'The plan in one page',
  appearance: 'Appearance',
  body: 'Body log',
};
/**
 * Pages that belong to a tab, not to Settings: they open from that tab, their address names it (#gym/programme), and
 * Back goes to it. They are drawn like Settings pages (full screen with a back chevron). Their keys are the old Settings
 * page keys, so #more/programme and go('more', 'shopping') still open them.
 */
export const TAB_PAGES: Record<string, { tab: TabName; slug: string }> = {
  programme: { tab: 'gym', slug: 'programme' },
  mealplan: { tab: 'food', slug: 'ideas' },
  shopping: { tab: 'food', slug: 'shopping' },
  // Weigh-ins, measurements, photos and blood results, with their history: opened from the + on Progress's weight
  // chart and from Today's + button (it was Progress's "Log body" segment).
  body: { tab: 'progress', slug: 'body' },
};
/** Older names for a page, from before it was renamed: links and code using them still open it. */
const ALIASES: Record<string, string> = { look: 'habits' };
const TAB_NAMES: readonly TabName[] = ['today', 'study', 'gym', 'food', 'progress'];
export const TAB_TITLES: Record<TabName, string> = {
  today: 'Today',
  study: 'Study',
  gym: 'Train',
  food: 'Eat',
  progress: 'Progress',
};
/** A page's current name, or null when there is no such page. */
export const pageName = (p: string | null | undefined): string | null => {
  // Own keys only: "constructor" and the like are not pages.
  const k = p ? (Object.hasOwn(ALIASES, p) ? (ALIASES[p] ?? p) : p) : '';
  return k && Object.hasOwn(PAGES, k) ? k : null;
};

/** What a hash asks for, or null when it names nothing (the app then stays where it is). */
export type Route = Partial<Pick<Ui, 'tab' | 'settings' | 'morePage' | 'progressView' | 'workout'>>;
export function parseHash(hash: string): Route | null {
  const h = hash.replace(/^#/, '');
  // Home and Today are one screen now; old links to Home open Today. #body is the old link to logging the body: the
  // Body log page on Progress now.
  if (h === 'home') return { tab: 'today', settings: false, morePage: null, workout: false };
  if (h === 'body') return { tab: 'progress', settings: true, morePage: 'body' };
  // Progress's two views have their own addresses (the week moved here from Today).
  if (h === 'progress/week' || h === 'progress/trends')
    return {
      tab: 'progress',
      progressView: h === 'progress/week' ? 'week' : 'stats',
      settings: false,
      morePage: null,
      workout: false,
    };
  if ((TAB_NAMES as readonly string[]).includes(h))
    return { tab: h as TabName, settings: false, morePage: null, workout: false };
  // Workout mode, over Train: a reload in the middle of a workout comes back to it.
  if (h === 'workout') return { tab: 'gym', settings: false, morePage: null, workout: true };
  if (h === 'more') return { settings: true, morePage: null };
  if (h.startsWith('more/')) {
    const p = pageName(h.slice(5)),
      home = p ? TAB_PAGES[p] : undefined;
    // An old Settings address of a page that now lives in a tab opens it there.
    return home ? { tab: home.tab, settings: true, morePage: p } : { settings: true, morePage: p };
  }
  // A tab's own page: #gym/programme, #food/ideas, #food/shopping.
  const m = /^([a-z]+)\/([a-z]+)$/.exec(h);
  const k = m
    ? Object.keys(TAB_PAGES).find((x) => TAB_PAGES[x]?.tab === m[1] && TAB_PAGES[x]?.slug === m[2])
    : undefined;
  const home = k ? TAB_PAGES[k] : undefined;
  return k && home ? { tab: home.tab, settings: true, morePage: k } : null;
}
/** The hash for a place: the canonical one, so an old name is replaced by the new one. */
export function hashOf(
  r: Pick<Ui, 'tab' | 'settings' | 'morePage'> & { workout?: boolean; progressView?: Ui['progressView'] },
): string {
  const home = r.morePage && Object.hasOwn(TAB_PAGES, r.morePage) ? TAB_PAGES[r.morePage] : undefined;
  if (r.settings && home) return `#${home.tab}/${home.slug}`;
  return r.settings
    ? r.morePage
      ? `#more/${r.morePage}`
      : '#more'
    : r.workout
      ? '#workout'
      : tabHash(r.tab, r.progressView);
}
/** A tab's address. Progress's names its view (#progress/week, #progress/trends), so a reload, however the tab was
 *  reached (the tab bar, Settings' Done, Back), opens the same view. */
export const tabHash = (tab: TabName, view: Ui['progressView'] = ui.progressView): string =>
  tab === 'progress' ? (view === 'week' ? '#progress/week' : '#progress/trends') : `#${tab}`;
/** A short name for where a hash goes, for "Back to …". */
export function hashTitle(hash: string): string {
  const r = parseHash(hash);
  if (!r) return 'Settings';
  if (r.settings) return r.morePage ? (PAGES[r.morePage] ?? 'Settings') : 'Settings';
  if (r.workout) return 'Workout';
  return TAB_TITLES[r.tab ?? 'today'];
}

/** What this app keeps in each of its history entries. */
interface Entry {
  /** The hash of the entry under this one, when this app put it there. */
  from?: string;
  /** How many Settings entries deep this is (the hub is 1), so Done knows how far back the tabs are. */
  sd?: number;
  /** In Settings: the hash of the tab under it, so a reload keeps that tab for Done to go back to. */
  under?: string;
  /** A sheet was open. */
  sheet?: 1;
  /** A second step of that sheet (a list of choices, the calendar) was open over its body. */
  step?: 1;
  /** Workout mode was opened over the tab in `from`. */
  workout?: 1;
}
const H = (): History | null => (typeof history === 'undefined' ? null : history);
const entry = (): Entry => {
  const st = H()?.state as unknown;
  return st && typeof st === 'object' ? (st as Entry) : {};
};
/** The address's hash; the tab's own when there is none (the app opened at "/", as from the Home Screen). */
const here = (): string => (typeof location === 'undefined' ? '' : location.hash) || tabHash(ui.tab);
// Going back is not instant: the browser moves later and then says so (popstate). Until it has, any other change to
// the history waits its turn, or it would land on the wrong entry.
let goingBack = 0;
let backTimer: ReturnType<typeof setTimeout> | undefined;
const waiting: (() => void)[] = [];
function later(f: () => void): void {
  if (goingBack || waiting.length) waiting.push(f);
  else run(f);
}
function run(f: () => void): void {
  try {
    f();
  } catch {
    /* no history to change (an old browser, or a test without a page) */
  }
}
function settle(): void {
  goingBack = 0;
  clearTimeout(backTimer);
  while (!goingBack && waiting.length) run(waiting.shift() as () => void);
}
/** Goes n entries back, for a change already made on screen. */
function goBack(n: number): void {
  const h = H();
  if (!h || n < 1) return;
  goingBack++;
  // If the browser never answers (nothing was there after all), carry on rather than wait for ever.
  clearTimeout(backTimer);
  backTimer = setTimeout(settle, 1000);
  h.go(-n);
}
const replace = (hash: string): void =>
  later(() => {
    if (location.hash !== hash) H()?.replaceState(H()?.state ?? null, '', hash);
  });

/* Where each screen was scrolled to, so coming back to a tab (or to the Settings hub) puts it where it was. */
const scrolled: Record<string, number> = {};
/** Names the screen on show, for its remembered scroll position. */
export const where = (): string => (ui.settings ? `more/${ui.morePage ?? ''}` : ui.workout ? 'workout' : ui.tab);
/** Where to put the screen that has just been drawn. */
export const scrollFor = (k: string): number => scrolled[k] ?? 0;
function leaving(): void {
  try {
    scrolled[where()] = window.scrollY;
  } catch {
    /* no window (tests) */
  }
}

/* Where the focus goes back to. Opening Settings or one of its pages notes the button that did it, so closing the page
   puts the focus back there; without one, the initial button or the title. The screen is drawn afresh, so the button
   is found again by its key (data-opener), which stays the same when its words change (a row showing its current value)
   and tells repeated buttons apart; failing that, by its accessible name, then by its words. */
interface Opener {
  key: string;
  label: string;
  text: string;
}
const openers: Record<string, Opener> = {};
let pressed: Element | null = null;
let freshPage = false;
function noteOpener(): void {
  const a = typeof document === 'undefined' ? null : document.activeElement;
  // Safari does not focus a tapped button, so the last button pressed counts too.
  const el = [a, pressed].find((x) => x?.isConnected && x.closest('#app') && x.matches('button, [role="button"]'));
  if (el)
    openers[where()] = {
      key: el.getAttribute('data-opener') ?? '',
      label: el.getAttribute('aria-label') ?? '',
      text: el.textContent ?? '',
    };
  else delete openers[where()];
}
/** What to focus once screen `at` is drawn, having come from screen `from`. */
export function focusAfter(at: string, from: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const title = (): HTMLElement | null => document.querySelector<HTMLElement>('#app h1');
  if (freshPage) {
    freshPage = false;
    return title();
  }
  // Workout mode starts at its title (the exercise); leaving it lands on the bar that brings it back, or on Train's
  // first card (the finished workout).
  if (at === 'workout') return document.querySelector<HTMLElement>('#app h1');
  if (from === 'workout')
    return (
      document.querySelector<HTMLElement>('#wip button') ?? document.querySelector<HTMLElement>('#app .donecard h2')
    );
  const o = openers[at];
  delete openers[at];
  // Only when coming back from Settings: switching tabs leaves the focus on the tab bar.
  if (!from.startsWith('more/')) return null;
  const all = [...document.querySelectorAll<HTMLElement>('#app button, #app [role="button"]')];
  const el = !o
    ? undefined
    : ((o.key ? all.find((b) => b.getAttribute('data-opener') === o.key) : undefined) ??
      (o.label
        ? all.find((b) => b.getAttribute('aria-label') === o.label)
        : all.find((b) => !b.getAttribute('aria-label') && b.textContent === o.text)));
  return el ?? (ui.settings ? title() : document.querySelector<HTMLElement>('#app .pagehead .me'));
}

export function setUi(patch: Partial<Ui>): void {
  const had = !!ui.sheet;
  Object.assign(ui, patch);
  // The exercise on screen in today's workout is kept on this phone, so a reload comes back to it. Moving to another
  // day resets the step for that day only: coming back to today picks up the kept one, and is never saved as 0.
  if ('date' in patch && ui.date === today()) ui.gymStep = stepOf(ui.date) ?? ui.gymStep;
  else if ('gymStep' in patch && !('date' in patch) && ui.date === today()) keepStep(ui.date, ui.gymStep);
  if ('sheet' in patch) sheetMoved(had);
  emit();
}
/** An opened sheet gets its own history entry; closing it in the app takes that entry away again. */
function sheetMoved(had: boolean): void {
  // The entry is read when its turn comes: a step back still on its way would otherwise copy the entry being left.
  if (!had && ui.sheet) later(() => H()?.pushState({ ...entry(), sheet: 1 } satisfies Entry, '', here()));
  else if (had && !ui.sheet)
    later(() => {
      // With a step open, its entry is on top of the sheet's: both go.
      const e = entry();
      if (e.sheet) goBack(e.step ? 2 : 1);
    });
}

/* A sheet's second step (a list of choices, the calendar) is an entry of its own, so Back leaves the step and keeps
   the sheet, with what was typed in it. */
let stepBack: (() => void) | null = null;
let stepPopped = false;
/** A step has opened over the sheet's body; `back` closes it. */
export function openStep(back: () => void): void {
  stepBack = back;
  later(() => H()?.pushState({ ...entry(), step: 1 } satisfies Entry, '', here()));
}
/** The step has closed: in the app (its chevron, a pick, Escape) its entry is taken away; after Back it has gone. */
export function closeStep(): void {
  stepBack = null;
  if (stepPopped) {
    stepPopped = false;
    return;
  }
  later(() => {
    if (entry().step) goBack(1);
  });
}

/** Opens a tab, or Settings (`go('more')`) on one of its pages (`go('more', 'habits')`). */
export function go(tab: Tab, sub: string | null = null): void {
  if (tab === 'more') {
    openSettings(sub);
    return;
  }
  leaving();
  const was = ui.settings;
  if (ui.sheet) setUi({ sheet: null });
  ui.tab = tab;
  if (was) shutSettings();
  if (ui.workout) shutWorkout();
  replace(tabHash(tab));
  emit();
}

/* Workout mode: the day's workout full screen, over the tabs, with its own entry in the history (#workout), so the
   phone's Back minimises it and a reload in the middle of a workout comes back to it. The workout itself is saved
   data, so it survives both; the screen only shows it. */
/** Opens workout mode (over Train). */
export function openWorkout(): void {
  if (ui.sheet) setUi({ sheet: null });
  if (ui.workout && !ui.settings) {
    emit();
    return;
  }
  leaving();
  if (ui.settings) shutSettings();
  ui.workout = true;
  ui.tab = 'gym';
  scrolled.workout = 0;
  later(() => H()?.pushState({ from: here(), workout: 1 } satisfies Entry, '', '#workout'));
  emit();
}
/** Takes workout mode off the screen and its entry out of the history. */
function shutWorkout(): void {
  ui.workout = false;
  later(() => {
    if (entry().workout) goBack(1);
  });
}
/** Minimise: back to the tab the workout was opened from (Train after a reload), with the workout still going. */
export function closeWorkout(): void {
  if (!ui.workout || goingBack) return;
  leaving();
  const e = entry(),
    to = e.workout && e.from ? parseHash(e.from) : null;
  ui.workout = false;
  if (to?.tab && !to.settings && !to.workout) {
    ui.tab = to.tab;
    goBack(1);
  } else replace(tabHash(ui.tab));
  emit();
}
function openSettings(sub: string | null): void {
  const p = pageName(sub),
    was = ui.settings;
  if (was && ui.morePage === p) return;
  leaving();
  noteOpener();
  if (ui.sheet) setUi({ sheet: null });
  ui.settings = true;
  ui.morePage = p;
  freshPage = true;
  // A page opened afresh starts at its top.
  scrolled[where()] = 0;
  const hash = hashOf(ui);
  later(() => {
    const e = entry(),
      from = here();
    H()?.pushState({ from, sd: (was ? (e.sd ?? 0) : 0) + 1, under: was ? e.under : from } satisfies Entry, '', hash);
  });
  emit();
}
/** Takes Settings off the screen and its entries out of the history. */
function shutSettings(): void {
  ui.settings = false;
  ui.morePage = null;
  for (const k of Object.keys(openers)) if (k.startsWith('more/')) delete openers[k];
  later(() => {
    const e = entry();
    if (e.sd) goBack(e.sd);
  });
}
/** Done or Escape: back to the tab under Settings. */
export function closeSettings(): void {
  if (!ui.settings) return;
  // Opened from workout mode (Edit exercises): back to the workout.
  if (ui.workout) {
    leaving();
    if (ui.sheet) setUi({ sheet: null });
    shutSettings();
    emit();
    return;
  }
  go(ui.tab);
}
/** The back chevron on a page: back where it came from, or up to its parent when it was opened from a link. */
let upAt = 0;
export function back(): void {
  // A second tap before the browser has moved would read the entry being left and go back twice.
  if (goingBack) return;
  const e = entry(),
    to = e.from ? parseHash(e.from) : null;
  if (to && e.sd && !e.sheet) {
    leaving();
    Object.assign(ui, { settings: false, morePage: null }, to);
    goBack(1);
    emit();
    return;
  }
  // Nothing behind (opened from a link): going up is instant, so a double tap would go up two levels without this.
  const now = Date.now();
  if (now - upAt < 400) return;
  upAt = now;
  leaving();
  const home = ui.morePage ? TAB_PAGES[ui.morePage] : undefined;
  if (ui.settings && home) {
    // A tab's page goes up to its tab.
    ui.settings = false;
    ui.morePage = null;
    ui.tab = home.tab;
  } else if (ui.settings && ui.morePage) {
    // Nothing behind (opened from a link, or reloaded): a Settings page goes up to the hub.
    ui.morePage = null;
    replace(hashOf(ui));
  } else if (ui.settings) ui.settings = false;
  if (!ui.settings) replace(tabHash(ui.tab));
  emit();
}
/** What the back chevron goes back to. */
export function backTitle(): string {
  const e = entry();
  if (e.from && e.sd) return hashTitle(e.from);
  const home = ui.morePage ? TAB_PAGES[ui.morePage] : undefined;
  if (home) return TAB_TITLES[home.tab];
  return 'Settings';
}

/** Shows Progress's week or trends, and puts the view in the address so a reload stays on it. */
export function showProgress(v: Ui['progressView']): void {
  ui.progressView = v;
  if (ui.tab === 'progress' && !ui.settings && !ui.workout) replace(tabHash('progress', v));
  emit();
}

/** Follows the address: on start-up, after Back or Forward, and when a link changes the hash. */
export function followHash(): void {
  // An address that names nothing (the app's first entry, opened as just "/") is the tab under Settings.
  const r = parseHash(here()) ?? (ui.settings ? { settings: false, morePage: null } : null);
  if (!r) return;
  Object.assign(ui, r);
  // The new name for an old link (#home, #more/look, #body). Progress's view addresses stay as they are.
  if (!('progressView' in r)) replace(hashOf(ui));
}
/** The person went Back (or Forward): close what is open on top, then show the place the address names. */
export function onPop(): void {
  if (goingBack) {
    // The app's own step back has arrived; the screen already shows where it went, but the back chevron's label
    // reads the entry it is now on.
    goingBack--;
    if (!goingBack) settle();
    emit();
    return;
  }
  // Forward onto the entry of a step that has since closed, with its sheet still open: step back off it, and leave the
  // sheet as it is.
  if (entry().step && ui.sheet && !stepBack) {
    goBack(1);
    emit();
    return;
  }
  // Back with a step open: the step closes and the sheet stays.
  if (stepBack && ui.sheet) {
    const b = stepBack;
    stepPopped = true;
    b();
    emit();
    return;
  }
  leaving();
  if (ui.sheet) {
    errMsg = '';
    ui.sheet = null;
  }
  followHash();
  // Forward onto the entry of a sheet (or a step) that has since closed: there is nothing to show there, so step back
  // off it.
  const e = entry();
  if (e.sheet && !ui.sheet) goBack(e.step ? 2 : 1);
  else if (e.step && !stepBack) goBack(1);
  emit();
}
/** On start-up: follow the address, and pick up where the history says the app was. */
export function startHistory(): void {
  const h = H();
  if (!h) return;
  const e = entry();
  // Settings reloaded: Done goes back to the tab it was opened over.
  const under = e.sd && e.under ? parseHash(e.under) : null;
  if (under?.tab && !under.settings) ui.tab = under.tab;
  if (under?.workout) ui.workout = true;
  followHash();
  try {
    h.scrollRestoration = 'manual';
    // Opened at "/" (the Home Screen's start address): name the tab, so pages opened from it know where back is.
    if (!location.hash) h.replaceState(h.state, '', tabHash(ui.tab));
    // A sheet does not reopen after a reload, so its entry (and a step's) means nothing now: step back off it.
    if (e.sheet) goBack(e.step ? 2 : 1);
  } catch {
    /* ignore */
  }
  // Remembers the last button pressed, for focus to go back to it (see noteOpener).
  document.addEventListener(
    'click',
    (ev) => {
      pressed = ev.target instanceof Element ? ev.target.closest('button, [role="button"]') : null;
    },
    true,
  );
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
let toastT: ReturnType<typeof setTimeout> | undefined,
  toastEnd = 0,
  toastLeft = 0,
  // The pointer is over the message, or its Undo has the focus: it stays until that ends.
  toastHeld = false;
const hideToast = (): void => {
  toastMsg = '';
  toastUndo = null;
  toastLeft = 0;
  emit();
};
/** A short message at the bottom. `ms` keeps a longer message up for longer (it defaults to 4 s, 7 s with Undo). */
export function toast(m: string, undo?: () => string | undefined, ms?: number): void {
  toastMsg = m;
  toastUndo = undo ?? null;
  emit();
  clearTimeout(toastT);
  const t = ms ?? (undo ? 7000 : 4000);
  toastEnd = Date.now() + t;
  // A new message while the old one is held waits too, with its whole time to come once let go.
  if (toastHeld) toastLeft = t;
  else {
    toastLeft = 0;
    toastT = setTimeout(hideToast, t);
  }
}
/** While the pointer is over the message or its Undo has the focus, it stays; after, it has at least 2 s more. */
export function holdToast(on: boolean): void {
  toastHeld = on;
  if (!toastMsg) return;
  clearTimeout(toastT);
  if (on) toastLeft = Math.max(toastLeft, toastEnd - Date.now());
  else {
    const t = Math.max(2000, toastLeft);
    toastLeft = 0;
    toastEnd = Date.now() + t;
    toastT = setTimeout(hideToast, t);
  }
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
// Rest is only ever in today's workout. It is kept on this phone beside the workout clock (clock.ts), so a reload in
// the middle of a rest carries on counting down.
export const rest = { end: 0, total: 0 };
{
  const r = restOf(today());
  if (r && r.end > Date.now()) Object.assign(rest, r);
}
export function startRest(sec: number): void {
  rest.total = sec;
  rest.end = Date.now() + sec * 1000;
  keepRest(today(), rest);
  emit();
}
export function stopRest(): void {
  keepRest(today(), null);
  if (rest.end) {
    rest.end = 0;
    emit();
  }
}
export function addRest(sec: number): void {
  if (rest.end) {
    rest.end += sec * 1000;
    rest.total += sec;
    keepRest(today(), rest);
    emit();
  }
}

/* The workout just finished, so its summary counts its figures up once (design review 3.5): seen again later, or
   after a reload, it simply shows them. */
let finished: string | null = null;
/** Notes that day `d`'s workout has just been finished. */
export function markFinished(d: string): void {
  finished = d;
}
/** Whether day `d`'s workout has just been finished. Asking never changes the answer (H r1 #8: a summary drawn twice
 *  before it settles must count up all the same); forgetFinished() ends it once the summary is on screen. */
export const justFinished = (d: string): boolean => finished === d;
/** The summary is on screen: seen again later, or after a reload, it simply shows its figures. */
export function forgetFinished(): void {
  finished = null;
}
