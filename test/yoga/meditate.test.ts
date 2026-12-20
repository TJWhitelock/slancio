// Yoga and meditation batch B (owner, 19 Dec: recommended answers): six techniques on the Meditate habit, each a few
// plain steps at 2, 5 or 10 minutes; slow breathing's counts with "Even: in 5, out 5" first and box fourth; a practice
// that settles in for 10 seconds and ends on a whole breath; body scan stage marks. No claims, ever. Made-up data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  breathAt,
  PATTERNS,
  type Pattern,
  patternFor,
  practiceAt,
  practiceSecs,
  ringAt,
  scanPart,
  SETTLE,
  sizesFor,
  TECHNIQUES,
  techniqueFor,
} from '../../src/shared/content/meditate.ts';
import { cleanHabits } from '../../src/shared/model/validate.ts';
import { routineOf } from '../../src/app/lib/habits.ts';
import { markPauseOffered, pauseHabit } from '../../src/app/lib/changes/plan.ts';
import * as A from '../../src/app/lib/actions.ts';
import { toast } from '../../src/app/lib/ui.ts';
import * as UI from '../../src/app/lib/ui.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { planSchedule } from '../../src/app/lib/remind.ts';
import { timeline } from '../../src/app/lib/today.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { MON, useDocs } from '../fixtures.ts';

const pat = (id: string): Pattern => {
  const p = patternFor(id);
  if (!p) throw new Error(`no ${id}`);
  return p;
};

describe('techniques', () => {
  it('six, most anchored first, each with a line, three to five steps and one "if" line', () => {
    expect(TECHNIQUES.map((t) => t.name)).toEqual([
      'Count the breath',
      'Slow breathing',
      'Body scan',
      'Just sit',
      'Slow walk',
      'Wind-down',
    ]);
    for (const t of TECHNIQUES) {
      expect(t.line.length, t.id).toBeGreaterThan(10);
      expect(t.steps.length, t.id).toBeGreaterThanOrEqual(3);
      expect(t.steps.length, t.id).toBeLessThanOrEqual(5);
      expect(t.ifLine.length, t.id).toBeGreaterThan(10);
      expect(techniqueFor(t.id)).toBe(t);
    }
    expect(techniqueFor('nope')).toBeNull();
  });
  it('sizes are 2, 5 and 10 minutes and never more; Wind-down is read, then done, with no timer', () => {
    for (const t of TECHNIQUES) {
      if (t.id === 'winddown') {
        expect(t.timed).toBe(false);
        continue;
      }
      expect(t.timed).toBe(true);
      expect(sizesFor(t)).toEqual([2, 5, 10]);
    }
    expect(Math.max(...TECHNIQUES.flatMap((t) => sizesFor(t)))).toBe(10);
  });
  it('only Slow breathing has the pacer, only Body scan the stage marks', () => {
    expect(TECHNIQUES.filter((t) => t.pacer).map((t) => t.id)).toEqual(['slow']);
    expect(TECHNIQUES.filter((t) => t.scan).map((t) => t.id)).toEqual(['scan']);
  });
});

