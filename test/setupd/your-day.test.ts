// Your day asked in set-up (onboarding feedback, 30 Dec, point 4): once a step's time is set (31 Dec), Your day is in
// the flow, still to set up, with no wake-up or bedtime made up, and its page (Wake up, Go to bed, work) shows;
// wake-up and bedtime must be given, work as the page has it. The same from a time set on Your first week. What reads
// wake-up and bedtime (the planner's frame, study placement, quiet hours) then reads the person's own. With no time
// set nothing is asked. Made-up people; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { areaOn, needsSetup } from '../../src/app/lib/areas.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { ctxNow, pagesOf } from '../../src/app/lib/pages.ts';
import { frameOf } from '../../src/app/lib/planner.ts';
import { quietNight } from '../../src/app/lib/remind.ts';
import { plannerStart } from '../../src/app/lib/setup.ts';
import { toastMsg } from '../../src/app/lib/ui.ts';
import { workNow } from '../../src/app/lib/workplan.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { lengthChoice } from '../../src/shared/model/gymdays.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { freshEach, src } from './helpers.ts';

freshEach();

const MON = '2026-12-28';
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const run = (): FirstRun => ({
  first: 'Sam',
  last: 'Kerr',
  handle: '',
  sex: 'female',
  born: '1996-03',
  areas: { exercise: true, study: true, diet: false, planner: false },
  pic: null,
});
/** A slim first run; `day`: Your day switched on to set up too (as a time set brings it). */
async function begin(day = false): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  F.startQuick();
  expect(await finishFirstRun(run(), false, deps)).toBe(true);
  // Your day is on and asked first in a new plan (set-up audit C2, 1 Jan); without `day` it is switched off, as from
  // Settings, where a time set brings it back (timeSet).
  if (!day) A.setPlanner(false);
}
const lifter = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  cardioSet: 'no',
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'muscle',
  liftAvail: [1, 3, 5],
  cardioAvail: [1, 3, 5],
  lifts: 3,
  liftMins: 45,
  ...o,
});
const subject = (time: string): F.StudyDraft => ({
  subjects: [{ name: 'Maths', target: 'daily', mins: 60, preset: 'custom', days: [1, 3, 5], exam: '' }],
  gone: [],
  time,
});
const marks = () =>
  Object.values(cfg().schedule)
    .flat()
    .filter((b) => b.label === 'Wake up' || b.label === 'Go to bed');
const studyOn = (d: number) => (cfg().schedule[d] ?? []).find((b) => b.kind === 'study');
const draw = async (): Promise<string> => {
  const { SetupFlow } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
  )) as { SetupFlow: FunctionComponent<{ view: string }> };
  return renderToStaticMarkup(createElement(SetupFlow, { view: 'planner' }));
};

describe('Your day on: it is asked in set-up', () => {
  it('on and still to set up, with no wake-up or bedtime made up', async () => {
    await begin(true);
    expect(areaOn('planner')).toBe(true);
    expect(needsSetup('planner')).toBe(true);
    expect(marks()).toEqual([]);
    expect(F.flowAreas()).toEqual(['planner', 'exercise', 'study']);
  });
  it('its page comes after the areas, in the slim first run too: Wake up, Go to bed and work, each empty', async () => {
    await begin(true);
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00' }))).toBeNull();
    expect(F.saveArea('study', subject(''))).toBeNull();
    expect(F.flowView()).toBe('planner');
    expect(F.quickNow()).toBe(true);
    expect(pagesOf('planner', F.draftOf('planner'), ctxNow()).map((p) => p.key)).toEqual(['week']);
    const h = await draw();
    expect(h).toContain('data-page="week"');
    for (const w of ['Wake up', 'Go to bed', 'Do you work set hours? (optional)']) expect(h).toContain(w);
    expect(h.match(/>Not set</g)?.length).toBe(2);
    // Common times are offered as chips (set-up audit F10), none picked: no time is set for the person.
    expect(h).not.toMatch(/aria-pressed="true"[^>]*>\d\d:\d\d</);
    expect(h.replace(/<div class="chips timechips"[\s\S]*?<\/div>/g, '')).not.toMatch(/07:00|22:30/);
  });
  it('wake-up and bedtime must be given; work is asked as the page has it', async () => {
    await begin(true);
    const d = F.draftOf('planner');
    expect([d.wake, d.bed]).toEqual(['', '']);
    expect(F.weekGaps(d).map((g) => g.q)).toEqual(['wake', 'bed']);
    expect(F.saveArea('planner', d)).toBe('Choose when you wake up');
    expect(F.saveArea('planner', { ...d, wake: '06:30' })).toBe('Choose when you go to bed');
    expect(needsSetup('planner')).toBe(true);
    expect(F.saveArea('planner', { ...d, wake: '06:30', bed: '23:00', works: false })).toBeNull();
    expect(needsSetup('planner')).toBe(false);
    for (const day of [0, 1, 2, 3, 4, 5, 6])
      expect((cfg().schedule[day] ?? []).filter((b) => b.kind === 'note').map((b) => `${b.label} ${b.s}`)).toEqual([
        'Wake up 06:30',
        'Go to bed 23:00',
      ]);
  });
  it('no 07:00 and 22:30 made up anywhere in set-up', () => {
    const first = src('app/lib/firstrun.ts'),
      ch = src('app/lib/changes/setup.ts');
    expect(first).not.toMatch(/defaultAnswers|usual\.wake|times: true/);
    expect(ch).not.toContain('usualTimes');
    expect(src('app/lib/flow.ts')).not.toContain('usualTimes');
  });
  it('Your day switched off and no time set: nothing asked, it stays off', async () => {
    await begin();
    expect(areaOn('planner')).toBe(false);
    expect(F.flowAreas()).toEqual(['exercise', 'study']);
    expect(F.saveArea('exercise', lifter())).toBeNull();
    expect(F.saveArea('study', subject(''))).toBeNull();
    expect(F.flowView()).not.toBe('planner');
    expect(marks()).toEqual([]);
  });
});

