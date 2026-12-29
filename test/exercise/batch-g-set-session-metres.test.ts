// The Cardio plan's set session sheet (third review of batch G, S2): a swim or a row is given in metres, as the log sheet
// and the session titles have it, whatever the units for runs and rides; runs and rides stay in km or miles. The
// sheet's frame is stood in for, so its own wiring is what is tested. Made-up people only.
import { fileURLToPath } from 'node:url';
import type { FunctionComponent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const got: { save?: { on: () => void } } = {};
vi.mock('../../src/app/components/sheets/frame.tsx', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  SheetPage: (p: { save?: { on: () => void }; children?: unknown }) => {
    got.save = p.save;
    return p.children ?? null;
  },
}));

const { cfg, putPlan } = await import('../../src/app/lib/docs.ts');
const { defaultCardio } = await import('../../src/shared/model/cardio.ts');
const { exerciseOf, saveCardio } = await import('../../src/shared/model/exerciseplan.ts');
const { useDocs } = await import('../fixtures.ts');
const m = (await import(
  /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/cardio.tsx', import.meta.url))
)) as {
  CardioFixedSheet: FunctionComponent<{ id: string | null }>;
  distBox: (a: string, km: number | null | undefined) => string;
  kmOfBox: (a: string, text: string) => number | null;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
  got.save = undefined;
  useDocs({}, (c) => {
    c.settings.units = { ...(c.settings.units ?? {}), d: 'mi' } as typeof c.settings.units;
  });
});
afterEach(() => {
  vi.useRealTimers();
});

/** Swims and runs, a set swim of 1.5 km on Saturday and a set run of 10 km on Sunday (distances in miles). */
function plan(): void {
  const p = {
    ...defaultCardio('2026-12-28'),
    acts: ['run' as const, 'swim' as const],
    perWeek: 4,
    fixed: [
      { id: 'c1', day: 6, act: 'swim' as const, type: 'long' as const, km: 1.5 },
      { id: 'c2', day: 0, act: 'run' as const, type: 'long' as const, km: 10 },
    ],
  };
  const r = saveCardio(cfg(), p, '2026-12-28');
  if (!r.ok) throw new Error(r.problem);
  putPlan(r.cfg);
}
async function draw(id: string): Promise<string> {
  const { createElement } = await import('react'),
    { renderToStaticMarkup } = await import('react-dom/server');
  return renderToStaticMarkup(createElement(m.CardioFixedSheet, { id }));
}

describe('set session sheet: swims and rows by the metre (third review, S2)', () => {
  it('a set swim shows its distance in metres, in steps of 50, with miles set for runs', async () => {
    plan();
    const h = await draw('c1');
    expect(h).toContain('Distance in metres (optional)');
    expect(h).toContain('value="1500"');
    expect(h).toContain('step="50"');
    expect(h).not.toContain('Distance in miles');
  });
  it('a set run stays in the units set', async () => {
    plan();
    const h = await draw('c2');
    expect(h).toContain('Distance in miles (optional)');
  });
  it('Save with the distance as it was keeps it exactly', async () => {
    plan();
    await draw('c1');
    got.save?.on();
    expect(exerciseOf(cfg()).plan?.cardio?.fixed.find((x) => x.id === 'c1')?.km).toBe(1.5);
  });
  it('what is typed: metres for a swim or a row, km or miles for a run or a ride, all kept in km', () => {
    plan();
    expect(m.kmOfBox('swim', '1500')).toBe(1.5);
    expect(m.kmOfBox('row', '2000')).toBe(2);
    expect(m.kmOfBox('swim', '')).toBeNull();
    expect(m.kmOfBox('run', '5')).toBeCloseTo(8.047, 2);
    expect(m.distBox('row', 2)).toBe('2000');
    expect(m.distBox('swim', null)).toBe('');
  });
});
