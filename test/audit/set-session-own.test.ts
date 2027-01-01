// Set-up audit, 1 Jan (batch A), W11: a fixed club swim on Thursday at 19:00, Hard, no length, became "Tempo swim ·
// 35 min" with "20 min steady but hard, short phrases only". A set session is the person's own: it keeps its name, gets
// no prescription and no length it wasn't given. Made-up plans only.
import { describe, expect, it } from 'vitest';
import { type CardioPlan, cleanSession, defaultCardio, sessionName, weekPlan } from '../../src/shared/model/cardio.ts';

const MON = '2027-01-11';
const plan = (fixed: CardioPlan['fixed']): CardioPlan => ({
  ...defaultCardio(MON),
  acts: ['swim'],
  perWeek: 3,
  fixed,
});

describe('W11: a set session is the person’s own', () => {
  it('"Club swim", Thursday 19:00, hard, no length: its name, no length, no prescription', () => {
    const w = weekPlan({
      plan: plan([{ id: 'c1', day: 4, act: 'swim', type: 'tempo', at: '19:00', name: 'Club swim' }]),
      date: MON,
    });
    const s = w.sessions.find((x) => x.id === 'c1');
    expect(s && sessionName(s)).toBe('Club swim');
    expect(s?.mins).toBeUndefined();
    expect(s?.desc ?? '').not.toMatch(/steady but hard|short phrases/);
    expect(s?.hard).toBe(true);
  });
  it('with a length given, that length and nothing more', () => {
    const w = weekPlan({ plan: plan([{ id: 'c1', day: 4, act: 'swim', type: 'tempo', mins: 60 }]), date: MON });
    expect(w.sessions.find((x) => x.id === 'c1')?.mins).toBe(60);
  });
  it('an easy one with no length gets none made up', () => {
    const w = weekPlan({ plan: plan([{ id: 'c1', day: 2, act: 'run', type: 'easy' }]), date: MON });
    expect(w.sessions.find((x) => x.id === 'c1')?.mins).toBeUndefined();
  });
  it('the name is kept when the plan is saved (made safe, 40 letters at most)', () => {
    expect(cleanSession({ id: 'c1', day: 4, act: 'swim', type: 'tempo', name: '  Club swim ' })?.name).toBe(
      'Club swim',
    );
    expect(cleanSession({ id: 'c1', day: 4, act: 'swim', type: 'tempo', name: 'x'.repeat(60) })?.name).toHaveLength(40);
  });
});
