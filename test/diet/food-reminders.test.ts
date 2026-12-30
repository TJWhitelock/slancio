// Meal reminders follow how food is tracked at once (batch E review, should-fix 1): with Just show my targets none
// are sent (notify.ts mealsEaten), so a change of mode sends this phone's reminders again straight away, as a change of
// eating times does, rather than when the app is next opened. Made-up people only.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/app/lib/notify.ts', async (orig) => ({
  ...(await orig<typeof import('../../src/app/lib/notify.ts')>()),
  refreshReminders: vi.fn(async () => {}),
}));

const notify = await import('../../src/app/lib/notify.ts');
const A = await import('../../src/app/lib/actions.ts');
const F = await import('../../src/app/lib/flow.ts');
const { cfg } = await import('../../src/app/lib/docs.ts');
const { useDocs } = await import('../fixtures.ts');
const refresh = vi.mocked(notify.refreshReminders);
const docs = useDocs;

beforeEach(() => {
  docs({}, (c) => {
    c.settings.track.food = 'meals';
  });
  refresh.mockClear();
});

describe('a change of how food is tracked sends the reminders again', () => {
  it('Settings › What you track › Food: to Just show my targets and back', () => {
    A.setFood('aims');
    expect(cfg().settings.track.food).toBe('aims');
    expect(notify.mealsEaten()).toEqual([]);
    expect(refresh).toHaveBeenCalledTimes(1);
    A.setFood('meals');
    expect(notify.mealsEaten().length).toBeGreaterThan(0);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
  it('a food change through setTrack, and Nutrition switched off and on', () => {
    A.setTrack({ food: 'aims' });
    expect(refresh).toHaveBeenCalledTimes(1);
    A.setArea('diet', false);
    A.setArea('diet', true);
    expect(refresh).toHaveBeenCalledTimes(3);
  });
  it('Nutrition off: no meal reminders sent or offered, and they come back with it (final review S4)', () => {
    expect(notify.mealsEaten().length).toBeGreaterThan(0);
    A.setArea('diet', false);
    expect(cfg().settings.track.food).toBe('off');
    expect(notify.mealsEaten()).toEqual([]);
    expect(notify.mealRows()).toEqual([]);
    expect(notify.mealsToSend({ breakfast: '08:00', dinner: '19:00' })).toEqual({});
    A.setArea('diet', true);
    expect(notify.mealsEaten().length).toBeGreaterThan(0);
  });
  it('Nutrition set up again (Fine-tune) with another answer', () => {
    const d = { ...F.dietDraft(), diet: 'any' as const, allergens: [], food: 'aims' as const };
    expect(F.saveArea('diet', { ...d, targets: 'own', kcal: 3250, protein: 125, weigh: 'never' })).toBeNull();
    expect(cfg().settings.track.food).toBe('aims');
    expect(refresh).toHaveBeenCalled();
  });
  it('nothing is sent for a switch that isn’t about food', () => {
    A.setTrack({ study: false });
    expect(refresh).not.toHaveBeenCalled();
  });
});
