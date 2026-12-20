// Yoga batch B's words on screen (the agreed rules): no claims about what a practice does, no referral lines, never
// "missed", no nudges, no streaks or counts of days not done, no sound files, and nothing new on Today but the
// habit's own menu. Reads the screens' source with the comments taken out.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = (p: string): string =>
  readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
    .replace(/\{\s*\}/g, '');
const screens = (): string =>
  [
    src('src/app/components/sheets/meditate.tsx'),
    src('src/shared/content/meditate.ts'),
    // The pause's toast.
    /export function pauseHabit[\s\S]*?\n}/.exec(src('src/app/lib/actions.ts'))?.[0] ?? '',
  ].join('\n');
/** What a person can read: string literals and JSX text, not the code around them. */
const words = (): string =>
  [...screens().matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`|(?<!=)>([^<>{}]+)</g)]
    .map((m) => m[1] ?? m[2] ?? m[3] ?? m[4] ?? '')
    .join('\n');

describe("Meditate's words", () => {
  it('makes no claims', () => {
    expect(words()).toContain('Not for me right now');
    expect(words()).not.toMatch(
      /\bbed\b|stress|sleep|anxiety|anxious|cure|heal|detox|therap|treatment|recover|calm(?!ly)|relax|reduce|improve|benefit|boost|focus|mindfulness will|clear your mind|empty your mind|proven|science|should feel|resilien|nervous system|heart rate|well done/i,
    );
  });
  it('has no referral lines, never says "missed", and no nudges or streaks', () => {
    const s = words();
    expect(s).not.toMatch(/\bGP\b|doctor|physio|helpline|\b999\b|\b111\b|NHS|speak to|talk to|see a /i);
    expect(s).not.toMatch(/missed|nudge|streak|in a row|days? not done|don.t forget|still to do/i);
  });
  it('plays no sound file: the one tone is made on the phone', () => {
    const s = screens();
    expect(s).not.toMatch(/\.(mp3|wav|ogg|m4a|aac)\b|new Audio\(|<audio/i);
    expect(s).toMatch(/createOscillator/);
  });
  it('adds nothing to Today but the habit menu', () => {
    const today = ['src/app/views/Today.tsx', 'src/app/views/today/Habits.tsx'].map(src).join('\n');
    expect(today).not.toMatch(/meditate\.tsx|TECHNIQUES|Practice/);
    expect(src('src/app/views/today/Habits.tsx')).toMatch(/k: 'habitMenu'/);
  });
});
