// More "When" choices for a to-do (batch O6, Tom's decision 30 Dec): repeat on several weekdays (one weekly block on
// each, sharing a group so they can be deleted together), or on a date to come, for that date only. Made-up plan only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { historyOf } from '../../src/app/lib/history.ts';
import { asInput } from '../../src/app/lib/moves.ts';
import { timeline } from '../../src/app/lib/today.ts';
import * as ui from '../../src/app/lib/ui.ts';
import { setWeekdays } from '../../src/app/lib/weekplan.ts';
import { addD, fmtD } from '../../src/shared/model/dates.ts';
import type { Block } from '../../src/shared/model/types.ts';
import { cleanBlocks } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

/** A Wednesday in the plan's second week: today, and the day on screen. */
const TODAY = addD(MON, 9);
const item = {
  label: 'Call home',
  s: '',
  e: '',
  kind: 'routine' as const,
  mins: null,
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  useDocs();
  ui.setUi({ date: TODAY, sheet: null });
  ui.closeToast();
  ui.clearFail();
});
afterEach(() => {
  ui.closeToast();
  vi.useRealTimers();
});
/** The weekday blocks named `label`, by weekday. */
const named = (label: string): Record<number, Block[]> =>
  Object.fromEntries(
    [0, 1, 2, 3, 4, 5, 6]
      .map((w) => [w, (cfg().schedule[w] ?? []).filter((b) => b.label === label)] as const)
      .filter(([, l]) => l.length),
  );
const onDay = (d: string, label: string): boolean =>
  timeline(d).some((x) => (x.k === 'block' && x.b.label === label) || (x.k === 'extra' && x.x.label === label));

describe('Repeat on several weekdays', () => {
  it('puts one block on each day picked, all in one group, as one dated change; days gone by keep theirs', () => {
    expect(A.addItem({ ...item, weekly: true, days: [1, 3, 5] })).toBe(true);
    const by = named('Call home');
    expect(Object.keys(by).map(Number)).toEqual([1, 3, 5]);
    const all = Object.values(by).flat();
    expect(all).toHaveLength(3);
    expect(new Set(all.map((b) => b.id)).size).toBe(3);
    const g = all[0]?.g;
    expect(g).toBeTruthy();
    expect(all.every((b) => b.g === g)).toBe(true);
    expect(historyOf(cfg())?.changes).toHaveLength(1);
    expect(ui.saidMsg).toBe('Added');
    // This week's Monday has gone by: it keeps its plan. Today, Friday and next Monday have it.
    expect(onDay(addD(TODAY, -2), 'Call home')).toBe(false);
    expect(onDay(TODAY, 'Call home')).toBe(true);
    expect(onDay(addD(TODAY, 2), 'Call home')).toBe(true);
    expect(onDay(addD(TODAY, 5), 'Call home')).toBe(true);
    expect(onDay(addD(TODAY, 1), 'Call home')).toBe(false);
  });
  it('one day picked is a weekly block as before, with no group', () => {
    expect(A.addItem({ ...item, weekly: true, days: [3] })).toBe(true);
    expect(named('Call home')[3]?.map((b) => 'g' in b)).toEqual([false]);
    expect(A.addItem({ ...item, label: 'Plain weekly', weekly: true })).toBe(true);
    expect(named('Plain weekly')[3]?.map((b) => 'g' in b)).toEqual([false]);
  });
  it('no day picked is refused, and nothing changes', () => {
    const was = JSON.stringify(cfg());
    expect(A.addItem({ ...item, weekly: true, days: [] })).toBe(false);
    expect(ui.errMsg).toBe('Pick at least one day');
    expect(JSON.stringify(cfg())).toBe(was);
  });
  it('timed, and study as before: study needs times or minutes on every day', () => {
    expect(A.addItem({ ...item, label: 'Timed', s: '08:00', e: '08:30', weekly: true, days: [0, 6] })).toBe(true);
    expect(
      Object.values(named('Timed'))
        .flat()
        .map((b) => `${b.s}-${b.e}`),
    ).toEqual(['08:00-08:30', '08:00-08:30']);
    const was = JSON.stringify(cfg());
    expect(A.addItem({ ...item, label: 'Revise', kind: 'study', weekly: true, days: [2, 4] })).toBe(false);
    expect(ui.errMsg).toBe('Add times or minutes so the study hours count');
    expect(JSON.stringify(cfg())).toBe(was);
    expect(A.addItem({ ...item, label: 'Revise', kind: 'study', mins: 45, weekly: true, days: [2, 4] })).toBe(true);
    expect(
      Object.values(named('Revise'))
        .flat()
        .map((b) => [b.kind, b.m]),
    ).toEqual([
      ['study', 45],
      ['study', 45],
    ]);
  });
  it('a day already full is refused for all of them', () => {
    useDocs({}, (c) => {
      c.schedule[2] = Array.from({ length: 60 }, (_, i) => ({
        id: `b${i}`,
        s: '',
        e: '',
        label: `Thing ${i}`,
        kind: 'routine' as const,
      }));
    });
    const was = JSON.stringify(cfg());
    expect(A.addItem({ ...item, weekly: true, days: [1, 2] })).toBe(false);
    expect(JSON.stringify(cfg())).toBe(was);
  });
});

