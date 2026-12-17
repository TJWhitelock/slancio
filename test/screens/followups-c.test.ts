// The follow-ups to the first run (the owner, 14 Dec): a day's counts leave out the areas still to set up, and keep
// that figure once they are; no score line for a plan with nothing to score; each exam's pace from its own plan;
// Exercise's history page called Past workouts; and after an area's set-up, the next one offered. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { needsSetup } from '../../src/app/lib/areas.ts';
import { dayCounts, SETUP_DATED_FROM, timeline } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import * as plan from '../../src/app/lib/changes/plan.ts';
import { answersNow } from '../../src/app/lib/changes/setup.ts';
import { compactHistory } from '../../src/app/lib/history.ts';
import { judgeFor } from '../../src/app/lib/changes/dated.ts';
import { putPlan } from '../../src/app/lib/docs.ts';
import { paceText } from '../../src/app/lib/studyview.ts';
import { PAGES, runToastAct, runUndo, setUi, toastAct, toastMsg, ui } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { SLOTS } from '../../src/shared/model/defaults.ts';
import { cleanHistory, versionOn } from '../../src/shared/model/history.ts';
import { carryForward, carrySave, unknownTo } from '../../src/shared/model/carry.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import type { Cfg, Day, SetupArea } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

type Screen = FunctionComponent;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const html = (name: string): string => renderToStaticMarkup(createElement(V[name] as Screen));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// The fixture plan has a workout and study on Mondays. A Monday after the set-up is dated (SETUP_DATED_FROM).
const MON2 = '2026-12-21';
const at = (d: string, hhmm = '10:00'): void => {
  vi.setSystemTime(new Date(`${d}T${hhmm}:00`));
};
/** A first run on `start`: the areas given still to set up. */
const fresh = (todo: SetupArea[], start = MON2, days: Record<string, Day> = {}, more: (c: Cfg) => void = () => {}) =>
  useDocs(days, (c) => {
    c.settings.start = start;
    c.settings.setup = { todo: [...todo], planner: true, nudge: true };
    more(c);
  });

beforeAll(async () => {
  await load('views/Today.tsx', 'Today');
  await load('views/You.tsx', 'YouTab');
  await load('views/Week.tsx', 'Week');
  await load('components/TopBar.tsx', 'TopBar');
  await load('views/train/History.tsx', 'HistoryPage');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(MON2);
  setUi({ date: MON2, week: MON2, settings: false, workout: false, morePage: null, tab: 'today', sheet: null });
});
afterEach(() => vi.useRealTimers());

