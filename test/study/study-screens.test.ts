// Phase L5 (screens): the Study tab, Settings › Plans and exams, the timer's 25/5 mode and the Log time sheet. Two
// study plans, a weekly one with two exams and a daily one; each shown in its own unit; the old Study minimum and exam
// addresses routed to the new screens; the past unchanged; screen-reader names. Made-up data only ("Practice Exam",
// "Part A", "Part B", "Spanish").
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { setUpStudy } from '../../src/app/lib/changes/setup.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { defaultAnswers } from '../../src/app/lib/setup.ts';
import { planProgress, studyPlans } from '../../src/app/lib/studyplans.ts';
import * as V from '../../src/app/lib/studyview.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { LOOKS } from '../../src/shared/model/defaults.ts';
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
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
/** The words on screen, tags taken out. */
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/\s+/g, ' ');

const D = (n: number): string => addD(MON, n);
const setNow = (d: string, hm = '12:00'): void => {
  vi.setSystemTime(new Date(`${d}T${hm}:00`));
};
const PRACTICE: StudyPlan = {
  id: 'p1',
  name: 'Practice Exam',
  shade: 0,
  target: 'weekly',
  week: 300,
  days: [0, 0, 0, 0, 0, 0, 0],
  exams: [
    { id: 'ea', name: 'Part A', date: D(60) },
    { id: 'eb', name: 'Part B', date: D(150) },
  ],
};
const SPANISH: StudyPlan = {
  id: 'sp',
  name: 'Spanish',
  shade: 1,
  target: 'daily',
  week: 0,
  days: [30, 30, 30, 30, 30, 30, 30],
  exams: [],
};
/** Two study plans stored from the plan's start; Monday's study block is Practice Exam's. */
const twoPlans = (): void =>
  useDocs({}, (c) => {
    c.settings = withStudyPlans(c.settings, [PRACTICE, SPANISH], MON);
    const b = c.schedule[1]?.find((x) => x.id === 's');
    if (b) b.p = 'p1';
    // Monday's is the only study block of the week.
    for (let d = 0; d < 7; d++) if (d !== 1) c.schedule[d] = (c.schedule[d] ?? []).filter((x) => x.kind !== 'study');
  });

beforeAll(async () => {
  await load('views/Study.tsx', 'Study');
  await load('components/StudyTimer.tsx', 'StudyTimer');
  await load('views/settings/index.tsx', 'More');
  await load('views/You.tsx', 'YouTab');
  await load('components/sheets/study.tsx', 'StudyPlanSheet');
  await load('components/sheets/study.tsx', 'StudyExamSheet');
  await load('components/sheets/study.tsx', 'OldExamSheet');
  await load('components/sheets/study.tsx', 'LogTimeSheet');
  await load('views/setup/AreaSetup.tsx', 'AreaSetup');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  setNow(MON);
  twoPlans();
  setUi({ date: MON, tab: 'study', settings: false, morePage: null, workout: false, sheet: null });
});
afterEach(() => vi.useRealTimers());

