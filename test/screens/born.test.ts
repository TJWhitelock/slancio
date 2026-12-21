// Month and year of birth (owner, 17 Dec): asked once in About you (under Sex), set once, shown in Settings › Your
// data; the calculator works the age out from it and asks it only for a plan made before it was asked. Made-up people.
import { describe, expect, it } from 'vitest';
import { ageFrom, bornText, bornYears } from '../../src/app/lib/born.ts';
import { setBorn } from '../../src/app/lib/changes/plan.ts';
import { profileText, restoreFrom } from '../../src/app/lib/changes/files.ts';
import { keptOf } from '../../src/app/lib/setup.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, firstRunProblem, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { FMT, unknownTo } from '../../src/shared/model/carry.ts';
import { cleanBorn, cleanCfg } from '../../src/shared/model/validate.ts';
import { useDocs } from '../fixtures.ts';

const NONE = { exercise: false, diet: false, study: false, planner: false };
const run = (o: Partial<FirstRun> = {}): FirstRun => ({
  first: 'Robin',
  last: 'Kerr',
  handle: '',
  sex: 'female',
  born: '1996-03',
  areas: { ...NONE, diet: true },
  pic: null,
  ...o,
});
const deps = {
  saveProfile: async () => true as const,
  savePic: async () => true as const,
  makePic: async () => null,
};

describe('the age from a month and year of birth', () => {
  it('counts a birthday from the first of its month', () => {
    expect(ageFrom('1996-03', '2026-02-28')).toBe(29);
    expect(ageFrom('1996-03', '2026-03-01')).toBe(30);
    expect(ageFrom('1996-12', '2026-12-17')).toBe(30);
    expect(bornText('1996-03')).toBe('March 1996');
  });
  it('offers the years from 100 to 13 years ago, oldest first', () => {
    const y = bornYears('2026-12-17');
    expect([y[0], y.at(-1), y.length]).toEqual([1926, 2013, 88]);
  });
  it('keeps "YYYY-MM" from 1900 to the end of next year (a clock behind never drops it), and nothing else', () => {
    const now = new Date('2026-12-17T12:00:00Z');
    expect(cleanBorn('1996-03', now)).toBe('1996-03');
    expect(cleanBorn('2027-12', now)).toBe('2027-12');
    for (const bad of ['2028-01', '1899-12', '1996-13', '1996-3', '1996-03-01', 1996, null])
      expect(cleanBorn(bad, now), String(bad)).toBeNull();
  });
});

describe('About you asks it, once', () => {
  it('is needed, after sex', () => {
    expect(firstRunProblem(run({ born: '' }), false)).toEqual({
      field: 'born',
      why: 'Choose your month and year of birth',
    });
    expect(firstRunProblem(run({ sex: '', born: '' }), false)?.field).toBe('sex');
    expect(firstRunProblem(run(), false)).toBeNull();
  });
  it('is kept with the plan, survives cleaning and is carried for older apps', async () => {
    _setDocsForTest({});
    expect(await finishFirstRun(run(), false, deps)).toBe(true);
    expect(cfg().settings.born).toBe('1996-03');
    expect(cleanCfg(cfg()).settings.born).toBe('1996-03');
    expect(FMT).toBe(24);
    expect(unknownTo('cfg', 17)).toContain('born');
  });
  it('is set once: a later set changes nothing', () => {
    useDocs({}, (c) => {
      c.settings.born = '1996-03';
    });
    setBorn('1990-01');
    expect(cfg().settings.born).toBe('1996-03');
  });
});

describe('the calculator', () => {
  it('works the age out from it, and does not ask', () => {
    useDocs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.born = '1996-03';
    });
    const d = F.dietDraft();
    expect(d.born).toBe('1996-03');
    expect(d.age).toBe(ageFrom('1996-03', new Date().toISOString().slice(0, 10)));
  });
  it('for a plan made before it was asked: asks it, and keeps it with the targets', () => {
    useDocs({}, (c) => {
      c.settings.sex = 'female';
      delete c.settings.born;
    });
    const d = {
      ...F.dietDraft(),
      diet: 'any' as const,
      allergens: [],
      food: 'mfp' as const,
      targets: 'calc' as const,
      height: 165,
      weight: 62,
      day: 'sit' as const,
      sessions: 1 as const,
      aim: 'keep' as const,
      weigh: 'never' as const,
      keep: true,
    };
    expect(d.age).toBeNull();
    expect(F.dietProblem(d)).toBe('Choose your month and year of birth');
    const born = { ...d, born: '1996-03', age: ageFrom('1996-03', new Date().toISOString().slice(0, 10)) };
    expect(F.dietProblem(born)).toBeNull();
    expect(F.saveArea('diet', born)).toBeNull();
    expect(cfg().settings.born).toBe('1996-03');
  });
});

describe('privacy and the kept answers', () => {
  it('a profile file made for someone else carries no birth date, and loading one never replaces yours', () => {
    useDocs({}, (c) => {
      c.settings.born = '1996-03';
      c.settings.calc = { born: 1996, height: 165, weight: 62, day: 'sit', sessions: 1, aim: 'keep' };
    });
    const file = profileText('2026-12-17');
    expect(file).not.toContain('1996-03');
    expect(JSON.parse(file).docs.cfg.data.settings.calc).toBeUndefined();
    useDocs({}, (c) => {
      c.settings.born = '1988-11';
    });
    const other = JSON.parse(file);
    other.docs.cfg.data.settings.born = '2001-01';
    expect(restoreFrom(JSON.stringify(other), '2026-12-17').ok).toBe(true);
    expect(cfg().settings.born).toBe('1988-11');
  });
  it('the kept year comes from the month and year of birth, never one out', () => {
    const b = {
      sex: 'female' as const,
      age: 29,
      height: 165,
      weight: 62,
      day: 'sit' as const,
      sessions: 1 as const,
      aim: 'keep' as const,
    };
    // Born March 1997, in January 2027: 29, and the year kept is 1997 (not 2027 - 29 = 1998).
    expect(keptOf(b, 2027, '1997-03')?.born).toBe(1997);
  });
});
