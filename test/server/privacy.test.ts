// Privacy rule: the app's examples and the tests use made-up names ("Practice Exam", "Subject A"), never anything
// that could be a real person's exam, subjects or address. This fails if a real-looking example creeps back in.
// It reads every file git tracks (source, tests, configs, scripts, docs, workflows), not only src, e2e and test.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const SELF = 'test/server/privacy.test.ts';
/** Files that are not text, and lock files (package names and hashes, nothing written by a person). */
const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|zip|pdf)$/i,
  LOCK = /(^|\/)[^/]*lock\.json$/;
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' })
  .split('\0')
  .filter((p) => p && !BINARY.test(p) && !LOCK.test(p));
const all = tracked.map((p) => ({ p, t: readFileSync(join(ROOT, p), 'utf8') }));
// This file names what it looks for, so it is left out of the searches (its own samples are checked below).
const others = all.filter((f) => f.p !== SELF);

/** An exam's real name, with or without a space, hyphen or "Part" before its number ("SQE1", "SQE 2", "sqe-1",
 *  "SQE Part 1"), or written out in full. */
const EXAM = /\bSQE\s*-?\s*(?:part\s*)?\d\b|\bSolicitors\s+Qualifying\s+Exam/i;
/**
 * Real law subjects, as a subject would be written in a string ("Contract", "Land law", "Trusts"). Only a whole
 * string literal counts, so ordinary words in code and phrases such as "contract lawyer" are not caught.
 */
const SUBJECTS = [
  'Contract',
  'Tort',
  'Torts',
  'Criminal',
  'Land',
  'Property',
  'Trusts',
  'Equity',
  'Wills',
  'Probate',
  'Constitutional',
  'Administrative',
  'Public',
  'Business',
  'Company',
  'Family',
  'Evidence',
  'EU',
  'Dispute resolution',
  'Legal system',
  'Legal services',
  'Solicitors accounts',
  'Criminal practice',
  'Property practice',
  'Ethics and professional conduct',
];
const names = SUBJECTS.map((s) => s.replace(/ /g, '\\s+')).join('|');
/** Written as a subject: capitalised as a whole string ("Contract", "Land law"), or with "law" after it anywhere, in
 *  any case ("e.g. Land law", "<option>Contract law</option>", "Criminal Law and Practice"). "contract lawyer" and a
 *  word in a comment such as `public` are neither. */
const SUBJECT = {
  titled: new RegExp(`(['"\`])\\s*(?:${names})(?:\\s+[Ll]aw)?\\s*\\1`),
  law: new RegExp(`\\b(?:${names})\\s+law\\b`, 'i'),
  test(t: string): boolean {
    return this.titled.test(t) || this.law.test(t);
  },
};
/** Every email-like address in a text. */
const MAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[a-z]{2,}/gi;
/** The push service's own address in the push tests: not a person's. */
const SERVICE = 'pw@fcm.googleapis.com';
const at = (re: { test: (t: string) => boolean }): string[] => others.filter((f) => re.test(f.t)).map((f) => f.p);