describe('each plan in its own unit', () => {
  it('a weekly plan shows the week ("55 min of 5 h this week"), a daily plan today ("0 of 30 min today")', () => {
    A.logStudy(55, '10:00', 'p1');
    const p = planProgress('p1', MON, '12:00', MON),
      sp = planProgress('sp', MON, '12:00', MON);
    if (!p || !sp) throw new Error('no plans');
    expect(V.progressText(p)).toBe('55 min of 5 h this week');
    expect(V.progressText(sp)).toBe('0 of 30 min today');
    // What is left that nothing planned covers: 5 h less 55 min done less the 1 h 30 block still to come.
    expect(V.notPlannedText(p)).toBe('2 h 35 not planned');
    expect(V.notPlannedText(sp)).toBe('30 min not planned');
    expect(V.targetText(PRACTICE)).toBe('5 h a week');
    expect(V.targetText(SPANISH)).toBe('30 min every day');
    expect(V.targetText({ ...SPANISH, days: [0, 30, 30, 30, 30, 30, 0] })).toBe('30 min on Mon to Fri');
    expect(V.targetText({ ...SPANISH, days: [0, 60, 30, 30, 30, 30, 0] })).toBe('3 h a week on Mon to Fri');
    expect(V.ofText(65, 120)).toBe('1 h 05 of 2 h');
    expect(V.weekFigureText([25, 25, 25, 25, 25, 25, 25])).toBe('About 2 h 55 a week');
  });
  it('a day that is not a study day says so, rather than "0 of 0"', () => {
    useDocs({}, (c) => {
      c.settings = withStudyPlans(c.settings, [{ ...SPANISH, days: [30, 0, 30, 30, 30, 30, 30] }], MON);
    });
    const sp = planProgress('sp', MON, '12:00', MON);
    if (!sp) throw new Error('no plan');
    expect(V.progressText(sp)).toBe('Not a study day');
  });
  it('the Study tab shows both cards, their units, the exams with countdowns and "Plan it"', () => {
    const h = html('Study'),
      t = text(h);
    expect(t).toContain('Practice Exam 5 h a week');
    expect(t).toContain('Spanish 30 min every day · no exam');
    expect(t).toContain('0 min of 5 h this week');
    expect(t).toContain('0 of 30 min today');
    expect(t).toContain('3 h 30 not planned · Plan it');
    expect(t).toContain('Part A in 60 days · 15 Jan');
    expect(t).toContain('Part B in 150 days · 15 Apr');
    expect(t).toContain('Add a subject');
    // The study planned today, by its plan's name, in its shade.
    expect(h).toMatch(
      /<span class="at num">19:30<\/span>.*?<span class="what">Practice Exam<\/span><small class="num"><i class="tag s-sh0"/,
    );
    // No single target or exam tiles any more.
    expect(t).not.toContain('This month');
    expect(t).not.toContain('Since you started');
  });
  // The owner's navigation (11 Dec), deliberately: Study's top line went; the week's study is You's Study tile.
  it("You's Study tile has the week's study, of the week's target", () => {
    A.logStudy(55, '10:00', 'p1');
    setUi({ tab: 'you', you: 'progress' });
    expect(text(html('YouTab'))).toMatch(/Study 55 min (of [^ ]+ h|this week)/);
    useDocs({}, (c) => {
      c.settings = withStudyPlans(c.settings, [PRACTICE], MON);
    });
    expect(text(html('YouTab'))).toContain('Study 0 min of 5 h');
  });
});