describe('breathing counts', () => {
  it('Even first, Easier one tap away, Longer out, and Box fourth; nothing else holds the breath', () => {
    expect(PATTERNS.map((p) => p.label)).toEqual([
      'Even: in 5, out 5',
      'Easier: in 4, out 4',
      'Longer out: in 4, out 6',
      'Box: in 3, hold 3, out 3, hold 3',
    ]);
    for (const p of PATTERNS.slice(0, 3)) expect(p.phases.map((x) => x.w)).toEqual(['In', 'Out']);
    expect(pat('box').phases.map((x) => x.w)).toEqual(['In', 'Hold', 'Out', 'Hold']);
  });
  it('box is 2 or 5 minutes only (the research: holds carry the one care point)', () => {
    const slow = techniqueFor('slow');
    if (!slow) throw new Error('no slow');
    expect(sizesFor(slow, pat('box'))).toEqual([2, 5]);
    expect(sizesFor(slow, pat('even'))).toEqual([2, 5, 10]);
  });
  it('a paced practice ends on a whole breath', () => {
    expect(practiceSecs(5, pat('even'))).toBe(300);
    expect(practiceSecs(5, pat('longer'))).toBe(300);
    expect(practiceSecs(5, pat('easier'))).toBe(304);
    expect(practiceSecs(2, pat('box'))).toBe(120);
    expect(practiceSecs(10)).toBe(600);
  });
  it('the word and a count that goes up each second', () => {
    const e = pat('even');
    expect(breathAt(e, 0)).toEqual({ w: 'In', n: 1, s: 5 });
    expect(breathAt(e, 4)).toEqual({ w: 'In', n: 5, s: 5 });
    expect(breathAt(e, 5)).toEqual({ w: 'Out', n: 1, s: 5 });
    expect(breathAt(e, 10)).toEqual({ w: 'In', n: 1, s: 5 });
    const b = pat('box');
    expect(breathAt(b, 3)).toEqual({ w: 'Hold', n: 1, s: 3 });
    expect(breathAt(b, 11)).toEqual({ w: 'Hold', n: 3, s: 3 });
    expect(breathAt(pat('longer'), 9)).toEqual({ w: 'Out', n: 6, s: 6 });
  });
  it('the ring grows on In, shrinks on Out, and a hold keeps it where the last part left it (review)', () => {
    const b = pat('box');
    expect([0, 3, 6, 9].map((t) => ringAt(b, t))).toEqual(['grow', 'holdFull', 'shrink', 'holdEmpty']);
    expect([0, 5].map((t) => ringAt(pat('even'), t))).toEqual(['grow', 'shrink']);
  });
});

describe('the practice', () => {
  it('settles in for 10 seconds, then counts down, and never goes below 0', () => {
    expect(SETTLE).toBe(10);
    expect(practiceAt(0, 300)).toEqual({ k: 'settle', left: 10, at: 0 });
    expect(practiceAt(9.5, 300)).toEqual({ k: 'settle', left: 1, at: 0 });
    expect(practiceAt(10, 300)).toEqual({ k: 'on', left: 300, at: 0 });
    expect(practiceAt(70, 300)).toEqual({ k: 'on', left: 240, at: 60 });
    expect(practiceAt(310, 300)).toEqual({ k: 'done', left: 0, at: 300 });
    expect(practiceAt(9999, 300)).toEqual({ k: 'done', left: 0, at: 300 });
  });
  it('body scan: three stops in 2 minutes, seven in 5 or 10, feet first and face last', () => {
    expect(scanPart(2, 0)).toBe('Feet and legs');
    expect(scanPart(2, 119)).toBe('Hands, shoulders and face');
    expect(scanPart(5, 0)).toBe('Feet');
    expect(scanPart(5, 299)).toBe('Face');
    expect(new Set(Array.from({ length: 300 }, (_, i) => scanPart(5, i))).size).toBe(7);
    expect(new Set(Array.from({ length: 600 }, (_, i) => scanPart(10, i))).size).toBe(7);
    expect(scanPart(10, 9999)).toBe('Face');
  });
});

describe('wording', () => {
  const all = (): string[] => [
    ...TECHNIQUES.flatMap((t) => [t.name, t.line, t.meta ?? '', ...t.steps, t.ifLine]),
    ...PATTERNS.flatMap((p) => [p.label, p.say, p.note ?? '']),
  ];
  it('no claims: nothing about stress, sleep, anxiety, focus, healing or what it will do for you', () => {
    const banned =
      /\bbed\b|stress|sleep|anxiety|anxious|cure|heal|detox|therap|treat|recover|calm(?!ly)|relax|reduce|improve|benefit|boost|focus|mindfulness will|clear your mind|empty your mind|proven|science|should feel|resilien|nervous system|heart|well done|missed|nudge|streak|in a row/i;
    for (const t of all()) expect(t).not.toMatch(banned);
  });
  it('no referral lines', () => {
    for (const t of all()) expect(t).not.toMatch(/\bGP\b|doctor|physio|teacher|helpline|999|111|NHS|speak to|talk to/i);
  });
  it('Wind-down says nothing about bed or sleep (review)', () => {
    expect(techniqueFor('winddown')?.line).toBe('A few quiet minutes. Read this, then put your phone down.');
  });
  it('every pacer carries the light-headed line', () => {
    expect(techniqueFor('slow')?.ifLine).toMatch(/light-headed or tingly, breathe normally/);
  });
});

