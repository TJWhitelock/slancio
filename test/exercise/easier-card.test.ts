// Set-up C14 (owner's R5; Fable's section 3; the approved mockup, screen 13): in a suggested week, a fixed session with
// an amount is no longer shortened in an easier week by itself. A card asks, "Make it 7.5 km" and "Keep 10 km" equal;
// accepting shortens that week only. Your own week's kept sessions are as before. Made-up data only.
import { describe, expect, it } from 'vitest';
import { type CardioPlan, type CardioSession, defaultCardio } from '../../src/shared/model/cardio.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { emptyStore } from '../../src/shared/model/coach.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cardioWeek, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

const EASIER = addD(MON, 28);
const long: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 };
function withPlan(p: CardioPlan): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.goals = defaultGoals();
  const r = saveCardio(c, p, MON);
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
}
const cards = (c: Cfg, today: string) => cardioCards({ cfg: c, store: emptyStore(), today, longest: null });

describe('C14: the easier-week card for a fixed session in a suggested week', () => {
  const p = (): CardioPlan => ({ ...defaultCardio(MON), perWeek: 3, fixed: [long] });
  it('the fixed 10 km stays 10 km in the easier week until a tap; the rest of the week is shorter', () => {
    const w = cardioWeek(withPlan(p()), EASIER, null);
    expect(w?.easier).toBe(true);
    expect(w?.sessions.find((s) => s.id === 'c1')).toMatchObject({ km: 10, easier: false });
    expect(w?.sessions.filter((s) => !s.fixed).every((s) => s.easier)).toBe(true);
  });
  it('asks, with "Make it 7.5 km" and "Keep 10 km" shown equal; accepting shortens that week only', () => {
    const c = withPlan(p()),
      card = cards(c, EASIER).find((x) => x.id.startsWith('cardio:easier:'));
    expect(card).toMatchObject({
      title: 'Easier week: make Saturday’s long run 7.5 km?',
      body: 'Every fifth week is lighter. The rest of this week is already about a quarter shorter.',
      label: 'Make it 7.5 km',
      keep: 'Keep 10 km',
    });
    if (!card) throw new Error('no card');
    const r = card.accept({ cfg: c, store: emptyStore(), today: EASIER, record: (_a, b) => b });
    if (!r.ok) throw new Error(r.problem);
    expect(cardioWeek(r.cfg, EASIER, null)?.sessions.find((s) => s.id === 'c1')?.km).toBe(7.5);
    expect(cardioWeek(r.cfg, addD(EASIER, 35), null)?.sessions.find((s) => s.id === 'c1')?.km).toBe(10);
    // Taken: not asked again that week.
    expect(cards(r.cfg, EASIER).some((x) => x.id === card.id)).toBe(false);
  });
  it('not in a build week, not for a session with no amount, a class or a day gone by', () => {
    expect(cards(withPlan(p()), MON).some((x) => x.id.startsWith('cardio:easier:'))).toBe(false);
    const tick = withPlan({ ...p(), fixed: [{ ...long, km: undefined }] });
    expect(cards(tick, EASIER).some((x) => x.id.startsWith('cardio:easier:'))).toBe(false);
    const spin = withPlan({ ...p(), fixed: [{ id: 'c1', day: 6, act: 'class', type: 'easy', cls: 'spin', mins: 45 }] });
    expect(cards(spin, EASIER).some((x) => x.id.startsWith('cardio:easier:'))).toBe(false);
    expect(cards(withPlan(p()), addD(EASIER, 6)).some((x) => x.id.startsWith('cardio:easier:'))).toBe(false);
  });
  it('your own week’s kept sessions are as before (their own card)', () => {
    const c = withPlan({ ...defaultCardio(MON), own: true, perWeek: 1, fixed: [{ ...long, keep: true }] });
    expect(cards(c, EASIER).map((x) => x.id)).toEqual([`cardio:shorter:${EASIER}:c1`]);
  });
});
