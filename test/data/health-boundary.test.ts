// Health answers (20 Dec): nothing that judges a day may read them. What they change reaches a day only through the
// existing dated setters, from the day they are saved; so the past never changes when an answer does. This test walks
// the imports of every module that judges days (dated.ts, the plan's history, the dated change, stats, progress, the
// share card's counts) and fails if any of them imports the gates (app/lib/health.ts) or their words, or reads the
// answers themselves (only the data's cleaning, in validate.ts, may touch them).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DATED = [
  'src/app/lib/dated.ts',
  'src/shared/model/history.ts',
  'src/app/lib/changes/dated.ts',
  'src/app/lib/stats.ts',
  'src/app/lib/progress.ts',
  'src/app/lib/weekgrid.ts',
];
/** Every module these import (type-only imports left out: they carry no code). */
function closure(from: string[]): string[] {
  const seen = new Set<string>(),
    todo = from.map((f) => resolve(ROOT, f));
  while (todo.length) {
    const f = todo.pop() as string;
    if (seen.has(f)) continue;
    seen.add(f);
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/(?:^|\n)\s*(import|export)\s+(type\s+)?[^'";]*?['"](\.[^'"]+)['"]/g)) {
      if (m[2]) continue;
      const p = resolve(dirname(f), m[3] as string);
      if (existsSync(p)) todo.push(p);
    }
  }
  return [...seen].map((f) => relative(ROOT, f)).sort();
}

describe('nothing dated reads the health answers', () => {
  const files = closure(DATED);
  it('walks a real import tree', () => {
    expect(files).toContain('src/app/lib/dated.ts');
    expect(files).toContain('src/shared/model/validate.ts');
    expect(files.length).toBeGreaterThan(40);
  });
  it('imports neither the gates nor their words', () => {
    expect(files.filter((f) => /app\/lib\/health(words)?\.ts$/.test(f))).toEqual([]);
  });
  it('reads no answer: only the cleaning touches them', () => {
    const readers = files.filter(
      (f) =>
        !/shared\/model\/(validate|healthanswers|types|carry|merge)\.ts$/.test(f) &&
        /\.health\b|healthanswers/.test(readFileSync(resolve(ROOT, f), 'utf8')),
    );
    expect(readers).toEqual([]);
  });
});
