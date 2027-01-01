// Set-up audit W6 (1 Jan): exam easing tells one story. What the code does from 21 Dec 2026 (dated.ts
// FREED_STUDY_UNTIL): a gym session fewer and a set fewer of each, and nothing extra goes to study. The Exercise tab,
// the Study tab and Settings › Study say that for a fortnight today. (Weeks before 21 Dec keep what they had.)
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { freedGym, freedStudy, taperWeek, weekStats } from '../../src/app/lib/plan.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanBody } from '../../src/shared/model/validate.ts';

// An exam on Friday 22 Jan 2027: the weeks of 11 and 18 Jan are eased.
const EXAM = '2027-01-22',
  WED = '2027-01-13';
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${WED}T12:00:00`));
  const c = defaultCfg();
  c.settings.start = '2027-01-04';
  c.settings.exam = EXAM;
  c.settings.studyMin = 5;
  c.settings.lifts = 3;
  c.settings.taper = true;
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) } });
  setUi({ date: WED, tab: 'gym', settings: false });
});
afterEach(() => {
  vi.useRealTimers();
});
const words = async (file: string, name: string): Promise<string> => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, FunctionComponent>;
  return renderToStaticMarkup(createElement(m[name] as FunctionComponent))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
};

describe('exam easing, one story', () => {
  it('what the code does: a session fewer, and no study added', () => {
    expect(taperWeek(WED)).toBe(true);
    expect(freedGym(WED)).toBeGreaterThan(0);
    expect(freedStudy(WED)).toBe(0);
    expect(weekStats(WED).studyTarget).toBe(5);
  });
  it('Exercise, Study and Settings › Study all say so', async () => {
    const ex = await words('views/train/Home.tsx', 'Train');
    expect(ex).not.toContain('The time goes to study');
    setUi({ tab: 'study' });
    const study = await words('views/Study.tsx', 'Study');
    expect(study).not.toMatch(/more study this week/);
    setUi({ settings: true, morePage: 'studyset' });
    const set = await words('views/settings/plans.tsx', 'StudySet');
    expect(set).toContain('Nothing extra goes to study');
  });
});
