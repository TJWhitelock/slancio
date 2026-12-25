// Screen state (which tab, which day, which sheet is open) and the small messages shown over it.
// None of this is the person's data, and only which sections are open is kept between visits.
import type { FoodSwitches } from '../../shared/recipes/rules.ts';
import { type Family, FAMILY_KEYS } from '../../shared/recipes/browse.ts';
import { MEALS, type Meal } from '../../shared/recipes/types.ts';
import { addD, today, wkStart } from '../../shared/model/dates.ts';
import type { MacKey } from '../../shared/model/defaults.ts';
import type { DaySlot, HabitWhen, NumSetting, Slot } from '../../shared/model/types.ts';
import type { Answers, SplitId } from '../../shared/model/trainer.ts';
import { emit } from './events.ts';
import type { Range } from './stats.ts';
import type { ExerciseEdit } from './changes/plan.ts';
export type { Range } from './stats.ts';
import { AREA_KEY, UI_KEY, lsGet, lsPut } from './storage.ts';
import { keepRest, keepStep, restOf, stepOf } from './clock.ts';
import { isHandle } from '../../shared/social.ts';
import { cleanId } from '../../shared/model/validate.ts';

/** Where you can be (layout D, 13 Dec): Home's Today and Feed, Track's areas (their ids are the old ones, so saved
 *  state still reads) and You; and 'more': the layer over them (Settings and the pages: see go()). */
export type Tab = 'today' | 'feed' | 'study' | 'gym' | 'food' | 'you' | 'more';
/** One of the tabs: what is on screen, or under the layer. */
export type TabName = Exclude<Tab, 'more'>;
/** The two views of the You tab (option C): its Progress and its Logbook. */
export type YouView = 'progress' | 'activity';
/** Which bottom sheet is open, and what it is about. */
export type Sheet =
  | {
      /** 'add' is Today's add button: the ways of adding to the day on screen. */
      k:
        | 'add'
        /** Today's "This day" (combined review, 14 Dec): the day off and editing the weekday. */
        | 'day'
        | 'dayOff'
        | 'logStudy'
        | 'mfp'
        /** Reminders on iPhone (phase 2): the three steps to put Slancio on the Home Screen. */
        | 'iphoneSteps'
        /** Settings → Nutrition: work the food targets out again (17 Dec). */
        | 'calc'
        | 'food'
        | 'changeSession'
        /** Workout mode's Finish with sets still to do: it asks first. */
        | 'finish'
        | 'signOut'
        | 'deleteAll'
        | 'resetPlan'
        /** Logging the body: a weigh-in, or the Body log page (from the body charts and Today's + button). */
        | 'body'
        /** Exercise's "···" by Start workout (Phase L1): another workout, not training today, Move…, the week. */
        | 'trainMenu'
        /** Phase L5: the study timer's "···": the subject, and Log time. */
        | 'studyMenu';
    }
  /** A block of the weekly schedule: on the day on screen, or on `weekday` when opened from the schedule editor. */
  | { k: 'block'; id: string; weekday?: number }
  /** Workout mode's "···": form tips for exercise `id`, editing the workout, swapping or cancelling it. */
  | { k: 'workoutMenu'; id: string }
  /** Workout mode's timer for one set of a held exercise (workout extras, 23 Dec): exercise `id`, set `i`. */
  | { k: 'setHold'; id: string; i: number }
  /** The "···" menu of a schedule row on Today: skip or move it today, or go on to edit it for every week. */
  | { k: 'blockMenu'; id: string }
  /** Deleting a schedule block from every week, from a swipe: it asks first, as the row menu's Delete does. */
  | { k: 'deleteBlock'; id: string }
  /** Settings: one target, the class's name or the goal (SettingSheet). */
  | { k: 'setting'; key: SettingKey }
  /** Settings: the plan's start and length, the exam, a new study subject, saving the week to the calendar. Phase L5:
   *  'exam' is the old address of the exam sheet; it opens the study plans' exam sheet (StudyExamSheet) on the exam
   *  that matters today. */
  | { k: 'plan' | 'exam' | 'subject' | 'calendar' }
  /** Phase L5: a study plan (null: a new one) and one of its exams (null: a new one, `plan` null: the first plan's). */
  | { k: 'studyPlan'; id: string | null }
  /** `date`: open on the exam's date (Study's "A later sitting"). */
  | { k: 'studyExam'; plan: string | null; id: string | null; date?: true }
  /** Study round two: a practice paper (`day` and `id` null: a new one). */
  | { k: 'paper'; day: string | null; id: string | null }
  /** Your week: copy a weekday's blocks to other days ("Copy to other days…"). */
  | { k: 'copyDays'; weekday: number }
  /** Your week: add a workout day, and (when it fits) one more workout a week. */
  | { k: 'addWorkoutDay' }
  /** "Move…" a workout or a study block on day `d`: just this week or every week, then the day. */
  | { k: 'move'; id: string; d: string }
  /** Something added to the day on screen only. */
  | { k: 'extra'; id: string }
  /** `study`: with Study chosen (Study's exam day, "Add a block anyway"). */
  | { k: 'addItem'; weekday?: number; study?: true }
  /** The morning weigh-in for day `d`. */
  | { k: 'weigh'; d: string }
  /** One of your own habits, or null to add one. */
  | { k: 'habit'; id: string | null; fill?: HabitFill }
  /** "My physio's exercises" (21 Dec): an entry's sheet, adding (null) or changing one, and an entry's hold timer. */
  | { k: 'physio' | 'physioHold'; id: string }
  | { k: 'physioEdit'; id: string | null }
  | { k: 'meal' | 'ate'; slot: DaySlot }
  /** The exercise at position i in the workout being edited. */
  | { k: 'exercise'; i: number }
  /** The picker (a calendar, a list of choices) of field `id` on a page: set-up, the study timer. */
  | { k: 'pick'; id: string }
  /** What a screen's charts or numbers mean, behind its info button (one helper line per screen, review L6). */
  | { k: 'about'; title: string; lines: string[] }
  /** "How to do it" for an exercise, with its form cue, and the sheet to go back to when it was opened from one. */
  | { k: 'demo'; id: string; name: string; cue?: string; back?: Sheet }
  /** Yoga batch A: a Yoga or Stretch habit's routines, one routine (its list, then the player), "How to do it" for a
   *  position (and the sheet to go back to). */
  | { k: 'routines'; habit: string }
  | { k: 'routine'; id: string; habit: string }
  | { k: 'pose'; id: string; back?: Sheet }
  /** Yoga batch C: a session's stretch (after-session routine `id`, at the size chosen, if any: else picked on it),
   *  and the stretch library (the four routines and the week's minutes per area). */
  | { k: 'stretch'; id: string; size?: 5 | 10 }
  | { k: 'stretches' }
  /** Yoga batch B: a Meditate habit's techniques, and one technique (its steps, then the practice), with the length
   *  picked on the list, if any. */
  | { k: 'techniques'; habit: string; mins?: number }
  | { k: 'technique'; id: string; habit: string; mins?: number }
  /** Yoga batch B (review): Meditate's own menu on Today: its techniques, and "Not for me right now". */
  | { k: 'habitMenu'; habit: string }
  /** Home-kit plan (20 Dec): "What you have at home", from Settings; Change version for an exercise in workout mode. */
  | { k: 'homeKit' }
  | { k: 'version'; id: string }
  /** The personal trainer: using split `id` with the answers given, ongoing or for a block of weeks (Phase K). */
  | { k: 'split'; id: SplitId; a: Answers }
  /** Phase L3: work on day `d` (just that day: other hours, an extra shift, leave or a day off). */
  | { k: 'workDay'; d: string }
  /** Phase L3: something on day `d` at another time that day only (Plan week): its key (planner.ts Placed.key). */
  | { k: 'planAt'; d: string; key: string }
  /** A cardio session on day `d` (Phase L4 with L3): tick it, its minutes or distance, and when you went. */
  | { k: 'cardioLog'; d: string; id: string }
  /** Phase L4: a fixed cardio session (null: a new one), and the cardio plan's activities and sessions a week. */
  | { k: 'cardioFixed'; id: string | null }
  | { k: 'cardioActs' | 'cardioCount' }
  /** Running batch 2: "Train for something", a goal plan for the cardio plan. */
  | { k: 'goal' }
  /** Race plans 6b, F3: "Add a recent time" on a 10k or half plan. */
  | { k: 'recent' }
  /** The Recipes list's Filters (P4, 21 Dec). */
  | { k: 'recipeFilters' }
  /** Cook with what I have (25 Dec): the things you have now, for the Recipes page's meal. */
  | { k: 'recipeCook'; meal: Meal }
  /** Log it (food rework PR 3, 22 Dec): the recipe on screen, at size `pct`, logged to one of today's meals (`meal`
   *  first). */
  | { k: 'logRecipe'; code: string; meal: DaySlot; pct: number }
  /** Phase L4, "Your own" split: the library to add to day `day`, a day's name, and moving exercise `i` to another
   *  day or taking it out (the button way of dragging). */
  | { k: 'ownAdd' | 'ownDay'; day: string }
  | { k: 'ownEx'; day: string; i: number }
  /** Race plans 6a, C (Q8): a leg exercise added near a race: Add after the race · Add now. `at`: its place in the day
   *  (dragged in), else the end. */
  | { k: 'raceAdd'; day: string; id: string; at?: number }
  /** …and the same from Settings › Workouts: exercise `i` of `workout` saved with `edit` (review: one rule, one sheet). */
  | { k: 'raceAdd'; workout: string; i: number; edit: ExerciseEdit }
  /** Social: choosing your @handle and name (the first time Friends opens, and from its settings), Friends' settings,
   *  and the "···" of someone you follow or who follows you. */
  | { k: 'socialHandle' | 'socialSettings' | 'socialShare' | 'socialPic' }
  | { k: 'friendMenu'; handle: string; name: string; list: 'following' | 'followers'; since?: number }
  // Stage 3: who gave kudos to a post, and a comment's options (delete; on your own post, remove its author).
  | { k: 'kudos'; pid: string }
  | { k: 'commentMenu'; pid: string; cid: string; handle: string; name: string; mine: boolean; ownPost: boolean }
  | { k: 'postMenu'; pid: string };
