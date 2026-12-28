// Shared between the app and the server so both sides agree on what a valid document is.
// Documents are "cfg" (the plan), "body" (the body log) and one per month, "m-YYYY-MM" with MM from 01 to 12.
export type MonthName = `m-${string}`;
export type DocName = 'cfg' | 'body' | MonthName;
const MONTH_NAME = /^m-\d{4}-(0[1-9]|1[0-2])$/;
export const isMonthName = (n: string): n is MonthName => MONTH_NAME.test(n);
export const isDocName = (n: string): n is DocName => n === 'cfg' || n === 'body' || isMonthName(n);
export const MAX_DOC_BYTES = 262_144; // 256 KB per saved document
// Documents per person: settings, body log, and one per month of logs (a little over five years).
// 62 × 256 KB caps one person at about 16 MB. A heavily used month is about 80 KB.
export const MAX_DOCS = 62;
// Habits per plan (owner, 28 Dec: no habit limit): only a silent ceiling against junk, far above any real use, so no one
// ever meets it and nothing names it. Set where the plan still fits its 256 KB with the most habits, each with the
// longest name and a full note, and the history that adding them one a day leaves (about 235 KB at the most).
export const MAX_HABITS = 50;
