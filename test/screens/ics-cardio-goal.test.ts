// Add to Calendar with a goal plan (L1 review M3): a goal plan's runs change week by week, so each timed session is its
// own dated event (no weekly repeat), with the length from its minutes or, for a distance only, from planner.ts
// cardioMins. A suggested or own week still repeats weekly. Made-up plan only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildIcs } from '../../src/app/lib/ics.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { cardioPlannedOn } from '../../src/app/lib/exercise.ts';
import { defaultCardio, type Planned } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import type { Goal } from '../../src/shared/model/goalplan.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const HALF: Goal = { dist: 'half', date: addD(MON, 7 * 15 + 6), days: [2, 4, 6], longDay: 6, from: 60, start: MON };
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
const NOW = new Date('2026-11-14T12:00:00Z');
const events = (t: string): string[] => t.split('BEGIN:VEVENT').slice(1);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${MON}T08:00:00`));
});
afterEach(() => vi.useRealTimers());

describe('Add to Calendar: a goal plan’s sessions, each on its own date', () => {
  it('one event per timed session per date, no RRULE, as long as that week’s session', () => {
    useDocs({}, (c) => {
      Object.assign(c, ok(saveCardio(c, { ...defaultCardio(MON), own: true, at: '07:00', goal: HALF }, MON)));
    });
    const until = addD(MON, 20),
      cardio = events(buildIcs(cfg(), MON, until, NOW)).filter((e) => e.includes('UID:cardio-'));
    const want: { d: string; s: Planned }[] = [];
    // To race day, which is later than `until` (re-review: a goal plan's file runs to it).
    for (let d = MON; d <= (HALF.date ?? until); d = addD(d, 1))
      for (const s of cardioPlannedOn(d)) if (s.at) want.push({ d, s });
    expect(want.length).toBeGreaterThanOrEqual(6);
    expect(cardio).toHaveLength(want.length);
    for (const { d, s } of want) {
      const e = cardio.find((x) => x.includes(`UID:cardio-${s.id}-${d}@slancio`));
      expect(e, `${s.id} ${d}`).toBeTruthy();
      expect(e).toContain(`DTSTART:${d.replace(/-/g, '')}T070000`);
      expect(e).not.toContain('RRULE');
      expect(e).toContain(`DURATION:PT${s.mins}M`);
    }
    // The long run grows across the weeks: the events say so, which a weekly repeat couldn't.
    const longs = want.filter((x) => x.s.type === 'long').map((x) => x.s.mins);
    expect(new Set(longs).size).toBeGreaterThan(1);
  });
  it('a race past the usual 12 weeks: the sessions run to race day, which is an all-day event (L1 re-review)', () => {
    useDocs({}, (c) => {
      Object.assign(c, ok(saveCardio(c, { ...defaultCardio(MON), own: true, at: '07:00', goal: HALF }, MON)));
    });
    const until = addD(MON, 12 * 7 - 1),
      race = HALF.date ?? '',
      t = buildIcs(cfg(), MON, until, NOW),
      cardio = events(t).filter((e) => e.includes('UID:cardio-'));
    expect(race > until).toBe(true);
    // The taper's sessions, after the usual end, are there.
    expect(cardio.some((e) => (/UID:cardio-[^-]+-(\d{4}-\d{2}-\d{2})@/.exec(e)?.[1] ?? '') > until)).toBe(true);
    const day = events(t).find((e) => e.includes('UID:race-'));
    expect(day).toContain(`DTSTART;VALUE=DATE:${race.replace(/-/g, '')}`);
    expect(day).toContain(`DTEND;VALUE=DATE:${addD(race, 1).replace(/-/g, '')}`);
    expect(day).toContain('SUMMARY:Race day: 21.1 km');
    expect(day).not.toContain('RRULE');
  });
  it('a session moved on its day (Plan week) is in the file at that day’s time', () => {
    const TUE = addD(MON, 1);
    useDocs({ [TUE]: { at: { 'cardio-g2': { s: '18:30', e: '19:15' } } } }, (c) => {
      Object.assign(c, ok(saveCardio(c, { ...defaultCardio(MON), own: true, at: '07:00', goal: HALF }, MON)));
    });
    expect(cardioPlannedOn(TUE).map((s) => s.id)).toContain('g2');
    const e = events(buildIcs(cfg(), MON, addD(MON, 6), NOW)).find((x) => x.includes(`UID:cardio-g2-${TUE}@`));
    expect(e).toContain(`DTSTART:${TUE.replace(/-/g, '')}T183000`);
    expect(e).toContain('DURATION:PT45M');
  });
  it('a session with a distance only: its length from the distance (6 minutes a km), as the planner places it', () => {
    useDocs({}, (c) => {
      c.settings.track.train = true;
    });
    const s = { id: 'c1', act: 'run', type: 'easy', day: 1, date: MON, at: '07:00', km: 10 } as unknown as Planned;
    const e = events(buildIcs(cfg(), MON, addD(MON, 6), NOW, (d) => (d === MON ? [s] : []))).find((x) =>
      x.includes('UID:cardio-c1'),
    );
    expect(e).toContain('DURATION:PT60M');
    expect(e).toContain('RRULE:FREQ=WEEKLY');
  });
});