describe('On a date', () => {
  it('goes on that date only, and says which', () => {
    const on = addD(TODAY, 4);
    expect(A.addItem({ ...item, weekly: false, on })).toBe(true);
    expect(readDay(on).extra?.map((x) => x.label)).toEqual(['Call home']);
    expect(readDay(TODAY).extra ?? []).toEqual([]);
    expect(named('Call home')).toEqual({});
    expect(ui.saidMsg).toBe(`Added to ${fmtD(on)}`);
  });
  it('today is fine; a day gone by, no date, or more than a year ahead is refused', () => {
    expect(A.addItem({ ...item, weekly: false, on: TODAY })).toBe(true);
    expect(readDay(TODAY).extra?.map((x) => x.label)).toEqual(['Call home']);
    for (const on of [addD(TODAY, -1), '', addD(TODAY, 366), 'soon']) {
      ui.clearFail();
      expect(A.addItem({ ...item, label: 'Refused', weekly: false, on })).toBe(false);
      expect(ui.errMsg).toBe('Pick a date from today to a year ahead');
    }
    expect(A.addItem({ ...item, label: 'Far', weekly: false, on: addD(TODAY, 365) })).toBe(true);
    expect(readDay(addD(TODAY, 365)).extra?.map((x) => x.label)).toEqual(['Far']);
  });
  it('study as before: it needs times or minutes', () => {
    const on = addD(TODAY, 3);
    expect(A.addItem({ ...item, kind: 'study', weekly: false, on })).toBe(false);
    expect(readDay(on).extra ?? []).toEqual([]);
    expect(A.addItem({ ...item, kind: 'study', s: '18:00', e: '19:00', weekly: false, on })).toBe(true);
    expect(readDay(on).extra?.[0]).toMatchObject({ kind: 'study', mins: 60, s: '18:00', e: '19:00' });
  });
});

describe('a group afterwards', () => {
  const group = (): { g: string; ids: Record<number, string> } => {
    expect(A.addItem({ ...item, weekly: true, days: [1, 3, 5] })).toBe(true);
    const by = named('Call home');
    return {
      g: by[1]?.[0]?.g ?? '',
      ids: Object.fromEntries(Object.entries(by).map(([w, l]) => [Number(w), l[0]?.id ?? ''])),
    };
  };
  it('deletes from all its days as one change, with one Undo that puts them all back', () => {
    const { g } = group();
    ui.closeToast();
    A.deleteGroup(g);
    expect(named('Call home')).toEqual({});
    expect(ui.toastMsg).toBe('Deleted');
    expect(ui.toastUndo).not.toBeNull();
    ui.runUndo();
    expect(Object.keys(named('Call home')).map(Number)).toEqual([1, 3, 5]);
    // A day gone by never had it, before or after.
    expect(onDay(addD(TODAY, -2), 'Call home')).toBe(false);
  });
  it('deletes from one weekday only, leaving the rest in the group', () => {
    const { g, ids } = group();
    A.deleteBlock(3, ids[3] ?? '');
    const by = named('Call home');
    expect(Object.keys(by).map(Number)).toEqual([1, 5]);
    expect(
      Object.values(by)
        .flat()
        .every((b) => b.g === g),
    ).toBe(true);
  });
  it('keeps its group when edited on one weekday, and that edit changes only that weekday', () => {
    const { g, ids } = group();
    expect(A.saveBlock(5, ids[5] ?? '', { label: 'Call home', s: '19:00', e: '', kind: 'routine' })).toBe(true);
    expect(named('Call home')[5]?.[0]).toMatchObject({ s: '19:00', g });
    expect(named('Call home')[1]?.[0]?.s).toBe('');
  });
});

