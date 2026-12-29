// Shared between the app and the server so both sides agree on what a valid document is.
// Documents are "cfg" (the plan), "body" (the body log) and one per month, "m-YYYY-MM" with MM from 01 to 12.
export type MonthName = `m-${string}`;
export type DocName = 'cfg' | 'body' | MonthName;
const MONTH_NAME = /^m-\d{4}-(0[1-9]|1[0-2])$/;
export const isMonthName = (n: string): n is MonthName => MONTH_NAME.test(n);
export const isDocName = (n: string): n is DocName => n === 'cfg' || n === 'body' || isMonthName(n);
export const MAX_DOC_BYTES = 262_144; // 256 KB per saved document
/** A text's size in bytes as it is sent and stored (UTF-8): what every size limit counts, on both sides. */
const UTF8 = new TextEncoder();
export const utf8Bytes = (s: string): number => UTF8.encode(s).length;
// Documents per person: settings, body log, and one per month of logs (a little over five years).
// 62 × 256 KB caps one person at about 16 MB. A heavily used month is about 80 KB.
export const MAX_DOCS = 62;
// Habits per plan (owner, 28 Dec: "ideally we don't need a cap"): far above real use. At it, a new habit is refused
// with one line ("50 habits is the most there's room for."), so none is kept and then dropped by the plan's cleaner.
// 50 keeps the habits themselves well inside a plan's 256 KB. Renames, adds and removals cost the history's ledger one
// short entry each (ledger.habitNames in history.ts, review item 8): five years of heavy use stays under 256 KB
// (test/goals/plan-size-five-years.test.ts).
export const MAX_HABITS = 50;
// Study reminders' blocks a day (the agreed study rule: 3 a day unless the person asks for more). The app sends the
// first 3 by time; the server keeps no more (audit change 6, Tom, 28 Dec). "Also 10 min before" adds no blocks.
export const STUDY_PER_DAY = 3;
