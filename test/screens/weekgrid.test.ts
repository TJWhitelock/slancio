// The set-up check's week grid: where times and blocks sit on a 6am–midnight bar.
import { describe, expect, it } from 'vitest';
import { pos, span } from '../../src/app/lib/weekgrid.ts';

describe('week grid', () => {
  it('places times along 6am to midnight', () => {
    expect(pos('06:00')).toBe(0);
    expect(pos('15:00')).toBe(50);
    expect(pos('23:59')).toBeCloseTo(99.9, 1);
  });
  it('puts a bedtime after midnight at the right-hand end, and an early wake-up at the left', () => {
    expect(pos('00:30', true)).toBe(100);
    expect(pos('05:59', true)).toBe(100);
    expect(pos('05:30')).toBe(0);
  });
  it('gives no place to an unreadable time', () => {
    expect(pos('xx')).toBeNull();
  });
  it('draws a block from its start to its end', () => {
    const at = span('09:00', '18:00');
    expect(at?.left).toBeCloseTo(pos('09:00') ?? -1, 5);
    expect(at?.width).toBeCloseTo(50, 5);
  });
  it('runs a block past midnight to the end of the bar', () => {
    const at = span('23:00', '01:00');
    expect(at?.left).toBeCloseTo(pos('23:00') ?? -1, 5);
    expect((at?.left ?? 0) + (at?.width ?? 0)).toBeCloseTo(100, 5);
  });
  it('starts a block that begins before 6am at the left edge', () => {
    const at = span('05:00', '07:00');
    expect(at?.left).toBe(0);
    expect(at?.width).toBeCloseTo(pos('07:00') ?? -1, 5);
  });
  it('leaves out a block wholly before 6am, and one with an unreadable time', () => {
    expect(span('00:30', '05:00')).toBeNull();
    expect(span('xx', '07:00')).toBeNull();
  });
  it('keeps a very short block visible and inside the bar', () => {
    const at = span('23:58', '23:59');
    expect(at?.width).toBe(1.5);
    expect((at?.left ?? 0) + (at?.width ?? 0)).toBeLessThanOrEqual(100);
  });
});