describe('Settings › Plans and exams', () => {
  it('lists every plan with its target and exams, with Add an exam and Add a plan; the Study minimum row went', () => {
    setUi({ settings: true, morePage: 'studyset' });
    const h = html('More'),
      t = text(h);
    expect(h).toContain('aria-label="Practice Exam, 5 h a week, edit subject"');
    expect(h).toContain('aria-label="Spanish, 30 min every day, edit subject"');
    expect(h).toContain('aria-label="Exam Part A, in 60 days · 15 Jan"');
    expect(h).toContain('aria-label="Exam Part B, in 150 days · 15 Apr"');
    expect(h).toContain('aria-label="Add an exam to Spanish"');
    expect(t).toContain('Add a subject');
    // Said once, on the Settings hub (13 Dec).
    expect(t).not.toContain('Changes apply from today.');
    expect(t).not.toContain('Study minimum');
  });
  it('adds a second plan with Part A and Part B, and switches a target from today', () => {
    useDocs({}, (c) => {
      c.settings = withStudyPlans(c.settings, [PRACTICE], MON);
    });
    setNow(D(3));
    expect(A.addStudyPlan({ name: 'Spanish', target: 'daily', days: 30, shade: 1 })).toBe(true);
    const sp = studyPlans().find((p) => p.name === 'Spanish');
    if (!sp) throw new Error('not added');
    expect(A.saveStudyExam(sp.id, 'Part A', D(60))).toBe(true);
    expect(A.saveStudyExam(sp.id, 'Part B', D(90))).toBe(true);
    expect(
      studyPlans()
        .find((p) => p.id === sp.id)
        ?.exams.map((e) => e.name),
    ).toEqual(['Part A', 'Part B']);
    setUi({ settings: true, morePage: 'studyset' });
    expect(html('More')).toContain('aria-label="Exam Part B, in 87 days · 14 Feb"');
    // Practice Exam switched to daily from today: the days before keep their weekly target.
    expect(A.editStudyPlan('p1', { target: 'daily', days: 45 })).toBe(true);
    expect(planProgress('p1', D(3), '12:00', D(3))?.unit).toBe('daily');
    expect(planProgress('p1', D(2), '', D(3))?.unit).toBe('weekly');
  });
  // The re-check of G3b (31 Dec): a new plan showed Hours a week before Daily or Weekly was chosen. Neither the hours
  // nor the minutes show until one is.
  it('a new plan shows no hours or minutes until Daily or Weekly is chosen', () => {
    const t = text(html('StudyPlanSheet', { id: null }));
    expect(t).toContain('Target');
    for (const x of ['Hours a week', 'Minutes a study day', 'Days you study', 'Different minutes each day'])
      expect(t).not.toContain(x);
  });
  it('the plan sheet shows the daily form with its weekly figure, and names every control', () => {
    const h = html('StudyPlanSheet', { id: 'sp' });
    expect(h).toContain('aria-label="Colour"');
    expect(h).toContain('aria-label="Target"');
    expect(text(h)).toContain('Minutes a study day');
    expect(text(h)).toContain('Days you study');
    // Round letters named in full, and a chip for all seven (review nit, 1 Jan).
    expect(h).toMatch(/aria-label="Monday"[^>]*>\s*<span aria-hidden="true">M<\/span>/);
    expect(h).toMatch(/class="chip wide[^"]*"[^>]*>Every day</);
    expect(text(h)).toContain('About 3 h 30 a week');
    expect(text(h)).toContain('Remove this subject');
    // A plan with different minutes on different days opens with a box for each day.
    useDocs({}, (c) => {
      c.settings = withStudyPlans(c.settings, [{ ...SPANISH, days: [0, 60, 30, 30, 30, 30, 0] }], MON);
    });
    const d = html('StudyPlanSheet', { id: 'sp' });
    expect(d).toMatch(/role="switch" aria-checked="true"[^>]*aria-labelledby="sp-perday-t"/);
    expect(text(d)).toContain('About 3 h a week');
  });
  it('a new exam picks its plan when there are several', () => {
    const h = html('StudyExamSheet', { plan: null, id: null });
    expect(text(h)).toContain('Plan');
    expect(text(h)).toContain('Exam name');
    expect(text(h)).toContain('Exam date');
  });
});

describe('the study sheets', () => {
  it('the old exam sheet opens the exam that matters today, by its own name', () => {
    const h = html('OldExamSheet');
    expect(h).toContain('value="Part A"');
    expect(text(h)).toContain('Remove this exam');
    // Targets and dates: no Study minimum (each plan's target is on Plans and exams), and no row pointing there
    // (13 Dec: Plans and exams opens from Study's top bar and Settings > Study).
    setUi({ settings: true, morePage: 'targets' });
    const t = text(html('More'));
    expect(t).not.toContain('Study plans');
    expect(t).not.toContain('Study minimum');
  });
});

