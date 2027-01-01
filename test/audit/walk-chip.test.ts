// Set-up audit, 1 Jan (batch A), F3: to walk, a beginner tapped Run, answered "I'd rather start with walking", and
// Settings then called it "Running, 3 a week". Walk is a chip beside Run now: its days and length on Your cardio week,
// saved as walks, and Settings calls it walking. Made-up people only.
import { describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { freshEach } from '../setupd/helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const walker = (): F.ExDraft => ({ ...F.exDraft(), cardio: 'yes', gym: false });

describe('F3: a Walk chip beside Run', () => {
  it('liked: no experience or goal asked, Your cardio week asks the days and how long', () => {
    const d = F.likeWalk(walker(), true);
    expect(F.exGaps('ex-cardio', d)).toEqual([]);
    expect(F.exGaps('ex-cardio-week', d).map((g) => g.problem)).toEqual([
      'Choose the days you walk',
      'Choose how long each walk lasts',
    ]);
    const done = F.setWalk(F.setWalk(d, { days: [1, 3, 5] }), { mins: 30 });
    expect(F.exGaps('ex-cardio-week', done)).toEqual([]);
    expect(done.cardioExtra?.filter((x) => x.act === 'walk')).toEqual([
      expect.objectContaining({ act: 'walk', days: [1, 3, 5], mins: 30, type: 'easy' }),
    ]);
  });
  it('unticked: its walks go', () => {
    const d = F.likeWalk(F.setWalk(F.setWalk(F.likeWalk(walker(), true), { days: [1] }), { mins: 30 }), false);
    expect(d.cardioExtra?.some((x) => x.act === 'walk')).toBe(false);
  });
  it('saved: three walks a week, and Settings calls it walking', async () => {
    vi.setSystemTime(new Date('2027-01-13T12:00:00'));
    loadDocs({}, (c) => {
      for (let k = 0; k < 7; k++) c.schedule[k] = [];
    });
    F._resetFlowForTest();
    F.startQuick();
    await finishFirstRun(
      {
        first: 'Bea',
        last: 'Byrne',
        handle: '',
        sex: 'female',
        born: '1990-05',
        areas: { exercise: true, study: false, diet: false, planner: false },
        pic: null,
      },
      false,
      deps,
    );
    const d = F.setWalk(F.setWalk(F.likeWalk(walker(), true), { days: [1, 3, 5] }), { mins: 30 });
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.extra).toEqual([
      expect.objectContaining({ act: 'walk', days: [1, 3, 5], mins: 30 }),
    ]);
    const { cardioValue } = (await import(
      /* @vite-ignore */ new URL('../../src/app/views/settings/groups.tsx', import.meta.url).pathname
    )) as { cardioValue: () => string };
    expect(cardioValue()).toBe('Walking, 3 a week');
  });
});
