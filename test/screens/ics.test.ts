// The calendar file (lib/ics.ts).
import { describe, it, expect } from 'vitest';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { buildIcs, fold, icsText } from '../../src/app/lib/ics.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';

const MON = '2026-11-16';
function setup(days: Record<string, Day> = {}, tweak: (c: Cfg) => void = () => {}) {
  const c = defaultCfg();
  c.settings.start = MON;
  c.schedule[1] = [
    { id: 'a', s: '07:00', e: '', label: 'Wake up', kind: 'routine' },
    { id: 'w', s: '09:00', e: '17:00', label: 'Work', kind: 'note' },
    { id: 'g', s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' },
    { id: 's', s: '19:30', e: '21:00', label: 'Study', kind: 'study' },
    { id: 'f', s: '21:00', e: '22:00', label: 'Spare', kind: 'free' },
    { id: 'o', s: '22:00', e: '', label: 'Stretch', kind: 'optional' },
  ];
  tweak(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, ...months });
}

describe('calendar file', () => {
  it('escapes text and folds long lines at 75 bytes', () => {
    expect(icsText('a;b,c\\d\ne')).toBe('a\\;b\\,c\\\\d\\ne');
    const f = fold(`SUMMARY:${'x'.repeat(200)}`);
    for (const line of f.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
  it('makes one weekly event per timed block, leaves out reminders and free time, and alarms gym and study', () => {
    setup();
    const txt = buildIcs(defaultCfgWith(), MON, '2027-05-16', new Date(Date.UTC(2026, 10, 21, 9, 0, 0)));
    expect(txt.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(txt).toContain('DTSTART:20261116T180000');
    expect(txt).toContain('RRULE:FREQ=WEEKLY;UNTIL=20270516T235959');
    expect(txt).not.toContain('SUMMARY:Work');
    expect(txt).not.toContain('SUMMARY:Spare');
    expect((txt.match(/BEGIN:VALARM/g) ?? []).length).toBe(2);
    expect(txt).toContain('DTSTAMP:20261121T090000Z');
  });
  it('leaves out workouts and study when those are not tracked', () => {
    setup();
    const c = defaultCfgWith();
    c.settings.track = { ...c.settings.track, train: false, study: false, habits: true, food: 'meals' };
    const txt = buildIcs(c, MON, '2027-05-16', new Date(Date.UTC(2026, 10, 21, 9, 0, 0)));
    expect(txt).not.toContain('SUMMARY:Gym');
    expect(txt).not.toContain('SUMMARY:Study');
    expect(txt).not.toContain('BEGIN:VALARM');
  });
});

function defaultCfgWith(): Cfg {
  const c = defaultCfg();
  for (let d = 0; d < 7; d++) c.schedule[d] = [];
  c.schedule[1] = [
    { id: 'w', s: '09:00', e: '17:00', label: 'Work', kind: 'note' },
    { id: 'g', s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' },
    { id: 's', s: '19:30', e: '21:00', label: 'Study', kind: 'study' },
    { id: 'f', s: '21:00', e: '22:00', label: 'Spare', kind: 'free' },
  ];
  return c;
}