describe('1. a day counts only what it shows', () => {
  it('an area still to set up is left out of the day’s counts: no workout, study or meals made up', () => {
    useDocs({}, (c) => {
      c.settings.start = MON2;
    });
    const all = dayCounts(MON2);
    fresh(['exercise', 'study', 'diet']);
    const c = dayCounts(MON2);
    expect(c.train.total).toBe(0);
    expect(c.meals.total).toBe(0);
    expect(c.sched.total).toBe(all.sched.total - 2);
    expect(c.total).toBe(all.total - 2 - SLOTS.length);
  });
  it('a day keeps its figure once the area is set up later; the days after count it', () => {
    fresh(['exercise']);
    const before = dayCounts(MON2);
    expect(before.train.total).toBe(0);
    at(addD(MON2, 1));
    plan.setUpDone('exercise');
    expect(needsSetup('exercise')).toBe(false);
    expect(dayCounts(MON2)).toEqual(before);
    expect(dayCounts(addD(MON2, 7)).train.total).toBe(1);
  });
  it('set up the same day: that day counts it', () => {
    fresh(['exercise']);
    plan.setUpDone('exercise');
    expect(dayCounts(MON2).train.total).toBe(1);
  });
  it('an area switched off and on again: the days it was set up keep their counts; from then, it waits', () => {
    fresh([]);
    expect(dayCounts(MON2).train.total).toBe(1);
    at(addD(MON2, 1));
    plan.setTrack({ train: false });
    at(addD(MON2, 2));
    plan.setTrack({ train: true });
    expect(needsSetup('exercise')).toBe(true);
    expect(dayCounts(MON2).train.total).toBe(1);
    expect(dayCounts(addD(MON2, 7)).train.total).toBe(0);
  });
  it('Your week switched off and on again: the days it was set up keep their work hours; from then, none made up', () => {
    fresh([]);
    const work = (d: string): boolean => timeline(d).some((x) => x.k === 'marker' && x.label === 'Work');
    expect(work(MON2)).toBe(true);
    at(addD(MON2, 1));
    plan.setPlanner(false);
    at(addD(MON2, 2));
    plan.setPlanner(true);
    expect(needsSetup('planner')).toBe(true);
    expect(work(MON2)).toBe(true);
    expect(work(addD(MON2, 7))).toBe(false);
  });
  it('the set-up kept with a day survives saving and compacting', () => {
    fresh(['exercise']);
    const before = dayCounts(MON2);
    at(addD(MON2, 1));
    plan.setUpDone('exercise');
    const h = cleanHistory(JSON.parse(JSON.stringify((cfg() as { history?: unknown }).history)));
    expect(h).toEqual((cfg() as { history?: unknown }).history);
    const t = addD(MON2, 200);
    at(t);
    putPlan(compactHistory(cfg(), judgeFor(t), { from: MON2, today: t, target: 0 }));
    expect((cfg() as { history?: { changes: unknown[] } }).history?.changes ?? []).toHaveLength(0);
    expect(dayCounts(MON2)).toEqual(before);
  });
  type H = { history?: { changes: { on: string; before: { settings?: Record<string, unknown> } }[] } };
  /** A plan as an app from before the set-up was dated saves it: its history without the set-up's entries. */
  const undated = (c: Cfg): Cfg => {
    const o = JSON.parse(JSON.stringify(c)) as Cfg & H;
    for (const ch of o.history?.changes ?? []) {
      delete ch.before.settings?.setup;
      if (ch.before.settings && !Object.keys(ch.before.settings).length) delete ch.before.settings;
    }
    if (o.history) o.history.changes = o.history.changes.filter((ch) => Object.keys(ch.before).length);
    return o;
  };
  it('an older app’s save (format 8), which never dated the set-up, keeps the account’s; its own set-up is kept', () => {
    fresh(['exercise', 'study']);
    at(addD(MON2, 1));
    plan.setUpDone('exercise');
    const stored = cleanCfg(JSON.parse(JSON.stringify(cfg())));
    const old = undated(stored);
    old.settings.setup = { todo: [], planner: true, nudge: true };
    const back = cleanCfg(carryForward('cfg', old, stored, unknownTo('cfg', 8)));
    expect(back.settings.setup?.todo).toEqual([]);
    expect(versionOn(back, MON2).settings.setup?.todo).toEqual(['exercise', 'study']);
  });
  it('an area set up on an older app is dated from the day it is saved: the days before keep waiting (review S1)', () => {
    fresh(['exercise']);
    const stored = cleanCfg(JSON.parse(JSON.stringify(cfg())));
    const old = undated(stored);
    old.settings.setup = { todo: [], planner: true, nudge: true };
    const t = addD(MON2, 7);
    const back = carrySave('cfg', old, stored, 8, t) as Cfg;
    expect(back.settings.setup?.todo).toEqual([]);
    expect(versionOn(back, addD(MON2, 1)).settings.setup?.todo).toEqual(['exercise']);
    expect(versionOn(back, t).settings.setup?.todo).toEqual([]);
  });
  it('this phone’s own set-up entries, made on this version, stay when the account’s are carried in', () => {
    fresh(['exercise', 'study']);
    at(addD(MON2, 1));
    plan.setUpDone('exercise');
    const stored = cleanCfg(JSON.parse(JSON.stringify(cfg())));
    at(addD(MON2, 2));
    plan.setUpDone('study');
    const mine = undated(cfg());
    const own = JSON.parse(JSON.stringify(cfg())) as Cfg & H;
    (mine as Cfg & H).history?.changes.push(...(own.history?.changes.filter((ch) => ch.on === addD(MON2, 2)) ?? []));
    const back = cleanCfg(carryForward('cfg', mine, stored, ['setup.past']));
    expect(versionOn(back, MON2).settings.setup?.todo).toEqual(['exercise', 'study']);
    expect(versionOn(back, addD(MON2, 1)).settings.setup?.todo).toEqual(['study']);
    expect(versionOn(back, addD(MON2, 2)).settings.setup?.todo).toEqual([]);
  });
  it('a stored set-up that is junk reads as nothing to set up', () => {
    const h = cleanHistory({ v: 1, changes: [{ on: MON2, before: { settings: { setup: 'junk' } } }] }) as {
      changes: { before: { settings: { setup: unknown } } }[];
    };
    expect(h.changes[0]?.before.settings.setup).toEqual({ todo: [], planner: true, nudge: true });
  });
  it('a past day before the set-up shows no made-up rows, and no "appear once" line once it is set up', () => {
    fresh(['exercise'], addD(MON2, -7));
    at(addD(MON2, 1));
    setUi({ date: MON2 });
    let t = text(html('Today'));
    expect(t).not.toContain('Gym session');
    expect(t).toContain('Workouts appear once Exercise is set up');
    plan.setUpDone('exercise');
    t = text(html('Today'));
    expect(t).not.toContain('Gym session');
    expect(t).not.toContain('appear once');
    // The days from the set-up show the workout.
    setUi({ date: addD(MON2, 7) });
    expect(text(html('Today'))).toContain('Gym session');
    expect(timeline(MON2).some((x) => x.k === 'block' && x.b.kind === 'gym')).toBe(true);
  });
  it('Today’s figures, once shown, count only what the day shows: the workout and study left out', () => {
    useDocs({ [addD(MON2, -1)]: { brisk: 20 } }, (c) => {
      c.settings.start = addD(MON2, -7);
    });
    const all = dayCounts(MON2).total;
    fresh(['exercise', 'study'], addD(MON2, -7), { [addD(MON2, -1)]: { brisk: 20 } }, (c) => {
      c.settings.setup = { todo: ['exercise', 'study'], planner: true, nudge: false };
    });
    expect(text(html('Today'))).toContain(`0 of ${all - 2}`);
  });
  it('a day before the set-up was dated keeps its rows and counts as it had them (review M1)', () => {
    // A plan with an area waiting when this version arrives: its history holds no set-up.
    const mon = '2026-12-14';
    expect(mon < SETUP_DATED_FROM).toBe(true);
    fresh(['exercise'], addD(mon, -7));
    expect(dayCounts(mon).train.total).toBe(1);
    setUi({ date: mon });
    expect(text(html('Today'))).toContain('Gym session');
    expect(dayCounts(MON2).train.total).toBe(0);
  });
});

