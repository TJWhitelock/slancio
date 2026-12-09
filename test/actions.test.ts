// What a tap does: changes that lose what someone typed, or overwrite the plan, offer Undo, and Undo puts back
// exactly what was there.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultCfg } from '../src/shared/model/defaults.ts';
import type { Cfg, Day } from '../src/shared/model/types.ts';

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

const DAY = '2026-11-20';
const ATE = { id: 'own', n: 'Leftover curry', kcal: 640, p: 31, done: true, own: true };

async function setup(day: Day = {}, tweak: (c: Cfg) => void = () => {}) {
  vi.resetModules();
  vi.stubGlobal('localStorage', fakeStorage());
  const docs = await import('../src/app/lib/docs.ts');
  const ui = await import('../src/app/lib/ui.ts');
  const A = await import('../src/app/lib/actions.ts');
  const c = defaultCfg();
  c.settings.goal = 'my own plan';
  tweak(c);
  docs._setDocsForTest({ cfg: { t: 5, data: c }, 'm-2026-11': { t: 5, data: { [DAY]: day } } });
  ui.setUi({ date: DAY });
  return { docs, ui, A };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

describe('undo for changes that would lose something', () => {
  it('unticking a meal someone typed in can be undone', async () => {
    const { docs, ui, A } = await setup({ meals: { lunch: { ...ATE } } });
    A.toggleMeal('lunch');
    expect(docs.readDay(DAY).meals?.lunch).toBeUndefined();
    expect(ui.toastUndo).not.toBeNull();
    ui.runUndo();
    expect(docs.readDay(DAY).meals?.lunch).toMatchObject({ n: 'Leftover curry', kcal: 640, own: true, done: true });
  });
  it('copying a schedule over another day can be undone', async () => {
    const { docs, ui, A } = await setup({}, (c) => {
      c.schedule[2] = [{ id: 'tue', s: '06:00', e: '', label: 'Tuesday swim', kind: 'routine' }];
    });
    A.copySchedule(1, 2);
    expect(docs.cfg().schedule[2]?.[0]?.label).not.toBe('Tuesday swim');
    ui.runUndo();
    expect(docs.cfg().schedule[2]?.map((b) => b.label)).toEqual(['Tuesday swim']);
  });
  it('resetting the plan can be undone', async () => {
    const { docs, ui, A } = await setup();
    A.resetPlan();
    expect(docs.cfg().settings.goal).not.toBe('my own plan');
    ui.runUndo();
    expect(docs.cfg().settings.goal).toBe('my own plan');
  });
  it('restoring a backup can be undone', async () => {
    const { docs, ui, A } = await setup({ brisk: 25 });
    const other = { ...defaultCfg(), settings: { ...defaultCfg().settings, goal: 'from the backup' } };
    const backup = JSON.stringify({ app: 'plan-tracker', kind: 'backup', v: 1, docs: { cfg: { t: 9, data: other } } });
    expect(A.restoreFrom(backup)).toBe(true);
    expect(docs.cfg().settings.goal).toBe('from the backup');
    expect(docs.readDay(DAY).brisk).toBeUndefined();
    ui.runUndo();
    expect(docs.cfg().settings.goal).toBe('my own plan');
    expect(docs.readDay(DAY).brisk).toBe(25);
  });
  it('undoing a setup file puts back only the plan, and keeps a day changed since', async () => {
    const { docs, ui, A } = await setup({ brisk: 25 });
    const other = { ...defaultCfg(), settings: { ...defaultCfg().settings, goal: 'from the setup file' } };
    A.restoreFrom(JSON.stringify({ app: 'plan-tracker', kind: 'setup', v: 1, docs: { cfg: { t: 9, data: other } } }));
    docs.editDay(DAY).brisk = 40;
    docs.saveDay(DAY);
    ui.runUndo();
    expect(docs.cfg().settings.goal).toBe('my own plan');
    expect(docs.readDay(DAY).brisk).toBe(40);
  });
  it('offers no Undo when a backup is loaded into a brand-new account', async () => {
    const { docs, ui, A } = await setup();
    docs._setDocsForTest({}); // no plan yet, as on the welcome screen
    const backup = JSON.stringify({
      app: 'plan-tracker',
      kind: 'backup',
      v: 1,
      docs: { cfg: { t: 9, data: defaultCfg() } },
    });
    expect(A.restoreFrom(backup)).toBe(true);
    expect(ui.toastUndo).toBeNull();
  });
  it('offers no Undo when unticking a planned meal, which loses nothing', async () => {
    const { ui, A } = await setup();
    A.toggleMeal('lunch'); // tick the planned lunch
    A.toggleMeal('lunch'); // and untick it
    expect(ui.toastUndo).toBeNull();
  });
});

describe('a workout starts only on today', () => {
  it('on another day it neither starts nor changes, but clearing and "not training" still work', async () => {
    // DAY is in the past here (the real clock is not faked).
    const { docs, ui, A } = await setup();
    A.train('upper');
    expect(docs.readDay(DAY).gym).toBeUndefined();
    expect(ui.toastMsg).toBe('A workout can only be started on the day');
    const { CLASS_ID } = await import('../src/shared/model/defaults.ts');
    A.train(CLASS_ID);
    expect(docs.readDay(DAY).gym).toBeUndefined();
    A.train('none');
    expect(docs.readDay(DAY).gym?.choice).toBe('none');
    A.train('');
    expect(docs.readDay(DAY).gym?.choice ?? '').toBe('');
  });
  it('on a day still to come it does not start either', async () => {
    const { docs, ui, A } = await setup();
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // The day before DAY: DAY is tomorrow.
      vi.setSystemTime(new Date(2026, 10, 19, 12, 0));
      A.train('upper');
      expect(docs.readDay(DAY).gym).toBeUndefined();
      expect(ui.toastMsg).toBe('A workout can only be started on the day');
    } finally {
      vi.useRealTimers();
    }
  });
  it('keeps a past workout and its sets as they were when another is asked for', async () => {
    const { docs, A } = await setup({ gym: { choice: 'upper', sets: { 0: [{ w: 40, r: 8 }] } } });
    A.train('lowerA');
    expect(docs.readDay(DAY).gym).toMatchObject({ choice: 'upper', sets: { 0: [{ w: 40, r: 8 }] } });
  });
});

