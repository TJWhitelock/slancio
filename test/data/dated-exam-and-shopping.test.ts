// Phase I review round 4 (I-int r4): the exam date and easing before it are dated, kept in the history and, for days
// frozen, in the ledger; a shopping list left open past midnight; and the owner's rule for Progress's charts (an area
// switched off today still shows when the range being viewed has data for it). Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveExam, setTaper, setTrack } from '../../src/app/lib/changes/plan.ts';
import { examOn, ledgerJudge } from '../../src/app/lib/dated.ts';
import { allDocs, cfg } from '../../src/app/lib/docs.ts';
import { cleanHistory, compactHistory, type DatedCfg, historyOf } from '../../src/app/lib/history.ts';
import { examFortnight } from '../../src/app/lib/plan.ts';
import { flipShopTick, shopTicks, saveShopTicks } from '../../src/app/lib/shopping.ts';
import { examLine } from '../../src/app/lib/today.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

/** Seven weeks in: the exam was on the Friday of the plan's fourth week, so its fortnight has gone by. */
const TODAY = addD(MON, 50);
const EXAM = addD(MON, 25);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the exam date and easing before it are dated (r4 #1)', () => {
  const inFortnight = addD(EXAM, -3),
    studied: Record<string, Day> = { [inFortnight]: { t: { s: { m: 30, k: 'study', l: 'Study' } } } };
  const setup = (): void =>
    useDocs(studied, (c) => {
      c.settings.exam = EXAM;
      c.settings.examName = 'Practice Exam';
    });
  it('easing switched off today leaves a fortnight gone by eased', () => {
    setup();
    expect(examFortnight(inFortnight)).toBe(3);
    setTaper(false);
    expect(cfg().settings.taper).toBe(false);
    expect(examFortnight(inFortnight)).toBe(3);
    expect(examFortnight(TODAY)).toBeNull();
  });
  it('the exam moved or cleared today leaves days gone by with the exam they had', () => {
    setup();
    const line = examLine(inFortnight);
    expect(line).toMatch(/^Practice Exam in three days/);
    saveExam('Practice Exam', addD(TODAY, 40));
    expect(examLine(inFortnight)).toBe(line);
    expect(examFortnight(inFortnight)).toBe(3);
    saveExam('Practice Exam', '');
    expect(examLine(inFortnight)).toBe(line);
    expect(examOn(TODAY).exam).toBe('');
  });
  it('compaction keeps a frozen day’s exam in the ledger, as runs', () => {
    setup();
    setTaper(false);
    // Another change later on, so the one above can be compacted away.
    vi.setSystemTime(new Date(`${addD(TODAY, 21)}T10:00:00`));
    setTrack({ habits: false });
    const out = compactHistory(cfg(), ledgerJudge(addD(TODAY, 21)), { from: MON, today: addD(TODAY, 21), target: 0 });
    allDocs().cfg = { t: 1, data: out };
    const l = historyOf(cfg())?.ledger;
    expect(l?.exam?.[MON]).toEqual([EXAM, 1]);
    expect(l?.exam?.[TODAY]).toEqual([EXAM, 0]);
    expect(examFortnight(inFortnight)).toBe(3);
  });
  it('a stored history keeps them, cleaned', () => {
    const h = cleanHistory({
      v: 1,
      changes: [
        { on: MON, before: { settings: { exam: EXAM, taper: false } } },
        { on: addD(MON, 1), before: { settings: { exam: '2026-02-30', taper: 'yes' } } },
      ],
      ledger: {
        from: MON,
        until: addD(MON, 7),
        days: {},
        targets: {},
        weeks: {},
        exam: { [MON]: [EXAM, 1], [addD(MON, 1)]: ['junk', 1], [addD(MON, 2)]: ['', 2], [addD(MON, 3)]: ['', 0] },
      },
    }) as NonNullable<DatedCfg['history']> & { changes: { before: { settings: unknown } }[]; ledger: unknown };
    expect(h.changes.map((c) => c.before.settings)).toEqual([
      { exam: EXAM, taper: false },
      { exam: '', taper: true },
    ]);
    expect((h.ledger as { exam: unknown }).exam).toEqual({ [MON]: [EXAM, 1], [addD(MON, 3)]: ['', 0] });
  });
});

describe('a shopping list left open past midnight (r4 #5)', () => {
  it('a tick saves only the ticks kept now: one that has run out is not saved again as made today', () => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    });
    saveShopTicks(MON, ['eggs']);
    // A week on, eggs has run out; rice is ticked on the screen opened the day before.
    expect([...flipShopTick(addD(MON, 7), 'rice')]).toEqual(['rice']);
    expect([...shopTicks(addD(MON, 7))]).toEqual(['rice']);
  });
});

describe('Progress keeps a chart for an area switched off today when the range has data for it (owner, r4)', () => {
  let Progress: FunctionComponent;
  beforeAll(async () => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/Progress.tsx', import.meta.url))
    )) as Record<string, FunctionComponent>;
    // Phase L1: Progress's charts are the Trends page, on You.
    Progress = m.Trends as FunctionComponent;
  });
  const show = (): string => {
    setUi({ range: '1m' });
    return renderToStaticMarkup(createElement(Progress));
  };
  it('weight switched off today: last month’s weigh-ins still chart, with the same values; no weigh-ins, no chart', () => {
    const days: Record<string, Day> = {};
    for (let i = 10; i <= 20; i++) days[addD(TODAY, -i)] = { w: 70 + i / 10 };
    useDocs(days, (c) => {
      c.settings.track = { ...c.settings.track, weight: true };
    });
    const was = show();
    expect(was).toContain('Weight trend');
    setTrack({ weight: false });
    const now = show();
    expect(now).toContain('Weight trend');
    const chart = (s: string): string =>
      s.slice(s.indexOf('id="wt-h"'), s.indexOf('</section>', s.indexOf('id="wt-h"')));
    expect(chart(now)).toBe(chart(was));
    // Nothing in the range: hidden.
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, weight: false };
    });
    expect(show()).not.toContain('Weight trend');
  });
});
