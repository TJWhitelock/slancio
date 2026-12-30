// "Add my week to Calendar": turns the weekly schedule into a standard calendar file (RFC 5545),
// so the phone's own calendar gives reminders. Nothing is sent anywhere; the person saves or shares the file.
import { addD, dow, mins, wkStart } from '../../shared/model/dates.ts';
import type { Block, Cfg } from '../../shared/model/types.ts';
import { allExams, examTitle, studyPlansOf } from '../../shared/model/studyplans.ts';
import { hiddenKind } from './plan.ts';
import { planByOf } from './areas.ts';
import { type Planned, sessionName } from '../../shared/model/cardio.ts';
import { exerciseOf } from '../../shared/model/exerciseplan.ts';
import { cardioPlannedOn } from './exercise.ts';
import { cardioAt, cardioMins } from './planner.ts';
import { readDay } from './docs.ts';
import { inDist } from './units.ts';

/** Escape text for a calendar field: backslash, semicolon, comma and new lines. */
export const icsText = (s: string): string => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r\n|\r|\n/g, '\\n');

/** Calendar lines must be at most 75 bytes; longer ones continue on the next line after a space. */
export function fold(line: string): string {
  const enc = new TextEncoder(),
    out: string[] = [];
  let cur = '',
    size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const stamp = (d: string, t: string): string => `${d.replace(/-/g, '')}T${t.replace(':', '')}00`;
const KINDS_IN = new Set(['routine', 'study', 'gym', 'optional']);
const ALARM = new Set(['study', 'gym']);

/**
 * One repeating event per timed block, starting on its first day on or after `from` and repeating weekly
 * until `until` (inclusive). Times are "floating", so they stay at the same clock time wherever the phone is.
 * Reminders ("note") and free time are left out; gym and study get a reminder 10 minutes before. Study blocks of
 * every study plan are in the schedule; each plan's exams are added as all-day events (Phase L5). Each planned cardio
 * session with a start time is a weekly event too, as long as the session (final review S7); one with no time is left
 * out. A set session moved just this week (O5) keeps its usual weekday weekly, that week's usual day left out, and is
 * its own dated event on the day it was moved to. A goal plan's sessions change week by week, so each is its own dated event instead, to race day when that is
 * later, at a day's own time when it was moved, with race day as an all-day event (L1 review M3 and re-review). With
 * Just the days (Plan by, 26 Dec) gym, study and cardio have no planned time, so none is in the file, and nothing
 * reminds at one.
 */
export function buildIcs(
  c: Cfg,
  from: string,
  until: string,
  now: Date,
  /** The cardio sessions planned on a day (the plan in effect that day). */
  cardioOn: (d: string) => readonly Planned[] = cardioPlannedOn,
): string {
  const L: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Slancio//Weekly plan//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Slancio plan',
  ];
  const dtstamp = now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
  const end = `${until.replace(/-/g, '')}T235959`,
    byDays = planByOf(c) === 'days',
    cardioIn = !byDays && c.settings.track.train,
    goal = exerciseOf(c).plan?.cardio?.goal ?? null,
    // O5: set sessions moved just this week ("<Monday>:<id>:<weekday>").
    moves = (exerciseOf(c).plan?.cardio?.moved ?? []).map((k) => k.split(':') as [string, string, string]);
  /** The day whose sessions a weekly event repeats: the same weekday in the first week from `day` with no move just
   *  this week, so a one-week move is never made weekly (review, 30 Dec). */
  const usualOf = (day: string): string => {
    let d = day;
    for (let k = 0; k < 30 && moves.some(([m]) => m === wkStart(d)); k++) d = addD(d, 7);
    return d;
  };
  /** One planned cardio session with a start time: weekly (a suggested or own week), or on its date (a goal plan, at
   *  the day's own time when it was moved for that day). */
  const cardioEvent = (s: Planned, day: string, weekly: boolean, skip: readonly string[] = []): void => {
    const own = weekly ? undefined : readDay(day).at?.[cardioAt(s.id)],
      at = own?.s ?? s.at;
    if (!at || !/^\d{2}:\d{2}$/.test(at)) return;
    L.push(
      'BEGIN:VEVENT',
      `UID:cardio-${s.id}-${weekly ? dow(day) : day}@slancio`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${stamp(day, at)}`,
      // Its minutes (or that day's), or from its distance as the planner places it (planner.ts cardioMins).
      `DURATION:PT${(own && mins(own.s, own.e)) || cardioMins(s)}M`,
      ...(weekly ? [`RRULE:FREQ=WEEKLY;UNTIL=${end}`] : []),
      ...skip.map((d) => `EXDATE:${stamp(d, at)}`),
      fold(`SUMMARY:${icsText(sessionName(s))}`),
      'END:VEVENT',
    );
  };
  for (let i = 0; i < 7; i++) {
    const day = addD(from, i),
      list: Block[] = c.schedule[dow(day)] ?? [];
    for (const b of list) {
      if (!b.s || !/^\d{2}:\d{2}$/.test(b.s) || !KINDS_IN.has(b.kind) || hiddenKind(b.kind, c.settings.track)) continue;
      if (byDays && ALARM.has(b.kind)) continue;
      const len = mins(b.s, b.e) || 15;
      const label = b.kind === 'gym' ? `Gym${b.label && b.label !== 'Gym session' ? `: ${b.label}` : ''}` : b.label;
      L.push(
        'BEGIN:VEVENT',
        `UID:${b.id}-${dow(day)}@slancio`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART:${stamp(day, b.s)}`,
        `DURATION:PT${len}M`,
        `RRULE:FREQ=WEEKLY;UNTIL=${end}`,
        fold(`SUMMARY:${icsText(label)}`),
      );
      if (ALARM.has(b.kind))
        L.push('BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${icsText(label)}`), 'TRIGGER:-PT10M', 'END:VALARM');
      L.push('END:VEVENT');
    }
    // Planned cardio with a start time (the plan's Cardio start time, or a session's own), at that time each week.
    // O5: a week a session was moved away from its usual day leaves that day out (EXDATE).
    if (cardioIn && !goal)
      for (const s of cardioOn(usualOf(day)))
        cardioEvent(
          s,
          day,
          true,
          moves
            .filter(([, id]) => id === s.id)
            .map(([m]) => addD(m, (dow(day) + 6) % 7))
            .filter((u) => u >= day && u <= until && !cardioOn(u).some((x) => x.id === s.id)),
        );
  }
  // O5: and the session on the day it was moved to, that once.
  if (cardioIn && !goal)
    for (const [m, id, wd] of moves) {
      const d = addD(m, (Number(wd) + 6) % 7),
        s = d >= from && d <= until ? cardioOn(d).find((x) => x.id === id) : undefined;
      if (s) cardioEvent(s, d, false);
    }
  // A goal plan: every date from the first day to the last (race day, when that is later), each session as that week
  // has it; race day itself as an all-day event, as exams are.
  if (goal && c.settings.track.train) {
    const last = goal.date && goal.date > until ? goal.date : until;
    if (cardioIn)
      for (let day = from; day <= last; day = addD(day, 1)) for (const s of cardioOn(day)) cardioEvent(s, day, false);
    if (goal.date && goal.date >= from) {
      const race = cardioOn(goal.date).find((s) => s.id === 'race');
      L.push(
        'BEGIN:VEVENT',
        `UID:race-${goal.start}@slancio`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART;VALUE=DATE:${goal.date.replace(/-/g, '')}`,
        `DTEND;VALUE=DATE:${addD(goal.date, 1).replace(/-/g, '')}`,
        fold(`SUMMARY:${icsText(race?.desc ? inDist(race.desc) : 'Race day')}`),
        'END:VEVENT',
      );
    }
  }
  // Phase L5: every study plan's exams from the first day to the last, as all-day events (each plan's name, and the exam's).
  if (!hiddenKind('study', c.settings.track))
    for (const { plan, exam } of allExams(studyPlansOf(c.settings))) {
      // Within the calendar's span, as the blocks are (L5 r1 #12).
      if (exam.date < from || exam.date > until) continue;
      // Named as the app names it: "Exam · Practice Exam: Part A"; the single exam from before keeps its old name, or
      // none (L5 r1 #1).
      const title = examTitle(plan, exam, c.settings.examName),
        label = exam.name ? `Exam · ${plan.name}: ${exam.name}` : title ? `Exam · ${title}` : 'Exam',
        next = addD(exam.date, 1).replace(/-/g, '');
      L.push(
        'BEGIN:VEVENT',
        `UID:exam-${plan.id}-${exam.id}@slancio`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART;VALUE=DATE:${exam.date.replace(/-/g, '')}`,
        `DTEND;VALUE=DATE:${next}`,
        fold(`SUMMARY:${icsText(label)}`),
        'END:VEVENT',
      );
    }
  L.push('END:VCALENDAR');
  return `${L.join('\r\n')}\r\n`;
}