describe('“Do you work set hours?” is optional (Tom, 30 Dec)', () => {
  const noWork = (): void => {
    expect(work()).toEqual([]);
    expect(workNow(cfg()).week.some(Boolean)).toBe(false);
    expect(JSON.stringify([cfg().schedule, cfg().settings.work ?? null])).not.toMatch(/09:00|17:30/);
  };
  it('left blank: Next goes on, and no work is saved or placed round', async () => {
    await begin(true);
    const d = { ...F.draftOf('planner'), wake: '06:30', bed: '23:00' };
    expect(d.works).toBeNull();
    expect(F.weekGaps(d)).toEqual([]);
    expect(F.saveArea('planner', d)).toBeNull();
    expect(needsSetup('planner')).toBe(false);
    noWork();
    for (const day of [0, 1, 2, 3, 4, 5, 6])
      expect((cfg().schedule[day] ?? []).filter((b) => b.kind === 'note').map((b) => `${b.label} ${b.s}`)).toEqual([
        'Wake up 06:30',
        'Go to bed 23:00',
      ]);
  });
  it('left blank with hours in the draft: still no work', async () => {
    await begin(true);
    const d = F.draftOf('planner'),
      hours = { ...d.work, week: d.work.week.map((_, i) => (i >= 1 && i <= 5 ? { s: '08:00', e: '16:00' } : null)) };
    expect(F.saveArea('planner', { ...d, wake: '06:30', bed: '23:00', works: null, work: hours })).toBeNull();
    noWork();
    expect(JSON.stringify(cfg().schedule)).not.toMatch(/08:00|16:00/);
  });
  it('the label says it is optional', async () => {
    await begin(true);
    expect(await draw()).toContain('aria-label="Do you work set hours? (optional)"');
  });
});

describe('what reads wake-up and bedtime reads the person’s own', () => {
  it('the planner’s frame and the quiet hours', async () => {
    await begin(true);
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:00', bed: '21:30', works: false })).toBeNull();
    const f = frameOf(MON);
    expect([f.wake, f.bed]).toEqual([6 * 60, 21 * 60 + 30]);
    expect(quietNight(MON)).toEqual({ from: `${MON}T20:30`, until: '2026-12-29T06:00', planner: true });
  });
  it('study, saved before Your day as set-up has them: placed round the workouts and before the bedtime given', async () => {
    await begin(true);
    expect(F.saveArea('exercise', lifter({ gymTime: '19:00' }))).toBeNull();
    expect(F.saveArea('study', subject('19:30'))).toBeNull();
    // Bed at 20:30: no room after the workout (19:45 to 20:45), so the hour before it.
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '20:30', works: false })).toBeNull();
    const gd = exerciseOf(cfg()).plan?.split?.weekdays ?? [];
    expect(gd).toEqual([1, 3, 5]);
    for (const d of gd) {
      expect((cfg().schedule[d] ?? []).find((b) => b.kind === 'gym')).toMatchObject({ s: '19:00', e: '19:45' });
      expect(studyOn(d)).toMatchObject({ s: '18:00', e: '19:00' });
    }
    expect(F.studyUnplaced()).toEqual([]);
  });
  it('no room before bed with the wake-up given: no study time those days, and Your first week says so', async () => {
    await begin(true);
    expect(F.saveArea('exercise', lifter({ gymTime: '19:00' }))).toBeNull();
    expect(F.saveArea('study', subject('19:30'))).toBeNull();
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '18:30', bed: '20:30', works: false })).toBeNull();
    expect(F.studyUnplaced()).toEqual([1, 3, 5]);
    for (const d of [1, 3, 5]) expect(studyOn(d)?.s).toBe('');
  });
});