describe('copies and moves of a group’s block', () => {
  const group = (o: { label?: string; kind?: 'study'; mins?: number } = {}): string => {
    expect(A.addItem({ ...item, ...o, weekly: true, days: [1, 3, 5] })).toBe(true);
    return named(o.label ?? 'Call home')[1]?.[0]?.g ?? '';
  };
  it('Copy to other days makes a new to-do, out of the group: Delete from all its days leaves the copy', () => {
    const g = group();
    expect(A.copyDays(1, [2])).toBe(true);
    const tue = named('Call home')[2]?.[0];
    expect(tue).toBeDefined();
    expect(tue && 'g' in tue).toBe(false);
    expect(A.groupDays(g)).toEqual([1, 3, 5]);
    A.deleteGroup(g);
    expect(Object.keys(named('Call home')).map(Number)).toEqual([2]);
  });
  it('a copy onto a day that already has it keeps that block, still in its group', () => {
    const g = group(),
      wed = named('Call home')[3]?.[0]?.id;
    expect(A.copyDays(1, [3])).toBe(true);
    expect(named('Call home')[3]?.map((b) => [b.id, b.g])).toEqual([[wed, g]]);
    expect(A.groupDays(g)).toEqual([1, 3, 5]);
  });
  it('Move study every week moves the same block, still in its group', () => {
    const g = group({ label: 'Revise', kind: 'study', mins: 45 }),
      wed = named('Revise')[3]?.[0]?.id ?? '';
    expect(A.moveStudyBlock({ from: TODAY, id: wed, to: addD(TODAY, 1) }, 'every')).toBe(true);
    expect(named('Revise')[4]?.map((b) => [b.id, b.g])).toEqual([[wed, g]]);
    expect(A.groupDays(g)).toEqual([1, 4, 5]);
    A.deleteGroup(g);
    expect(named('Revise')).toEqual({});
  });
});

describe('the delete screens of a group', () => {
  type Screen = FunctionComponent<Record<string, unknown>>;
  const draw = async (name: string, props: Record<string, unknown>): Promise<string> => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/day.tsx', import.meta.url))
    )) as Record<string, Screen>;
    return renderToStaticMarkup(createElement(m[name] as Screen, props))
      .replace(/<[^>]+>/g, ' ')
      .replace(/&#x27;|&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ');
  };
  const ids = (): Record<number, string> => {
    expect(A.addItem({ ...item, weekly: true, days: [1, 3, 5] })).toBe(true);
    return Object.fromEntries(Object.entries(named('Call home')).map(([w, l]) => [Number(w), l[0]?.id ?? '']));
  };
  it('the swipe’s Delete names the days, and offers this weekday or all of them', async () => {
    const id = ids()[3];
    const t = await draw('DeleteBlockSheet', { id });
    expect(t).toContain('“Call home” is on Mon, Wed, Fri. To leave it out just today, skip it instead.');
    expect(t).toContain('Delete from every Wednesday');
    expect(t).toContain('Delete from all its days');
  });
  it('the block’s editor names the days beside Delete from all its days', async () => {
    const id = ids()[5];
    const t = await draw('BlockSheet', { id, weekday: 5 });
    expect(t).toContain('“Call home” is on Mon, Wed, Fri.');
    expect(t).toContain('Delete from every Friday');
    expect(t).toContain('Delete from all its days');
  });
  it('a group down to one day reads as a plain weekly block', async () => {
    const by = ids();
    A.deleteBlock(1, by[1] ?? '');
    A.deleteBlock(5, by[5] ?? '');
    expect(named('Call home')[3]?.[0]?.g).toBeTruthy();
    const swipe = await draw('DeleteBlockSheet', { id: by[3] });
    expect(swipe).toContain('“Call home” comes off every Wednesday. To leave it out just today, skip it instead.');
    expect(swipe).not.toContain(' is on ');
    expect(swipe).not.toContain('Delete from all its days');
    const editor = await draw('BlockSheet', { id: by[3], weekday: 3 });
    expect(editor).toContain('Delete from every Wednesday');
    expect(editor).not.toContain(' is on ');
    expect(editor).not.toContain('Delete from all its days');
  });
});

describe('the group field', () => {
  it('is kept when the plan loads only as a clean id', () => {
    const raw = [
      { id: 'a', s: '', e: '', label: 'A', kind: 'routine', g: 'xabc123' },
      { id: 'b', s: '', e: '', label: 'B', kind: 'routine', g: 'not an id!' },
      { id: 'c', s: '', e: '', label: 'C', kind: 'routine', g: 7 },
    ];
    expect(cleanBlocks(raw).map((b) => b.g)).toEqual(['xabc123', undefined, undefined]);
  });
  it('goes through the weekday editor’s blocks', () => {
    expect(asInput({ id: 'a', s: '', e: '', label: 'A', kind: 'routine', g: 'xabc123' }).g).toBe('xabc123');
  });
  it('setWeekdays refuses a day that is not a weekday, and changes nothing', () => {
    const r = setWeekdays(cfg(), [{ weekday: 9, blocks: [] }], { today: TODAY, dayOf: readDay });
    expect(r.ok).toBe(false);
  });
});
