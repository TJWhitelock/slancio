// Walkthrough N12 (1 Jan): a time field with no time set yet, and none set before it, opens on 07:00, never on the
// phone's clock (work's Ends opened on 21:15 at 21:15). Its own file: nothing else here sets a time first.
import { describe, expect, it, vi } from 'vitest';
import { timeFrom } from '../../src/app/lib/pickers.ts';

describe('the first time field', () => {
  it('opens on 07:00 at 21:15, and a reminder chip (not remembering) on now', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-14T21:15:00'));
    expect(timeFrom('', true)).toBe('07:00');
    expect(timeFrom('', false)).toBe('21:15');
    vi.useRealTimers();
  });
});