/** A new habit's name (and when it is due) filled in from elsewhere: "Make a habit for this" on a physio entry. */
export interface HabitFill {
  label: string;
  when?: HabitWhen;
}
/** What a one-value Settings sheet can change (see sheets/settings.tsx). */
export type SettingKey = NumSetting | 'className' | 'goal' | 'name' | 'sex' | 'born';
/** Changes whenever a different sheet opens, so its form starts fresh. */
export const sheetKey = (s: Sheet): string => JSON.stringify(s);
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
  morePage: string | null;
  /** Which exercise of the workout is on screen. */
  gymStep: number;
  /** Workout mode is open: the day's workout full screen, over Train, with no tabs (see openWorkout). */
  workout: boolean;
  /** The Advent calendar's door whose game (then reward) is on screen, or null for the doors (J-int r1a #1). It has its
   *  own history entry (#today/advent/9), so Back from a game or a reward goes to the doors. */
  door: number | null;
  /** The week (its Monday) on Plan week and Week review: one setting of their own, so moving between weeks there never
   *  moves the day on Today (L1 r1). */
  week: string;
  /** The range of Exercise's lifts and Diet's food by week (L1 r1: they lost Trends' ranges when they moved). */
  areaRange: Range;
  /** Which of You's three views is open: kept for the visit, and named in the address (#you, #you/activity,
   *  #you/logbook). */
  you: YouView;
  /** You's Activity: how many times "Show earlier" was pressed in this visit (8 more weeks each). */
  youMore?: number;
  /** History's filter (combined review, 14 Dec): everything, or workouts, study or cardio only. */
  historyKind?: 'all' | 'gym' | 'study' | 'cardio';
  /** Social: the @handle whose profile is on screen (#friends/p/<handle>), or on a post's page (#friends/post/<pid>) the
   *  post's random id; otherwise null. Only ever a value, never a key. */
  friend: string | null;
  /** Friends' two tabs (owner, 17 Dec): Following (#friends) or Followers (#friends/followers). */
  friendsView: FriendsView;
  /** The recipe page (P5, 21 Dec): which recipe (#diet/recipe/<code>), for which meal, and the size and portions to
   *  start on (the list's pick, or what was added to a day); null on any other page. */
  recipe: RecipeView | null;
  /** The Recipes page's list (25 Dec): its meal and dish, from its address (#diet/recipelist/dinner/curry), so a
   *  reload shows the same list; null on any other page. */
  recipeList: RecipeListView | null;
}
/** A Recipes list's meal and what it is of: All (no family, no start), a family, Something different's families, or
 *  a start chip. */
export interface RecipeListView {
  meal: Meal;
  family: Family | null;
  families: Family[];
  start: 'ready30' | 'freezes' | 'fuel' | null;
}
const LIST_STARTS = ['ready30', 'freezes', 'fuel'] as const;
/** A list's address after #diet/recipelist/: "dinner/curry", "dinner/other:soup+pie", "dinner/freezes", "dinner/all". */
const listPath = (v: RecipeListView): string =>
  `${v.meal}/${v.start ?? v.family ?? (v.families.length ? `other:${v.families.join('+')}` : 'all')}`;