describe('2. no score for a plan with nothing to score', () => {
  const nothing = (c: Cfg): void => {
    c.settings.track = { ...c.settings.track, train: false, study: false, food: 'off', habits: false };
    c.settings.setup = { todo: [], planner: true, nudge: true };
  };
  it('You: the score line stays for a week not scored yet but with targets (review N1)', () => {
    useDocs({}, (c) => {
      c.settings.start = addD(MON2, 7);
    });
    expect(html('YouTab')).toContain('class="gw num"');
  });
  it('You: no score line in the profile', () => {
    useDocs({ [MON2]: { brisk: 10 } }, nothing);
    const h = html('YouTab');
    expect(h).not.toContain('class="gw num"');
    expect(h).not.toContain('first good week');
  });
  it('Week review: the days without a percentage, this week or one gone by', () => {
    useDocs({ [MON2]: { brisk: 10 } }, nothing);
    expect(html('Week')).not.toContain('wscore');
    setUi({ week: MON });
    expect(html('Week')).not.toContain('wscore');
  });
  it('as soon as there is a target, the score comes back', () => {
    useDocs({ [MON2]: { brisk: 10 } });
    expect(html('YouTab')).toContain('class="gw num"');
    expect(html('Week')).toContain('wscore');
  });
  it('a week still to come still says there is nothing to count yet', () => {
    useDocs({ [MON2]: { brisk: 10 } });
    setUi({ week: addD(MON2, 7) });
    expect(text(html('Week'))).toContain('Nothing to count yet');
  });
});

