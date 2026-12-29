// Settings (Tom's review, 28 Dec, item 28; batch D's part): the row that opens work, waking and bedtime is "Your day",
// valued from what's set; Units says the whole set; "Notification settings" is "Notifications". Made-up data only.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PAGES } from '../../src/app/lib/ui.ts';
import { setupName } from '../../src/app/lib/areas.ts';
import { registryOf } from '../../src/app/lib/pages.ts';
import { addItem } from '../../src/app/lib/changes/day.ts';
import { fromBlocks, type WorkHours } from '../../src/shared/model/work.ts';
import type { Cfg, Units } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

// The pages are .tsx: loaded by a path tsc doesn't follow (the test config has no JSX).
const view = (f: string): string => `../../src/app/views/settings/${f}`;
const { unitsText } = (await import(/* @vite-ignore */ view('units.tsx'))) as { unitsText: (u: Units) => string };
const { dayValue } = (await import(/* @vite-ignore */ view('schedule.tsx'))) as { dayValue: () => string };
const work = (c: Cfg): WorkHours => c.settings.work as WorkHours;

/** A week with these wake and bed times on every day (and no work unless given). */
const week = (wake: string | null, bed: string | null, more?: (c: Cfg) => void) =>
  useDocs({}, (c) => {
    for (const d of [0, 1, 2, 3, 4, 5, 6])
      c.schedule[d] = [
        ...(wake ? [{ id: `a${d}`, s: wake, e: '', label: 'Wake up', kind: 'note' as const }] : []),
        ...(bed ? [{ id: `b${d}`, s: bed, e: '', label: 'Go to bed', kind: 'note' as const }] : []),
      ];
    c.settings.work = fromBlocks({});
    more?.(c);
  });

describe('“Your day”', () => {
  it('is the row’s and the page’s name (it was “Your week”, also the name of Exercise’s week preview)', () => {
    expect(PAGES.schedule).toBe('Your day');
  });
  it('says the wake and bed times', () => {
    week('07:00', '22:30');
    expect(dayValue()).toBe('Up 07:00 · bed 22:30');
  });
  it('with work: the work days and the wake time, kept short', () => {
    week('06:45', '22:30', (c) => {
      c.settings.work = fromBlocks({});
      for (const d of [1, 2, 3, 4, 5]) work(c).week[d] = { s: '09:00', e: '17:30' };
    });
    expect(dayValue()).toBe('Work Mon to Fri · up 06:45');
  });
  it('work days that aren’t in a row are listed', () => {
    week('07:00', '23:00', (c) => {
      for (const d of [1, 3, 5]) work(c).week[d] = { s: '09:00', e: '17:00' };
    });
    expect(dayValue()).toBe('Work Mon, Wed, Fri · up 07:00');
  });
  it('the time most days have, when they differ', () => {
    week('07:00', '22:30', (c) => {
      for (const d of [0, 6]) c.schedule[d] = [{ id: `a${d}`, s: '09:00', e: '', label: 'Wake up', kind: 'note' }];
    });
    expect(dayValue()).toBe('Up 07:00 · bed 22:30');
  });
  it('only the wake and bed markers count (review of batch D): "Read in bed" at 21:00 isn’t a bedtime', () => {
    week('07:00', '22:30', (c) => {
      for (const d of [0, 1, 2, 3, 4, 5, 6])
        c.schedule[d]?.unshift({ id: `r${d}`, s: '21:00', e: '', label: 'Read in bed', kind: 'routine' });
    });
    expect(dayValue()).toBe('Up 07:00 · bed 22:30');
  });
  it('nothing set: Not set', () => {
    week(null, null);
    expect(dayValue()).toBe('Not set');
  });
});

describe('Units says the whole set', () => {
  it('Metric, Imperial, or each unit', () => {
    expect(unitsText({ w: 'kg', h: 'cm', d: 'km', m: 'cm' })).toBe('Metric');
    expect(unitsText({ w: 'st', h: 'ft', d: 'mi', m: 'in' })).toBe('Imperial');
    expect(unitsText({ w: 'lb', h: 'ft', d: 'mi', m: 'in' })).toBe('Imperial');
    expect(unitsText({ w: 'kg', h: 'ft', d: 'km', m: 'cm' })).toBe('kg, ft and in, km, cm');
    expect(unitsText({ w: 'st', h: 'cm', d: 'mi', m: 'in' })).toBe('st and lb, cm, miles, inches');
  });
});

describe('Notifications', () => {
  it('is the Settings page’s name', () => {
    expect(PAGES.notify).toBe('Notifications');
  });
});

// Review of batch D, should-fix 4: Tom's #28 rename carried through. The planner is "Your day" wherever it is named;
// "Your week" stays the name of Exercise's week preview. Notifications by its new name.
describe('the planner is “Your day” everywhere; Notifications by its name', () => {
  const src = (f: string): string => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
  it('the area’s name in set-up, Today’s set-up card and the parts of the first run', () => {
    expect(setupName('planner')).toBe('Your day');
    expect(registryOf('planner')[0]?.sub).toBe('Your day');
    expect(src('app/views/setup/parts.tsx')).toContain("planner: 'Your day',");
  });
  it('What you track’s switch, the quiet hours line, and adding to every week', () => {
    expect(src('app/views/settings/track.tsx')).toContain("planner: { t: 'Your day',");
    // The area is "Habits" wherever it is named (final review N12).
    expect(src('app/views/settings/track.tsx')).toContain("{ k: 'habits', t: 'Habits',");
    expect(src('app/views/settings/look.tsx')).toContain('Habits are switched off.');
    expect(src('app/views/settings/notify.tsx')).toContain('An hour before bed until you wake, from Your day.');
    useDocs();
    const r = addItem('2026-11-16', {
      label: 'Swim club',
      kind: 'routine',
      s: '18:00',
      e: '19:00',
      mins: 0,
      weekly: true,
    });
    expect(r.ok ? '' : r.problem).toBe('Add it to every week from Your day');
  });
  it('no copy still says “Notification settings”, and Exercise’s week preview keeps “Your week”', () => {
    expect(src('app/views/Today.tsx')).not.toContain('Notification settings');
    expect((registryOf('exercise').find((p) => p.key === 'ex-preview') as { q?: string } | undefined)?.q).toBe(
      'Your week',
    );
  });
});