/** A list from its address, each part only ever a known value (never the address's own text), or null. */
function listOfPath(meal: string, what: string): RecipeListView | null {
  const m = MEALS.find((x) => x === meal);
  if (!m) return null;
  const v: RecipeListView = { meal: m, family: null, families: [], start: null };
  if (what === 'all') return v;
  const start = LIST_STARTS.find((x) => x === what);
  if (start) return { ...v, start };
  const family = FAMILY_KEYS.find((x) => x === what);
  if (family) return { ...v, family };
  if (!what.startsWith('other:')) return null;
  const parts = what.slice(6).split('+'),
    families = parts.map((x) => FAMILY_KEYS.find((k) => k === x));
  if (!parts.length || families.some((x) => !x) || new Set(parts).size !== parts.length) return null;
  return { ...v, families: families as Family[] };
}
export interface RecipeView {
  code: string;
  meal?: Slot;
  pct?: number;
  portions?: 1 | 2 | 4;
  /** From the Recipes list: the switches it used (its own, from its Filters), so the page sizes it the same way. */
  sw?: FoodSwitches;
}
/** A recipe code from an address or a link: the import's rule (16 characters or fewer, letters, digits, - and _). */
export const recipeCode = (v: unknown): string | null => {
  const c = cleanId(v);
  return c && c.length <= 16 ? c : null;
};
export type FriendsView = 'following' | 'followers';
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
  morePage: null,
  // Today's workout comes back at the exercise that was on screen (kept beside the workout clock).
  gymStep: stepOf(today()) ?? 0,
  workout: false,
  door: null,
  week: wkStart(today()),
  areaRange: '3m',
  you: 'progress',
  friend: null,
  friendsView: 'following',
  recipe: null,
  recipeList: null,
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
  // 16 Dec: how often you weigh in, and measurements on that day.
  weighins: 'Weigh-ins',
  schedule: 'Your week',
  weekday: 'Edit a day',
  workouts: 'Workouts',
  // Combined review, 14 Dec: one Programme page and one Change programme (the split page); the older programme list is
  // a page of it. Exercise's and Nutrition's settings have one page each.
  programme: 'Your programme',
  exercise: 'Exercise',
  nutrition: 'Nutrition',
  // P4 (21 Dec): the Recipes list; since the cookbook (food rework PR 3) from the Nutrition tab's book icon. Meal ideas'
  // and the shopping list's keys are its aliases now.
  recipes: 'Recipes',
  // The Recipes page's list (a tile or a start chip) and its search (owner's mockup, 25 Dec).
  recipelist: 'Recipes',
  recipesearch: 'Search recipes',
  // P5 (21 Dec): one recipe, from the Recipes list or a meal's sheet (#diet/recipe/<code>).
  recipe: 'Recipe',
  habits: 'Habits',
  notify: 'Notification settings',
  data: 'Export and delete',
  privacy: 'Privacy',
  guide: 'The plan in one page',
  appearance: 'Appearance',
  units: 'Units',
  body: 'Body log',
  advent: 'Advent calendar',
  // Phase L1: You's pages, which took over from the Progress tab, and Plan week on Today. (You itself and its Logbook
  // are the You tab since the owner's navigation, 11 Dec.)
  week: 'Week review',
  trends: 'Trends',
  planweek: 'Plan week',
  // L1 r1: a day other than today, in Exercise or Diet (#exercise/day/2026-12-07), opened from Today.
  exday: 'Exercise',
  dietday: 'Nutrition',
  // Phase L2: the Settings groups' own pages.
  cardio: 'Cardio and classes',
  studyset: 'Plans and exams',
  // Phase L3: the Planner's work hours.
  work: 'Work',
  // Phase L4: the split picker, "Your own" split, the cardio plan and its fixed sessions, and the workouts done.
  split: 'Change programme',
  own: 'Your own split',
  cardioplan: 'Cardio plan',
  cardiofixed: 'Fixed sessions',
  exhistory: 'Past workouts',
  // Social, stage 1: Friends (from You's top bar since 13 Dec), finding people, and someone's profile (FRIEND_PAGES).
  friends: 'Friends',
  // Feed's notifications (the owner, 13 Dec: a page, as Strava's, in place of stage 4's small box).
  notifications: 'Notifications',
  friend: 'Profile',
  friendpost: 'Post',
};
/**
 * Social's pages, over Home's Feed (layout D, 13 Dec; they were over You) with addresses of their own: #friends,
 * #friends/notifications, #friends/p/<handle> and #friends/post/<pid> (#friends/find, Find people's, opens Friends
 * since 14 Dec). Back from Friends or Notifications goes to Feed (both open from Feed's top bar); from a profile, to
 * Friends.
 */
const FRIEND_PAGES: readonly string[] = ['friends', 'notifications', 'friend', 'friendpost'];
/** The Friends pages that open from Feed's top bar (Notifications: from the bell, on Home only since 17 Dec; opened from a
 *  link or a reload, these go up to Feed). In the app, Back goes to wherever they were opened from. */
const FROM_FEED: readonly string[] = ['friends', 'notifications'];
const isFriendPage = (p: string | null | undefined): boolean => !!p && FRIEND_PAGES.includes(p);
/** Pages over another page: opened from a link or reloaded, Back goes up to it (the Recipes page's list and search). */
const UP_TO: Readonly<Record<string, string>> = { recipelist: 'recipes', recipesearch: 'recipes' };
const upTo = (p: string | null | undefined): string | undefined =>
  p && Object.hasOwn(UP_TO, p) ? UP_TO[p] : undefined;
/**
 * Pages that belong to a tab, not to Settings: they open from that tab, their address names it (#gym/programme), and
 * Back goes to it. They are drawn like Settings pages (full screen with a back chevron). Their keys are the old Settings
 * page keys, so #more/programme and go('more', 'programme') still open them.
 */
export const TAB_PAGES: Record<string, { tab: TabName; slug: string }> = {
  programme: { tab: 'gym', slug: 'programme' },
  workouts: { tab: 'gym', slug: 'workouts' },
  split: { tab: 'gym', slug: 'split' },
  own: { tab: 'gym', slug: 'own' },
  cardioplan: { tab: 'gym', slug: 'cardio' },
  cardiofixed: { tab: 'gym', slug: 'fixed' },
  exhistory: { tab: 'gym', slug: 'history' },
  recipes: { tab: 'food', slug: 'recipes' },
  recipelist: { tab: 'food', slug: 'recipelist' },
  recipesearch: { tab: 'food', slug: 'recipesearch' },
  recipe: { tab: 'food', slug: 'recipe' },
  // The Advent calendar opens from Today's seasonal card (and from You in December).
  advent: { tab: 'today', slug: 'advent' },
  // Phase L1: planning the week, from Today's top bar (it was "Plan the week as" on Progress's week).
  planweek: { tab: 'today', slug: 'plan' },
};
/**
 * Phase L1: the pages that belong to You, not to a tab or to Settings (#you/week). They open over whichever tab is on
 * show, and Back with nothing behind goes up to the You tab. Body log was on Progress (#progress/body), opened from the
 * weight chart and Today's + button; Week review and Trends were Progress's two views. The Logbook was one too; it is
 * now the You tab's second view (#you/logbook).
 */
export const YOU_PAGES: readonly string[] = ['week', 'trends', 'body'];
const isYouPage = (p: string | null | undefined): boolean => !!p && YOU_PAGES.includes(p);
/**
 * L1 r1: the day pages. Exercise and Diet show today only, so a day gone by (or to come) opens on a page of its own from
 * Today's rows: its class, foods and workout, to see and correct. The address carries the day (#diet/day/2026-12-07),
 * and Back goes to Today, still on that day.
 */
export const DAY_PAGES: Readonly<Record<string, 'gym' | 'food'>> = { exday: 'gym', dietday: 'food' };
const dayPageOf = (p: string | null | undefined): 'gym' | 'food' | undefined =>
  p && Object.hasOwn(DAY_PAGES, p) ? DAY_PAGES[p] : undefined;
/** A real date from an address, written out again from the calendar (never the address's own text), or null. Keys
 *  in the stored data are dates, so nothing from an address reaches them unchecked (CodeQL: remote property injection). */
