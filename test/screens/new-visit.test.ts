// A new visit opens on Today (owner, 16 Dec): the browser offers the address visited most (…/#study), so a new tab
// opened on Study every time. A reload, Back or Forward, and anything deeper than a tab stay where they are.
import { describe, expect, it } from 'vitest';
import { newVisitHash } from '../../src/app/lib/ui.ts';

describe('a new visit', () => {
  it('opens on Today when the address names another tab', () => {
    for (const h of ['#study', '#exercise', '#food', '#you'])
      expect(newVisitHash(h, 'navigate', false), h).toBe('#today');
  });
  it('a reload, Back or Forward, or the app’s own history entry: where it was', () => {
    expect(newVisitHash('#study', 'reload', false)).toBeNull();
    expect(newVisitHash('#study', 'back_forward', false)).toBeNull();
    expect(newVisitHash('#study', 'navigate', true)).toBeNull();
  });
  it('a page, a day, the workout, a friend or Today itself: as the address says', () => {
    for (const h of [
      '#today',
      '#more/track',
      '#exercise/day/2026-12-07',
      '#workout',
      '#friends/notifications',
      '',
      '#junk',
    ])
      expect(newVisitHash(h, 'navigate', false), h).toBeNull();
  });
});
