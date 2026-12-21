// Running wording (R36, R11, S6 6.12; fixes from planning and reviews, 19 Dec): the big-jump line says the usual next
// step, and no running string says safe, safer or safely, injury, prevent, protect, missed or couch to 5k.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { bigJump } from '../../src/shared/model/cardiocards.ts';

const FILES = [
  'shared/model/cardio.ts',
  'shared/model/cardiocards.ts',
  'shared/model/runwalk.ts',
  'shared/model/goalplan.ts',
  'shared/model/backcard.ts',
  'app/lib/cardiowords.ts',
  'app/views/train/Cardio.tsx',
  'app/components/sheets/cardio.tsx',
  'app/lib/flow.ts',
  'app/views/setup/Flow.tsx',
  'app/views/setup/ExerciseStep.tsx',
  'app/views/setup/DietStep.tsx',
  'app/views/setup/StudyStep.tsx',
  'app/views/setup/WeekStep.tsx',
  'app/views/setup/parts.tsx',
];
/** The file without its comments (what can reach the screen is left). */
const code = (p: string): string =>
  readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const BANNED = /\bsafe(r|ly)?\b|injur|\bprevent\b|\bprotect|\bmissed\b|couch to 5k/i;

describe('running words', () => {
  it('the big jump says the usual next step, never "safer"', () => {
    expect(bigJump('5.5 km')).toBe(
      'This is a big jump from your longest recent session. The usual next step is 5.5 km.',
    );
  });
  it.each(FILES)('%s says none of the banned words', (f) => {
    const hit = code(f).match(BANNED);
    expect(hit?.[0] ?? null).toBeNull();
  });
});
