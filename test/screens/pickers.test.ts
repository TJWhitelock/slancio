// Phase 11b: the date picker works in UK style (Monday first) and limits dates sensibly. Redesign C: times use the
// phone's own time box (it hands back "HH:MM", which the app prints in 24-hour form); dates keep the calendar.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dateLimits, fieldDate, monthGrid, monthTitle, spokenDate, validTime } from '../../src/app/lib/pickers.ts';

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

describe("the phone's time box, our calendar", () => {
  it("uses the phone's time box only in the time field, and never the phone's date box", () => {
    const app = new URL('../../src/app', import.meta.url).pathname;
    const time = tsx(app).filter((f) => /type="time"|type=\{?'time'/.test(readFileSync(f, 'utf8')));
    expect(time.map((f) => f.slice(app.length + 1))).toEqual(['components/pickers.tsx']);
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
