// Set-up audit C17 (1 Jan): a habit picked but never set up doesn't go live half-made: Next on "Your habits" is held
// with a line naming it (the person picked it on purpose, so it isn't dropped behind their back), and "Which habits?"
// with nothing picked asks to pick one or skip Habits, rather than moving on. Made-up people.
import { describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import * as F from '../../src/app/lib/flow.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import { freshEach } from './helpers.ts';

freshEach();

const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
async function begin(): Promise<void> {
  expect(
    await finishFirstRun(
      {
        first: 'Jo',
        last: '',
        handle: '',
        sex: 'female',
        born: '1990-01',
        areas: { exercise: false, study: false, diet: false, planner: false, habits: true },
        pic: null,
      },
      false,
      deps,
    ),
  ).toBe(true);
}

describe('habits half-made', () => {
  it('Next on Your habits is held while a picked habit is not set up', async () => {
    await begin();
    expect(F.savePicks(new Set(['stretch']), new Set())).toBeNull();
    expect(F.habitsLeft()).toBe('Set up Stretch, or go back and take it off');
    const h = cfg().habits[0];
    if (h) h.size = 10;
    expect(F.habitsLeft()).toBeNull();
  });
  it('nothing picked: asked to pick one or skip Habits', async () => {
    await begin();
    expect(F.picksProblem(0)).toBe('Pick a habit, or skip Habits');
    expect(F.picksProblem(1)).toBeNull();
  });
});
