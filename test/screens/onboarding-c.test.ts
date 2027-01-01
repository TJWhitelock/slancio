// Onboarding redesign, part C (20 Dec; Fable's review S1, S5, M6, S9; the owner's answers and the approved mockups):
// About you in two pages, Your week's work hours as chips, and the last look with the whole week and Your Monday.
// Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishFirstRun, firstRunProblem, type FirstRun } from '../../src/app/lib/firstrun.ts';
import { _setDocsForTest, cfg } from '../../src/app/lib/docs.ts';
import { fullName } from '../../src/app/lib/areas.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { socialName } from '../../src/shared/social.ts';
import * as F from '../../src/app/lib/flow.ts';
import { useDocs as docs } from '../fixtures.ts';
import * as LL from '../../src/app/lib/lastlook.ts';
import { splitDay, timeline } from '../../src/app/lib/today.ts';
import { addD } from '../../src/shared/model/dates.ts';

type Mod = Record<string, unknown>;
const M: Record<string, Mod> = {};
const load = async (file: string): Promise<Mod> =>
  (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Mod;
const el = (file: string, name: string, p: Record<string, unknown>) =>
  createElement(M[file]?.[name] as FunctionComponent<Record<string, unknown>>, p);
const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ');
beforeAll(async () => {
  for (const f of ['views/onboarding/about.tsx', 'views/setup/Flow.tsx', 'views/settings/index.tsx', 'views/You.tsx'])
    M[f] = await load(f);
});
const NONE = { exercise: false, diet: false, study: false, planner: false };
const run = (o: Partial<FirstRun> = {}): FirstRun => ({
  first: 'Robin',
  last: 'Kerr',
  handle: 'robin_kerr',
  sex: 'female',
  born: '1996-03',
  areas: { ...NONE, exercise: true },
  pic: null,
  ...o,
});
const deps = () => ({
  saveProfile: vi.fn(async () => true as true | string),
  savePic: vi.fn(async () => true as true | string),
  makePic: vi.fn(async () => null as string | null),
});

describe('9: About you in two pages', () => {
  beforeEach(() => _setDocsForTest({}));
  it('the last name is optional; one with an @ is still refused', () => {
    expect(firstRunProblem(run({ last: '' }), true)).toBeNull();
    expect(firstRunProblem(run({ last: '  ' }), true)).toBeNull();
    expect(firstRunProblem(run({ last: 'k@x' }), true)).toEqual({ field: 'last', why: 'Enter a name without @' });
    expect(firstRunProblem(run({ first: '', last: '' }), true)?.field).toBe('first');
  });
  it('no last name: Friends gets the first name with no space after it, and You and Settings show it alone', async () => {
    const d = deps();
    expect(await finishFirstRun(run({ last: '' }), true, d)).toBe(true);
    expect(d.saveProfile).toHaveBeenCalledWith('robin_kerr', 'Robin');
    expect(cfg().settings.lastName).toBe('');
    expect(fullName(cfg())).toBe('Robin');
    expect(socialName('Robin')).toBe('Robin');
    setUi({ settings: true, morePage: null, sheet: null });
    expect(renderToStaticMarkup(el('views/settings/index.tsx', 'More', {}))).toMatch(/Your name.*>Robin</s);
    setUi({ settings: false, tab: 'you', sheet: null });
    const you = renderToStaticMarkup(el('views/You.tsx', 'YouTab', {}));
    expect(you).toContain('>Robin<');
    expect(you).not.toContain('Robin <');
    setUi({ settings: false, tab: 'today', sheet: null });
  });
  it('with a last name: "First Last", as before; the same profile is not saved again', async () => {
    const d = deps();
    expect(await finishFirstRun(run(), true, { ...d, me: { handle: 'robin_kerr', name: 'Robin Kerr' } })).toBe(true);
    expect(d.saveProfile).not.toHaveBeenCalled();
    _setDocsForTest({});
    const e = deps();
    expect(await finishFirstRun(run({ last: '' }), true, { ...e, me: { handle: 'robin_kerr', name: 'Robin' } })).toBe(
      true,
    );
    expect(e.saveProfile).not.toHaveBeenCalled();
  });
  it('page 1: names, sex and born with why, one quiet row for the username and photo, Next; Back in the header', async () => {
    const social = await import('../../src/app/lib/social.ts');
    social._setSocialForTest({
      loaded: true,
      me: null,
      requests: [],
      following: [],
      followers: [],
      blocked: [],
      counts: { requests: 0, following: 0, followers: 0 },
    });
    const h = renderToStaticMarkup(el('views/onboarding/about.tsx', 'AboutYou', { onBack: () => {} })),
      t = text(h);
    expect(h).toMatch(/<h1 id="fl-h" tabindex="-1">About you<\/h1>/i);
    // The title and the bar, no "1 of 2" (readiness R3's rule, as the areas' pages).
    expect(h).not.toContain('id="fl-prog"');
    expect(t).not.toContain('1 of 2');
    // No progress bar (owner, 23 Dec).
    expect(h).not.toContain('role="progressbar"');
    for (const x of ['First name', 'Last name (optional)', 'Sex', 'Female', 'Male', 'Born']) expect(t, x).toContain(x);
    expect(t).toContain('Used to work out calories. Other people never see them.');
    // Read with the sex question.
    expect(h).toMatch(/role="radiogroup" aria-label="Sex" aria-describedby="fr-why"/);
    // The username and photo moved to Friends' profile sheet (owner, 23 Dec); the areas are page 2.
    expect(t).not.toContain('And a photo, for Friends');
    expect(h).not.toContain('id="fr-handle"');
    expect(h).not.toContain('type="file"');
    expect(t).not.toContain('What should Slancio plan?');
    expect(h).toContain('aria-label="Back to Welcome"');
    expect(h).toMatch(/<button type="button" class="btn">Next<\/button>/);
    // The old Back under the button has gone.
    expect(h).not.toContain('btn text sm self-center');
  });
  it('page 2: what to plan, the three areas as Welcome names them, Next (23 Dec); no username here', () => {
    const s = src('app/views/onboarding/about.tsx');
    expect(s).toContain('Pick any. You can add or remove one later in Settings.');
    expect(s).toContain("{page === 1 ? 'About you' : 'What should Slancio plan?'}");
    expect(s).toContain("{busy ? 'Creating…' : 'Next'}");
    for (const x of [
      'Weight training and cardio, placed on the days you pick',
      'Calories and protein from your weight aim, with recipes',
      'Study blocks and exams, fitted round your week',
    ])
      expect(s, x).toContain(x);
    expect(s).not.toContain("name: 'Your week'");
    expect(s).not.toContain('openFriends');
  });
  it('the signed-in line wraps at 320px', () => {
    expect(src('app/styles.css')).toContain('.signedin small{max-width:100%;text-align:center;overflow-wrap:anywhere}');
  });
});

describe('10: Your week', () => {
  const ALL = { exercise: true, study: false, diet: false, planner: true };
  async function fresh(areas = ALL): Promise<void> {
    docs();
    F._resetFlowForTest();
    expect(
      await finishFirstRun(run({ handle: '', areas }), false, {
        saveProfile: async () => true as const,
        savePic: async () => true as const,
        makePic: async () => null,
      }),
    ).toBe(true);
  }
  const gym = (gymTime: string): F.ExDraft => {
    const d = {
      ...F.exDraft(),
      cardioSet: 'no' as const,
      gym: true,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'some' as const,
      aim: 'general' as const,
      lifts: 3,
      liftAvail: [1, 3, 5],
      cardioAvail: [1, 3, 5],
      liftMins: 45 as const,
    };
    return { ...d, split: F.suggested(d), gymTime };
  };
  beforeEach(() => fresh());
  it('"Do you work set hours?" is Yes or No as chips', () => {
    F.keepDraft('planner', F.weekDraft());
    const h = renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: 'planner' }));
    expect(h).toMatch(
      /<div class="chips" role="radiogroup" aria-label="Do you work set hours\? \(optional\)"><button type="button" role="radio" aria-checked="false" class="chip" tabindex="0">Yes<\/button><button type="button" role="radio" aria-checked="false" class="chip" tabindex="-1">No<\/button>/,
    );
    expect(h).not.toContain('class="seg');
  });
  it('opened again (from the last look, after a reload): the person’s own wake-up, bedtime and gym time', () => {
    expect(F.saveArea('exercise', gym('07:15'))).toBeNull();
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:30', bed: '23:15', works: false })).toBeNull();
    const gymAt = (): string[] =>
      Object.values(cfg().schedule)
        .flat()
        .filter((b) => b.kind === 'gym')
        .map((b) => b.s);
    expect(new Set(gymAt())).toEqual(new Set(['07:15']));
    // A reload: nothing in memory, the plan as saved.
    F._resetFlowForTest();
    F.openArea('planner');
    const d = F.draftOf('planner');
    expect([d.wake, d.bed, d.gymTime]).toEqual(['06:30', '23:15', '07:15']);
    expect(renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: 'planner' }))).toMatch(
      /Wake up[\s\S]*06:30[\s\S]*Go to bed[\s\S]*23:15/,
    );
    // A change to the bedtime keeps the rest as it was: the gym stays at 07:15, waking at 06:30.
    expect(F.saveArea('planner', { ...d, bed: '23:00' })).toBeNull();
    expect(new Set(gymAt())).toEqual(new Set(['07:15']));
    F._resetFlowForTest();
    expect([F.draftOf('planner').wake, F.draftOf('planner').bed]).toEqual(['06:30', '23:00']);
  });
});

