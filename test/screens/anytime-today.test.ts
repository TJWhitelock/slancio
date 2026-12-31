// "Any time today" on Today (onboarding feedback, 30 Dec, point 8; Tom's pick after the market research: Tiimo's "to
// do anytime" sits above "planned", Structured puts all-day tasks at the top): workouts, cardio and study with no time
// sit in their own small group above the timed schedule, ticked ones staying there; hidden when there are none. Habits
// keep their section; meals and the MyFitnessPal row stay in the schedule. "Add a time" gives one a time for that day
// only, which moves it into the schedule. Made-up data only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import * as exCh from '../../src/app/lib/changes/exercise.ts';
import { placeDay } from '../../src/app/lib/planner.ts';
import { splitDay, timeline, type Item } from '../../src/app/lib/today.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const DAY = addD(MON, 28); // a Monday
type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
beforeAll(async () => {
  const load = async (file: string, name: string): Promise<void> => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, Screen>;
    S[name] = m[name] as Screen;
  };
  await load('views/Today.tsx', 'Today');
  await load('components/sheets/day.tsx', 'BlockMenuSheet');
});
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${DAY}T17:30:00`));
  setUi({ date: DAY, tab: 'today' });
});
afterEach(() => vi.useRealTimers());

/** The fixture's Monday (gym 18:00, study 19:30), a reading block with no time, and a run every day with none. */
function useDay(tweak: (c: Cfg) => void = () => {}, at?: string): void {
  useDocs({}, (c) => {
    c.schedule[1]?.push({ id: 'r', s: '', e: '', m: 30, label: 'Reading', kind: 'study' });
    tweak(c);
  });
  const r = saveCardio(cfg(), { ...defaultCardio(MON), acts: ['run'], perWeek: 7, ...(at ? { at } : {}) }, MON);
  if (!r.ok) throw new Error(r.problem);
  putPlan(r.cfg);
}
const name = (x: Item): string =>
  x.k === 'block' ? x.b.label : x.k === 'extra' ? x.x.label : x.k === 'cardio' ? `cardio ${x.label}` : x.k;
const parts = () => {
  const s = splitDay(timeline(DAY));
  return { any: s.anytime.map(name), sched: s.schedule.map(name), habits: s.habits.map(name) };
};
const runId = (): string => placeDay(DAY).find((p) => p.kind === 'cardio')?.cardio?.id as string;

describe('the group: what goes in it', () => {
  it('untimed workouts, cardio and study; the timed ones, meals and markers stay in the schedule', () => {
    useDay();
    const p = parts();
    expect(p.any).toEqual(['Reading', 'cardio Easy run']);
    expect(p.sched).toContain('Gym session');
    expect(p.sched).toContain('Study');
    expect(p.sched).toContain('meal');
    expect(p.sched).not.toContain('Reading');
    expect(p.sched.filter((x) => x.startsWith('cardio'))).toEqual([]);
  });
  it('habits keep their own section; the MyFitnessPal row stays in the schedule', () => {
    useDay((c) => {
      c.settings.track.food = 'mfp';
    });
    const p = parts();
    expect(p.sched).toContain('mfp');
    expect(p.any).not.toContain('mfp');
    expect(p.habits.length).toBeGreaterThan(0);
    expect(p.any.every((x) => x === 'Reading' || x.startsWith('cardio'))).toBe(true);
  });
  it('ticked ones stay in it, ticked, even with the time they were done', () => {
    useDay();
    expect(exCh.tickCardio(DAY, { id: runId(), act: 'run' }, { mins: 30, at: '07:05' }).ok).toBe(true);
    expect(A.tick('r')).toBeUndefined();
    const s = splitDay(timeline(DAY));
    expect(s.anytime.map((x) => [name(x), 'done' in x && x.done])).toEqual([
      ['Reading', true],
      ['cardio Easy run', true],
    ]);
  });
  it('a workout and study with no time (blank in set-up) land in it', () => {
    useDay((c) => {
      c.settings.setup = { todo: [], planner: true, nudge: true };
      c.schedule[1] = (c.schedule[1] ?? []).map((b) =>
        b.kind === 'gym' || b.kind === 'study' ? { ...b, s: '', e: '', m: 60 } : b,
      );
    });
    const p = parts();
    expect(p.any).toEqual(expect.arrayContaining(['Gym session', 'Study', 'Reading', 'cardio Easy run']));
    expect(p.sched.filter((x) => ['Gym session', 'Study', 'Reading'].includes(x))).toEqual([]);
  });
  it('a Cardio start time and no untimed block: nothing in it', () => {
    useDay(() => {}, '06:30');
    const c = cfg();
    c.schedule[1] = (c.schedule[1] ?? []).filter((b) => b.id !== 'r');
    putPlan(c);
    expect(parts().any).toEqual([]);
  });
});

describe('Add a time: that day only, into the schedule', () => {
  it('a run and the reading block, each moved into the schedule at the time given; next week still any time', () => {
    useDay();
    expect(A.planAt(DAY, `cardio-${runId()}`, { s: '07:00', e: '07:30' }, true)).toBe(true);
    expect(A.planAt(DAY, 'r', { s: '20:30', e: '21:00' }, true)).toBe(true);
    const p = parts();
    expect(p.any).toEqual([]);
    expect(p.sched).toEqual(expect.arrayContaining(['Reading', 'cardio Easy run']));
    const next = splitDay(timeline(addD(DAY, 7))).anytime.map(name);
    expect(next).toEqual(['Reading', 'cardio Easy run']);
  });
  it('the reading block’s menu offers it; the timed gym’s doesn’t', () => {
    useDay();
    expect(html('BlockMenuSheet', { id: 'r' })).toContain('Add a time');
    expect(html('BlockMenuSheet', { id: 'g' })).not.toContain('Add a time');
  });
});

describe('Today drawn', () => {
  it('"Any time today" above the schedule, its rows ticks like the schedule’s; the hero is still about 18:00', () => {
    useDay();
    vi.setSystemTime(new Date(`${DAY}T17:50:00`));
    const h = html('Today');
    expect(h).toContain('<h2 id="at-h" tabindex="-1">Any time today</h2>');
    expect(h.indexOf('id="at-h"')).toBeLessThan(h.indexOf('id="yd-h"'));
    const group = h.slice(h.indexOf('id="at-h"'), h.indexOf('id="yd-h"'));
    expect(group).toContain('Reading');
    expect(group).toContain('Easy run');
    expect(group).not.toContain('Gym session');
    expect(group).not.toContain('nowline');
    // The hero's next thing is the timed gym; never "Nothing else is timed today" while it is to come.
    expect(h).toContain('Next · 18:00');
    expect(h).not.toContain('Nothing else is timed today');
  });
  it('everything any time (no times set, nothing else that day): the group alone, no empty schedule under it', () => {
    useDay((c) => {
      c.settings.setup = { todo: [], planner: false, nudge: true };
      c.settings.track = { ...c.settings.track, food: 'off', habits: false, weight: false };
      c.schedule[1] = (c.schedule[1] ?? [])
        .filter((b) => b.kind === 'gym' || b.kind === 'study')
        .map((b) => ({ ...b, s: '', e: '', m: 60 }));
    });
    const h = html('Today');
    expect(h).toContain('Any time today');
    expect(h).not.toContain('id="yd-h"');
    expect(h).not.toContain('Nothing planned for this day.');
  });
  it('a day off with only a run logged at no time: the run under Any time, and no "Nothing planned" (batch C review)', () => {
    useDocs({ [DAY]: { off: 'Sick day', cardio: [{ id: 'x1', act: 'run', mins: 20 }] } });
    const h = html('Today');
    expect(h).toContain('Any time today');
    expect(h).not.toContain('Nothing planned on a day off.');
  });
  it('none: no group, no heading', () => {
    useDay(() => {}, '06:30');
    const c = cfg();
    c.schedule[1] = (c.schedule[1] ?? []).filter((b) => b.id !== 'r');
    putPlan(c);
    expect(html('Today')).not.toContain('Any time');
  });
});
