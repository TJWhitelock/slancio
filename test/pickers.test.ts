// Phase 11b: the date and time pickers work in UK style (Monday first, 24-hour), keep times that are not on a
// 5-minute step, and limit dates sensibly. The phone's own date and time boxes are gone.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dateLimits,
  fieldDate,
  minuteChoices,
  monthGrid,
  monthTitle,
  setHour,
  setMinute,
  spokenDate,
  validTime,
} from '../src/app/lib/pickers.ts';

afterEach(() => {
  vi.useRealTimers();
});

describe('dates, UK style', () => {
  it('shows a date as "7 Dec 2026" and reads it out in full', () => {
    expect(fieldDate('2026-12-07')).toBe('7 Dec 2026'); // short enough for a half-width field
    expect(spokenDate('2026-12-07')).toBe('Monday 7 December 2026');
    expect(monthTitle(2026, 11)).toBe('December 2026');
  });
  it('lays a month out in weeks that start on Monday', () => {
    const g = monthGrid(2026, 11); // December 2026 starts on a Tuesday
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(g[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
    expect(g.at(-1)?.at(3)).toBe('2026-12-31'); // a Thursday
    // A month starting on Monday has no blank at the start; February 2027 ends on a Sunday.
    expect(monthGrid(2027, 1)[0]?.[0]).toBe('2027-02-01');
    expect(monthGrid(2027, 1).at(-1)?.at(6)).toBe('2027-02-28');
  });
  it('lets a plan start up to 4 weeks back, and an exam only from today, each up to a set time ahead', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 12));
    expect(dateLimits('start', '2026-12-07')).toEqual({ min: '2026-11-09', max: '2027-12-07' });
    expect(dateLimits('exam', '')).toEqual({ min: '2026-12-07', max: '2028-12-06' });
  });
  it('never hides a start date already set further back', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 12));
    expect(dateLimits('start', '2026-09-01').min).toBe('2026-09-01');
  });
});

describe('times, 24-hour', () => {
  it('accepts only real HH:MM times', () => {
    for (const ok of ['00:00', '07:05', '23:59']) expect(validTime(ok), ok).toBe(true);
    for (const bad of ['', '7:05', '24:00', '12:60', '12:5', 'noon']) expect(validTime(bad), bad).toBe(false);
  });
  it('offers minutes in 5-minute steps, plus an odd minute already set so it still shows as chosen', () => {
    expect(minuteChoices('')).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
    expect(minuteChoices('07:12')).toEqual([0, 5, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
    expect(minuteChoices('07:15')).toHaveLength(12);
  });
  it('changes the hour or the minute and keeps the other', () => {
    expect(setHour('', 7)).toBe('07:00');
    expect(setHour('07:12', 18)).toBe('18:12');
    expect(setMinute('07:12', 30, 9)).toBe('07:30');
    expect(setMinute('', 45, 9)).toBe('09:45'); // no time yet: the hour given (the current hour on screen)
  });
});

/** Every .tsx file under src/app. */
function tsx(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? tsx(p) : p.endsWith('.tsx') ? [p] : [];
  });
}

describe('no phone date or time boxes', () => {
  it('uses the pickers everywhere instead of type="date" and type="time"', () => {
    const app = new URL('../src/app', import.meta.url).pathname;
    const found = tsx(app).filter((f) => /type="(date|time)"|type=\{?'(date|time)'/.test(readFileSync(f, 'utf8')));
    expect(found.map((f) => f.slice(app.length + 1))).toEqual([]);
  });
});