describe('workout mode', () => {
  it('opens for a workout started today, closes to Train when it is finished, and opens again to carry on', async () => {
    const { ui, A } = await setup();
    const { today } = await import('../src/shared/model/dates.ts');
    ui.setUi({ date: today(), tab: 'today' });
    A.train('upper');
    expect(ui.ui).toMatchObject({ workout: true, tab: 'gym' });
    A.toggleGymDone();
    expect(ui.ui).toMatchObject({ workout: false, tab: 'gym' });
    expect(ui.toastMsg).toBe('Workout saved');
    A.toggleGymDone();
    expect(ui.ui.workout).toBe(true);
    // Clearing the workout, or not training after all, leaves workout mode.
    A.train('none');
    expect(ui.ui.workout).toBe(false);
  });
  it('does not open for the class, which is just logged', async () => {
    const { ui, A } = await setup();
    const { today } = await import('../src/shared/model/dates.ts');
    const { CLASS_ID } = await import('../src/shared/model/defaults.ts');
    ui.setUi({ date: today(), tab: 'gym' });
    A.train(CLASS_ID);
    expect(ui.ui.workout).toBe(false);
  });
  it('minimising goes back to the tabs and keeps the workout, its sets and its clock', async () => {
    const { docs, ui, A } = await setup();
    const { today } = await import('../src/shared/model/dates.ts');
    ui.setUi({ date: today(), tab: 'gym' });
    A.train('upper');
    A.toggleSet('latpull', 0, 10, 25);
    ui.closeWorkout();
    expect(ui.ui.workout).toBe(false);
    expect(docs.readDay(today()).gym).toMatchObject({ choice: 'upper', done: false });
    expect(docs.readDay(today()).gym?.sets?.latpull?.[0]).toEqual({ w: 25, r: 10 });
    expect(JSON.parse(localStorage.getItem('plantracker:clock') ?? '{}')[today()]?.s).toBeTypeOf('number');
    A.resumeWorkout();
    expect(ui.ui).toMatchObject({ workout: true, tab: 'gym', date: today() });
  });
  it('nothing is ticked off on a day still to come', async () => {
    const { docs, ui, A } = await setup();
    const { addD, today } = await import('../src/shared/model/dates.ts');
    const { CLASS_ID } = await import('../src/shared/model/defaults.ts');
    const next = addD(today(), 1);
    // A class set for a day to come (kept from before the rule): it can't be ticked off yet.
    docs.editDay(next).gym = { choice: CLASS_ID, done: false };
    ui.setUi({ date: next });
    A.toggleGymDone();
    expect(docs.readDay(next).gym?.done).toBe(false);
    expect(ui.toastMsg).toBe('This can be ticked off on the day');
  });
});