describe('a time set from Your first week opens Your day', () => {
  it('Your day on, still to set up, its page shown; saved, back to Your first week', async () => {
    await begin();
    expect(F.flowView()).toBe('exercise');
    expect(F.saveArea('exercise', lifter())).toBeNull();
    expect(F.saveArea('study', subject(''))).toBeNull();
    expect(F.flowView()).toBe('last');
    F.openArea('study');
    expect(F.saveArea('study', subject('19:00'))).toBeNull();
    expect(needsSetup('planner')).toBe(true);
    expect(marks()).toEqual([]);
    expect(F.flowView()).toBe('planner');
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:15', bed: '22:45', works: false })).toBeNull();
    expect(F.flowView()).toBe('last');
    expect(marks().map((b) => b.s)).toContain('07:15');
  });
});

// Review of batch O2 (30 Dec). Made-up people; the clock is pinned.
/** A lifter with no time set through set-up, on Today: Exercise and Study saved, Start tapped. */
async function daysLifter(): Promise<void> {
  await begin();
  expect(F.flowView()).toBe('exercise');
  expect(F.saveArea('exercise', lifter())).toBeNull();
  expect(F.saveArea('study', subject(''))).toBeNull();
  expect(F.flowView()).toBe('last');
  F.finishFlow();
}
const work = () =>
  Object.values(cfg().schedule)
    .flat()
    .filter((b) => b.label === 'Work');
const timed = () =>
  Object.values(cfg().schedule)
    .flat()
    .filter((b) => !!b.s);
const drawCard = async (): Promise<string> => {
  const { AreaSetup } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/AreaSetup.tsx', import.meta.url))
  )) as { AreaSetup: FunctionComponent<{ area: string }> };
  return renderToStaticMarkup(createElement(AreaSetup, { area: 'planner' }));
};

describe('the Plan week set-up card starts blank (review must-fix)', () => {
  it('a lifter with no time set turns on the Settings switch and taps Done with nothing touched: no time or work', async () => {
    await daysLifter();
    const was = structuredClone(cfg().schedule);
    expect(timed()).toEqual([]);
    A.setArea('planner', true);
    expect(needsSetup('planner')).toBe(true);
    const p = plannerStart(cfg().schedule);
    expect([p.wake, p.bed, p.workDays, p.gymWeekday, p.gymWeekend]).toEqual(['', '', [], '', '']);
    expect(A.finishSetup('planner', { ...p, work: workNow(cfg()) })).toBe(false);
    expect(cfg().schedule).toEqual(was);
    expect(needsSetup('planner')).toBe(true);
    const h = await drawCard();
    expect(h).toContain('>Set up Your day</h2>');
    expect(h).toContain('Choose when you wake and go to bed');
    expect(h).not.toMatch(/07:00|22:30|09:00|17:30|18:00|10:00/);
  });
  it('with wake-up and bedtime given: those written, no work, and the workouts any time that day', async () => {
    await daysLifter();
    A.setArea('planner', true);
    const mins = lengthChoice(cfg().order.map((k) => cfg().workouts[k]?.mins ?? 0)),
      p = { ...plannerStart(cfg().schedule, mins), gymDays: [...(exerciseOf(cfg()).plan?.split?.weekdays ?? [])] };
    expect(p.gymDays).toEqual([1, 3, 5]);
    expect(A.finishSetup('planner', { ...p, wake: '06:45', bed: '23:15', work: workNow(cfg()) })).toBe(true);
    expect(needsSetup('planner')).toBe(false);
    expect(work()).toEqual([]);
    expect(
      timed()
        .map((b) => `${b.label} ${b.s}`)
        .sort(),
    ).toEqual([...Array(7).fill('Wake up 06:45'), ...Array(7).fill('Go to bed 23:15')].sort());
    const gym = Object.values(cfg().schedule)
      .flat()
      .filter((b) => b.kind === 'gym');
    expect(gym.length).toBe(3);
    for (const b of gym) expect([b.s, b.e, b.m]).toEqual(['', '', mins]);
  });
  it('named as Today names it: Set up Your day on the card, and Your day is set up after Done', async () => {
    await begin(true);
    expect(await drawCard()).toContain('>Set up Your day</h2>');
    const p = plannerStart(cfg().schedule);
    expect(A.finishSetup('planner', { ...p, wake: '06:45', bed: '23:15', work: workNow(cfg()) })).toBe(true);
    expect(needsSetup('exercise')).toBe(true);
    expect(toastMsg).toBe('Your day is set up');
  });
  it('a week with its own times starts from them', async () => {
    await begin(true);
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:10', bed: '22:05', works: false })).toBeNull();
    const p = plannerStart(cfg().schedule);
    expect([p.wake, p.bed, p.workDays]).toEqual(['06:10', '22:05', []]);
  });
});

