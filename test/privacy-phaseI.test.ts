// Phase I files hold no real personal data: the only email addresses allowed are at reserved test domains. It scans a
// fixed list of Phase I files only, so it never trips over the rest of the repo.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const FILES = [
  'src/app/lib/planchange.ts',
  'src/app/lib/weekplan.ts',
  'src/app/lib/mealweek.ts',
  'src/app/lib/history.ts',
  'src/shared/model/history.ts',
  'src/shared/model/ideas.ts',
  'test/legacy.ts',
  'test/integrate-phaseI.test.ts',
  'test/meals.test.ts',
  'src/app/lib/dated.ts',
  'test/weekplan.test.ts',
  'test/mealweek.test.ts',
  'test/property.test.ts',
  'test/model.test.ts',
  'test/round3.test.ts',
  'test/dated.test.ts',
  'test/compact.test.ts',
  'test/timeline.test.ts',
  'test/privacy-phaseI.test.ts',
  'test/review-phaseI.test.ts',
  'test/review-phaseI-r4.test.ts',
  'test/sync.test.ts',
  'test/integrate-phaseK.test.ts',
  'test/past-figures.test.ts',
  'test/review-phaseK-r2.test.ts',
  'test/merge-fuzz-phaseK.test.ts',
  // Phase L5: study plans, built on the dated plan history.
  'test/studyplans.test.ts',
  'test/studyplans-r1.test.ts',
  'test/studyplans-r2.test.ts',
  'test/studyplans-sync.test.ts',
  'src/shared/model/studyplans.ts',
  'src/app/lib/studyplans.ts',
  'src/app/lib/studylog.ts',
  'src/app/lib/changes/study.ts',
  'src/app/lib/planner.ts',
  'src/app/lib/workplan.ts',
  'src/shared/model/work.ts',
  'test/diet-phaseL6.test.ts',
  'test/mealtimes-phaseL6.test.ts',
  'test/review-L6-r1.test.ts',
  // The L4-L6 integration: one protection against older apps, and the parts working together.
  'test/carry-L456.test.ts',
  'test/integrate-L456.test.ts',
  // Phase L2.
  'test/setup-L2.test.ts',
  // Phase L3.
  'test/planner-L3.test.ts',
  // The screens merge's fixes.
  'test/screens-fixes.test.ts',
  // Screens review r1's fixes.
  'test/screens-r1.test.ts',
  // Phase L6 screens.
  'test/dietui-L6.test.ts',
  // Social, stage 2: the weekly card, built with the dated readers.
  'test/social2-app.test.ts',
  'src/app/lib/sharecard.ts',
];
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Domains reserved for examples and tests (RFC 2606 and RFC 6761), in any case. */
const RESERVED = /@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|[\w-]+\.(?:test|example|invalid|localhost))$/i;
const realEmails = (text: string): string[] => (text.match(EMAIL) ?? []).filter((m) => !RESERVED.test(m));

describe('no real personal data in the Phase I files', () => {
  it('tells test addresses from real ones', () => {
    // Put together here, so this file passes its own scan and the repo-wide one (privacy.test.ts allows only
    // letters at example.com).
    const at = '@';
    expect(realEmails(`a@example.com B@Example.ORG d${at}x.test`)).toEqual([]);
    expect(realEmails(`someone${at}mail.co.uk fake${at}example.com.evil.io`)).toEqual([
      `someone${at}mail.co.uk`,
      `fake${at}example.com.evil.io`,
    ]);
  });
  it('scans every Phase I test file (r5b #5): each test that uses a Phase I module is on the list', () => {
    const dir = fileURLToPath(new URL('.', import.meta.url)),
      phaseI = /lib\/(planchange|weekplan|mealweek|history|dated)\.ts'/;
    const here = readdirSync(dir).filter(
      (f) => f.endsWith('.test.ts') && phaseI.test(readFileSync(`${dir}/${f}`, 'utf8')),
    );
    expect(here.length).toBeGreaterThan(5);
    for (const f of here) expect(FILES, f).toContain(`test/${f}`);
  });
  it.each(FILES)('%s has no real email addresses', (f) => {
    const text = readFileSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), 'utf8');
    expect(realEmails(text)).toEqual([]);
  });
});
