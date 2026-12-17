// Phase 11b: the date picker works in UK style (Monday first) and limits dates sensibly. Times (owner, 16 Dec) are two
// wheels in a sheet, handing back "HH:MM" in 24-hour form; dates keep the calendar.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dateLimits,
  fieldDate,
  monthGrid,
  monthTitle,
  spokenDate,
  startTime,
  validTime,
} from '../../src/app/lib/pickers.ts';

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
});

/** Every .tsx file under src/app. */
function tsx(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? tsx(p) : p.endsWith('.tsx') ? [p] : [];
  });
}

describe('our time wheels, our calendar', () => {
  it('a time not set yet opens on now, to the nearest 5 minutes, wrapping at midnight', () => {
    const at = (h: number, m: number) => new Date(2026, 11, 16, h, m);
    expect([startTime(at(7, 2)), startTime(at(7, 3)), startTime(at(23, 58)), startTime(at(0, 0))]).toEqual([
      '07:00',
      '07:05',
      '00:00',
      '00:00',
    ]);
  });
  it("never uses the phone's own time or date box (owner, 16 Dec: times are two wheels in a sheet)", () => {
    const app = new URL('../../src/app', import.meta.url).pathname;
    const time = tsx(app).filter((f) => /type="time"|type=\{?'time'/.test(readFileSync(f, 'utf8')));
    expect(time).toEqual([]);
    const date = tsx(app).filter((f) => /type="date"|type=\{?'date'/.test(readFileSync(f, 'utf8')));
    expect(date).toEqual([]);
  });
});

describe('date fields', () => {
  it('keeps no field in a module variable written while drawing', () => {
    const src = readFileSync(new URL('../../src/app/components/pickers.tsx', import.meta.url), 'utf8');
    expect(src).not.toMatch(/^let /m);
  });
});
