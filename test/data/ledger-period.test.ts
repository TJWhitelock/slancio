// The period switch on frozen days (29 Dec): past days never change. A day frozen into the history's ledger reads
// whether period tracking was on from the ledger, as it reads whether the brisk figure showed, so compaction dropping
// the change that switched tracking on or off never makes Trends' period bands vanish or appear on days gone by.
// Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { toggleShow } from '../../src/app/lib/changes/plan.ts';
import { ledgerJudge } from '../../src/app/lib/dated.ts';
import { allDocs, cfg } from '../../src/app/lib/docs.ts';
import { cleanHistory, compactHistory, type DatedCfg, historyOf, ledgerOf } from '../../src/app/lib/history.ts';
import { periodOn } from '../../src/app/lib/period.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { LEDGER_TARGETS } from '../../src/shared/model/history.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

/** Seven weeks in; the switch changed in the plan's third week. */
const TODAY = addD(MON, 50);
const SWITCHED = addD(MON, 17);
const DAYS = Array.from({ length: 51 }, (_, i) => addD(MON, i));

let Trends: FunctionComponent;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/Progress.tsx', import.meta.url))
  )) as Record<string, FunctionComponent>;
  Trends = m.Trends as FunctionComponent;
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});
const at = (d: string): void => void vi.setSystemTime(new Date(`${d}T10:00:00`));

/** A weigh-in every day, and period days in the first and last weeks (before and after the switch). */
function days(): Record<string, Day> {
  const out: Record<string, Day> = {};
  for (const d of DAYS) out[d] = { w: 70 + (DAYS.indexOf(d) % 5) / 10 };
  for (const i of [3, 4, 5, 6, 31, 32, 33, 44, 45]) out[addD(MON, i)] = { ...out[addD(MON, i)], period: true };
  return out;
}
/** The weight chart's period bands on Trends over the whole plan. */
function bands(): string[] {
  at(TODAY);
  setUi({ range: '3m' });
  return [...renderToStaticMarkup(createElement(Trends)).matchAll(/<rect class="markband"[^>]*>/g)].map((m) => m[0]);
}
const switches = (): Record<string, boolean> => Object.fromEntries(DAYS.map((d) => [d, periodOn(d)]));
/** Compacts everything that can go, as the app does (changes/dated.ts compactIfDue). */
function compactAll(): void {
  at(TODAY);
  allDocs().cfg = { t: 1, data: compactHistory(cfg(), ledgerJudge(TODAY), { from: MON, today: TODAY, target: 0 }) };
}
function saveAndLoad(): void {
  const saved = JSON.parse(JSON.stringify(cfg())) as DatedCfg;
  allDocs().cfg = { t: 1, data: { ...cleanCfg(saved), history: cleanHistory(saved.history) } as Cfg };
}

describe('frozen days keep the period switch they had (29 Dec)', () => {
  for (const [name, was] of [
    ['tracked, then switched off', true],
    ['not tracked, then switched on', false],
  ] as const)
    it(`${name}: compacted, saved and loaded, every day and Trends' bands stay as they were`, () => {
      useDocs(days(), (c) => {
        c.settings.track = { ...c.settings.track, weight: true };
        c.settings.show = { ...c.settings.show, period: was };
      });
      at(SWITCHED);
      toggleShow('period');
      expect(cfg().settings.show.period).toBe(!was);
      const before = switches(),
        shown = bands();
      expect(before[MON]).toBe(was);
      expect(before[TODAY]).toBe(!was);
      // Bands only on the period days whose switch was on that day.
      expect(shown.length).toBe(was ? 1 : 2);

      compactAll();
      // The change that switched it is gone; the days before it are frozen.
      expect(historyOf(cfg())?.changes ?? []).toEqual([]);
      expect((ledgerOf(cfg())?.until ?? '') > SWITCHED).toBe(true);
      expect(switches()).toEqual(before);
      expect(bands()).toEqual(shown);

      saveAndLoad();
      expect(switches()).toEqual(before);
      expect(bands()).toEqual(shown);
    });

  it('the ledger keeps it in its targets runs (the ninth number), a run starting where it changed', () => {
    useDocs(days(), (c) => {
      c.settings.show = { ...c.settings.show, period: true };
    });
    at(SWITCHED);
    toggleShow('period');
    compactAll();
    const runs = ledgerOf(cfg())?.targets ?? {};
    expect(runs[MON]?.[8]).toBe(1);
    expect(runs[SWITCHED]?.[8]).toBe(0);
    expect(Object.values(runs).every((r) => r.length === LEDGER_TARGETS)).toBe(true);
  });

  it('a stored ledger keeps a full targets run; one of an old, shorter length is not read (beta: no old formats)', () => {
    const full = [100, 2000, 0, 0, 0, 7, 150, 1, 1, 4, 0].slice(0, LEDGER_TARGETS),
      short = full.slice(0, LEDGER_TARGETS - 1);
    expect(full.length).toBe(LEDGER_TARGETS);
    const h = cleanHistory({
      v: 1,
      changes: [],
      ledger: {
        from: MON,
        until: addD(MON, 14),
        days: {},
        weeks: {},
        targets: { [MON]: full, [addD(MON, 7)]: short },
      },
    }) as { ledger: { targets: Record<string, number[]> } };
    expect(h.ledger.targets).toEqual({ [MON]: full });
  });
});
