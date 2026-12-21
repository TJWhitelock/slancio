// Yoga batch C's words on screen (the agreed rules): no stress, sleep, back, posture, recovery, soreness, prevention or
// detox claims (the one help line saying stretching makes little difference to soreness is the research's own, agreed
// for "What stretching does"); nothing called required; no "safe"; no referral lines; never "missed"; no nudges; no
// "This hurts" (removed, 21 Dec). Reads the screens' source with the comments taken out.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = (p: string): string =>
  readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
    .replace(/\{\s*\}/g, '');
const screens = (): string =>
  [
    src('src/app/components/sheets/stretch.tsx'),
    src('src/shared/content/stretch.ts'),
    src('src/app/lib/stretch.ts'),
    src('src/app/views/settings/areas.tsx'),
  ].join('\n');
/** What a person can read: string literals and JSX text, not the code around them. */
const words = (): string =>
  [...screens().matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`|(?<!=)>([^<>{}]+)</g)]
    .map((m) => m[1] ?? m[2] ?? m[3] ?? m[4] ?? '')
    .join('\n')
    .replace('It makes little difference to soreness.', '');

describe("Stretch's words", () => {
  it('says what it is for and that it is optional, and the agreed help lines', () => {
    const s = words();
    expect(s).toContain('For flexibility. Optional.');
    expect(s).toContain('Stretching builds range.');
    expect(src('src/app/components/sheets/stretch.tsx')).toContain('It makes little difference to soreness.');
  });
  it('makes no claims and calls nothing required or safe', () => {
    expect(words()).not.toMatch(
      /stress|sleep|posture|recover|sore|prevent|detox|cure|heal|anxiety|injur|\bback\b(?! to)|required|essential|must|don.t skip|cool-down|you should|\btight|safe|loosen|relax|improve|benefit|boost/i,
    );
  });
  it('has no referral lines, never says "missed", no nudges, no "This hurts"', () => {
    const s = words();
    expect(s).not.toMatch(/\bGP\b|doctor|physio|helpline|NHS|speak to|talk to|see a /i);
    expect(s).not.toMatch(/missed|nudge|streak|in a row|don.t forget|this hurts/i);
  });
  it('adds nothing to Today', () => {
    const today = ['src/app/views/Today.tsx', 'src/app/views/today/Habits.tsx', 'src/app/views/today/Timeline.tsx']
      .map(src)
      .join('\n');
    expect(today).not.toMatch(/stretch\.tsx|stretchEnd|stretchTick|StretchStep/);
  });
});
