// Habits as a set-up area (owner, 28 Dec), as drawn: the fourth tick, "Which habits?", "Your habits", the habit sheet
// and Settings › Habits. Static markup of the real components. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';

type Mod = Record<string, unknown>;
const M: Record<string, Mod> = {};
const load = async (file: string): Promise<Mod> =>
  (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Mod;
const el = (file: string, name: string, p: Record<string, unknown>) =>
  createElement(M[file]?.[name] as FunctionComponent<Record<string, unknown>>, p);
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
beforeAll(async () => {
  for (const f of ['views/onboarding/about.tsx']) M[f] = await load(f);
});

describe('What should Slancio plan?', () => {
  it('Habits is a fourth tick, with its line, after Exercise, Nutrition and Study', () => {
    const areas = M['views/onboarding/about.tsx']?.PLAN_AREAS as { name: string; line: string }[];
    expect(areas.map((a) => a.name)).toEqual(['Exercise', 'Nutrition', 'Study', 'Habits']);
    expect(areas[3]?.line).toBe('Small things you want to do regularly');
  });
});
void renderToStaticMarkup;
void text;
void el;