describe('Your day’s page with a gym time set (review should-fixes)', () => {
  it('no “Don’t plan Your day” while a gym time is set: the time reaches the week only through it', async () => {
    await begin();
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00' }))).toBeNull();
    expect(F.saveArea('study', subject(''))).toBeNull();
    expect(F.flowView()).toBe('planner');
    expect(F.canDrop('planner')).toBe(false);
    expect(F.canDrop('exercise')).toBe(true);
    const h = await draw();
    expect(h).not.toContain('Don’t plan');
    F.dropArea('planner');
    expect(areaOn('planner')).toBe(true);
  });
  it('other areas still offer it; Your day never does (set-up audit C2)', async () => {
    await begin(true);
    expect(F.canDrop('study')).toBe(true);
    expect(areaOn('planner')).toBe(true);
    expect(F.canDrop('planner')).toBe(false);
  });
  it('opened by a time set from Your first week: Back says Back to Your first week and goes there', async () => {
    await begin();
    expect(F.flowView()).toBe('exercise');
    expect(F.saveArea('exercise', lifter())).toBeNull();
    expect(F.saveArea('study', subject(''))).toBeNull();
    expect(F.flowView()).toBe('last');
    F.openArea('exercise', 'ex-lift-week');
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00' }))).toBeNull();
    expect(F.flowView()).toBe('planner');
    expect(F.backOf('planner', F.draftOf('planner'))).toEqual({ k: 'look' });
    const h = await draw();
    expect(h).toContain('Back to Your first week');
    expect(h).not.toContain('Back to Study');
    F.backToLook();
    expect(F.flowView()).toBe('last');
    expect(marks()).toEqual([]);
    // Opened again from Your first week (its Times): Back goes back there, not to the area before (item 5, 31 Dec).
    F.openArea('study');
    expect(F.backOf('study', F.draftOf('study'))).toEqual({ k: 'look' });
  });
});

describe('a time set with a week that has some days’ times (review nit)', () => {
  it('opens with the times the days have; saved as they are, each day keeps its own and only a day with none is filled', async () => {
    await begin(true);
    expect(F.saveArea('exercise', lifter())).toBeNull();
    expect(F.saveArea('study', subject(''))).toBeNull();
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:30', bed: '22:00', works: false })).toBeNull();
    // Tuesday's own times, and Sunday's markers taken away by hand.
    const tue = cfg().schedule[2] ?? [];
    for (const b of tue) if (b.label === 'Wake up') b.s = '05:50';
    cfg().schedule[0] = (cfg().schedule[0] ?? []).filter((b) => b.label !== 'Wake up' && b.label !== 'Go to bed');
    A.setArea('planner', false);
    F.openArea('study');
    expect(F.saveArea('study', subject('19:00'))).toBeNull();
    expect(needsSetup('planner')).toBe(true);
    const d = F.draftOf('planner');
    expect([d.wake, d.bed]).toEqual(['06:30', '22:00']);
    expect(F.saveArea('planner', { ...d, works: false })).toBeNull();
    const wake = (day: number) => (cfg().schedule[day] ?? []).find((b) => b.label === 'Wake up')?.s;
    const bed = (day: number) => (cfg().schedule[day] ?? []).find((b) => b.label === 'Go to bed')?.s;
    expect(wake(2)).toBe('05:50');
    expect([wake(0), bed(0)]).toEqual(['06:30', '22:00']);
    for (const day of [1, 3, 4, 5, 6]) expect([wake(day), bed(day)]).toEqual(['06:30', '22:00']);
  });
});

describe('the Times row’s words (review nit)', () => {
  it('Gym at weekends 10:00, Gym on weekdays 18:00', () => {
    expect(F.gymTimesWords({ wk: '', we: '10:00' })).toBe('at weekends 10:00');
    expect(F.gymTimesWords({ wk: '18:00', we: '' })).toBe('on weekdays 18:00');
    expect(F.gymTimesWords({ wk: '18:00', we: '10:00' })).toBe('18:00, weekends 10:00');
  });
});
