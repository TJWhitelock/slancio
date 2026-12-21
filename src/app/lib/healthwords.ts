// Every word the "Your health" questions and their effects use (backlog C1–C4, owner, 20 Dec), in one file, so the
// sensitive wording is read and checked in one place (test/screens/health-words.test.ts).
// Rules: no referral lines (questions say "Have you been told…"); the app never names a condition back, it says what
// changed; never "missed"; no nudges; no fluff. Questions are the only place a condition is named.
import { fmtD } from '../../shared/model/dates.ts';

/** The screen's title and its one line. */
export const TITLE = 'Your health';
export const INTRO = 'All optional. Never shared.';
/** The groups. */
export const GROUP_TRAINING = 'Training';
export const GROUP_YOU = 'You';
export const YES = 'Yes';
export const NO = 'No';

/** The training questions (Exercise on), as asked. */
export const Q_CHEST =
  'Do you get chest pain, or feel dizzy or faint, when you’re active? Or breathless at rest or with very little effort?';
export const Q_TOLD = 'Have you been told to exercise only with medical supervision?';
export const Q_COND = 'Have you been told you have a heart condition, high blood pressure, diabetes or kidney disease?';
export const Q_MEDS = 'Do you take medicine that affects your heart rate, blood pressure or blood sugar?';
export const Q_ELSE = 'Anything else your training should allow for?';
export const TICK_HYPER = 'Hypermobility';
export const TICK_MECFS = 'ME/CFS, or long COVID that gets worse after effort';
export const TICK_ASTHMA = 'Asthma';
export const TICK_HINT = 'Tick any that apply.';

/** "You" (Exercise or Nutrition on). */
export const Q_BABY = 'Are you pregnant, or have you had a baby in the last 12 months?';
export const BABY = { pregnant: 'Pregnant', had: 'Had a baby', no: 'No' } as const;
export const Q_LIMIT = 'Have you been told to limit exercise?';
export const DUE = 'Due month';
export const DUE_SUB = 'Used to add 200 kcal a day for the last three months.';
export const DUE_NONE = 'Choose';
export const Q_AGO = 'How long ago?';
export const AGO = { u6: 'Under 6 weeks', w6: '6–12 weeks', o12: 'Over 12 weeks' } as const;
export const Q_FEED = 'Are you breastfeeding?';
export const Q_EAT = 'Is there anything about eating you’d like Slancio to allow for?';
export const EAT = { now: 'Yes, now', past: 'Yes, in the past', no: 'No' } as const;

/** Buttons. */
export const NEXT = 'Next';
export const SKIP = 'Skip';
export const SAVE = 'Save';
export const CLEAR = 'Clear my answers';

/* ---------- what changes: said without naming anything back ---------- */
export const CHANGES = 'What changes';
const kc = (n: number): string => Math.round(n).toLocaleString('en-GB');
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
/** "June 2027" for "2027-06". */
export const monthText = (ym: string): string => `${MONTHS[Number(ym.slice(5, 7)) - 1] ?? ''} ${ym.slice(0, 4)}`;
/** No workouts or cardio suggested. */
export const STOP =
  'Slancio isn’t suggesting workouts or cardio. A training plan can’t judge this. Sessions you add yourself, and logging, still work.';
/** The same, for a while: walks still go in. */
export const stopUntil = (d: string): string =>
  `Slancio isn’t suggesting workouts or cardio until ${fmtD(d)}. Walks and sessions you add yourself, and logging, still work.`;
export const EASY = 'No hard cardio is suggested. Hard sessions you set yourself get a “Make it easy” card.';
export const noRunUntil = (d: string): string =>
  `No runs are suggested until ${fmtD(d)}. Gym experience offers New, or Back after 3 months or more.`;
/** Lose fat not offered, with the lowest target, or on its own when calories are off. */
export const noLoss = (floor: number | null): string =>
  floor ? `Lose fat isn’t offered, and calorie targets stay at ${kc(floor)} kcal or more.` : 'Lose fat isn’t offered.';
/** Calories added a day: from a month to come, or now. */
export const addFrom = (n: number, month: string | null): string =>
  month ? `From ${MONTHS[Number(month.slice(5, 7)) - 1]}: ${kc(n)} kcal more a day.` : `${kc(n)} kcal more a day.`;
export const HYPER = 'Exercises say “Stop just short of locking out.”';
export const HIDE_NOW = 'Calories, weigh-ins, measurements and photos are off. Protein stays.';
export const HIDE_NOW_NOTE = 'These stay off while this answer is given.';
export const HIDE_PAST_NOTE = 'Off to start with. Switch any back on.';
export const NO_GO_UP = 'No “go up” cards.';
/** The switches under Eating, in the past (and Offer weight loss while breastfeeding, after six weeks). */
export const SW_KCAL = 'Show calories';
export const SW_WEIGH = 'Weigh-ins';
export const SW_BODY = 'Body measurements and photos';
export const SW_GO_UP = '“Go up” cards';
export const SW_GO_UP_SUB = 'When to add weight, reps or distance';
export const SW_LOSS = 'Offer Lose fat';
export const SW_LOSS_SUB = 'Off to start with';

/* ---------- elsewhere ---------- */
/** Settings › Health answers: the row's value, and the line above Save. */
export const GIVEN = 'Given';
export const NOT_GIVEN = 'Not given';
export const FROM_TODAY = 'Changes apply from today. Days gone by keep what they had.';
export const SAVED = 'Health answers saved';
export const CLEARED = 'Health answers cleared';
/** What you track: a locked row's line, and the foot. */
export const LOCKED = 'Off: Health answers';
export const LOCKED_FOOT = 'Change these in Settings › Health answers.';
/** The Nutrition step under Eating, now. */
export const DIET_HIDDEN = 'Calories, weigh-ins, measurements and photos are off: Health answers.';
/** The gym's Experience list, 6 to 12 weeks after the birth. */
export const levelsFrom = (d: string): string => `Some and Lots open again from ${fmtD(d)}.`;
/** The "Make it easy" card on a hard session the person set. */
export const easyCard = (name: string): string => `${name} is a hard session`;
export const EASY_CARD_BODY = 'Slancio isn’t suggesting hard cardio. Make it easy, or keep it as you set it.';
export const EASY_DO = 'Make it easy';
export const EASY_KEEP = 'Keep';
/** Settings › Health answers, once the due month has passed (Settings only). */
export const DUE_PASSED = 'Your due month has passed. Update your answers if things have changed.';
/** Once a limit that ends by itself has ended: nothing is rebuilt. */
export const SET_UP_AGAIN = 'Workouts and suggestions can be set up again in Exercise.';
/** A hard session's line under the Asthma tick (Q9): no inhaler line. */
export const WARM_BITS = 'Warm up for 10 minutes, with a few short faster bits.';
/** Question 3 or 4 Yes (Q5): What changes, the session card, its last row and the workout cue. */
export const SETS8 = 'Sets kept to 8 reps or more.';
export const COOL_DOWN = 'Cool-down';
export const BREATHE_CUE = 'Breathe out as you lift. Don’t hold your breath.';
/** The workout cue under hypermobility. */
export const LOCK_CUE = 'Stop just short of locking out.';