const dayOf = (s: string): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = addD(s, 0);
  return d === s ? d : null;
};
/** Older names for a page, from before it was renamed: links and code using them still open it. */
const ALIASES: Record<string, string> = {
  look: 'habits',
  // Phase L5: the study plans and their exams have one page.
  plans: 'studyset',
  exams: 'studyset',
  // Combined review, 14 Dec: one home each. The trainer is Change programme; Weight training is Your programme;
  // Targets and dates and Goals are on each area's page (Settings' hub, which lists them).
  trainer: 'split',
  weights: 'programme',
  // Find people's search is on Friends (decision 6A, 14 Dec).
  findpeople: 'friends',
  // Food rework (22 Dec): the Diet page is part of Settings › Nutrition, and so are the Meals editor and Meal preferences
  // since their pages went (PR 4). Since the cookbook (PR 3), Meal ideas (#diet/ideas) and the shopping list made from
  // its ideas open Recipes.
  diettype: 'nutrition',
  meals: 'nutrition',
  mealprefs: 'nutrition',
  mealplan: 'recipes',
  ideas: 'recipes',
  shopping: 'recipes',
};
/** Each tab's name as a segment (Today and Feed are Home's; Exercise and Nutrition, Diet's new name, are Health's). */
export const TAB_TITLES: Record<TabName, string> = {
  today: 'Today',
  feed: 'Feed',
  gym: 'Exercise',
  study: 'Study',
  food: 'Nutrition',
  you: 'You',
};
/** Each tab's address (Phase L1: Train became Exercise and Eat became Diet; the ids stayed). */
const TAB_SLUGS: Record<TabName, string> = {
  today: 'today',
  feed: 'feed',
  gym: 'exercise',
  study: 'study',
  food: 'diet',
  you: 'you',
};
/** Every name a tab has had in an address: its own, its id, and the names before Phase L1. */
const TAB_ALIASES: Record<string, TabName> = {
  today: 'today',
  home: 'today',
  feed: 'feed',
  study: 'study',
  exercise: 'gym',
  gym: 'gym',
  train: 'gym',
  diet: 'food',
  food: 'food',
  eat: 'food',
  // You was a layer behind the initial button (Phase L1), and Progress a tab before that.
  you: 'you',
  progress: 'you',
};
const tabNamed = (h: string): TabName | null => (Object.hasOwn(TAB_ALIASES, h) ? (TAB_ALIASES[h] ?? null) : null);
/** A page's current name, or null when there is no such page. */
export const pageName = (p: string | null | undefined): string | null => {
  // Own keys only: "constructor" and the like are not pages.
  const k = p ? (Object.hasOwn(ALIASES, p) ? (ALIASES[p] ?? p) : p) : '';
  return k && Object.hasOwn(PAGES, k) ? k : null;
};

/** What a hash asks for, or null when it names nothing (the app then stays where it is). */
export type Route = Partial<
  Pick<
    Ui,
    | 'tab'
    | 'settings'
    | 'morePage'
    | 'workout'
    | 'door'
    | 'date'
    | 'week'
    | 'you'
    | 'friend'
    | 'friendsView'
    | 'recipe'
    | 'recipeList'
  >
>;
/** Social's pages from their address. A handle is taken only when it is one (isHandle: the shape, not reserved), so
 *  nothing else from the address reaches the page, and it is only ever used as a value (CodeQL: remote property
 *  injection). */
