// Festive mode (owner, 15 Dec; Fable's review): a December-only switch, on by default, ending 31 Dec; pine buttons,
// cranberry only in decoration; one removable folder. Made-up people only.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import * as files from '../../src/app/lib/changes/files.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { festiveLine, festiveMonth, festiveOn } from '../../src/app/festive/festive.ts';
import { carryForward, unknownTo } from '../../src/shared/model/carry.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

describe('when it shows', () => {
  beforeEach(() => useDocs());
  it('only in December, 1st to 31st', () => {
    expect(['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01'].map(festiveMonth)).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });
  it('on by default in December; off stays off; next December remembers', () => {
    expect(festiveOn('2026-12-15')).toBe(true);
    expect(festiveOn('2027-01-01')).toBe(false);
    A.setFestive(false);
    expect(festiveOn('2026-12-15')).toBe(false);
    expect(festiveOn('2027-12-01')).toBe(false);
    A.setFestive(true);
    expect(festiveOn('2027-12-01')).toBe(true);
  });
  it('starts off for someone who had switched Seasonal fun off (Fable S1); an explicit choice wins', () => {
    useDocs({}, (c) => {
      c.settings.show.seasonal = false;
    });
    expect(festiveOn('2026-12-15')).toBe(false);
    A.setFestive(true);
    expect(festiveOn('2026-12-15')).toBe(true);
  });
});

describe('the countdown line', () => {
  it('counts to Christmas, says Christmas Eve and Merry Christmas, then nothing', () => {
    expect(festiveLine('2026-12-01')).toBe('24 days to Christmas');
    expect(festiveLine('2026-12-23')).toBe('2 days to Christmas');
    expect(festiveLine('2026-12-24')).toBe('Christmas Eve');
    expect(festiveLine('2026-12-25')).toBe('Merry Christmas');
    expect(festiveLine('2026-12-26')).toBeNull();
    expect(festiveLine('2027-01-02')).toBeNull();
  });
});

describe('stored', () => {
  beforeEach(() => useDocs());
  it('keeps true or false, drops anything else', () => {
    for (const v of [true, false])
      expect(cleanCfg({ ...cfg(), settings: { ...cfg().settings, festive: v } }).settings.festive).toBe(v);
    for (const v of ['yes', 1, null])
      expect('festive' in cleanCfg({ ...cfg(), settings: { ...cfg().settings, festive: v as never } }).settings).toBe(
        false,
      );
  });
  it('is kept over an older app’s save (format 12 and below), and is never in a profile file', () => {
    A.setFestive(false);
    const stored = cfg(),
      old = JSON.parse(JSON.stringify(stored)) as Cfg;
    delete old.settings.festive;
    expect(cleanCfg(carryForward('cfg', old, stored, unknownTo('cfg', 12)) as Cfg).settings.festive).toBe(false);
    const prof = JSON.parse(files.profileText('2026-12-15')) as { docs: { cfg: { data: Cfg } } };
    expect('festive' in prof.docs.cfg.data.settings).toBe(false);
  });
});

describe('one removable block, no motion', () => {
  const css = readFileSync(new URL('../../src/app/festive/festive.css', import.meta.url), 'utf8');
  it('has no animation or transition', () => {
    expect(css).not.toMatch(/animation|transition/);
  });
  it('is keyed on the festive attribute, with pictures as real files (the CSP blocks data: images)', () => {
    for (const rule of css.split('}').filter((r) => r.trim() && !r.trim().startsWith('/*')))
      expect(rule.replace(/\/\*[\s\S]*?\*\//g, '').trim()).toMatch(/^\[data-season="festive"\]|^@media/);
    expect(css).not.toMatch(/data:image/);
  });
});

describe('making a profile file', () => {
  it('changes nothing in the plan in use (the file gets its own copy)', () => {
    useDocs({}, (c) => {
      c.settings.name = 'Sam';
      c.settings.sex = 'female';
      c.settings.festive = false;
    });
    files.profileText('2026-12-15');
    expect([cfg().settings.name, cfg().settings.sex, cfg().settings.festive]).toEqual(['Sam', 'female', false]);
  });
});
