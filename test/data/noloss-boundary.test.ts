// Nothing that judges a day reads "no loss target" (app/lib/noloss.ts): a protection on what is offered and typed,
// and a target raised from today through the dated setter, never on days gone by. This test walks the imports of
// every module that judges days (dated.ts, the plan's history, the dated change, stats, progress, the share card's
// counts) and fails if any of them imports noloss.ts.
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

describe('nothing dated reads no loss target', () => {
  const files = closure(DATED);
  it('walks a real import tree', () => {
    expect(files).toContain('src/app/lib/dated.ts');
    expect(files).toContain('src/shared/model/validate.ts');
    expect(files.length).toBeGreaterThan(40);
  });
  it('does not import "no loss target"', () => {
    expect(files.filter((f) => /app\/lib\/noloss\.ts$/.test(f))).toEqual([]);
  });
});