describe('stored', () => {
  it('a Meditate habit made from the start offers the techniques; one from before by its name', () => {
    const [a, b, c] = cleanHabits([
      { k: 'm1', label: 'Meditate', sub: '5 min', routine: 'meditate' },
      { k: 'm2', label: 'Meditate', sub: '' },
      { k: 'm3', label: 'Meditate', sub: '', t: 'mins', goal: 10, routine: 'meditate' },
    ]);
    expect(a?.routine).toBe('meditate');
    expect(a && routineOf(a)).toBe('meditate');
    expect(b && routineOf(b)).toBe('meditate');
    expect(c?.routine).toBeUndefined();
    expect(c && routineOf(c)).toBeUndefined();
    expect(routineOf({ k: 'x', label: 'Read', sub: '' })).toBeUndefined();
    expect(routineOf({ k: 'y', label: 'Yoga', sub: '', routine: 'yoga' })).toBe('yoga');
  });
});

describe('"Not for me right now"', () => {
  afterEach(() => vi.useRealTimers());
  it('pauses the habit from today: off Today, its reminder with it; the days before keep it; asking twice changes nothing', () => {
    useDocs({}, (c) => {
      c.habits = [{ k: 'med', label: 'Meditate', sub: '5 min', routine: 'meditate' }];
    });
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${addD(MON, 2)}T10:00:00`));
    const owed = (d: string) => planSchedule(MON).some(([at, k]) => k === 'h' && at === `${d}|med`),
      onToday = (d: string) => timeline(d).some((x) => x.k === 'habit' && x.key === 'med');
    expect(owed(addD(MON, 3))).toBe(true);
    pauseHabit('med');
    pauseHabit('med');
    expect(cfg().settings.show.med).toBe(false);
    expect(onToday(addD(MON, 2))).toBe(false);
    expect(owed(addD(MON, 3))).toBe(false);
    expect(onToday(MON)).toBe(true);
    // The habit itself is kept, techniques and all, to bring back from Settings › Habits.
    expect(cfg().habits.map((h) => h.k)).toEqual(['med']);
  });
});

describe('review fixes', () => {
  afterEach(() => vi.useRealTimers());
  const med = () =>
    useDocs({}, (c) => {
      c.habits = [{ k: 'med', label: 'Meditate', sub: '5 min', routine: 'meditate' }];
    });
  it('the tick goes to the day the practice started, not the day it ends', () => {
    med();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${addD(MON, 2)}T00:05:00`));
    expect(A.tickHabitOn(addD(MON, 1), 'med')).toBe(true);
    expect(readDay(addD(MON, 1)).hab?.med).toBe(true);
    expect(readDay(addD(MON, 2)).hab?.med).toBeUndefined();
  });
  it('pausing a habit already paused says nothing and changes nothing', () => {
    med();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${addD(MON, 2)}T10:00:00`));
    A.pauseHabit('med');
    expect(UI.toastMsg).toBe('Meditate and its reminder are paused.');
    toast('something else');
    A.pauseHabit('med');
    expect(UI.toastMsg).toBe('something else');
    expect(cfg().settings.show.med).toBe(false);
  });
  it('"Not for me right now" is offered after Stop once: remembered, and kept only as true', () => {
    med();
    expect(cfg().settings.pauseOffered).toBeUndefined();
    markPauseOffered();
    expect(cfg().settings.pauseOffered).toBe(true);
    const c = defaultCfg();
    (c.settings as unknown as Record<string, unknown>).pauseOffered = 'yes';
    expect(cleanCfg(c).settings.pauseOffered).toBeUndefined();
    (c.settings as unknown as Record<string, unknown>).pauseOffered = true;
    expect(cleanCfg(c).settings.pauseOffered).toBe(true);
  });
});
