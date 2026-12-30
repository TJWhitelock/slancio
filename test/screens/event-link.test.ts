// "Training for an event?" on Your first week (Tom's review, 28 Dec, item 16): the goal sheet opens over the last look
// and set-up isn't finished by it; Cancel comes back to the last look, and a goal saved shows in its Workouts row.
// Set-up finishes only with Start. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { closeSheet, setUi, ui } from '../../src/app/lib/ui.ts';
import { SETUP_DRAFT } from '../../src/app/lib/storage.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD, fmtD } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { MON, useDocs } from '../fixtures.ts';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${MON}T10:00:00`));
  useDocs();
  F._resetFlowForTest();
});
afterEach(() => {
  closeSheet();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Training for an event?', () => {
  it('opens the goal sheet without finishing set-up; closing it changes nothing', () => {
    // Set-up's answers so far are kept on this phone until set-up finishes (finishing drops them).
    localStorage.setItem(SETUP_DRAFT, '{}');
    setUi({ tab: 'feed' });
    const before = JSON.stringify(cfg()),
      was = F.flowView();
    F.trainForEvent();
    expect(localStorage.getItem(SETUP_DRAFT)).toBe('{}');
    expect(ui.tab).toBe('feed');
    expect(ui.sheet).toEqual({ k: 'goal' });
    expect(F.flowView()).toBe(was);
    expect(JSON.stringify(cfg())).toBe(before);
    closeSheet();
    expect(F.flowView()).toBe(was);
  });
  it('a half marathon is said in lower case mid-line', () => {
    const r = saveCardio(
      cfg(),
      {
        ...defaultCardio(MON),
        own: true,
        fixed: [],
        goal: { dist: 'half', days: [1, 3, 6], longDay: 6, from: 60, start: MON },
      },
      MON,
    );
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
    expect(F.exerciseLine(MON)).toContain('Cardio: training for a half marathon · 3 sessions a week');
  });
  it('a goal saved shows in the Workouts row', () => {
    const r = saveCardio(
      cfg(),
      {
        ...defaultCardio(MON),
        own: true,
        fixed: [],
        goal: { dist: '10k', date: addD(MON, 47), days: [2, 4, 6], longDay: 6, from: 50, start: MON },
      },
      MON,
    );
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
    // The whole row (review 3: it said "your own week, 0 sessions" beside three runs): the goal, and a run on each of
    // its three days.
    // Batch D: the workouts' real length and how long the training runs come after them (no split saved here, so no
    // easier week of its own is said).
    expect(F.exerciseLine(MON)).toBe(
      `3 workouts a week · Your own · about 60 min · ongoing · Cardio: training for a 10k, ${fmtD(addD(MON, 47))} · 3 sessions a week`,
    );
  });
});