describe('changing the session says what happened, and offers Undo only when something is lost', () => {
  // These change the session, which happens only on today: DAY is today here.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date(`${DAY}T12:00:00`) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('a workout chosen with nothing logged: switching still offers Undo (the choice is lost)', async () => {
    const { ui, A } = await setup({ gym: { choice: 'upper' } });
    A.train('lowerA');
    expect(ui.toastUndo).not.toBeNull();
  });
  it('a workout from an old programme, never begun: replacing it loses nothing, so no Undo', async () => {
    const { docs, ui, A } = await setup({ gym: { choice: 'oldone' } });
    A.train('upper');
    expect(docs.readDay(DAY).gym?.choice).toBe('upper');
    expect(ui.toastUndo).toBeNull();
  });
  it('a workout with sets logged: Undo, and the toast names the new workout', async () => {
    const { docs, ui, A } = await setup({ gym: { choice: 'upper', sets: { 0: [{ w: 40, r: 8 }] } } });
    A.train('lowerA');
    expect(ui.toastMsg).toBe(`Changed to ${docs.cfg().workouts.lowerA?.name}`);
    expect(ui.toastUndo).not.toBeNull();
    ui.runUndo();
    expect(docs.readDay(DAY).gym).toMatchObject({ choice: 'upper', sets: { 0: [{ w: 40, r: 8 }] } });
  });
  it('not training, then a workout after all: nothing is lost, so no Undo and no toast', async () => {
    const { ui, A } = await setup({ gym: { choice: 'none' } });
    A.train('upper');
    expect(ui.toastUndo).toBeNull();
    expect(ui.toastMsg).toBe('');
  });
  it('undoing "not training" from its row clears the choice, which loses nothing either', async () => {
    const { ui, A } = await setup({ gym: { choice: 'none' } });
    A.train('');
    expect(ui.toastUndo).toBeNull();
    expect(ui.toastMsg).toBe('');
  });
  it('clearing a workout says so', async () => {
    const { ui, A } = await setup({ gym: { choice: 'upper', sets: { 0: [{ w: 40 }] } } });
    A.train('');
    expect(ui.toastMsg).toBe('Workout cleared');
    expect(ui.toastUndo).not.toBeNull();
  });
});

describe('a workout from before a new programme', () => {
  it('still shows when only a weight was typed, so starting another never drops it unasked', async () => {
    const { docs, A } = await setup({ gym: { choice: 'oldone', sets: { 0: [{ w: 40 }] } } });
    const plan = await import('../src/app/lib/plan.ts');
    // The weight counts as logged, both for asking first and for what Today and Train show.
    expect(A.setsLogged(DAY)).toBe(true);
    expect(plan.activeGym(DAY)?.choice).toBe('oldone');
    // With nothing typed at all it counts as not started, as before.
    docs._setDocsForTest({
      cfg: { t: 5, data: docs.cfg() },
      'm-2026-11': { t: 6, data: { [DAY]: { gym: { choice: 'oldone', sets: { 0: [{ w: null }] } } } } },
    });
    expect(A.setsLogged(DAY)).toBe(false);
    expect(plan.activeGym(DAY)).toBeUndefined();
  });
});

