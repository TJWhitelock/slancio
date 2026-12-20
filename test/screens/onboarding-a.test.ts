// Onboarding redesign, part A (20 Dec; Fable's review M3 to M5 and M7, the owner's answers and the approved mockups):
// "Turn a day off first" clears, one day-chip control, the page system and progress people can read and hear.
// Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';

type Mod = Record<string, unknown>;
const M: Record<string, Mod> = {};
/** A screen's module, loaded by path (the test build has no JSX of its own). */
const load = async (file: string): Promise<Mod> =>
  (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Mod;
const el = (file: string, name: string, p: Record<string, unknown>) =>
  createElement(M[file]?.[name] as FunctionComponent<Record<string, unknown>>, p);
beforeAll(async () => {
  for (const f of ['views/setup/GymDays.tsx', 'components/sheets/cardio.tsx']) M[f] = await load(f);
});
type SaysFull = (at: { days: number[]; n: number } | null, days: number[], n: number) => boolean;
const saysFull: SaysFull = (...a) => (M['views/setup/GymDays.tsx'] as { saysFull: SaysFull }).saysFull(...a);

describe('M7: "Turn a day off first" clears', () => {
  it('shows only while the days and the number of workouts are as they were when a further day was refused', () => {
    const at = { days: [1, 3, 5], n: 3 };
    expect(saysFull(at, [1, 3, 5], 3)).toBe(true);
    // A day turned off.
    expect(saysFull(at, [1, 3], 3)).toBe(false);
    // The number of workouts changed (the same days on).
    expect(saysFull(at, [1, 3, 5], 4)).toBe(false);
    // The days moved (placed again round a fixed session).
    expect(saysFull(at, [1, 3, 6], 3)).toBe(false);
    expect(saysFull(null, [1, 3, 5], 3)).toBe(false);
  });
});

describe('M3: one day control, letters that wrap, 44px to tap', () => {
  const strip = (h: string): string => h.replace(/\s+/g, ' ');
  const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');
  const css = src('app/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  it('gym days: letters M T W T F S S, each named in full, the workout word on a line under its chip', async () => {
    const h = strip(
      renderToStaticMarkup(
        el('views/setup/GymDays.tsx', 'GymDays', {
          label: 'Gym days',
          days: [1, 3, 5],
          n: 3,
          words: ['Push', 'Pull', 'Legs'],
          onChange: () => {},
        }),
      ),
    );
    expect(h).toContain('class="chips daychips words"');
    const letters = [...h.matchAll(/<button[^>]*><span aria-hidden="true">([A-Z])<\/span><\/button>/g)].map(
      (m) => m[1],
    );
    expect(letters).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect(h).toContain('aria-label="Monday, Push"');
    expect(h).toContain('aria-label="Tuesday"');
    // The word is outside the button, under it.
    expect(h).toMatch(/aria-label="Friday, Legs"[^>]*>.*?<\/button><small aria-hidden="true">Legs<\/small>/);
  });
  it('a session’s day in the editor is a radio group of the letters, "Any day" after them', async () => {
    const h = strip(
      renderToStaticMarkup(
        el('components/sheets/cardio.tsx', 'SessionEditor', {
          taken: new Set([2]),
          pick: { current: () => ({ ok: false, problem: '' }) },
          start: { id: 'c1', day: 6, act: 'run', type: 'easy', mins: 30 },
        }),
      ),
    );
    expect(h).toMatch(/class="chips daychips" role="radiogroup" aria-label="Day"/);
    expect(h).toMatch(/role="radio"[^>]*aria-checked="true"[^>]*aria-label="Saturday">S</);
    expect(h).toMatch(/aria-disabled="true"[^>]*aria-label="Tuesday">T</);
    expect(h).toMatch(/>Any day</);
  });
  it('a walk’s days are pressed letters, then "Every day"', async () => {
    const h = strip(
      renderToStaticMarkup(
        el('components/sheets/cardio.tsx', 'SessionEditor', {
          taken: new Set(),
          extras: true,
          pick: { current: () => ({ ok: false, problem: '' }) },
          startExtra: { id: 'x1', act: 'walk', days: [1, 3], type: 'easy', mins: 30 },
        }),
      ),
    );
    expect(h).toMatch(/class="chips daychips" role="group" aria-labelledby="xs-days"/);
    expect(h).toMatch(/aria-pressed="true" aria-label="Wednesday"><span aria-hidden="true">W</);
    expect(h).toMatch(/class="chip wide" aria-pressed="false">Every day</);
  });
  it('Days you can train and Your week use the same control', () => {
    expect(src('app/views/setup/ExerciseStep.tsx')).toMatch(/<DayChips[\s\S]{0,200}labelledBy=\{`\$\{id\}l`\}/);
    expect(src('app/views/setup/GymDays.tsx')).toContain('<DayChips');
    expect(src('app/views/setup/GymDays.tsx')).not.toContain('DN[');
  });
  it('each letter is a 44px circle; the row wraps rather than running off the side', () => {
    const rule = (sel: string): string =>
      [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter((m) => (m[1] ?? '').split(',').some((s) => s.trim() === sel))
        .map((m) => m[2] ?? '')
        .join(';');
    expect(rule('.daychips')).toContain('flex-wrap:wrap');
    expect(rule('.daychips .chip')).toMatch(/width:var\(--tap\)/);
    expect(rule('.daychips .chip')).toMatch(/height:var\(--tap\)/);
    expect(rule('.daychips .chip.wide')).toContain('width:auto');
  });
});