describe('12: the last look, the whole week and Your Monday (and capture 098)', () => {
  const WALK = { id: 'e1', act: 'walk' as const, type: 'easy' as const, days: [0, 1, 2, 3, 4, 5, 6] };
  const subj = (days = [1, 2, 3, 4, 5]): F.SubjectDraft => ({
    ...F.subjectDraft(),
    name: 'Spanish',
    target: 'daily',
    mins: 90,
    preset: 'weekdays',
    days,
  });
  // A midweek morning (review of the merge, 1 Jan): Your first week shows only what is left of the week (set-up audit
  // C16), so on a Friday evening or at the weekend the real clock left nothing to check.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-06T08:00:00'));
  });
  afterEach(() => vi.useRealTimers());
  async function plan(): Promise<string> {
    docs();
    F._resetFlowForTest();
    expect(
      await finishFirstRun(
        run({ handle: '', areas: { exercise: true, diet: false, study: true, planner: true } }),
        false,
        { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null },
      ),
    ).toBe(true);
    const d0 = {
      ...F.exDraft(),
      gym: true,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'some' as const,
      aim: 'general' as const,
      lifts: 3,
      liftAvail: [1, 3, 5],
      cardioAvail: [1, 3, 5],
      liftMins: 45 as const,
      // A walk kept as a set session (walks left set-up's choices, 23 Dec; Your week, 27 Dec).
      cardioSet: 'yes' as const,
      cardioExtra: [WALK],
    };
    expect(F.saveArea('exercise', { ...d0, split: F.suggested(d0), gymTime: '18:00' })).toBeNull();
    expect(F.saveArea('study', { subjects: [subj()], gone: [] })).toBeNull();
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '22:30', works: false })).toBeNull();
    return LL.lookMonday();
  }
  // Any time today (point 8, 30 Dec) and the schedule: the day's rows on Today.
  const rowsOf = (d: string) =>
    [...splitDay(timeline(d)).anytime, ...splitDay(timeline(d)).schedule].map((x) =>
      x.k === 'block' ? `${x.t} ${x.b.kind} ${x.b.label}` : x.k === 'cardio' ? `${x.t} cardio ${x.label}` : x.k,
    );
  it('098: a Monday on Today has the study set up in the first run (no time was asked, so none is made up) and the walk', async () => {
    const mon = await plan();
    const r = rowsOf(mon);
    expect(r).toContain(' study Spanish');
    // The walk has no time of its own: any time that day, none made up (point 7, 30 Dec).
    expect(r).toContain(' cardio Walk');
    expect(r).toContain('18:00 gym Gym session');
    const b = Object.values(cfg().schedule)
      .flat()
      .filter((x) => x.kind === 'study');
    // One block on each weekday, holding the minutes and its plan.
    expect(b).toHaveLength(5);
    expect(b.every((x) => x.m === 90 && !x.s && !x.e && !!x.p)).toBe(true);
    // Saturday has no study.
    expect(rowsOf(addD(mon, 5))).not.toContain(' study Spanish');
  });
  it('the study blocks follow the subject: other days and minutes, and none for a weekly target', async () => {
    await plan();
    F._resetFlowForTest();
    const again = F.draftOf('study');
    const one = again.subjects[0] as F.SubjectDraft;
    expect(F.saveArea('study', { subjects: [{ ...one, mins: 60, days: [1, 3] }], gone: [] })).toBeNull();
    const study = () =>
      Object.entries(cfg().schedule).flatMap(([d, l]) =>
        l.filter((x) => x.kind === 'study').map((x) => `${d}:${x.m ?? ''}:${x.s}`),
      );
    expect(study().sort()).toEqual(['1:60:', '3:60:']);
    // Weekly: placed on its days, the week shared out (set-up audit C12).
    F._resetFlowForTest();
    const w = F.draftOf('study').subjects[0] as F.SubjectDraft;
    expect(
      F.saveArea('study', { subjects: [{ ...w, target: 'weekly', mins: 300, days: [1, 4] }], gone: [] }),
    ).toBeNull();
    expect(study().sort()).toEqual(['1:150:', '4:150:']);
  });
  it('Your Monday: training, cardio, walks and study in time order, five at most, no meals, waking or work', async () => {
    const mon = await plan();
    // The walk has no time or length of its own: any time that day, after what has a time (point 7, 30 Dec).
    expect(LL.dayRows(mon)).toEqual([
      { at: '18:00', label: expect.stringMatching(/^.+ · about \d+ min$/), cls: 's-train' },
      { at: '', label: 'Study · Spanish · 1 h 30 min', cls: 's-study' },
      { at: '', label: 'Walk', cls: 's-train' },
    ]);
    expect(LL.dayRows(mon, 2)).toHaveLength(2);
  });
  // Your first week (owner, 23 Dec; it was the last look): each day's training and study, from the plan's start, dated
  // (first-week fix, 31 Dec), from the same rows as Your Monday; Change rows that open each area's full pages; Start.
  it('Your first week: the days from the start, dated, each with its rows or Rest; Change rows; Start', async () => {
    await plan();
    const h = renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: 'last' })),
      t = text(h);
    expect(h).toMatch(/<h1 id="fl-h" tabindex="-1">Your first week<\/h1>/);
    expect(h).toContain('aria-label="Your first week"');
    // Set-up audit C16 (1 Jan): why the week is short, when it starts after a Monday.
    expect(t).toMatch(
      /^\s*Your first week (Everything here can be changed later|It’s \w+ \w+, so this week is a short one\. Your usual week starts Monday)\. [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2} /,
    );
    expect(t).toContain('Study · Spanish · 1 h 30 min');
    expect(t).not.toMatch(/Breakfast|Wake up|Go to bed/);
    expect(t).toMatch(
      // No "Training for an event?": walks and a class can't take a goal (persona round 2, item 6).
      // C16: Weights and Cardio each their own row.
      /Your answers Weights Full body, 3 days .* Change (Cardio .* Change )?Times Gym 18:00( · cardio [\d: and]+)? Change (Your day .* Change )?Study .* Change Start/,
    );
    expect(h).toContain('<button type="button" class="btn">Start</button>');
    expect(t).not.toContain('Wake-up, bedtime and work');
    // No Plan by row (31 Dec): each step asks its own time.
    expect(t).not.toContain('Plan by');
  });
  it('Your first week: a paused plan says Paused, as Study and Settings do (review 4)', async () => {
    await plan();
    const { setPaused } = await import('../../src/app/lib/changes/study.ts');
    const { studyPlans } = await import('../../src/app/lib/studyplans.ts');
    const sp = studyPlans().find((p) => p.name === 'Spanish');
    expect(setPaused(sp?.id ?? '', true).ok).toBe(true);
    const t = text(renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: 'last' })));
    expect(t).toMatch(/ Study Spanish · Paused Change /);
  });
  it('Your Monday is the next Monday, or today on a Monday', () => {
    expect(LL.lookMonday('2026-12-20')).toBe('2026-12-21');
    expect(LL.lookMonday('2026-12-21')).toBe('2026-12-21');
    expect(LL.lookMonday('2026-12-22')).toBe('2026-12-28');
  });
  it('Welcome has no example card (batch D, Tom’s review item 2), and its card and styles are gone with it', () => {
    expect(src('app/views/onboarding/welcome.tsx')).not.toMatch(/DayCard|exday|Example/);
    expect(src('app/styles.css')).not.toContain('.exday');
  });
});

