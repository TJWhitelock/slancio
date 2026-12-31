// "Lose fat, build muscle" as a training Main aim (Tom, 01:38): set-up's Your training and Settings › Exercise offer it
// beside Get stronger, Build muscle, General fitness and Help with a sport. It trains exactly as Build muscle does (the
// exercise research, 4.3.4: muscle and recomposition share the weekly sets, the 6 to 12 reps and the rest), it is kept
// wherever a training aim is cleaned, and Your weight says when its own "Lose fat, build muscle" matches it, never
// picking it. Made-up people only.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import * as F from '../../src/app/lib/flow.ts';
import { aimMatchLine } from '../../src/app/lib/noloss.ts';
import { cleanChoice } from '../../src/shared/model/exercise.ts';
import type { Level } from '../../src/shared/model/library.ts';
import { bwScheme, buildSplit, SPLIT_KEYS, scheme } from '../../src/shared/model/splits.ts';
import { cleanAnswers, weeklySetsLine } from '../../src/shared/model/trainer.ts';
import { cleanDay } from '../../src/shared/model/validate.ts';
import { useDocs as useDocsFresh } from '../fixtures.ts';
import { firstRun, freshEach } from '../setupd/helpers.ts';

freshEach();
const LEVELS: Level[] = ['new', 'back', 'some', 'experienced'];

describe('Lose fat, build muscle trains as Build muscle', () => {
  it('every split at every level is built exactly as for Build muscle: exercises, sets, reps and rest', () => {
    for (const id of SPLIT_KEYS)
      for (const level of LEVELS)
        for (const place of ['gym', 'home'] as const)
          expect(buildSplit(id, { aim: 'recomp', level, place }), `${id} ${level} ${place}`).toEqual(
            buildSplit(id, { aim: 'muscle', level, place }),
          );
  });
  it('a lift’s scheme and a bodyweight lift’s are Build muscle’s', () => {
    for (const level of LEVELS)
      for (const role of ['main', 'hyp', 'acc'] as const)
        expect(scheme(role, 3, 'recomp', level)).toEqual(scheme(role, 3, 'muscle', level));
    expect(bwScheme('pushup', 3, 'recomp', 'some')).toEqual(bwScheme('pushup', 3, 'muscle', 'some'));
  });
  it('the weekly sets line is Build muscle’s', () => {
    for (const level of LEVELS)
      expect(weeklySetsLine({ level, aim: 'recomp' })).toBe(weeklySetsLine({ level, aim: 'muscle' }));
  });
});

describe('the aim is kept wherever a training aim is cleaned', () => {
  it('trainer answers, the split chosen, a day’s home version and set-up’s draft keep it', () => {
    expect(cleanAnswers({ aim: 'recomp' }).aim).toBe('recomp');
    expect(cleanChoice({ id: 'fb3', from: '2026-12-28', aim: 'recomp' })?.aim).toBe('recomp');
    expect(
      cleanDay({ gym: { choice: 'x', home: true, homeKit: ['dumbbells'], homeAs: { aim: 'recomp' } } })?.gym?.homeAs,
    ).toEqual({ aim: 'recomp' });
    firstRun();
    F.keepDraft('exercise', { ...F.exDraft(), aim: 'recomp' });
    F._resetFlowForTest();
    expect(F.draftOf('exercise').aim).toBe('recomp');
  });
  it('set-up and Settings › Exercise list it, with one line in set-up', () => {
    const setup = readFileSync(new URL('../../src/app/views/setup/ExerciseParts.tsx', import.meta.url), 'utf8'),
      settings = readFileSync(new URL('../../src/app/views/settings/trainer.tsx', import.meta.url), 'utf8');
    expect(setup).toMatch(/\{ v: 'recomp', l: 'Lose fat, build muscle', meta: '[^']+' \}/);
    expect(settings).toContain("{ v: 'recomp', l: 'Lose fat, build muscle' }");
  });
});

describe('Your weight says when its Lose fat, build muscle matches the training aim', () => {
  it('only with the training aim Lose fat, build muscle, and only where Your weight offers it', () => {
    useDocsFresh({}, (c) => {
      c.trainer = { aim: 'recomp' };
    });
    expect(aimMatchLine(true)).toBe('Lose fat, build muscle matches your training aim.');
    // Not offered (not lifting, or Moderate protein on): nothing said.
    expect(aimMatchLine(false)).toBeNull();
    cfg().trainer = { aim: 'muscle' };
    expect(aimMatchLine(true)).toBeNull();
  });
});