describe('undo on a day', () => {
  it('does not wipe out a later change to the same day', async () => {
    const { docs, ui, A } = await setup({ meals: { lunch: { ...ATE } } });
    A.toggleMeal('lunch'); // removes what was typed (Undo offered)
    A.toggleMeal('dinner'); // then ticks the planned dinner
    ui.runUndo();
    expect(docs.readDay(DAY).meals?.dinner?.done).toBe(true); // the dinner tick is not undone
    expect(ui.toastMsg).toMatch(/changed since/);
  });
  it('marks only that day as changed, so a merge keeps the other device’s days', async () => {
    const { docs, ui, A } = await setup({
      extra: [{ id: 'x1', label: 'Walk', kind: 'routine', mins: 20, s: '07:30', e: '07:50' }],
    });
    const journal = await import('../src/app/lib/journal.ts');
    const { mergeDoc } = await import('../src/shared/model/merge.ts');
    A.removeExtra('x1');
    journal.markSaved('m-2026-11', journal.changeCount('m-2026-11')); // the removal reached the account
    ui.runUndo();
    expect(journal.dirtyDays('m-2026-11')).toEqual([DAY]);
    // Another device had saved day 25 meanwhile: merging keeps it, and keeps this phone's undone day 20.
    const theirs = { [DAY]: {}, '2026-11-25': { brisk: 40 } };
    const merged = mergeDoc('m-2026-11', docs.allDocs()['m-2026-11']?.data, theirs, journal.dirtyDays('m-2026-11'));
    expect(merged.data).toMatchObject({ '2026-11-25': { brisk: 40 }, [DAY]: { extra: [{ id: 'x1' }] } });
  });
});