describe('fixes from the screenshots (20 Dec)', () => {
  const css = (): string => src('app/styles.css');
  it('a picker row’s answer never breaks a letter a line ("Not set" at 320px)', () => {
    expect(css()).toContain('.fgroup div.f > .pickbtn{min-width:min-content}');
  });
  it('weigh-ins in set-up are chips, nothing picked (an empty grey segmented row reads as off)', () => {
    expect(src('app/views/setup/DietStep.tsx')).toMatch(/title="How often do you want to weigh in\?"\s+chips/);
    expect(src('app/components/WeighIn.tsx')).toContain("className={chips ? 'chips tap' : 'seg tap'}");
  });
  it('set-up keeps no room under the page for a tab bar it hasn’t got: 18 px under Next (Your training fits, 31 Dec)', () => {
    expect(css()).toContain(
      '#app.onboard:has(> .flowstep){padding-bottom:calc(var(--s5) + env(safe-area-inset-bottom))}',
    );
  });
  it('the username and photo moved to Friends’ profile sheet (23 Dec); its old row’s style went too', () => {
    expect(src('app/components/sheets/social.tsx')).toContain('<SheetPage title="Your profile"');
    expect(css()).not.toContain('.friendsrow');
  });
});

describe('small items', () => {
  it('Don’t plan says the area can be added later in Settings (mockup 1), on an area’s first page only', () => {
    expect(src('app/views/setup/Flow.tsx')).toContain('Don’t plan {NAME[area]}. You can add it later in Settings.');
  });
});
