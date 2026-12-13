// PR #35 CI round 1: dates taken from the address are written out again from the calendar, so the address's own text
// never becomes a key in the stored data (CodeQL js/remote-property-injection), and what the address means is unchanged.
import { describe, expect, it } from 'vitest';
import { parseHash } from '../../src/app/lib/ui.ts';

describe('dates from the address', () => {
  it('a day page keeps its real date', () => {
    expect(parseHash('#exercise/day/2026-12-07')?.date).toBe('2026-12-07');
    expect(parseHash('#diet/day/2024-02-29')?.date).toBe('2024-02-29');
  });
  it('a date that is not on the calendar, or not a date, opens nothing', () => {
    expect(parseHash('#exercise/day/2026-02-30')).toBeNull();
    expect(parseHash('#exercise/day/2026-13-01')).toBeNull();
    expect(parseHash('#exercise/day/__proto__')).toBeNull();
    expect(parseHash('#today/plan/2025-02-29')).toBeNull();
  });
  it('Plan week on a given day opens that day’s week', () => {
    expect(parseHash('#today/plan/2026-12-16')?.week).toBe('2026-12-14');
    expect(parseHash('#today/plan/2026-12-14')?.week).toBe('2026-12-14');
  });
});
