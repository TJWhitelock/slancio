// Race plans 6a, B4 (owner, 21 Dec, Recommended): a goal plan's long run or hard session on a day with a gym session
// says "Run first today. Lift later, 6 hours or more apart." on its sheet, and never on Today. Made-up data only.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KEY_RUN_LINE, keyRunLine } from '../../src/app/lib/cardiowords.ts';

describe('B4: the key-run line', () => {
  it('the owner’s words', () => {
    expect(KEY_RUN_LINE).toBe('Run first today. Lift later, 6 hours or more apart.');
  });
  it('a goal plan’s long run or hard session on a gym day', () => {
    expect(keyRunLine({ id: 'g6', act: 'run', type: 'long', key: true }, true)).toBe(KEY_RUN_LINE);
    expect(keyRunLine({ id: 'g2', act: 'run', type: 'tempo', key: true }, true)).toBe(KEY_RUN_LINE);
    expect(keyRunLine({ id: 'g2', act: 'run', type: 'intervals', key: true }, true)).toBe(KEY_RUN_LINE);
  });
  it('none for an easy run, the race, another plan’s run, or a day with no gym', () => {
    expect(keyRunLine({ id: 'g4', act: 'run', type: 'easy', key: false }, true)).toBeNull();
    expect(keyRunLine({ id: 'race', act: 'run', type: 'long', key: true }, true)).toBeNull();
    expect(keyRunLine({ id: 's6', act: 'run', type: 'long', key: true }, true)).toBeNull();
    expect(keyRunLine({ id: 'g6', act: 'run', type: 'long', key: true }, false)).toBeNull();
  });
  it('never on Today: nothing under views/today or Today.tsx reads it', () => {
    const dir = fileURLToPath(new URL('../../src/app/views/today/', import.meta.url)),
      files = [
        ...readdirSync(dir).map((f) => `${dir}${f}`),
        fileURLToPath(new URL('../../src/app/views/Today.tsx', import.meta.url)),
      ];
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(/keyRunLine|KEY_RUN_LINE|Lift later/);
  });
});
