// Ranked list 14 (17 Dec, the habits research): habits are kept by cues, not by praise or tallies. Every word the
// habit screens can show is held to that: no praise, no streaks, no "!", no pressure. Guards the wording from here on.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Every file that writes a habit line, or the habit part of a larger one (from `from` to `to`). */
const FILES: { f: string; from?: string; to?: string }[] = [
  { f: 'src/app/lib/habits.ts' },
  { f: 'src/app/components/sheets/habit.tsx' },
  { f: 'src/app/views/today/Habits.tsx' },
  { f: 'src/app/views/settings/areas.tsx' },
  { f: 'src/app/views/settings/look.tsx' },
  { f: 'src/app/views/today/Hero.tsx' },
  { f: 'src/app/lib/habitstarts.ts' },
  { f: 'src/app/views/setup/HabitsSetup.tsx' },
  { f: 'src/app/components/HabitRows.tsx' },
  { f: 'src/app/lib/flow.ts', from: '/* ---------- habits (owner, 28 Dec', to: '/* ---------- drafts' },
];
const NEVER = [
  /well done|great (job|work)|nice (one|work)|good (job|going)|amazing|awesome|brilliant|fantastic|excellent|impressive|superb|proud|congrat|way to go|you did it|keep (it up|going)|on a roll|crushing|nailed|champion/i,
  /streak|in a row|consecutive|days running|perfect (week|day)|personal best|\bbest\b|longest|\brecords?\b/i,
  /missed|missing|skipp|failed|slipp|lapsed|don[’']?t forget|you haven[’']?t|don[’']?t lose|last chance|behind|overdue|off track|on track/i,
  /!(?!=)/,
  /🔥|🎉|⭐|🏆|💪|👏/u,
];

/** The words a file can show: its string literals and JSX text (also text on a line of its own), comments left out. */
function shown(src: string): string[] {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
  const lits = [...code.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map(
    (m) => m[1] ?? m[2] ?? m[3] ?? '',
  );
  const jsx = [...code.replace(/\s*\n\s*/g, ' ').matchAll(/(?<!=)>\s*([^<>{}]*[A-Za-z][^<>{}]*?)\s*</g)]
    .map((m) => m[1] ?? '')
    // An arrow or a comparison between `>` and `<` is code, not text.
    .filter((t) => !/[=;]|&&|\|\|/.test(t));
  // Import paths, class names and keys are code, not words: only text with a space or a capital is kept.
  return [...lits, ...jsx].filter((s) => /[A-Za-z]/.test(s) && (/\s/.test(s.trim()) || /^[A-Z]/.test(s.trim())));
}
function part(f: string, from?: string, to?: string): string {
  const all = readFileSync(f, 'utf8'),
    i = from ? all.indexOf(from) : 0,
    j = to ? all.indexOf(to, i) : all.length;
  if (i < 0 || j < 0) throw new Error(`${f}: ${from} … ${to} not found`);
  return all.slice(i, j);
}

describe('habit words (ranked list 14)', () => {
  for (const { f, from, to } of FILES)
    it(`${f} shows no praise, streaks or pressure`, () => {
      const words = shown(part(f, from, to));
      expect(words.length).toBeGreaterThan(0);
      for (const w of words) for (const re of NEVER) expect(w, `${f}: "${w}"`).not.toMatch(re);
    });
  it('the check itself catches praise', () => {
    const caught = (src: string): boolean => shown(src).some((w) => NEVER.some((re) => re.test(w)));
    expect(caught(`const t = 'Well done, 5 in a row';`)).toBe(true);
    expect(caught(`const j = <p>Great job</p>;`)).toBe(true);
    // Words the formatter puts on a line of their own (review).
    expect(caught(`const j = (\n  <button>\n    Keep it up\n  </button>\n);`)).toBe(true);
    // Code is not words: a != in a template, an import path.
    const tpl = ['const k = `$', "{a !== b ? 'On' : 'Off'}`;"].join('');
    expect(caught(`${tpl}\nimport x from './records.ts';`)).toBe(false);
  });
});
