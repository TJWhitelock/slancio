// The kitchen's recipes stay in the private kitchen repo: they reach the app only through the import job, never
// through this public repo. This fails if anything git tracks here looks like real recipe content: a real brief code
// (k1-lun-..., k2-bf-..., or a moderate-protein one, mp-bf-...), a CoFID food code in JSON ("13-669"), or the kitchen's recipe file hashes (that field name).
// The made-up test recipes (test/recipes/fixtures/recipes/test-bowl-*.json) use codes t-* ("t-basic-01") and foods
// "F-A", "F-B"..., which none of these match.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const SELF = 'test/server/no-recipe-content.test.ts';
const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|zip|pdf)$/i,
  LOCK = /(^|\/)[^/]*lock\.json$/;
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' })
  .split('\0')
  .filter((p) => p && p !== SELF && !BINARY.test(p) && !LOCK.test(p));
const files = tracked.map((p) => ({ p, t: readFileSync(join(ROOT, p), 'utf8') }));

/** A kitchen brief code: k and the batch number (or mp, moderate protein), the meal (bf, lun, din, snk or shk), then
 *  the rest. */
const BRIEF_CODE = /\b(?:k\d+|mp)-(?:bf|lun|din|snk|shk)-/;
/** A CoFID food code as a JSON string: two digits, a hyphen, three or four digits. */
const COFID_CODE = /"\d{2}-\d{3,4}"/;
/** The field the kitchen repo uses for a recipe file's hash (written in two parts so this file doesn't match it). */
const RECIPE_HASH = new RegExp(['recipe', 'sha256'].join('_'));

const found = (re: RegExp, only?: RegExp): string[] =>
  files.filter((f) => (!only || only.test(f.p)) && re.test(f.t)).map((f) => f.p);

describe('no real recipe content in the public repo', () => {
  it('reads the files git tracks, including the made-up recipe fixtures', () => {
    expect(files.length).toBeGreaterThan(300);
    expect(tracked).toContain('test/recipes/export/made-up-export.json');
  });

  it('catches what it is meant to catch', () => {
    for (const s of [
      'k1-lun-fi-02',
      'k2-bf-ve-01',
      'k12-shk-03',
      'k3-snk-x',
      'k1-din-me-04',
      'mp-snk-vn-01',
      'mp-bf-vg-02',
    ])
      expect(BRIEF_CODE.test(s), s).toBe(true);
    for (const s of ['t-basic-01', 'kit-lun-1', 'k-bf-01', 'week1-lun-', 't-modsnack-01', 'temp-bf-01'])
      expect(BRIEF_CODE.test(s), s).toBe(false);
    expect(COFID_CODE.test('{"cofid": "13-669"}')).toBe(true);
    expect(COFID_CODE.test('{"code": "17-1234"}')).toBe(true);
    expect(COFID_CODE.test('{"code": "F-A", "date": "2026-12-20"}')).toBe(false);
    expect(RECIPE_HASH.test(`{"${['recipe', 'sha256'].join('_')}": "x"}`)).toBe(true);
  });

  it('has no real brief codes', () => {
    expect(found(BRIEF_CODE)).toEqual([]);
  });

  it('has no CoFID food codes in JSON', () => {
    expect(found(COFID_CODE, /\.jsonc?$/)).toEqual([]);
  });

  it("has none of the kitchen's recipe file hashes", () => {
    expect(found(RECIPE_HASH)).toEqual([]);
  });
});
