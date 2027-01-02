// Set-up audit W5 (1 Jan): nothing timed inside a shift. The shift worker's rota: 4 on, 4 off; Day 07:00–19:00,
// Day, Night 19:00–07:00, Night. Made-up people.
import { describe, expect, it } from 'vitest';
import { clearOfWork, NO_ROOM, workBusy } from '../../src/shared/model/shiftfit.ts';

const DAY = { s: '07:00', e: '19:00' },
  NIGHT = { s: '19:00', e: '07:00' },
  up = { wake: 6 * 60, bed: 23 * 60 };

describe('clear of work', () => {
  it('a day off, or a time already clear: kept', () => {
    expect(clearOfWork('10:00', 60, workBusy(null, null), up)).toEqual({ k: 'kept' });
    expect(clearOfWork('20:00', 60, workBusy(DAY, null), up)).toEqual({ k: 'kept' });
    expect(clearOfWork('', 60, workBusy(DAY, null), up)).toEqual({ k: 'kept' });
  });
  it('a 10:00 workout on a Day shift moves after it, half an hour clear', () => {
    expect(clearOfWork('10:00', 60, workBusy(DAY, null), up)).toEqual({ k: 'moved', s: '19:30', e: '20:30' });
  });
  it('the morning after a night shift is sleep: 10:00 moves to the afternoon', () => {
    // Night ends 07:00; slept until 15:00.
    expect(clearOfWork('10:00', 60, workBusy(null, NIGHT), up)).toEqual({ k: 'moved', s: '15:00', e: '16:00' });
  });
  it('between two nights: the gap after the sleep, before the next shift', () => {
    expect(clearOfWork('10:00', 60, workBusy(NIGHT, NIGHT), up)).toEqual({ k: 'moved', s: '15:00', e: '16:00' });
    expect(clearOfWork('10:00', 240, workBusy(NIGHT, NIGHT), up)).toEqual({ k: 'off', why: NO_ROOM });
  });
  it('no room before bed: left off, with the reason', () => {
    expect(clearOfWork('10:00', 60, workBusy(DAY, null), { wake: 6 * 60, bed: 20 * 60 })).toEqual({
      k: 'off',
      why: NO_ROOM,
    });
  });
  it('kept clear of other things planned too', () => {
    expect(clearOfWork('10:00', 60, workBusy(DAY, null), up, [{ s: 19 * 60 + 30, e: 20 * 60 + 30 }])).toEqual({
      k: 'moved',
      s: '20:30',
      e: '21:30',
    });
  });
});