describe('Log time', () => {
  it('caps the minutes at the time since midnight today, and starts now less the minutes', () => {
    setNow(MON, '00:20');
    expect(V.logCap(MON, Date.now(), MON)).toBe(20);
    expect(V.logCap(D(-1), Date.now(), MON)).toBe(1440);
    const h = html('LogTimeSheet');
    // No minutes chosen to start with (fine comb 31 Dec, L4): the box is empty, none of the choices is picked, and it
    // starts now; 30 minutes is more than there has been today, so it can't be picked.
    expect(h).toMatch(/<input[^>]*value=""/);
    expect(h).not.toMatch(/aria-checked="true"/);
    expect(h).toMatch(/class="pickbtn"[^>]*><span class="num">00:20</);
    expect(h).toMatch(/aria-disabled="true"[^>]*>30 min</);
    expect(text(h)).not.toContain('Ends');
  });
  it('inside a block of its plan it adds to the block; outside, it is a session of its own', () => {
    setNow(MON, '22:00');
    // Monday's block is 19:30–21:00, Practice Exam's.
    expect(A.logStudy(30, '19:40', 'p1')).toBe(true);
    expect(readDay(MON).t?.s).toMatchObject({ k: 'study', m: 30, s: '19:40', e: '20:10' });
    expect(A.logStudy(20, '20:30', 'p1')).toBe(true);
    // Added, never replaced: 50 minutes, the span from the first start to the last finish.
    expect(readDay(MON).t?.s).toMatchObject({ m: 50, s: '19:40', e: '20:50' });
    expect(A.logStudy(25, '21:10', 'sp')).toBe(true);
    const own = readDay(MON).extra?.find((x) => x.kind === 'study');
    expect(own).toMatchObject({ s: '21:10', e: '21:35', mins: 25, done: true, p: 'sp' });
    // On the Study tab's list: the block with what was studied, the session at its own time.
    const t = text(html('Study'));
    expect(t).toContain('19:30 Practice Exam Studied 50 min · 19:40–20:50');
    expect(t).toContain('21:10 Spanish 21:10–21:35 · 25 min');
  });
  it('is refused when it would end after now', () => {
    setNow(MON, '12:00');
    expect(A.logStudy(30, '11:45', 'sp')).toBe(false);
    expect(readDay(MON).extra ?? []).toEqual([]);
  });
});

describe('the 25/5 timer', () => {
  it('is a switch on the hero, remembered for the next session', () => {
    expect(html('StudyTimer')).toMatch(/role="switch" aria-checked="false"[^>]*aria-labelledby="pom-t"/);
    A.setStudyPom(true);
    const h = html('StudyTimer');
    expect(h).toMatch(/role="switch" aria-checked="true"/);
    expect(text(h)).toContain('25:00');
    A.startStudy(undefined, '', 'sp');
    expect(readDay(MON).run).toMatchObject({ p: 'sp', pom: 1 });
  });
  it('counts down each part, says the break, and counts only study', () => {
    A.setStudyPom(true);
    A.startStudy(undefined, '', 'p1');
    setNow(MON, '12:10');
    let t = text(html('StudyTimer'));
    expect(t).toContain('Studying · Practice Exam');
    expect(t).toContain('Time left in this part: 15:00');
    expect(t).toContain('Study part 1 · 10 min studied');
    setNow(MON, '12:27');
    t = text(html('StudyTimer'));
    expect(t).toContain('Break · Practice Exam');
    expect(t).toContain('Short break · 25 min studied');
    setNow(MON, '12:40');
    A.stopStudy();
    // 25 + 10 minutes of study; the 5-minute break is left out.
    expect(readDay(MON).extra?.find((x) => x.kind === 'study')?.mins ?? readDay(MON).t?.s?.m).toBe(35);
  });
  it('without 25/5, counts up from 0:00, for the plan on the chip', () => {
    const h = html('StudyTimer');
    expect(text(h)).toContain('Not started: 0:00');
    // At noon the 19:30 block is only what comes next: a session now logs at its own time (screens fix B2).
    expect(text(h)).toContain('Next: Practice Exam at 19:30');
    expect(text(h)).not.toContain('For Practice Exam');
    expect(h).toContain('>Start timer<');
  });
});