function friendRoute(h: string): Route | null {
  // Friends' pages belong to Home's Feed (layout D, 13 Dec: its button is on Feed's top bar).
  const at = (morePage: string, friend: string | null = null): Route => ({
    tab: 'feed',
    settings: true,
    morePage,
    friend,
  });
  // Following, the first tab, or Followers (owner, 17 Dec). Find people went (14 Dec): its search is on Following.
  if (h === 'friends' || h === 'friends/find') return { ...at('friends'), friendsView: 'following' };
  if (h === 'friends/followers') return { ...at('friends'), friendsView: 'followers' };
  if (h === 'friends/notifications') return at('notifications');
  const handle = /^friends\/p\/([a-z0-9_]{1,20})$/.exec(h)?.[1];
  if (handle !== undefined) return isHandle(handle) ? at('friend', handle) : null;
  // A post (stage 3): its random id, kept in `friend` (see Ui.friend).
  const pid = /^friends\/post\/([0-9a-f]{16})$/.exec(h)?.[1];
  return pid !== undefined ? at('friendpost', pid) : null;
}
/** The You tab on one of its views. */
const youTab = (you: YouView): Route => ({ tab: 'you', settings: false, morePage: null, workout: false, you });
export function parseHash(hash: string): Route | null {
  const h = hash.replace(/^#/, '');
  // An Advent door's game or reward (#today/advent/9), over the calendar.
  const door = /^today\/advent\/([1-9]|1\d|2[0-5])$/.exec(h);
  if (door) return { tab: 'today', settings: true, morePage: 'advent', door: Number(door[1]) };
  // Home and Today are one screen now; old links to Home open Today. #body is the old link to logging the body: the
  // Body log page, on You now.
  if (h === 'home') return { tab: 'today', settings: false, morePage: null, workout: false };
  if (h === 'body') return { settings: true, morePage: 'body' };
  // The You tab, on Progress or the Logbook; and You's pages (Phase L1). The Progress tab went: its address opens You,
  // its week and trends their pages. #more/you and #more/logbook were You and the Logbook as Settings pages.
  if (h === 'you' || h === 'progress' || h === 'more/you') return youTab('progress');
  if (h === 'more/logbook') return youTab('activity');
  const you = /^(?:you|progress)\/([a-z]+)$/.exec(h)?.[1];
  // History (#you/history, 14 Dec) is the old Activity; the Logbook went, and its address opens History too
  // (readiness P13).
  if (you === 'history' || you === 'activity' || you === 'logbook') return youTab('activity');
  if (you) return YOU_PAGES.includes(you) ? { settings: true, morePage: you } : null;
  const tab = tabNamed(h);
  if (tab === 'you') return youTab('progress');
  if (tab) return { tab, settings: false, morePage: null, workout: false };
  // Workout mode, over Train: a reload in the middle of a workout comes back to it.
  if (h === 'workout') return { tab: 'gym', settings: false, morePage: null, workout: true };
  if (h === 'more') return { settings: true, morePage: null };
  if (h === 'friends' || h.startsWith('friends/')) return friendRoute(h);
  // A recipe's page (P5): #diet/recipe/<code>, the code only ever a value that passes the import's rule.
  const rc = /^(?:diet|food|eat)\/recipe\/([^/]+)$/.exec(h)?.[1];
  if (rc !== undefined) {
    const code = recipeCode(rc);
    return code ? { tab: 'food', settings: true, morePage: 'recipe', recipe: { code } } : null;
  }
  // The Recipes page's list with its meal and dish (25 Dec): #diet/recipelist/dinner/curry.
  const rl = /^(?:diet|food|eat)\/recipelist\/([a-z]+)\/([a-z0-9:+-]+)$/.exec(h);
  if (rl) {
    const recipeList = listOfPath(rl[1] ?? '', rl[2] ?? '');
    return recipeList ? { tab: 'food', settings: true, morePage: 'recipelist', recipeList } : null;
  }
  // A day page (#exercise/day/2026-12-07, or under an old name of the tab): over Today, on that day.
  const day = /^([a-z]+)\/day\/(\d{4}-\d{2}-\d{2})$/.exec(h),
    dayTab = day ? tabNamed(day[1] ?? '') : null,
    dayPage = Object.keys(DAY_PAGES).find((k) => DAY_PAGES[k] === dayTab);
  if (day) {
    const date = dayPage ? dayOf(day[2] ?? '') : null;
    return dayPage && date ? { tab: 'today', settings: true, morePage: dayPage, date } : null;
  }
  if (h.startsWith('more/')) {
    // A day page needs its day, which only its own address carries: #more/exday is the hub, as an unknown page is. So
    // does a profile its handle. Friends and Find people open over You, as from their own addresses.
    const n = pageName(h.slice(5)),
      bare = dayPageOf(n);
    // A day page with no day (#more/exday) is the tab itself, today (combined review, 14 Dec), not the Settings hub.
    if (bare) return { tab: bare, settings: false, morePage: null, workout: false, date: today() };
    const p = n === 'friend' || n === 'friendpost' ? null : n,
      home = p ? TAB_PAGES[p] : undefined;
    if (p === 'friends' || p === 'notifications')
      return friendRoute(p === 'notifications' ? 'friends/notifications' : 'friends');
    // An old Settings address of a page that now lives in a tab opens it there.
    return home ? { tab: home.tab, settings: true, morePage: p } : { settings: true, morePage: p };
  }
  // Plan week on a week of its own (L1 r2 #6): #today/plan/2026-12-14, its Monday (any day of it reads as its week).
  const pw = /^today\/plan\/(\d{4}-\d{2}-\d{2})$/.exec(h)?.[1];
  if (pw !== undefined) {
    const w = dayOf(pw);
    return w ? { tab: 'today', settings: true, morePage: 'planweek', week: wkStart(w) } : null;
  }
  // A tab's own page: #exercise/programme, #diet/ideas, #diet/shopping (or under an old name of the tab, #gym/programme).
  const m = /^([a-z]+)\/([a-z]+)$/.exec(h),
    of = m ? tabNamed(m[1] ?? '') : null,
    // An old slug of a page that went (#exercise/trainer is Change programme since 14 Dec).
    slug = m
      ? TAB_PAGES[ALIASES[m[2] ?? ''] ?? '']?.tab === of
        ? TAB_PAGES[ALIASES[m[2] ?? ''] ?? '']?.slug
        : m[2]
      : '';
  const k = m ? Object.keys(TAB_PAGES).find((x) => TAB_PAGES[x]?.tab === of && TAB_PAGES[x]?.slug === slug) : undefined;
  const home = k ? TAB_PAGES[k] : undefined;
  return k && home ? { tab: home.tab, settings: true, morePage: k } : null;
}
/** The hash for a place: the canonical one, so an old name is replaced by the new one. */
export function hashOf(
  r: Pick<Ui, 'tab' | 'settings' | 'morePage'> & {
    workout?: boolean;
    door?: number | null;
    date?: string;
    week?: string;
    you?: YouView;
    friend?: string | null;
    friendsView?: FriendsView;
    recipe?: RecipeView | null;
    recipeList?: RecipeListView | null;
  },
): string {
  if (r.settings && r.morePage === 'advent' && r.door) return `#today/advent/${r.door}`;
  if (r.settings && r.morePage === 'friends') return r.friendsView === 'followers' ? '#friends/followers' : '#friends';
  if (r.settings && r.morePage === 'notifications') return '#friends/notifications';
  if (r.settings && r.morePage === 'friend') return r.friend ? `#friends/p/${r.friend}` : '#friends';
  if (r.settings && r.morePage === 'friendpost') return r.friend ? `#friends/post/${r.friend}` : '#friends';
  if (r.settings && r.morePage === 'recipe') return r.recipe ? `#diet/recipe/${r.recipe.code}` : '#diet/recipes';
  if (r.settings && r.morePage === 'recipelist' && r.recipeList) return `#diet/recipelist/${listPath(r.recipeList)}`;
  const dayTab = r.settings ? dayPageOf(r.morePage) : undefined;
  if (dayTab) return `#${TAB_SLUGS[dayTab]}/day/${r.date ?? today()}`;
  const home = r.morePage && Object.hasOwn(TAB_PAGES, r.morePage) ? TAB_PAGES[r.morePage] : undefined;
  // Plan week names its week when it isn't this one, so a reload keeps it (L1 r2 #6).
  if (r.settings && r.morePage === 'planweek' && r.week && wkStart(r.week) !== wkStart(today()))
    return `#today/plan/${wkStart(r.week)}`;
  if (r.settings && home) return `#${TAB_SLUGS[home.tab]}/${home.slug}`;
  if (r.settings && isYouPage(r.morePage)) return `#you/${r.morePage}`;
  return r.settings ? (r.morePage ? `#more/${r.morePage}` : '#more') : r.workout ? '#workout' : tabHash(r.tab, r.you);
}
/** A tab's address: You's names its view when it is Activity or the Logbook. */
export const tabHash = (tab: TabName, you: YouView = ui.you): string =>
  tab === 'you' && you === 'activity' ? '#you/history' : `#${TAB_SLUGS[tab] ?? tab}`;
/** A short name for where a hash goes, for "Back to …". */
export function hashTitle(hash: string): string {
  const r = parseHash(hash);
  if (!r) return 'Settings';
  if (r.settings && r.morePage === 'friends') return r.friendsView === 'followers' ? 'Followers' : 'Following';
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
/** Runs `f` once the history has settled (after a sheet's close has gone back), as the next change to it. */
export const afterHistory = (f: () => void): void => later(f);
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
export const where = (): string =>
  ui.settings
    ? `more/${ui.morePage ?? ''}${ui.door ? `/${ui.door}` : ''}${dayPageOf(ui.morePage) ? `/${ui.date}` : ''}`
    : ui.workout
      ? 'workout'
      : ui.tab;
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
   puts the focus back there; without one, the title. The screen is drawn afresh, so the button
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
/** An element the new screen has just put the focus on itself (a day opened from Week review, Phase L1): kept there,
 *  rather than moved to the button that opened the layer. */
let claimed: Element | null = null;
export const claimFocus = (el: Element | null): void => {
  claimed = el;
};
/** Focuses an element once the screen has drawn it (it may not be there yet: a card brought back by Undo). Gives up
 *  after a few frames. Only an element that can't take the focus itself gets tabindex="-1": a button keeps its place
 *  in the Tab order (L6ui r1). */
export function focusWhenDrawn(sel: string, frames = 20): void {
  if (typeof document === 'undefined' || typeof requestAnimationFrame === 'undefined') return;
  const el = document.querySelector<HTMLElement>(sel);
  if (el) {
    if (!el.hasAttribute('tabindex') && !el.matches('button, a[href], input, select, textarea')) el.tabIndex = -1;
    el.focus({ preventScroll: false });
  } else if (frames > 0) requestAnimationFrame(() => focusWhenDrawn(sel, frames - 1));
}
/** What to focus once screen `at` is drawn, having come from screen `from`. */
export function focusAfter(at: string, from: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const own = claimed;
  claimed = null;
  // The screen is drawn afresh on a move, so a claim from an earlier screen has gone from the page.
  if (own?.isConnected && document.activeElement === own) {
    freshPage = false;
    return null;
  }
  const title = (): HTMLElement | null => document.querySelector<HTMLElement>('#app h1');
  if (freshPage) {
    freshPage = false;
    return title();
  }
  // Workout mode starts at its title (the exercise); leaving it lands on the bar that brings it back, or on Train's
  // first card (the finished workout).
  if (at === 'workout') return document.querySelector<HTMLElement>('#app h1');
  // An Advent door starts at its own heading (the door and its game); back at the doors, the focus goes to the door
  // that was played, as to any opener below (J-int r1a #2).
  if (/^more\/advent\/\d+$/.test(at)) return document.querySelector<HTMLElement>('#adv-h');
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
  // Without the button (gone, or never noted), the page's or the tab's title.
  return el ?? title();
}

export function setUi(patch: Partial<Ui>): void {
  const had = !!ui.sheet;
  Object.assign(ui, patch);
  // The exercise on screen in today's workout is kept on this phone, so a reload comes back to it. Moving to another
  // day resets the step for that day only: coming back to today picks up the kept one, and is never saved as 0.
  if ('date' in patch && ui.date === today()) ui.gymStep = stepOf(ui.date) ?? ui.gymStep;
  else if ('gymStep' in patch && !('date' in patch) && ui.date === today()) keepStep(ui.date, ui.gymStep);
  if ('sheet' in patch) sheetMoved(had);
  // Plan week's own week is in its address (L1 r2 #6): its arrows keep the address in step.
  if ('week' in patch && ui.settings && ui.morePage === 'planweek') replace(hashOf(ui));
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
  if (tab === 'more' && (sub === 'you' || sub === 'logbook')) {
    // You and its Logbook were pages of the layer (Phase L1); they are the You tab now.
    ui.you = 'progress';
    tab = 'you';
  }
  if (tab === 'more') {
    openSettings(sub);
    return;
  }
  leaving();
  const was = ui.settings;
  if (ui.sheet) setUi({ sheet: null });
  ui.tab = tab;
  if (isArea(tab)) keepArea(tab);
  if (was) shutSettings();
  if (ui.workout) shutWorkout();
  replace(tabHash(tab));
  emit();
}

/* ---------- the tabs (layout D, then Health and Study: the owner, 13 Dec) ---------- */
/** The areas, in the old tab order. */
export const AREAS = ['gym', 'study', 'food'] as const;
export type Area = (typeof AREAS)[number];
export const isArea = (t: string): t is Area => (AREAS as readonly string[]).includes(t);
/** Health's two areas: Exercise and Nutrition go together; Study is a tab of its own (the owner, 13 Dec). */
export const HEALTH = ['gym', 'food'] as const;
type HealthArea = (typeof HEALTH)[number];
const isHealth = (t: string): t is HealthArea => t === 'gym' || t === 'food';
/** The bottom bar's tabs, and which of ui.tab's values each holds. */
export type Group = 'home' | 'health' | 'study' | 'you';
export const groupOf = (t: TabName): Group =>
  t === 'today' || t === 'feed' ? 'home' : isHealth(t) ? 'health' : t === 'study' ? 'study' : 'you';
export const GROUP_TITLES: Record<Group, string> = { home: 'Home', health: 'Health', study: 'Study', you: 'You' };
/** The area Health was last on, kept on this phone (and in memory, where the phone can't keep it). */
let lastArea: string | null = lsGet(AREA_KEY);
function keepArea(a: Area): void {
  if (!isHealth(a) || lastArea === a) return;
  lastArea = a;
  lsPut(AREA_KEY, a);
}
/** The area on show, however it was reached (a link, a reminder, a reload): Health opens there next (review r1). */
export function noteArea(t: TabName): void {
  if (isArea(t) && areaShown(t)) keepArea(t);
}
/** Another person signed in on this phone: Health opens on its first area again (storage is cleared by sync.ts). */
export function forgetArea(): void {
  lastArea = null;
}
/** Set by plan.ts (which knows which areas are switched on): whether an area is shown. */
let areaShown: (a: Area) => boolean = () => true;
export function setAreaShown(f: (a: Area) => boolean): void {
  areaShown = f;
}
export const isAreaOn = (a: Area): boolean => areaShown(a);
/** Health's areas switched on, in order (its segments, with two). */
export const healthOn = (): HealthArea[] => HEALTH.filter((a) => areaShown(a));
/** Where Health opens: the area used last if it is still on, else the other (null: neither is on). */
export function healthTab(): HealthArea | null {
  const last = lastArea,
    on = healthOn();
  return last && isHealth(last) && on.includes(last) ? last : (on[0] ?? null);
}
/** Where an area switched off goes: Health's other area, else Study, else nothing (Today). */
export const nextArea = (): Area | null => healthTab() ?? (areaShown('study') ? 'study' : null);

/** Shows one of the You tab's views (Progress, Activity or the Logbook). The address names it, replaced rather than added to the
 *  history, as a tab is. */
export function setYouView(v: YouView): void {
  if (ui.you === v) return;
  ui.you = v;
  if (!ui.settings && !ui.workout && ui.tab === 'you') replace(tabHash('you'));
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
  ui.door = null;
  if (p !== 'friend' && p !== 'friendpost') ui.friend = null;
  if (p !== 'recipe') ui.recipe = null;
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
  ui.door = null;
  ui.friend = null;
  for (const k of Object.keys(openers)) if (k.startsWith('more/')) delete openers[k];
  later(() => {
    const e = entry();
    if (e.sd) goBack(e.sd);
  });
}
/** Escape: back to the tab under Settings. */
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
  // The hub is You's (its back button says "You"), even opened from a link with another tab underneath (15 Dec).
  go(ui.morePage ? ui.tab : 'you');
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
    Object.assign(ui, { settings: false, morePage: null, door: null, friend: null }, to);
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
  if (ui.settings && isFriendPage(ui.morePage)) {
    // Social's pages opened from a link or reloaded: Friends, Find people and Notifications go up to Feed; a profile
    // or a post to Friends.
    if (FROM_FEED.includes(ui.morePage ?? '')) {
      Object.assign(ui, { settings: false, morePage: null, friend: null, tab: 'feed' });
      replace(tabHash(ui.tab));
    } else {
      Object.assign(ui, { morePage: 'friends', friend: null });
      replace(hashOf(ui));
    }
    emit();
    return;
  }
  if (ui.settings && dayPageOf(ui.morePage)) {
    // A day page opened from a link or reloaded goes up to Today, on its day (L1 r1).
    ui.settings = false;
    ui.morePage = null;
    ui.tab = 'today';
    replace(tabHash(ui.tab));
    emit();
    return;
  }
  const up = ui.settings ? upTo(ui.morePage) : undefined;
  if (up) {
    // The Recipes page's list or search opened from a link or reloaded: up to the Recipes page.
    ui.morePage = up;
    replace(hashOf(ui));
    emit();
    return;
  }
  if (ui.settings && ui.door !== null) {
    // An Advent door opened from a link or reloaded: up to the doors.
    ui.door = null;
    replace(hashOf(ui));
    emit();
    return;
  }
  if (ui.settings && home) {
    // A tab's page goes up to its tab.
    ui.settings = false;
    ui.morePage = null;
    ui.tab = home.tab;
  } else if (ui.settings && (isYouPage(ui.morePage) || !ui.morePage)) {
    // You's pages and the Settings hub (opened from You's gear) go up to the You tab.
    ui.settings = false;
    ui.morePage = null;
    ui.tab = 'you';
  } else if (ui.settings && ui.morePage) {
    // Nothing behind (opened from a link, or reloaded): a Settings page goes up to the hub.
    ui.morePage = null;
    replace(hashOf(ui));
  } else if (ui.settings) ui.settings = false;
  if (!ui.settings) replace(tabHash(ui.tab));
  emit();
}
/** Opens an Advent door's game (J-int r1a #1): an entry of its own over the calendar, so the phone's Back, the back
 *  chevron and "Back to the calendar" all go to the doors. */
export function showDoor(n: number): void {
  if (!ui.settings || ui.morePage !== 'advent' || ui.door === n) return;
  leaving();
  noteOpener();
  ui.door = n;
  scrolled[where()] = 0;
  const hash = hashOf(ui);
  later(() => {
    const e = entry(),
      from = here();
    H()?.pushState({ from, sd: (e.sd ?? 0) + 1, under: e.under ?? from } satisfies Entry, '', hash);
  });
  emit();
}
/** An Advent door that can't be played (one still to come, or a door's address kept past December) shows the doors:
 *  the address says so too, so the first Back leaves the calendar rather than only closing the door (J-int r2 nit 1).
 *  A door opened from the doors gives up its own entry, as Back would; one opened from a link takes the doors' address. */
export function dropDoor(): void {
  if (ui.door === null) return;
  ui.door = null;
  later(() => {
    const e = entry(),
      to = e.from && e.sd ? parseHash(e.from) : null;
    if (to?.morePage === 'advent' && !to.door) goBack(1);
    else if (location.hash !== hashOf(ui)) H()?.replaceState(H()?.state ?? null, '', hashOf(ui));
  });
  emit();
}
/**
 * Opens day `d` in Exercise or Diet (L1 r1b #1): today is the tab itself; any other day is its day page over Today, so
 * a day gone by can be seen and corrected (the tabs always show today). From workout mode (a workout of a day gone by
 * finished or cleared there), the workout's entry goes first, so Back from the page goes to where the workout was
 * opened from.
 */
export function openDay(tab: 'gym' | 'food', d: string): void {
  if (d === today()) {
    if (ui.date !== d) setUi({ date: d, gymStep: stepOf(d) ?? 0 });
    go(tab);
    return;
  }
  const page = tab === 'gym' ? 'exday' : 'dietday';
  if (ui.settings && ui.morePage === page) {
    // Already on the page (of another day): just the day changes.
    if (ui.date !== d) setUi({ date: d, gymStep: 0 });
    replace(hashOf(ui));
    return;
  }
  const fromWorkout = ui.workout && !ui.settings;
  if (fromWorkout) {
    const e = entry(),
      to = e.workout && e.from ? parseHash(e.from) : null;
    ui.tab = to?.tab && !to.settings && !to.workout ? to.tab : 'today';
    shutWorkout();
  }
  if (ui.date !== d) setUi({ date: d, gymStep: 0 });
  openSettings(page);
  // Finished (or cleared) in workout mode, the page's opener is the workout's button, gone from the screen: Back puts
  // the focus on the day's row on Today instead, the way in (L1 r2 #4).
  if (fromWorkout) openers[ui.tab] = { key: `day-${tab}-${d}`, label: '', text: '' };
}
/**
 * Plan week and Week review on week `ws` (L1 r1a #1, r1b #3): their week is their own (ui.week), so neither moves the
 * day on Today. Week review opens on this week; Plan week on the week it was asked for.
 */
export function openWeekPage(page: 'planweek' | 'week', ws = wkStart(today())): void {
  ui.week = wkStart(ws);
  openSettings(page);
}
/** A recipe's page (P5, 21 Dec): from the Recipes list (the size it picked) or a meal's sheet (the size and portions
 *  added). An entry of its own, over the Recipes list. */
export function openRecipe(v: RecipeView): void {
  const code = recipeCode(v.code);
  if (!code) return;
  ui.recipe = { ...v, code };
  if (ui.settings && ui.morePage === 'recipe') {
    replace(hashOf(ui));
    emit();
    return;
  }
  openSettings('recipe');
}
/** The Recipes page's list for a tile or a start chip (25 Dec): an entry of its own, its meal and dish in its address. */
export function openRecipeList(v: RecipeListView): void {
  ui.recipeList = v;
  openSettings('recipelist');
}
/** Social: someone's profile (#friends/p/<handle>), an entry of its own over Friends or Find people. */
export function openFriend(handle: string): void {
  if (!isHandle(handle)) return;
  if (ui.settings && ui.morePage === 'friend') return;
  ui.friend = handle;
  openSettings('friend');
}

/** Friends on one of its tabs (owner, 17 Dec): opened afresh, or switched to in place (the address replaced, as a
 *  tab is). */
export function openFriends(v: FriendsView): void {
  ui.friendsView = v;
  if (ui.settings && ui.morePage === 'friends') {
    replace(hashOf(ui));
    emit();
    return;
  }
  openSettings('friends');
}

/** Social, stage 3: a post's page (#friends/post/<pid>), with its kudos and comments, over Friends. */
export function openPost(pid: string): void {
  if (!/^[0-9a-f]{16}$/.test(pid)) return;
  if (ui.settings && ui.morePage === 'friendpost' && ui.friend === pid) return;
  ui.friend = pid;
  openSettings('friendpost');
}

/** What the back chevron goes back to. */
export function backTitle(): string {
  const e = entry();
  if (e.from && e.sd) return hashTitle(e.from);
  // An Advent door opened from a link or reloaded goes up to the doors (see back).
  if (ui.settings && ui.door !== null) return PAGES.advent ?? 'Settings';
  if (ui.settings && dayPageOf(ui.morePage)) return TAB_TITLES.today;
  const up = ui.settings ? upTo(ui.morePage) : undefined;
  if (up) return PAGES[up] ?? 'Settings';
  if (ui.settings && isFriendPage(ui.morePage))
    return FROM_FEED.includes(ui.morePage ?? '')
      ? TAB_TITLES.feed
      : ui.friendsView === 'followers'
        ? 'Followers'
        : 'Following';
  const home = ui.morePage ? TAB_PAGES[ui.morePage] : undefined;
  if (home) return TAB_TITLES[home.tab];
  if (ui.settings && (isYouPage(ui.morePage) || !ui.morePage)) return TAB_TITLES.you;
  return 'Settings';
}

/** Follows the address: on start-up, after Back or Forward, and when a link changes the hash. */
export function followHash(): void {
  // An address that names nothing (the app's first entry, opened as just "/") is the tab under Settings.
  const r = parseHash(here()) ?? (ui.settings ? { settings: false, morePage: null } : null);
  if (!r) return;
  // A day page for today is the tab itself (L1 r2 #2), as openDay makes it.
  const dayTab = r.settings ? dayPageOf(r.morePage) : undefined;
  if (dayTab && r.date === today()) Object.assign(r, { tab: dayTab, settings: false, morePage: null });
  // A day page names its day: the workout's step is that day's (as setUi does for a new day).
  if (r.date && r.date !== ui.date) ui.gymStep = r.date === today() ? (stepOf(r.date) ?? 0) : 0;
  // The address says whether an Advent door is open: one that names none closes it. The same for a profile.
  // A recipe's page keeps the size and portions it was opened on when its address is followed again (Back to it).
  const rv = r.recipe && ui.recipe?.code === r.recipe.code ? ui.recipe : r.recipe;
  Object.assign(ui, { door: null, friend: null, recipe: null, recipeList: null }, r, rv ? { recipe: rv } : {});
  // The new name for an old link (#home, #more/look, #body, #gym, #progress/week).
  replace(hashOf(ui));
}
/** The person went Back (or Forward): close what is open on top, then show the place the address names. */
export function onPop(): void {
  if (goingBack) {
    // The app's own step back has arrived; the screen already shows where it went, but the back chevron's label
    // reads the entry it is now on. An entry saved before an address was renamed (#progress/week) gets its current
    // name, as followHash gives one (L1 r1b #8); only with nothing else waiting, when the entry is the one on screen.
    goingBack--;
    if (!goingBack && !waiting.length)
      run(() => {
        const h = hashOf(ui);
        if (location.hash !== h) H()?.replaceState(H()?.state ?? null, '', h);
      });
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
/**
 * A new visit (owner, 16 Dec): a new tab, a typed or autocompleted address or a bookmark opens on Today, even when the
 * address names another tab (the browser offers the one visited most, such as #study). A reload, Back or Forward, and
 * any address deeper than a tab (a page, a day, a friend, the workout) stay where they are.
 */
export function newVisitHash(hash: string, navType: string | undefined, appEntry: boolean): string | null {
  if (navType !== 'navigate' || appEntry) return null;
  const r = parseHash(hash);
  if (!r || r.settings || r.workout || r.date || r.morePage || !r.tab || r.tab === 'today') return null;
  return tabHash('today');
}
/** On start-up: follow the address, and pick up where the history says the app was. */
export function startHistory(): void {
  const h = H();
  if (!h) return;
  try {
    const nav = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type,
      to = newVisitHash(location.hash, nav, h.state != null);
    if (to) h.replaceState(h.state, '', to);
  } catch {
    /* ignore */
  }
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
  // Phase L5: the single Study minimum went; each study plan has its own target, on Plans and exams. Its old address
  // opens that page.
  if (s?.k === 'setting' && s.key === 'studyMin') {
    if (ui.sheet) setUi({ sheet: null });
    openSettings('studyset');
    return;
  }
  errMsg = '';
  // A message already up would cover the sheet's first field (readiness P20): it goes, unless it has an Undo or a
  // button, which stays reachable from the open sheet (Tab and Ctrl+Z).
  if (s && toastMsg && !toastUndo && !toastAct) hideToast();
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
/** When set, the message carries a second button that closes it and does this: the next thing to do (follow-ups,
 *  14 Dec: "Set up Nutrition" after Exercise's set-up). */
export let toastAct: { label: string; run: () => void } | null = null;
let toastT: ReturnType<typeof setTimeout> | undefined,
  // Each message goes after TOAST_MAX at the latest, held or not, so nothing can keep one up for good.
  toastCap: ReturnType<typeof setTimeout> | undefined,
  toastEnd = 0,
  toastLeft = 0,
  // A mouse pointer is over the message, or its Undo has the keyboard focus: it stays until both end.
  heldBy = { pointer: false, focus: false };
const held = (): boolean => heldBy.pointer || heldBy.focus;
/** The longest any message stays, in ms, even while it is held. */
export const TOAST_MAX = 15_000;
const hideToast = (): void => {
  clearTimeout(toastT);
  clearTimeout(toastCap);
  toastMsg = '';
  toastUndo = null;
  toastAct = null;
  toastLeft = 0;
  // A hold belongs to the message it was for; it never carries over to the next one.
  heldBy = { pointer: false, focus: false };
  emit();
};
/** A short message at the bottom. `ms` keeps a longer message up for longer (it defaults to 4 s, 7 s with Undo);
 *  no message stays past TOAST_MAX. `act`: a second button, after Undo (toastAct). */
export function toast(
  m: string,
  undo?: () => string | undefined,
  ms?: number,
  act?: { label: string; run: () => void },
): void {
  // Nothing to say (e.g. an answer for the last person on this phone): no toast.
  if (!m) return;
  toastMsg = m;
  toastUndo = undo ?? null;
  toastAct = act ?? null;
  // Without a button there is nothing left to hold the focus, so a focus hold ends with the old message.
  if (!undo && !act) heldBy = { ...heldBy, focus: false };
  emit();
  clearTimeout(toastT);
  clearTimeout(toastCap);
  const t = ms ?? (undo ? 7000 : 4000);
  toastEnd = Date.now() + t;
  toastCap = setTimeout(hideToast, TOAST_MAX);
  // A new message while the old one is held waits too, with its whole time to come once let go.
  if (held()) toastLeft = t;
  else {
    toastLeft = 0;
    toastT = setTimeout(hideToast, t);
  }
}
/** While a mouse pointer is over the message or its Undo has the keyboard focus, it stays (up to TOAST_MAX); after,
 * it has at least 2 s more. Taps never hold a message: a finger sends no "left", so the hold would never end. */
export function holdToast(on: boolean, by: 'pointer' | 'focus'): void {
  const was = held();
  heldBy = { ...heldBy, [by]: on };
  if (!toastMsg || was === held()) return;
  clearTimeout(toastT);
  if (on) toastLeft = Math.max(toastLeft, toastEnd - Date.now());
  else {
    const t = Math.max(2000, toastLeft);
    toastLeft = 0;
    toastEnd = Date.now() + t;
    toastT = setTimeout(hideToast, t);
  }
}
/** Closes the message now (a tap on it). It does not undo anything. */
export function closeToast(): void {
  hideToast();
}
/** The message's second button: closes it, then does its thing. */
export function runToastAct(): void {
  const a = toastAct;
  hideToast();
  a?.run();
}
export function runUndo(): void {
  const u = toastUndo;
  toastUndo = null;
  toastAct = null;
  // The Undo button goes, and with it its focus, which leaves without a blur: that hold ends here. A mouse pointer
  // still over the message keeps holding the next one.
  heldBy = { ...heldBy, focus: false };
  if (!u) return;
  const why = u();
  // Refused: the message says why. Put back: the thing is there again, so the message goes and it is only read out.
  if (why) toast(why);
  else {
    hideToast();
    say('Put back');
  }
}

/* ---------- read out only (toast plan, 22 Dec) ---------- */
/** What was just said for screen readers, with no message on screen: a confirmation of a change that is there to see
 *  (a new row, a sheet's save). Toast() reads it out from a visually hidden live region beside #toast. */
export let saidMsg = '';
/** Counts what has been said, so the same words said twice are read out twice (the region gets a new node). */
export let saidN = 0;
let saidT: ReturnType<typeof setTimeout> | undefined;
/** Reads `m` out to a screen reader without showing a message: the words a toast would have had. They clear after 4 s.
 *  A message with Undo on show goes: its Undo would now refuse, as this change came after it (review, 22 Dec). */
export function say(m: string): void {
  if (!m) return;
  if (toastMsg && toastUndo) hideToast();
  saidMsg = m;
  saidN++;
  emit();
  clearTimeout(saidT);
  saidT = setTimeout(() => {
    saidMsg = '';
    emit();
  }, 4000);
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