describe('3. each exam’s pace from its own plan', () => {
  const tick = (m: number, p: string): Day => ({ t: { s: { m, k: 'study', l: 'Study', p } } });
  const two = (): void =>
    useDocs({ [addD(MON2, -1)]: tick(28 * 60, 'p1'), [addD(MON2, -2)]: tick(56 * 60, 'p2') }, (c) => {
      c.settings.studyPlans = [
        { id: 'p1', name: 'Spanish', shade: 0, target: 'daily', week: 0, days: [0, 60, 0, 0, 0, 0, 0], exams: [] },
        { id: 'p2', name: 'Part A', shade: 1, target: 'daily', week: 0, days: [0, 45, 0, 0, 0, 0, 0], exams: [] },
      ];
    });
  it('with two plans, an exam’s pace counts only its plan’s study', () => {
    two();
    expect(paceText(28, MON2, 'p1')).toBe('on pace for 28 h more');
    expect(paceText(28, MON2, 'p2')).toBe('on pace for 56 h more');
  });
  it('a plan with nothing studied has no pace', () => {
    two();
    expect(paceText(28, MON2, 'p3')).toBeNull();
  });
  it('with one plan, all study counts, as before', () => {
    useDocs({ [addD(MON2, -1)]: { t: { s: { m: 28 * 60, k: 'study', l: 'Study' } } } });
    expect(paceText(28, MON2, 'p1')).toBe('on pace for 28 h more');
    expect(paceText(28, MON2)).toBe('on pace for 28 h more');
  });
});

describe('4. Exercise’s history is Past workouts', () => {
  it('the page and its top-bar button say Past workouts; You keeps History', () => {
    expect(PAGES.exhistory).toBe('Past workouts');
    useDocs();
    setUi({ tab: 'gym' });
    const h = html('TopBar');
    expect(h).toContain('Past workouts');
    expect(h).not.toContain('Workout history');
    expect(text(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html('HistoryPage'))?.[1] ?? '')).toBe('Past workouts');
  });
});

describe('5. after an area’s set-up, the next one', () => {
  it('says the area is set up, keeps Undo, and offers the next area, which opens its tab', () => {
    fresh(['exercise', 'diet']);
    setUi({ tab: 'gym' });
    expect(A.finishSetup('exercise', answersNow(MON2))).toBe(true);
    expect(toastMsg).toBe('Exercise is set up');
    expect(toastAct?.label).toBe('Set up Nutrition');
    expect(ui.tab).toBe('gym');
    runToastAct();
    expect(ui.tab).toBe('food');
    expect(toastMsg).toBe('');
  });
  it('Your week is offered by that name, and opens Plan week', () => {
    fresh(['study', 'planner']);
    expect(A.finishSetup('study', answersNow(MON2))).toBe(true);
    expect(toastAct?.label).toBe('Set up Your week');
    runToastAct();
    expect(ui.morePage).toBe('planweek');
  });
  it('after the last one: All set up, with Undo and nothing more to offer', () => {
    fresh(['exercise', 'diet']);
    A.finishSetup('exercise', answersNow(MON2));
    expect(A.finishSetup('diet', answersNow(MON2))).toBe(true);
    expect(toastMsg).toBe('All set up');
    expect(toastAct).toBeNull();
    runUndo();
    expect(needsSetup('diet')).toBe(true);
  });
  it('an area switched on again later, once things are logged, just says it is set up (review N2)', () => {
    fresh(['diet'], MON2, { [addD(MON2, -1)]: { brisk: 20 } });
    A.finishSetup('diet', answersNow(MON2));
    expect(toastMsg).toBe('Nutrition is set up');
    expect(toastAct).toBeNull();
  });
  it('the next area is offered even with Today’s card put off till later', () => {
    fresh(['exercise', 'study'], MON2, {}, (c) => {
      c.settings.setup = { todo: ['exercise', 'study'], planner: true, nudge: false };
    });
    A.finishSetup('exercise', answersNow(MON2));
    expect(toastAct?.label).toBe('Set up Study');
  });
  it('Undo takes the offer away with the message', () => {
    fresh(['exercise', 'diet']);
    A.finishSetup('exercise', answersNow(MON2));
    runUndo();
    expect(toastAct).toBeNull();
  });
});
