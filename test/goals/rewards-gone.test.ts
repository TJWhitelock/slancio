// The rewards, the Advent calendar and its games went on 26 Dec (owner: to be started again later, with nothing of
// them left in the code until then). No page, address, stored field or file of theirs remains.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PAGES, parseHash, TAB_PAGES } from '../../src/app/lib/ui.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));
const files = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });

describe('no rewards, Advent or games', () => {
  it('their files are gone', () => {
    for (const f of [
      'app/lib/rewards.ts',
      'shared/model/rewards.ts',
      'app/views/Advent.tsx',
      'app/components/Games.tsx',
      'app/lib/games',
      'app/lib/seasons.ts',
      'app/lib/logbook.ts',
      'app/lib/logsource.ts',
      'app/views/Logbook.tsx',
    ])
      expect(existsSync(join(SRC, f)), f).toBe(false);
  });
  it('nothing in src names them', () => {
    const hits = files(SRC).flatMap((p) =>
      readFileSync(p, 'utf8')
        .split('\n')
        .filter((l) => /[Aa]dvent|[Rr]eward|[Mm]ilestone|\b[Gg]ames?\b|good weeks|Logbook|logsource/.test(l))
        .map((l) => `${p.slice(SRC.length)}: ${l.trim()}`),
    );
    expect(hits).toEqual([]);
  });
  it('no Advent page or address: #today/advent and a door open nothing, #more/advent the Settings hub', () => {
    expect(Object.hasOwn(PAGES, 'advent')).toBe(false);
    expect(Object.hasOwn(TAB_PAGES, 'advent')).toBe(false);
    expect(parseHash('#today/advent')).toBeNull();
    expect(parseHash('#today/advent/9')).toBeNull();
    expect(parseHash('#advent')).toBeNull();
    expect(parseHash('#more/advent')).toEqual({ settings: true, morePage: null });
  });
  it('the Logbook’s old addresses open nothing of their own', () => {
    expect(parseHash('#you/logbook')).toBeNull();
    expect(parseHash('#progress/logbook')).toBeNull();
    expect(parseHash('#more/logbook')).toEqual({ settings: true, morePage: null });
  });
  it('a plan saved with rewards keeps none of them once cleaned', () => {
    const c = {
      ...defaultCfg(),
      rewards: { weeks: { v: 1, weeks: ['2026-11-30'] }, advent: { v: 1, year: 2026, doors: [1] }, kept: ['x'] },
    };
    const out = cleanCfg(c) as unknown as Record<string, unknown>;
    expect(Object.hasOwn(out, 'rewards')).toBe(false);
    // The rest of the plan is still there.
    expect(out.settings).toBeTruthy();
  });
});
