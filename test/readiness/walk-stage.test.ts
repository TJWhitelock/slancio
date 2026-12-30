// Readiness review R5 (23 Dec): on the run/walk start's walking stage the sessions are brisk walks, by name and in the
// week's totals. Made-up data only.
import { describe, expect, it } from 'vitest';
import { type CardioPlan, defaultCardio, sessionName, totalsBy, weekPlan } from '../../src/shared/model/cardio.ts';
import { ownTitle } from '../../src/app/lib/cardiowords.ts';
import { MON } from '../fixtures.ts';

const plan = (stage: number): CardioPlan => ({
  ...defaultCardio(MON),
  perWeek: 2,
  runAns: stage ? '1' : 'walk',
  rw: { stage, since: MON },
});

describe('R5. the walking stage is walks', () => {
  it('its sessions are named "Brisk walk" and add up as walking', () => {
    const w = weekPlan({ plan: plan(0), date: MON });
    expect(w.sessions).toHaveLength(2);
    for (const s of w.sessions) {
      expect(sessionName(s)).toBe('Brisk walk');
      expect(ownTitle(s)).toBe('Brisk walk');
    }
    expect(totalsBy(w.sessions).map((t) => t.act)).toEqual(['walk']);
  });
  it('stage 1 and on are run/walk sessions, as before', () => {
    const w = weekPlan({ plan: plan(1), date: MON });
    // F4, L2: named Run/walk everywhere, as Your week names them.
    for (const s of w.sessions) {
      expect(sessionName(s)).toBe('Run/walk');
      expect(ownTitle(s)).toBe('Run/walk');
    }
    expect(totalsBy(w.sessions).map((t) => t.act)).toEqual(['run']);
  });
});
