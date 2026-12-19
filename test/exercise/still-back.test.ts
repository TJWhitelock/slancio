// Set-up C16 (Fable's M8; the approved mockup, screen 14): at "Back after 3 months or more", once 8 or more weeks since
// the split started have a logged workout, one card asks "Still back after a break?" with Some and Keep shown equal.
// Taking it rebuilds the workouts at Some on the same days (swaps go, and it says so); never without a tap; once per
// split. Made-up data only.
import { describe, expect, it } from 'vitest';
import { emptyStore, undoAccept } from '../../src/shared/model/coach.ts';
import { stillBack } from '../../src/shared/model/backcard.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { chooseSplit, exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { fromSplit } from '../../src/shared/model/ownsplit.ts';
import { MON } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
function plan(level: 'back' | 'some' = 'back', id: 'ppl3' | 'own' = 'ppl3'): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.goals = defaultGoals();
  c.trainer = { days: 3, length: 60, level, aim: 'general', place: 'gym', avoid: [] } as never;
  const r = chooseSplit(
    c,
    id === 'own'
      ? { id, level, own: fromSplit('ppl3', { aim: 'general', level, place: 'gym' }) }
      : { id, level, weekdays: [1, 3, 5] },
    MON,
  );
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
}
/** A workout logged on the Monday of each of the first `n` weeks. */
function logs(n: number): Record<string, Day> {
  const out: Record<string, Day> = {};
  for (let w = 0; w < n; w++)
    out[D(w * 7)] = { gym: { choice: 'push', done: true, sets: { bench: [{ w: 40, r: 8 }] } } } as unknown as Day;
  return out;
}
const input = (c: Cfg, days: Record<string, Day>, today: string) => ({
  cfg: c,
  days: Object.keys(days),
  dayOf: (d: string) => days[d],
  today,
  store: emptyStore(),
});

describe('C16: Still back after a break?', () => {
  it('after 8 weeks with a logged workout: one card, Some and Keep equal, saying the swaps go', () => {
    const c = plan(),
      cards = stillBack(input(c, logs(8), D(56)));
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      title: 'Still back after a break?',
      body: '8 weeks of workouts logged at Back after 3 months or more. Changing to Some rebuilds your workouts; swaps you made go.',
      label: 'Some',
      keep: 'Keep',
    });
  });
  it('not before 8 weeks, not at another level, not for your own split', () => {
    expect(stillBack(input(plan(), logs(7), D(56)))).toEqual([]);
    expect(stillBack(input(plan('some'), logs(8), D(56)))).toEqual([]);
    expect(stillBack(input(plan('back', 'own'), logs(8), D(56)))).toEqual([]);
  });
  it('accepting rebuilds at Some on the same days, the answers too; Undo puts it back', () => {
    const c = plan(),
      [card] = stillBack(input(c, logs(8), D(56)));
    if (!card) throw new Error('no card');
    const r = card.accept({ cfg: c, store: emptyStore(), today: D(56), record: (_a, b) => b });
    if (!r.ok) throw new Error(r.problem);
    const sp = exerciseOf(r.cfg).plan?.split;
    expect(sp).toMatchObject({ id: 'ppl3', level: 'some', weekdays: [1, 3, 5] });
    expect((r.cfg.trainer as { level?: string }).level).toBe('some');
    expect(stillBack(input(r.cfg, logs(8), D(56)))).toEqual([]);
    const back = undoAccept({ cfg: r.cfg, store: r.store }, r.undo);
    expect(exerciseOf(back.cfg).plan?.split?.level).toBe('back');
    expect((back.cfg.trainer as { level?: string }).level).toBe('back');
  });
  it('once per split: Keep puts it away for this split', () => {
    const c = plan(),
      [card] = stillBack(input(c, logs(8), D(56)));
    if (!card) throw new Error('no card');
    const store = { ...emptyStore(), dismissed: { [card.id]: card.sig } };
    expect(stillBack({ ...input(c, logs(12), D(84)), store })).toEqual([]);
  });
});

describe('C16: among the coach’s cards', () => {
  it('coachCards includes it', async () => {
    const { readFileSync } = await import('node:fs');
    const s = readFileSync(new URL('../../src/app/lib/coaching.ts', import.meta.url), 'utf8');
    expect(s).toContain('...stillBack(input)');
  });
});
