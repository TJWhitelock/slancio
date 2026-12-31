// The Cardio plan's "Cardio sessions a week" sheet (Your week review and re-review, 27 Dec): its choices stop at the
// days it can use, and Save gives that many sessions on as many days (cardioCount), never just a bigger number. The
// sheet's frame and choices are stood in for, so its own wiring is what is tested. Made-up people only.
import { fileURLToPath } from 'node:url';
import type { FunctionComponent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ABLE } from '../setupd/helpers.ts';

const got: { save?: { on: () => void }; items?: unknown[] } = {};
vi.mock('../../src/app/components/sheets/frame.tsx', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  SheetPage: (p: { save?: { on: () => void }; children?: unknown }) => {
    got.save = p.save;
    return p.children ?? null;
  },
}));
vi.mock('../../src/app/components/ui.tsx', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  RadioGrid: (p: { items: unknown[] }) => {
    got.items = p.items;
    return null;
  },
}));

const F = await import('../../src/app/lib/flow.ts');
const A = await import('../../src/app/lib/actions.ts');
const { cfg } = await import('../../src/app/lib/docs.ts');
const { exerciseOf } = await import('../../src/shared/model/exerciseplan.ts');
const { finishFirstRun } = await import('../../src/app/lib/firstrun.ts');
const { useDocs } = await import('../fixtures.ts');

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
  useDocs();
  F._resetFlowForTest();
  got.save = undefined;
  got.items = undefined;
});
afterEach(() => {
  F._resetFlowForTest();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function cyclingPlan(): Promise<void> {
  F.startQuick();
  await finishFirstRun(
    {
      first: 'Sam',
      last: 'Kerr',
      handle: '',
      sex: 'female',
      born: '1996-03',
      areas: { exercise: true, study: false, diet: false, planner: false },
      pic: null,
    },
    false,
    { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null },
  );
  expect(
    F.saveArea('exercise', {
      ...F.exDraft(),
      ...ABLE,
      cardioSet: 'no',
      cardio: 'yes',
      cardioActs: ['cycle'],
      cardioMins: 30,
      cardioPer: 2,
      cardioLong: 'none',
      liftAvail: [1, 2, 3, 4, 5],
      cardioAvail: [1, 2, 3, 4, 5],
    }),
  ).toBeNull();
}
async function drawSheet(): Promise<void> {
  const { createElement } = await import('react'),
    { renderToStaticMarkup } = await import('react-dom/server'),
    m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/cardio.tsx', import.meta.url))
    )) as { CardioCountSheet: FunctionComponent };
  renderToStaticMarkup(createElement(m.CardioCountSheet));
}

describe('the count sheet', () => {
  it('offers no more than the days it can use (the days you could do cardio)', async () => {
    await cyclingPlan();
    await drawSheet();
    expect(got.items).toHaveLength(5);
  });
  it('Save gives that many sessions on as many days', async () => {
    await cyclingPlan();
    const p = exerciseOf(cfg()).plan?.cardio;
    if (!p) throw new Error('no plan');
    // A count above the days the plan has (as a raise leaves it): saved, it has a day for each.
    A.saveCardioPlan({ ...p, perWeek: 4 }, 'test');
    await drawSheet();
    got.save?.on();
    expect(exerciseOf(cfg()).plan?.cardio?.days).toHaveLength(4);
  });
});
