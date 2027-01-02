// Set-up audit, 1 Jan (batch A), F3: to walk, a beginner tapped Run, answered "I'd rather start with walking", and
// Settings then called it "Running, 3 a week". Walk is a chip beside Run now: its days and length on Your cardio week,
// saved as walks, and Settings calls it walking. Made-up people only.
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { pagesOf } from '../../src/app/lib/pages.ts';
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
    expect(cardioValue()).toBe('Walking · 3 a week');
  });
  it('Settings round trip (review of the merge, 1 Jan): the walks read back as Cardio, Walking in What you plan, a Cardio row, and Save saves', async () => {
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
    expect(
      F.saveArea('exercise', F.setWalk(F.setWalk(F.likeWalk(walker(), true), { days: [1, 3, 5] }), { mins: 30 })),
    ).toBeNull();
    F.finishFlow();
    // No run stored for someone who only walks.
    expect(exerciseOf(cfg()).plan?.cardio?.acts ?? []).not.toContain('run');
    F._resetFlowForTest();
    const saved = F.draftOf('exercise');
    expect(saved.cardio).toBe('yes');
    expect(F.walkOn(saved)).toBe(true);
    expect(F.walkOf(saved)).toEqual(expect.objectContaining({ days: [1, 3, 5], mins: 30 }));
    const { ExerciseSettings } = (await import(
      /* @vite-ignore */ new URL('../../src/app/views/settings/areas.tsx', import.meta.url).pathname
    )) as { ExerciseSettings: FunctionComponent };
    const h = renderToStaticMarkup(createElement(ExerciseSettings))
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');
    expect(h).toContain('What you plan Walking');
    expect(h).toMatch(/ Cardio Walking · 3 a week/);
    // Cardio from Settings: its page, then Your cardio week, and Save saves with nothing changed.
    F.editExercise('ex-cardio');
    expect(F.pageOf('exercise', F.draftOf('exercise'))).toBe('ex-cardio');
    expect(pagesOf('exercise', F.draftOf('exercise')).map((p) => p.key)).toContain('ex-cardio-week');
    expect(F.saveArea('exercise', F.draftOf('exercise'))).toBeNull();
  });
  it('Your week (walkthrough N3): a walk day is a walk, not Rest, and walks are counted, not rest days', () => {
    const d = F.setWalk(F.setWalk(F.likeWalk(walker(), true), { days: [1, 3, 6] }), { mins: 30 }),
      w = F.previewWeek(d, '2027-01-13');
    for (const day of w.days.filter((x) => [1, 3, 6].includes(x.day)))
      expect(day.items.map((i) => i.pill)).toEqual(['Walk']);
    expect(w.summary).toBe('3 walks · 4 rest days');
  });
});