describe('the workout clock follows the workout', () => {
  const clock = () =>
    JSON.parse(localStorage.getItem('plantracker:clock') ?? '{}') as Record<string, { s?: number; e?: number }>;
  it('starts with a workout today, not with the class or on another day', async () => {
    const { ui, A } = await setup();
    const { today } = await import('../src/shared/model/dates.ts');
    ui.setUi({ date: today() });
    const { CLASS_ID } = await import('../src/shared/model/defaults.ts');
    A.train(CLASS_ID);
    expect(clock()[today()]).toBeUndefined();
    A.train('upper');
    expect(clock()[today()]?.s).toBeTypeOf('number');
    ui.setUi({ date: DAY });
    A.train('upper');
    expect(clock()[DAY]).toBeUndefined();
  });
  it('stops at the finish, carries on if un-finished, and starts again for a different workout', async () => {
    const { ui, A } = await setup();
    const { today } = await import('../src/shared/model/dates.ts');
    const t = today();
    ui.setUi({ date: t });
    A.train('upper');
    A.toggleGymDone();
    expect(clock()[t]?.e).toBeTypeOf('number');
    A.toggleGymDone();
    expect(clock()[t]?.e).toBeUndefined();
    const first = clock()[t]?.s;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(Date.now() + 60_000));
      A.train('upper'); // the same workout again keeps its start
      expect(clock()[t]?.s).toBe(first);
      A.train('lowerA');
      expect(clock()[t]?.s).not.toBe(first);
      A.train('');
      expect(clock()[t]).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
  it('keeps the finish when the same workout is chosen again after it is done', async () => {
    const { ui, A } = await setup();
    const { today } = await import('../src/shared/model/dates.ts');
    const t = today();
    ui.setUi({ date: t });
    A.train('upper');
    A.toggleGymDone();
    const e = clock()[t]?.e;
    A.train('upper');
    expect(clock()[t]?.e).toBe(e);
  });
  it('never stops or restarts the clock from another day, so the time is never days long', async () => {
    const { ui, A } = await setup();
    const { addD, today } = await import('../src/shared/model/dates.ts');
    const t = today();
    ui.setUi({ date: t });
    A.train('upper');
    // Later, looking back at that day from another day: finishing it there must not stamp a finish time.
    ui.setUi({ date: addD(t, 1) });
    A.train('upper'); // a workout on the next day (not today, so no clock for it)
    ui.setUi({ date: t });
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(Date.now() + 86_400_000)); // a day later: today() has moved on
      A.toggleGymDone();
      expect(clock()[t]?.e).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('adding study checks the minutes', () => {
  it('refuses nothing, zero, more than a day, or text, and adds a sensible number', async () => {
    const { docs, A } = await setup();
    for (const m of [0, 1441, Number.NaN, -30]) A.addStudy(m);
    expect(docs.readDay(DAY).extra ?? []).toEqual([]);
    A.addStudy(45, true);
    expect(docs.readDay(DAY).extra?.[0]).toMatchObject({ kind: 'study', mins: 45, done: true });
  });
});

describe('choosing what you track', () => {
  it('switches one area at a time and keeps the rest', async () => {
    const { docs, A } = await setup();
    A.setTrack({ train: false });
    A.setTrack({ food: 'mfp' });
    expect(docs.cfg().settings.track).toMatchObject({ train: false, study: true, habits: true, food: 'mfp' });
    A.setTrack({ train: true });
    expect(docs.cfg().settings.track.train).toBe(true);
  });
  it('ignores anything that is not a real choice', async () => {
    const { docs, A } = await setup();
    A.setTrack({ food: 'sometimes' as never, study: 'no' as never });
    expect(docs.cfg().settings.track).toMatchObject({ train: true, study: true, habits: true, food: 'meals' });
  });
});

describe('plan length and exam name', () => {
  it('sets the plan length in whole weeks from 4 to 52, and ignores anything else', async () => {
    const { docs, A } = await setup();
    A.setPlanWeeks(12);
    expect(docs.cfg().settings.weeks).toBe(12);
    A.setPlanWeeks(2);
    expect(docs.cfg().settings.weeks).toBe(4);
    A.setPlanWeeks(80);
    expect(docs.cfg().settings.weeks).toBe(52);
    A.setPlanWeeks(Number.NaN);
    expect(docs.cfg().settings.weeks).toBe(52);
  });
  it('keeps the exam name short', async () => {
    const { docs, A } = await setup();
    A.setTextSetting('examName', `Practice Exam ${'x'.repeat(100)}`);
    expect(docs.cfg().settings.examName.length).toBe(60);
  });
});

describe('weigh-ins', () => {
  it('the weigh-in sheet refuses a blank or impossible weight and keeps the one there', async () => {
    const { docs, ui, A } = await setup({ w: 68.2 });
    ui.openSheet({ k: 'weigh', d: DAY });
    for (const v of [null, 725, 20, 300]) {
      A.saveWeighIn(DAY, v);
      expect(ui.errMsg).toMatch(/more than 20 and less than 300/);
      expect(docs.readDay(DAY).w).toBe(68.2);
      expect(ui.ui.sheet).not.toBeNull();
    }
    A.saveWeighIn(DAY, 67.94);
    expect(docs.readDay(DAY).w).toBe(67.9);
    expect(ui.ui.sheet).toBeNull();
  });
  it('clearing a weigh-in can be undone', async () => {
    const { docs, ui, A } = await setup({ w: 68.2 });
    A.clearWeighIn(DAY);
    expect(docs.readDay(DAY).w).toBeUndefined();
    ui.runUndo();
    expect(docs.readDay(DAY).w).toBe(68.2);
  });
  it('the Log body box clears when emptied, and refuses a typo instead of deleting', async () => {
    const { docs, ui, A } = await setup({ w: 68.2 });
    A.logWeight('725');
    expect(docs.readDay(DAY).w).toBe(68.2);
    expect(ui.errAt).toBe('weighlog');
    A.logWeight('68.5');
    expect(docs.readDay(DAY).w).toBe(68.5);
    expect(ui.errMsg).toBe('');
    A.logWeight(' ');
    expect(docs.readDay(DAY).w).toBeUndefined();
  });
  it('quick food adds say so and can be undone', async () => {
    const { docs, ui, A } = await setup();
    A.quickFood('Protein +20 g', 80, 20);
    expect(ui.toastMsg).toBe('Added 20 g protein');
    A.quickFood('Shake', 100, 25);
    expect(ui.toastMsg).toBe('Added Shake');
    expect(docs.readDay(DAY).food?.map((f) => f.n)).toEqual(['Protein +20 g', 'Shake']);
    ui.runUndo();
    expect(docs.readDay(DAY).food?.map((f) => f.n)).toEqual(['Protein +20 g']);
  });
});

describe('the study timer across midnight and months', () => {
  it('stops a timer started last month on the day it started, and Undo puts it back running', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date('2026-12-01T00:20:00') });
    const { docs, ui, A } = await setup();
    const at = new Date('2026-11-30T23:50:00').getTime();
    docs._setDocsForTest({
      cfg: { t: 5, data: defaultCfg() },
      'm-2026-11': { t: 5, data: { '2026-11-30': { run: { at } } } },
    });
    A.stopStudy();
    expect(ui.toastMsg).toBe('Logged 30 min of study');
    expect(docs.readDay('2026-11-30').run).toBeUndefined();
    expect(docs.readDay('2026-11-30').extra?.[0]).toMatchObject({ mins: 30, s: '23:50', e: '' });
    expect(docs.readDay('2026-12-01').extra ?? []).toEqual([]);
    ui.runUndo();
    expect(docs.readDay('2026-11-30').run).toEqual({ at });
    expect(docs.readDay('2026-11-30').extra ?? []).toEqual([]);
    vi.useRealTimers();
  });
});

describe('timers left running', () => {
  it('Log it acts on the older timer only, and its Undo puts it back', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date('2026-12-02T10:00:00') });
    const { docs, ui, A } = await setup();
    const old = new Date('2026-11-30T19:00:00').getTime(),
      cur = new Date('2026-12-02T09:30:00').getTime();
    docs._setDocsForTest({
      cfg: { t: 5, data: defaultCfg() },
      'm-2026-11': { t: 5, data: { '2026-11-30': { run: { at: old } } } },
      'm-2026-12': { t: 5, data: { '2026-12-02': { run: { at: cur } } } },
    });
    A.stopStudy('2026-11-30');
    expect(ui.toastMsg).toBe('Logged 12 h of study'); // forgotten: capped at 12 hours
    expect(docs.readDay('2026-11-30').run).toBeUndefined();
    expect(docs.readDay('2026-12-02').run).toEqual({ at: cur });
    ui.runUndo();
    expect(docs.readDay('2026-11-30').run).toEqual({ at: old });
    A.discardStudy('2026-11-30');
    expect(docs.readDay('2026-11-30').run).toBeUndefined();
    expect(docs.readDay('2026-11-30').extra ?? []).toEqual([]);
    expect(docs.readDay('2026-12-02').run).toEqual({ at: cur });
    vi.useRealTimers();
  });
  it('a day too full for a session says so and keeps the timer running', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date('2026-12-02T10:00:00') });
    const { docs, ui, A } = await setup();
    const extra = Array.from({ length: 30 }, (_, i) => ({
      id: `e${i}`,
      label: 'x',
      kind: 'routine' as const,
      mins: 0,
      s: '',
      e: '',
    }));
    docs._setDocsForTest({
      cfg: { t: 5, data: defaultCfg() },
      'm-2026-12': { t: 5, data: { '2026-12-02': { extra, run: { at: new Date('2026-12-02T09:00:00').getTime() } } } },
    });
    A.stopStudy();
    expect(ui.toastMsg).toMatch(/That day is full/);
    expect(ui.toastUndo).toBeNull();
    expect(docs.readDay('2026-12-02').run).toBeDefined();
    vi.useRealTimers();
  });
});

