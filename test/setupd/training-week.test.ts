// Your training week (batch D; Tom's review, 28 Dec, item 6, and the agreed batch A follow-up): "How long" and "Start
// time", a line under each answer saying what it changes, and the "Cardio start time" on the Cardio page (29 Dec).
// Made-up people.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { both, firstRun, freshEach, src } from './helpers.ts';

freshEach();

describe('Your training week: How long and Start time, each answer with its line (item 6)', () => {
  it('the labels are How long and Start time; Next names How long (the Start time is optional, point 3b)', () => {
    firstRun();
    const g = F.exGaps('ex-lift-week', both({ liftMins: null, gymTime: '' })).map((x) => x.label);
    expect(g).toEqual(['How long']);
    const page = src('app/views/setup/YourWeek.tsx');
    expect(page).toContain('label="How long"');
    expect(page).toContain('label="Start time (optional)"');
    expect(page).not.toMatch(/Each workout lasts about|Workout time/);
  });
  it('the days and the sessions say what they change', () => {
    // G5: each list has its own line.
    expect(F.LIFT_DAYS_LINE).toBe('Workouts only go on these days.');
    expect(F.cardioDaysLine(both())).toBe(
      'Cardio only goes on these days, on a weights day only when the others are taken.',
    );
    expect(F.cardioDaysLine(both({ gym: false }))).toBe('Cardio only goes on these days.');
    expect(F.liftsLine(both())).toBe('Exactly this many each week.');
    expect(F.liftsLine(both({ level: 'new' }))).toBe('Exactly this many each week. New lifters start with up to 3.');
    expect(F.gymTimeLine(both({ gymTime: '' }))).toBe(
      'Leave blank for any time that day. Study and cardio can’t be planned around a workout with no time.',
    );
    expect(F.gymTimeLine(both({ gymTime: '18:00' }))).toBe('');
  });
});

describe('Cardio start time (the agreed batch A follow-up)', () => {
  it('asked on the Cardio page whenever cardio is planned, gym or not (Tom, 29 Dec), with Your day on or off', () => {
    firstRun();
    expect(F.cardioTimeOn(both())).toBe(true);
    expect(F.cardioTimeOn(both({ gym: false }))).toBe(true);
    expect(F.cardioTimeOn(both({ cardioActs: [] }))).toBe(false);
    expect(F.cardioTimeOn(both({ cardio: 'no' }))).toBe(false);
    firstRun((c) => {
      if (c.settings.setup) c.settings.setup.planner = false;
    });
    expect(F.cardioTimeOn(both())).toBe(true);
  });
  it('Your training week asks only about workouts: the Cardio start time is on the Cardio page alone', () => {
    const page = src('app/views/setup/YourWeek.tsx'),
      lift = page.slice(page.indexOf('export function LiftWeek'), page.indexOf('function SplitLine')),
      cardio = page.slice(page.indexOf('export function CardioStep'), page.indexOf('function PerActs'));
    expect(lift).not.toContain('CardioTime');
    expect(cardio).toContain('<CardioTime');
  });
  it('none set: any time that day, said; set: what it does', () => {
    expect(F.cardioTimeLine(both())).toBe('Leave blank for any time that day.');
    expect(F.cardioTimeLine(both({ cardioTime: '06:30' }))).toBe(
      'Planned cardio goes in your week at this time. A session with its own time keeps it.',
    );
  });
  it('kept with the plan, and comes back when Exercise is opened again; none set saves none', () => {
    firstRun();
    expect(F.fillCardio(F.fillExercise(both({ cardioTime: '06:30' }))).at).toBe('06:30');
    expect(F.fillCardio(F.fillExercise(both({ cardioTime: '' }))).at).toBeUndefined();
    expect(F.saveArea('exercise', both({ cardioTime: '06:30' }))).toBeNull();
    expect(F.draftOf('exercise').cardioTime).toBe('06:30');
  });
  it('Your first week’s Times row says the time set', () => {
    firstRun();
    expect(F.saveArea('exercise', both({ cardioTime: '06:30' }))).toBeNull();
    expect(F.timesNow()).toMatch(/(^Cardio| · cardio) 06:30/);
    expect(F.cardioTimesNow()).toBe('cardio 06:30');
  });
});
