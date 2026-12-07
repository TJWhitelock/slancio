// "Add my week to Calendar": turns the weekly schedule into a standard calendar file (RFC 5545),
// so the phone's own calendar gives reminders. Nothing is sent anywhere; the person saves or shares the file.
import { addD, dow, mins } from '../../shared/model/dates.ts';
import type { Block, Cfg } from '../../shared/model/types.ts';
import { hiddenKind } from './plan.ts';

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
 * Reminders ("note") and free time are left out; gym and study get a reminder 10 minutes before.
 */
export function buildIcs(c: Cfg, from: string, until: string, now: Date): string {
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
  const end = `${until.replace(/-/g, '')}T235959`;
  for (let i = 0; i < 7; i++) {
    const day = addD(from, i),
      list: Block[] = c.schedule[dow(day)] ?? [];
    for (const b of list) {
      if (!b.s || !/^\d{2}:\d{2}$/.test(b.s) || !KINDS_IN.has(b.kind) || hiddenKind(b.kind, c.settings.track)) continue;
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
  }
  L.push('END:VCALENDAR');
  return `${L.join('\r\n')}\r\n`;
}