describe('privacy: made-up examples only', () => {
  it('reads every tracked text file, configs and docs included, but not lock files', () => {
    expect(all.length).toBeGreaterThan(150);
    expect(tracked).not.toContain('package-lock.json');
    for (const p of ['playwright.config.ts', 'README.md', 'docs/data-model.md', '.github/workflows/ci.yml'])
      expect(tracked, p).toContain(p);
  });
  it('catches the exam however it is written, and real subjects only as whole strings', () => {
    for (const s of [
      'SQE1',
      'sqe 2',
      'SQE-1',
      'an SQE2 mock',
      'SQE Part 1',
      'sqe part2',
      'Solicitors Qualifying Examination',
    ])
      expect(EXAM.test(s), s).toBe(true);
    for (const s of ['SQEX', 'SQE', 'squeeze 1']) expect(EXAM.test(s), s).toBe(false);
    for (const s of [
      "'Contract'",
      '"Land law"',
      '`Trusts`',
      "'contract law'",
      "' Tort '",
      'placeholder="e.g. Land law"',
      '<option>Contract law</option>',
      "'Criminal Law and Practice'",
    ])
      expect(SUBJECT.test(s), s).toBe(true);
    for (const s of ["'contract lawyer'", 'a contract', "'Subject A'", "'property'", '`public`', "'Contracts signed'"])
      expect(SUBJECT.test(s), s).toBe(false);
  });
  it('never names the real exam', () => {
    expect(at(EXAM)).toEqual([]);
  });
  it('never uses a real law subject as a subject', () => {
    expect(at(SUBJECT)).toEqual([]);
  });
  it('uses the made-up examples in the placeholders', () => {
    const t = (f: string): string => readFileSync(join(ROOT, 'src/app', f), 'utf8');
    for (const f of ['components/StudyTimer.tsx', 'components/sheets/settings.tsx'])
      expect(t(f), f).toContain('placeholder="e.g. Subject A"');
    // Phase L5: the exam sheet is the study plans' (sheets/study.tsx), with made-up plan and exam names.
    expect(t('components/sheets/study.tsx')).toContain('placeholder="e.g. Part A"');
    expect(t('components/sheets/study.tsx')).toContain('placeholder="e.g. Spanish"');
    // Phase L2: the exam is asked in Study's own set-up now (L5: Part A, and more exams as Part B).
    expect(t('views/setup/AreaSetup.tsx')).toContain('placeholder="e.g. Part A"');
    expect(t('views/setup/AreaSetup.tsx')).toContain('placeholder="e.g. Part B"');
  });
  it('has nothing that looks like a key, token or account id in the code and tests', () => {
    // Long hex runs (account and database ids) and long base64 runs (tokens and keys). Pinned checksums in configs and
    // scripts are meant to be there, so only src, test and e2e are read. The one exception is RFC 8291's published
    // worked example in the push test (Appendix A's example keys), cut out before the search.
    // (Standard base64 too: with + and /, at least one digit, so code words and paths are not caught.)
    const SECRET =
      /\b(?:[a-f0-9]{32,}|[A-Za-z0-9_-]{40,})\b|(?<![A-Za-z0-9+/_-])(?=[A-Za-z0-9+/]*\d)[A-Za-z0-9+/]{40,}={0,2}/g;
    const rfc = /it\('matches the worked example in RFC 8291'[\s\S]*?\n {2}\}\);\n/;
    const code = others.filter((f) => /^(src|test|e2e)\//.test(f.p));
    expect(code.length).toBeGreaterThan(100);
    const found = code.flatMap((f) =>
      [...(f.p === 'test/server/push.test.ts' ? f.t.replace(rfc, '') : f.t).matchAll(SECRET)].map(
        (m) => `${f.p}: ${m[0]}`,
      ),
    );
    expect(found).toEqual([]);
    // The cut takes only that one test.
    const push = code.find((f) => f.p === 'test/server/push.test.ts')?.t ?? '';
    expect(push.length - push.replace(rfc, '').length).toBeLessThan(2000);
  });
  it('names the recipe import settings, never their values: no account, database or token in its scripts or docs', () => {
    const files = ['docs/recipes-import.md', 'scripts/recipe-import.ts', 'scripts/octopus-recipe-import.sh'];
    for (const p of files) {
      const t = all.find((f) => f.p === p)?.t;
      expect(t, `${p} is tracked`).toBeTruthy();
      const found = [
        ...(t ?? '').matchAll(
          /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\b[a-f0-9]{32,}\b|\b[A-Za-z0-9_-]{40,}\b/gi,
        ),
      ].map((m) => m[0]);
      expect(found, p).toEqual([]);
    }
  });
  it('has only made-up addresses: letters only, at example.com (and the push service)', () => {
    const mails = others.flatMap((f) => [...f.t.matchAll(MAIL)].map((m) => `${f.p}: ${m[0]}`));
    expect(mails.length).toBeGreaterThan(50);
    expect(mails.filter((m) => !/: [a-z]+@example\.com$/i.test(m) && !m.endsWith(`: ${SERVICE}`))).toEqual([]);
  });
});
