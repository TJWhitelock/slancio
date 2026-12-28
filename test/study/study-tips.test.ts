// Study tips (batch I, 28 Dec): a page opened by choice from a row at the end of the Study tab. One scrolling page,
// two headings: "For everyone" and "Dyslexia and study" (the owner's choice of heading, the one place a screen names a
// condition). Static information only: nothing asked, stored or switched on. Made-up data only ("Practice Exam").
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { STUDY_TIPS } from '../../src/app/lib/studytips.ts';
import { hashOf, hashTitle, PAGES, parseHash, setUi, TAB_PAGES } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { type StudyPlan, withStudyPlans } from '../../src/shared/model/studyplans.ts';
import { MON, useDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  S[name] = m[name] as Screen;
}
const html = (name: string): string => renderToStaticMarkup(createElement(S[name] as Screen, {}));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

const PLAN: StudyPlan = {
  id: 'p1',
  name: 'Practice Exam',
  shade: 0,
  target: 'weekly',
  week: 300,
  days: [0, 0, 0, 0, 0, 0, 0],
  exams: [{ id: 'ea', name: 'Part A', date: addD(MON, 60) }],
};

beforeAll(async () => {
  await load('views/StudyTips.tsx', 'StudyTipsPage');
  await load('views/Study.tsx', 'Study');
  await load('views/settings/index.tsx', 'More');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${MON}T12:00:00`));
  useDocs({}, (c) => {
    c.settings = withStudyPlans(c.settings, [PLAN], MON);
  });
  setUi({ date: MON, tab: 'study', settings: true, morePage: 'studytips', workout: false, sheet: null });
});
afterEach(() => vi.useRealTimers());

describe('the content (the approved mockup)', () => {
  it('two headings, each tip a title and a line', () => {
    expect(STUDY_TIPS.map((s) => s.heading)).toEqual(['For everyone', 'Dyslexia and study']);
    expect(STUDY_TIPS[0]?.tips.map((t) => t.t)).toEqual([
      'Test yourself rather than re-read',
      'Space your reviews out',
      'Take short breaks',
    ]);
    expect(STUDY_TIPS[1]?.tips.map((t) => t.t)).toEqual([
      'Plan extra time',
      'Use your phone’s read-aloud',
      'Keep notes short and structured',
      'Test yourself, and start reviews earlier',
      'Mind maps, if you like them',
      'Special fonts and coloured overlays',
    ]);
    for (const s of STUDY_TIPS) for (const t of s.tips) expect(t.b.length, t.t).toBeGreaterThan(0);
  });
  it('the read-aloud paths are the phones’ own settings, and say the name can vary', () => {
    const b = STUDY_TIPS[1]?.tips[1]?.b ?? '';
    expect(b).toContain('iPhone: Settings › Accessibility › Spoken Content › Speak Selection');
    expect(b).toContain('Android: Settings › Accessibility › Select to Speak');
    expect(b).toContain('the name can vary');
  });
  it('the timer is optional, and fonts and overlays carry no claim', () => {
    expect(STUDY_TIPS[0]?.tips[2]?.b).toContain('The study timer is there if you want it.');
    expect(STUDY_TIPS[1]?.tips[5]?.b).toBe('No reliable evidence they help. Use them if you like them.');
  });
  it('only "Plan extra time" has a link, and it is the extra-time setting', () => {
    const links = STUDY_TIPS.flatMap((s) => s.tips.filter((t) => t.link));
    expect(links.map((t) => [t.t, t.link])).toEqual([['Plan extra time', 'Plan with extra time']]);
  });
});

/** The study reference's wording rules, the content rules and the 16 Dec rule (no screen names a condition), with the
 *  owner's one exception: the heading "Dyslexia and study". */
const NEVER: [string, RegExp][] = [
  [
    'study banned words',
    /streak|\bbehind\b|\bfail(ed|ing)?\b|\bmissed\b|\blazy\b|\bshould\b|\bmust\b|catch up|\bowe\b|\bdebt\b|\blost\b|\bonly\b|\bslow|\bweak|struggl|at risk|last chance|panic|burnout|growth mindset|brain food|visual learner/i,
  ],
  ['praise or "!"', /!|well done|great job|amazing|brilliant/i],
  ['gifts or what is lacking', /\bgift|superpower|lack|deficit|\bpoor\b|disadvantage|\bcan[’']?t\b|unable/i],
  ['health claims', /\bsafer?\b|\bcure|\btreat|\bheal|\bproven\b|\bimprove|\bboost|\bclinical|\btherap|\bdiagnos/i],
  [
    'condition names',
    /dyslex|\bADHD\b|dyspraxi|dyscalcul|autis|disab|disorder|\bcondition|learning difficult|special needs|neurodiver/i,
  ],
  ['US spelling', /\bcolor|\borganiz|\bprogram\b|\bcenter\b|favorite/i],
];
const HEADING = 'Dyslexia and study';

describe('the words', () => {
  it('break none of the rules; the condition is named in the one heading only', () => {
    const t = text(html('StudyTipsPage'));
    expect(t.split(HEADING).length - 1).toBe(1);
    const rest = t.replace(HEADING, '');
    for (const [what, re] of NEVER) expect(rest, what).not.toMatch(re);
  });
  it('the check itself catches each kind', () => {
    for (const bad of ['You should re-read', 'Dyslexia makes this slow', 'A gift for ideas', 'Proven to help!'])
      expect(
        NEVER.some(([, re]) => re.test(bad)),
        bad,
      ).toBe(true);
  });
});

describe('the page', () => {
  it('is a real heading structure: the title, two headings, a heading for each tip', () => {
    const h = html('StudyTipsPage');
    expect(h.match(/<h1[^>]*>Study tips<\/h1>/g)?.length).toBe(1);
    expect([...h.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1])).toEqual(['For everyone', HEADING]);
    const h3 = [...h.matchAll(/<h3[^>]*>([^<]*)<\/h3>/g)].map((m) => m[1]?.replace(/&#x27;/g, "'"));
    expect(h3).toEqual(STUDY_TIPS.flatMap((s) => s.tips.map((t) => t.t)));
    // Each heading names its list, so a screen reader can move by section.
    expect(h).toMatch(/<section[^>]*aria-labelledby="tips-0"/);
    expect(h).toMatch(/<section[^>]*aria-labelledby="tips-1"/);
  });
  it('"Plan with extra time" is a button that opens a sheet', () => {
    const h = html('StudyTipsPage');
    expect(h).toMatch(/<button type="button" class="textbtn[^"]*" aria-haspopup="dialog"[^>]*>Plan with extra time/);
  });
  it('asks nothing: no inputs, switches or choices', () => {
    const h = html('StudyTipsPage');
    expect(h).not.toMatch(/<input|role="switch"|role="radio"|<select|<textarea/);
  });
  it('is Settings’ page "studytips", drawn by More, at #study/tips, and Back goes to Study', () => {
    expect(PAGES.studytips).toBe('Study tips');
    expect(TAB_PAGES.studytips).toEqual({ tab: 'study', slug: 'tips' });
    expect(parseHash('#study/tips')).toEqual({ tab: 'study', settings: true, morePage: 'studytips' });
    expect(hashOf({ tab: 'study', settings: true, morePage: 'studytips' })).toBe('#study/tips');
    expect(hashTitle('#study/tips')).toBe('Study tips');
    expect(text(html('More'))).toContain(HEADING);
  });
});

describe('the row on the Study tab', () => {
  beforeEach(() => setUi({ settings: false, morePage: null }));
  it('is last, under By subject, with its line', () => {
    A.logStudy(55, '10:00', 'p1', 'Topic A');
    const h = html('Study'),
      t = text(h);
    expect(t).toContain('By subject');
    expect(t.trimEnd()).toMatch(/Study tips Revising, breaks, reading and writing$/);
    expect(h).toMatch(/<button type="button" class="row rowb"[^>]*><span class="lbl"><span class="what">Study tips/);
  });
  it('shows with nothing logged too', () => {
    const t = text(html('Study'));
    expect(t).not.toContain('By subject');
    expect(t.trimEnd()).toMatch(/Study tips Revising, breaks, reading and writing$/);
  });
});