describe('planning a week', () => {
  it('Undo puts back each day, including in a month that had no record before, and leaves other days alone', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date('2026-12-28T09:00:00') });
    const { docs, ui, A } = await setup();
    docs._setDocsForTest({
      cfg: { t: 5, data: defaultCfg() },
      'm-2026-12': { t: 5, data: { '2026-12-20': { w: 70 } } },
    });
    A.planWeek('2026-12-28', 'away');
    expect(docs.readDay('2026-12-31').off).toBe('Holiday');
    expect(docs.readDay('2027-01-03').off).toBe('Holiday');
    docs.editDay('2026-12-20').w = 71; // another day in December changed since (another phone, say)
    ui.runUndo();
    expect(docs.readDay('2026-12-31').off).toBeUndefined();
    expect(docs.readDay('2027-01-03').off).toBeUndefined();
    expect(docs.readDay('2026-12-20').w).toBe(71);
    vi.useRealTimers();
  });
});

describe('planning a week, Undo after a later change', () => {
  it("won't put back a week when one of its days has changed since", async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date('2026-12-28T09:00:00') });
    const { docs, ui, A } = await setup();
    docs._setDocsForTest({ cfg: { t: 5, data: defaultCfg() } });
    A.planWeek('2026-12-28', 'away');
    docs.editDay('2026-12-29').w = 60;
    ui.runUndo();
    expect(docs.readDay('2026-12-30').off).toBe('Holiday');
    expect(ui.toastMsg).toMatch(/changed since/);
    vi.useRealTimers();
  });
});

