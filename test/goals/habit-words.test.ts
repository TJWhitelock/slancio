// Ranked list 14 (17 Dec, the habits research): habits are kept by cues, not by praise or tallies. Every word the
// habit screens can show is held to that: no praise, no streaks, no "!", no pressure. Guards the wording from here on.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FILES = [
  'src/app/lib/habits.ts',
  'src/app/components/sheets/habit.tsx',
  'src/app/views/today/Habits.tsx',
  'src/app/views/settings/areas.tsx',
];
const NEVER = [
  /well done|great (job|work)|nice (one|work)|good job|amazing|awesome|brilliant|fantastic|proud|keep it up|on a roll|crushing|nailed/i,
  /streak|in a row|perfect (week|day)|personal best|record/i,
  /missed|don[’']?t forget|you haven[’']?t|don[’']?t lose|last chance|behind|overdue/i,
  /!/,
  /🔥|🎉|⭐|🏆|💪|👏/u,
];

/** The words a file can show: its string literals and JSX text, with comments left out. */
function shown(src: string): string[] {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const lits = [...code.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map(
    (m) => m[1] ?? m[2] ?? m[3] ?? '',
  );
  const jsx = [...code.matchAll(/>([^<>{}\n]*[A-Za-z][^<>{}\n]*)</g)].map((m) => m[1] ?? '');
  // Import paths, class names and keys are code, not words: only text with a space or a capital is kept.
  return [...lits, ...jsx].filter((s) => /[A-Za-z]/.test(s) && (/\s/.test(s.trim()) || /^[A-Z]/.test(s.trim())));
}

describe('habit words (ranked list 14)', () => {
  for (const f of FILES)
    it(`${f} shows no praise, streaks or pressure`, () => {
      const words = shown(readFileSync(f, 'utf8'));
      expect(words.length).toBeGreaterThan(0);
      for (const w of words) for (const re of NEVER) expect(w, `${f}: "${w}"`).not.toMatch(re);
    });
  it('the check itself catches praise', () => {
    const bad = shown(`const t = 'Well done, 5 in a row';\nconst j = <p>Great job</p>;`);
    expect(bad.some((w) => NEVER.some((re) => re.test(w)))).toBe(true);
  });
});