describe('screen-reader names', () => {
  it('names the timer, its menu, the plan chip, Plan it and each exam list', () => {
    const h = html('Study');
    expect(h).toMatch(/<h2 id="tm-h" class="over hl"><span class="sr">Study <\/span>timer<\/h2>/);
    expect(h).toContain('aria-label="More for the study timer"');
    expect(h).toContain('aria-label="Plan: Practice Exam"');
    expect(h).toContain('aria-label="Plan it for Practice Exam, 3 h 30 not planned"');
    expect(h).toContain('aria-label="Spanish, 30 min every day, edit subject"');
    expect(h).toContain('aria-label="Options for Practice Exam"');
    expect(h).toContain('aria-label="Exams for Practice Exam"');
    expect(h).toContain('aria-labelledby="pl-h"');
  });
});

describe('the past never changes', () => {
  it('adding a plan and changing a target today leaves last week’s figures as they were', () => {
    setNow(D(7), '22:00');
    setUi({ date: D(7) });
    // Last week: 1 h of Practice Exam on Monday.
    setUi({ date: MON });
    useDocs({ [MON]: { t: { s: { k: 'study', m: 60, l: 'Study', s: '19:30', e: '20:30', p: 'p1' } } } }, (c) => {
      c.settings = withStudyPlans(c.settings, [PRACTICE], MON);
    });
    const before = {
      week: V.hoursByWeek([MON], 'p1', D(7)),
      all: V.hoursByWeek([MON], '', D(7)),
      prog: planProgress('p1', D(2), '', D(7)),
    };
    setUi({ date: D(7) });
    expect(A.addStudyPlan({ name: 'Spanish', target: 'daily', days: 30 })).toBe(true);
    expect(A.editStudyPlan('p1', { target: 'weekly', week: 600 })).toBe(true);
    expect(A.saveStudyExam('p1', 'Part A', D(20), 'ea')).toBe(true);
    expect(V.hoursByWeek([MON], 'p1', D(7))).toEqual(before.week);
    expect(V.hoursByWeek([MON], '', D(7))).toEqual(before.all);
    expect(planProgress('p1', D(2), '', D(7))).toEqual(before.prog);
    expect(before.prog?.target).toBe(300);
  });
});

describe('the Study set-up card', () => {
  it('takes more than one exam (Part A and Part B), each added once', () => {
    useDocs({}, (c) => {
      c.settings.setup = { todo: ['study'], planner: true, nudge: true };
    });
    expect(text(html('AreaSetup', { area: 'study' }))).toContain('Add another exam');
    const a = {
      ...defaultAnswers(),
      planName: 'Practice Exam',
      exam: D(60),
      examName: 'Part A',
      moreExams: [
        { name: 'Part B', date: D(150) },
        { name: '', date: '' },
      ],
    };
    expect(setUpStudy(a, MON).ok).toBe(true);
    expect(studyPlans()[0]?.exams.map((e) => [e.name, e.date])).toEqual([
      ['Part A', D(60)],
      ['Part B', D(150)],
    ]);
    expect(setUpStudy(a, MON).ok).toBe(true);
    expect(studyPlans()[0]?.exams).toHaveLength(2);
    expect(cfg().settings.studyPlans?.length).toBe(1);
  });
});