describe('Phase E review: sets only on the day, Undo on finishing, typed weights kept, rest and place kept', () => {
  it('a workout on a day still to come (kept from older versions) is not under way, and its sets refuse changes', async () => {
    const { docs, ui, A } = await setup();
    const { addD, today } = await import('../src/shared/model/dates.ts');
    const plan = await import('../src/app/lib/plan.ts');
    const next = addD(today(), 2);
    docs.editDay(next).gym = { choice: 'upper', done: false, sets: {} };
    ui.setUi({ date: next });
    expect(plan.workoutUnderWay(next)).toBeUndefined();
    A.toggleSet('latpull', 0, 10, 25);
    expect(ui.toastMsg).toBe('Sets can be logged on the day');
    A.typeSet('latpull', 0, 'w', 30);
    A.fillSet('latpull', 0, 30, 10);
    expect(docs.readDay(next).gym?.sets ?? {}).toEqual({});
    // Taking it off still works (clearing is allowed on any day).
    A.train('');
    expect(docs.readDay(next).gym).toBeUndefined();
    // Today's is under way as usual.
    ui.setUi({ date: today() });
    A.train('upper');
    expect(plan.workoutUnderWay(today())?.choice).toBe('upper');
  });
  it('finishing a workout offers Undo, which puts it back under way with its clock running', async () => {
    const { docs, ui, A } = await setup();
    const { today } = await import('../src/shared/model/dates.ts');
    ui.setUi({ date: today(), tab: 'gym' });
    A.train('upper');
    A.toggleSet('latpull', 0, 10, 25);
    A.toggleGymDone();
    expect(docs.readDay(today()).gym?.done).toBe(true);
    expect(ui.toastMsg).toBe('Workout saved');
    expect(ui.toastUndo).not.toBeNull();
    const clock = () => JSON.parse(localStorage.getItem('plantracker:clock') ?? '{}')[today()];
    expect(clock()?.e).toBeTypeOf('number');
    ui.runUndo();
    expect(docs.readDay(today()).gym).toMatchObject({ choice: 'upper' });
    expect(docs.readDay(today()).gym?.done ?? false).toBe(false);
    expect(docs.readDay(today()).gym?.sets?.latpull?.[0]).toMatchObject({ w: 25, r: 10 });
    expect(clock()?.e).toBeUndefined();
    expect(ui.ui.workout).toBe(true);
  });
  it('the class logged has no Undo toast of its own (it is a tick)', async () => {
    const { ui, A } = await setup();
    const { today } = await import('../src/shared/model/dates.ts');
    const { CLASS_ID } = await import('../src/shared/model/defaults.ts');
    ui.setUi({ date: today(), tab: 'gym' });
    A.train(CLASS_ID);
    A.toggleGymDone();
    expect(ui.toastUndo).toBeNull();
  });
  it('a weight typed into a later set is its own: a new weight in an earlier set never overwrites it', async () => {
    const { docs, ui, A } = await setup();
    const { today } = await import('../src/shared/model/dates.ts');
    ui.setUi({ date: today(), tab: 'gym' });
    A.train('upper');
    A.typeSet('latpull', 0, 'w', 40);
    const w = () => (docs.readDay(today()).gym?.sets?.latpull ?? []).map((x) => x.w);
    expect(w()).toEqual([40, 40, 40]);
    // Set 3 typed by hand, the same as before.
    A.typeSet('latpull', 2, 'w', 40);
    A.typeSet('latpull', 0, 'w', 45);
    expect(w()).toEqual([45, 45, 40]);
    // The flag is stored data: it survives the validator.
    const { cleanDay } = await import('../src/shared/model/validate.ts');
    const back = cleanDay(JSON.parse(JSON.stringify(docs.readDay(today()))));
    expect(back.gym?.sets?.latpull?.[2]).toMatchObject({ w: 40, t: 1 });
    expect(back.gym?.sets?.latpull?.[1]?.t).toBeUndefined();
  });
  it('the rest countdown is kept on this phone with the clock, and comes back after a reload', async () => {
    const { ui, A } = await setup();
    const { today } = await import('../src/shared/model/dates.ts');
    ui.setUi({ date: today(), tab: 'gym' });
    A.train('upper');
    A.toggleSet('latpull', 0, 10, 25);
    expect(ui.rest.end).toBeGreaterThan(Date.now());
    const end = ui.rest.end;
    expect(JSON.parse(localStorage.getItem('plantracker:clock') ?? '{}')[today()]?.rest).toMatchObject({ end });
    // A reload: the modules start again, with this phone's storage.
    vi.resetModules();
    const ui2 = await import('../src/app/lib/ui.ts');
    expect(ui2.rest.end).toBe(end);
    ui2.stopRest();
    expect(JSON.parse(localStorage.getItem('plantracker:clock') ?? '{}')[today()]?.rest).toBeUndefined();
  });
  it("the exercise on screen in today's workout is kept too", async () => {
    const { ui, A } = await setup();
    const { today } = await import('../src/shared/model/dates.ts');
    ui.setUi({ date: today(), tab: 'gym' });
    A.train('upper');
    ui.setUi({ gymStep: 3 });
    vi.resetModules();
    const ui2 = await import('../src/app/lib/ui.ts');
    expect(ui2.ui.gymStep).toBe(3);
  });
  it('a habit number and brisk minutes land on the day passed in, not the day on screen (E r3 #2)', async () => {
    const { docs, ui, A } = await setup();
    const { addD, today } = await import('../src/shared/model/dates.ts');
    const t = today(),
      other = addD(t, 7);
    ui.setUi({ date: other });
    A.setBrisk(25, t);
    A.setHabitNum('water', 3, t);
    expect(docs.readDay(t)).toMatchObject({ brisk: 25, habn: { water: 3 } });
    expect(docs.readDay(other).brisk).toBeUndefined();
    expect(docs.readDay(other).habn).toBeUndefined();
  });
  it('looking at another day and coming back keeps the exercise on screen (E r2 #3)', async () => {
    const { ui, A } = await setup();
    const { addD, today } = await import('../src/shared/model/dates.ts');
    ui.setUi({ date: today(), tab: 'gym' });
    A.train('upper');
    ui.setUi({ gymStep: 3 });
    A.goDay(addD(today(), -1));
    A.shiftDay(0);
    expect(ui.ui.gymStep).toBe(3);
    A.resumeWorkout(addD(today(), -2));
    A.resumeWorkout();
    expect(ui.ui.gymStep).toBe(3);
    vi.resetModules();
    const ui2 = await import('../src/app/lib/ui.ts');
    expect(ui2.ui.gymStep).toBe(3);
  });
  it('a typed weight cleared again loses its typed flag, so it follows earlier sets once more (E r2 #2)', async () => {
    const { docs, ui, A } = await setup();
    const { today } = await import('../src/shared/model/dates.ts');
    ui.setUi({ date: today(), tab: 'gym' });
    A.train('upper');
    A.typeSet('latpull', 2, 'w', 40);
    A.typeSet('latpull', 2, 'w', null);
    const sets = () => docs.readDay(today()).gym?.sets?.latpull ?? [];
    expect(sets()[2]?.t).toBeUndefined();
    A.typeSet('latpull', 0, 'w', 45);
    expect(sets().map((x) => x.w)).toEqual([45, 45, 45]);
  });
});
