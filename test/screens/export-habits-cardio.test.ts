// Export (final review S5, 29 Dec): a Habits spreadsheet (date, habit, done, amount; each habit by the name it had that
// day) and a Cardio one (date, activity, minutes, distance in the person's units, metres for swims and rows, and what a
// session logged as a swap was planned as). Made-up plan only.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { BOM, cardioCsv, habitsCsv } from '../../src/app/lib/csv.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { cleanBody, cleanCfg } from '../../src/shared/model/validate.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';

const MON = '2026-11-16',
  TUE = addD(MON, 1),
  SAT = addD(MON, 5);
function setup(days: Record<string, Day>, c: Cfg): void {
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: cleanCfg(c) }, body: { t: 1, data: cleanBody({}) }, ...months });
}
const lines = (csv: string): string[] => csv.slice(1).split('\r\n');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${addD(MON, 7)}T10:00:00`));
});
afterEach(() => vi.useRealTimers());

describe('the Habits spreadsheet', () => {
  it('one row per habit logged, by the name it had that day, done or not, with the amount for a counted one', () => {
    const c = defaultCfg();
    c.settings.start = MON;
    c.habits = [
      { k: 'wt', label: 'Water', t: 'count', goal: 8 },
      { k: 'vt', label: 'Vitamins' },
    ];
    // Renamed on Tuesday: Monday keeps "Fluids".
    (c as unknown as { history: unknown }).history = {
      v: 1,
      changes: [
        {
          on: TUE,
          before: {
            habits: [
              { k: 'wt', label: 'Fluids', t: 'count', goal: 8 },
              { k: 'vt', label: 'Vitamins' },
            ],
          },
        },
      ],
    };
    setup(
      {
        [MON]: { hab: { vt: true }, habn: { wt: 8 } },
        [TUE]: { habn: { wt: 5 } },
      },
      c,
    );
    const csv = habitsCsv();
    expect(csv.startsWith(BOM)).toBe(true);
    expect(lines(csv)).toEqual([
      'date,habit,done,amount',
      `${MON},Fluids,yes,8`,
      `${MON},Vitamins,yes,`,
      `${TUE},Water,no,5`,
      '',
    ]);
  });
  it('a counted Water: done once its goal is met, with how many', () => {
    const c = defaultCfg();
    c.settings.start = MON;
    c.habits = [{ k: 'wt', label: 'Water', start: 'water', t: 'count', goal: 2, ml: 500 }];
    setup({ [MON]: { habn: { wt: 2 } }, [TUE]: { habn: { wt: 1 } } }, c);
    expect(lines(habitsCsv())).toEqual(['date,habit,done,amount', `${MON},Water,yes,2`, `${TUE},Water,no,1`, '']);
  });
  it('defuses a habit name a spreadsheet could run', () => {
    const c = defaultCfg();
    c.settings.start = MON;
    c.habits = [{ k: 'x1', label: '=Stretch' }];
    setup({ [MON]: { hab: { x1: true } } }, c);
    expect(lines(habitsCsv())[1]).toBe(`${MON},'=Stretch,yes,`);
  });
});

describe('the Cardio spreadsheet', () => {
  const planned = (): Cfg => {
    const c = defaultCfg();
    c.settings.start = MON;
    c.goals = defaultGoals();
    const r = saveCardio(
      c,
      {
        ...defaultCardio(MON),
        own: true,
        perWeek: 1,
        acts: ['run'],
        fixed: [{ id: 'c1', day: 6, act: 'run', type: 'easy', mins: 30 }],
      },
      MON,
    );
    if (!r.ok) throw new Error(r.problem);
    return r.cfg;
  };
  it('each session: minutes, distance in km (metres for a swim or row), and what a swap was planned as', () => {
    setup(
      {
        [MON]: {
          cardio: [
            { id: 'u1', act: 'run', mins: 32, km: 5.2 },
            { id: 'u2', act: 'swim', km: 1.25 },
          ],
        },
        [SAT]: { cardio: [{ id: 'c1', act: 'cycle', mins: 30 }] },
      },
      planned(),
    );
    expect(lines(cardioCsv())).toEqual([
      'date,activity,minutes,distance,unit,instead_of',
      `${MON},Run,32,5.2,km,`,
      `${MON},Swim,,1250,m,`,
      `${SAT},Ride,30,,,Run`,
      '',
    ]);
  });
  it('in miles with miles set; swims and rows stay in metres', () => {
    const c = planned();
    c.settings.units = { w: 'kg', h: 'cm', d: 'mi', m: 'cm' };
    setup(
      {
        [MON]: {
          cardio: [
            { id: 'u1', act: 'run', km: 10 },
            { id: 'u2', act: 'row', km: 2 },
          ],
        },
      },
      c,
    );
    expect(lines(cardioCsv())).toEqual([
      'date,activity,minutes,distance,unit,instead_of',
      `${MON},Run,,6.2,mi,`,
      `${MON},Row,,2000,m,`,
      '',
    ]);
  });
});

describe('Export lists both', () => {
  it('Habits and Cardio are rows of Download as spreadsheets', () => {
    const page = readFileSync(new URL('../../src/app/views/settings/data.tsx', import.meta.url), 'utf8');
    expect(page).toContain("{ k: 'habits', l: 'Habits' }");
    expect(page).toContain("{ k: 'cardio', l: 'Cardio' }");
  });
});