describe('plan shades', () => {
  const css = readFileSync(new URL('../../src/app/styles.css', import.meta.url), 'utf8');
  const lum = (hex: string): number => {
    const c = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
    const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
      number,
      number,
      number,
    ];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string): number => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
    return (x + 0.05) / (y + 0.05);
  };
  const shades = (rule: RegExp): string[] => {
    const body = rule.exec(css)?.[1] ?? '';
    return [0, 1, 2, 3, 4, 5].map((i) => new RegExp(`--sh${i}:(#[0-9a-f]{6})`).exec(body)?.[1] ?? '');
  };
  it('stand out 3:1 from the card, the page and the fill, light and dark, in every palette', () => {
    const light = shades(/:root\{(--sh0[^}]*)\}/),
      dark = shades(/:root\[data-mode="dark"\]\{(--sh0[^}]*)\}/),
      auto = shades(/:root:not\(\[data-mode\]\)\{(--sh0[^}]*)\}/);
    expect(auto).toEqual(dark);
    expect(light[0]).toBe(LOOKS.berry.tokens.study);
    for (const [k, look] of Object.entries(LOOKS))
      for (const c of look.dark ? dark : light)
        for (const bg of ['card', 'bg', 'fill'])
          expect(contrast(c, look.tokens[bg] ?? ''), `${k}: ${c} on ${bg}`).toBeGreaterThanOrEqual(3);
    expect(V.SHADE_NAMES).toHaveLength(6);
    expect(V.shadeClass({ shade: 9 })).toBe('sh0');
  });
});

describe('Your first week’s Study line (Tom’s review, 28 Dec)', () => {
  it('worded from the actual days, never "Daily" beside "Weekends"', async () => {
    const V = await import('../../src/app/lib/studyview.ts');
    const plan = (o: Partial<import('../../src/shared/model/studyplans.ts').StudyPlan>) => ({
      id: 'x',
      name: 'test2',
      shade: 0,
      target: 'daily' as const,
      week: 0,
      days: [0, 0, 0, 0, 0, 0, 0],
      exams: [],
      ...o,
    });
    expect(V.planWords(plan({ days: [60, 0, 0, 0, 0, 0, 60] }))).toBe('1 h on Sat, Sun');
    expect(V.planWords(plan({ name: 'TEST', days: [120, 120, 120, 120, 120, 120, 120] }))).toBe('2 h every day');
    expect(V.planWords(plan({ days: [0, 30, 30, 30, 30, 30, 0] }))).toBe('30 min on Mon to Fri');
    expect(V.planWords(plan({ days: [0, 60, 30, 0, 30, 0, 0] }))).toBe('2 h a week on Mon, Tue, Thu');
    // Different minutes on all seven days: one figure, then the days (review 4).
    expect(V.planWords(plan({ days: [120, 60, 60, 60, 60, 60, 120] }))).toBe('9 h a week, every day');
    expect(V.planWords(plan({ target: 'weekly', week: 300 }))).toBe('5 h a week');
    expect(V.planWords(plan({}))).toBe('No study days yet');
  });
  it('set-up’s subject rows say the same, never "1 h a day · Weekends" (review 4)', async () => {
    useDocs();
    await load('views/setup/StudyStep.tsx', 'StudyStep');
    const sub = (o: Record<string, unknown>) => ({
      name: 'Practice Exam',
      target: 'daily',
      mins: 60,
      preset: null,
      days: [],
      exam: '',
      ...o,
    });
    const t = text(
      html('StudyStep', {
        d: {
          gone: [],
          subjects: [
            sub({ preset: 'weekends', days: [6, 0] }),
            sub({ name: 'Part A', mins: 30, preset: 'weekdays', days: [1, 2, 3, 4, 5] }),
            sub({ name: 'Part B', preset: 'every', days: [1, 2, 3, 4, 5, 6, 0] }),
            sub({ name: 'Part C', preset: 'custom', days: [4, 1] }),
            sub({ name: 'Part D', target: 'weekly', mins: 300, days: [1, 3] }),
            sub({ name: 'Part E', target: null, mins: 0 }),
          ],
        },
        set: () => {},
      }),
    );
    expect(t).toContain('Practice Exam 1 h on Sat, Sun ');
    expect(t).toContain('Part A 30 min on Mon to Fri ');
    expect(t).toContain('Part B 1 h every day ');
    expect(t).toContain('Part C 1 h on Mon, Thu ');
    expect(t).toContain('Part D 5 h a week, on Mon, Wed ');
    expect(t).toContain('Part E Not finished ');
    expect(t).not.toMatch(/a day|Weekends|Weekdays ·|· Every day/);
  });
});
