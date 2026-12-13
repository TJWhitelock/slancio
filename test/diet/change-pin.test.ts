// L6 screens, review round 1, S3: Change pin's Save with nothing changed writes nothing (no dated change, no toast).
// The sheet frame is swapped for one that keeps the Save action, so the test can press Save on the sheet as it opened.
// Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { allDocs } from '../../src/app/lib/docs.ts';
import { ideaPrefs } from '../../src/app/lib/ideas.ts';
import { setUi, toast, toastMsg } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

type Save = { l: string; off?: boolean; on: () => void };
const kept: { save?: Save } = {};
vi.mock('../../src/app/components/sheets/frame.tsx', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  SheetPage: (p: { save?: Save }) => {
    kept.save = p.save;
    return null;
  },
}));

let PinSheet: FunctionComponent<{ i?: number }>;
const WED = addD(MON, 2);
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/plan.tsx', import.meta.url))
  )) as Record<string, FunctionComponent<{ i?: number }>>;
  PinSheet = m.PinSheet as FunctionComponent<{ i?: number }>;
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${WED}T12:00:00`));
  useDocs({ [MON]: { w: 70 } as Day });
  setUi({ date: WED, tab: 'food', settings: false, morePage: null, workout: false, sheet: null, editingSlot: 'lunch' });
  kept.save = undefined;
});
afterEach(() => vi.useRealTimers());

/** Opens the sheet (as it is drawn the first time) and presses its Save. */
const pressSave = (i?: number): Save => {
  renderToStaticMarkup(createElement(PinSheet, { i }));
  const s = kept.save;
  if (!s) throw new Error('no Save on the sheet');
  s.on();
  return s;
};

describe('Change pin', () => {
  it('Save with nothing changed writes nothing: no dated change, no toast', () => {
    A.saveIdeaPrefs({ ...ideaPrefs(), pins: [{ slot: 'dinner', id: 'out', days: [0, 5] }] });
    vi.setSystemTime(new Date(`${WED}T12:05:00`));
    const before = JSON.stringify(allDocs().cfg);
    toast('Before');
    const s = pressSave(0);
    expect(s.l).toBe('Save');
    expect(s.off).toBe(false);
    expect(JSON.stringify(allDocs().cfg)).toBe(before);
    expect(toastMsg).toBe('Before');
  });
});
