// Onboarding redesign, part C (20 Dec; Fable's review S1, S5, M6, S9; the owner's answers and the approved mockups):
// About you in two pages, Your week's work hours as chips, and the last look with the whole week and Your Monday.
// Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishFirstRun, firstRunProblem, type FirstRun } from '../../src/app/lib/firstrun.ts';
import { _setDocsForTest, cfg } from '../../src/app/lib/docs.ts';
import { fullName } from '../../src/app/lib/areas.ts';
import { aboutProgress } from '../../src/app/lib/pages.ts';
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
    // Never taken from a Friends name that starts with the first name.
    expect(fullName(cfg(), 'Robin Someone')).toBe('Robin');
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
  it('progress: About you, page 1 or 2 of 2', () => {
    expect(aboutProgress(NONE).text).toBe('About you, page 1 of 2. Part 1 of 7.');
    expect(aboutProgress({ ...NONE, study: true }, 2)).toMatchObject({
      text: 'About you, page 2 of 2. Part 1 of 4.',
      fill: [1, 0, 0, 0],
    });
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
      'Gym workouts and cardio, placed on the days you can train',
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
      gym: true,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'some' as const,
      aim: 'general' as const,
      lifts: 3,
    };
    return { ...d, split: F.suggested(d), gymTime };
  };
  beforeEach(() => fresh());
  it('"Do you work set hours?" is Yes or No as chips', () => {
    F.keepDraft('planner', F.weekDraft());
    const h = renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: 'planner' }));
    expect(h).toMatch(
      /<div class="chips" role="radiogroup" aria-label="Do you work set hours\?"><button type="button" role="radio" aria-checked="false" class="chip" tabindex="0">Yes<\/button><button type="button" role="radio" aria-checked="false" class="chip" tabindex="-1">No<\/button>/,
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
      cardio: 'yes' as const,
      cardioWay: 'own' as const,
      cardioMore: ['walk' as const],
      cardioSet: 'yes' as const,
      cardioExtra: [WALK],
    };
    expect(F.saveArea('exercise', { ...d0, split: F.suggested(d0), gymTime: '18:00' })).toBeNull();
    expect(F.saveArea('study', { subjects: [subj()], gone: [] })).toBeNull();
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '22:30', works: false })).toBeNull();
    return LL.lookMonday();
  }
  const rowsOf = (d: string) =>
    splitDay(timeline(d)).schedule.map((x) =>
      x.k === 'block' ? `${x.t} ${x.b.kind} ${x.b.label}` : x.k === 'cardio' ? `${x.t} cardio ${x.label}` : x.k,
    );
  it('098: a Monday on Today has the study set up in the first run (no time was asked, so none is made up) and the walk', async () => {
    const mon = await plan();
    const r = rowsOf(mon);
    expect(r).toContain(' study Spanish');
    expect(r.some((x) => /^\d\d:\d\d cardio Walk$/.test(x))).toBe(true);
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
    // Weekly: no days, so nothing on the week.
    F._resetFlowForTest();
    const w = F.draftOf('study').subjects[0] as F.SubjectDraft;
    expect(F.saveArea('study', { subjects: [{ ...w, target: 'weekly', mins: 300, days: [] }], gone: [] })).toBeNull();
    expect(study()).toEqual([]);
  });
  it('the week chart and its words come from the timeline; the walk and the gym are drawn, untimed study is in the words', async () => {
    const mon = await plan();
    const wk = LL.weekLook(mon);
    expect(wk.text[1]).toBe('Monday: Walk, Full body A, study');
    expect(wk.text[6]).toBe('Saturday: Walk');
    expect(wk.cardio && wk.walk).toBe(true);
    const drawn = (wk.schedule[1] ?? []).map((b) => `${b.kind}${b.e ? '' : ' mark'}`);
    expect(drawn.filter((x) => x === 'gym')).toHaveLength(2);
    expect(drawn).not.toContain('study');
  });
  it('Your Monday: training, cardio, walks and study in time order, five at most, no meals, waking or work', async () => {
    const mon = await plan();
    expect(LL.dayRows(mon)).toEqual([
      { at: expect.stringMatching(/^\d\d:\d\d$/), label: 'Walk · 30 min', cls: 's-train' },
      { at: '18:00', label: expect.stringMatching(/^.+ · about \d+ min$/), cls: 's-train' },
      { at: '', label: 'Study · Spanish · 1 h 30 min', cls: 's-study' },
    ]);
    expect(LL.dayRows(mon, 2)).toHaveLength(2);
  });
  // Your first week (owner, 23 Dec; it was the last look): each day's training and study, Monday first, from the same
  // rows as Your Monday; Change rows that open each area's full pages; Start.
  it('Your first week: the days, Monday first, each with its rows or Rest; Change rows; Start', async () => {
    await plan();
    F.skipHabits();
    const h = renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: 'last' })),
      t = text(h);
    expect(h).toMatch(/<h1 id="fl-h" tabindex="-1">Your first week<\/h1>/);
    expect(h).toContain('aria-label="Your first week"');
    expect(t).toMatch(/^\s*Your first week Everything here can be changed later\. Mon /);
    expect(t).toContain('Study · Spanish · 1 h 30 min');
    expect(t).not.toMatch(/Breakfast|Wake up|Go to bed/);
    expect(t).toMatch(
      /Workouts Full body, 3 days .* Change Times Gym 18:00 Change Study .* Change Plan by Days and times Change/,
    );
    expect(h).toContain('<button type="button" class="btn">Start</button>');
    expect(t).not.toContain('Wake-up, bedtime and work');
  });
  it('Your Monday is the next Monday, or today on a Monday', () => {
    expect(LL.lookMonday('2026-12-20')).toBe('2026-12-21');
    expect(LL.lookMonday('2026-12-21')).toBe('2026-12-21');
    expect(LL.lookMonday('2026-12-22')).toBe('2026-12-28');
  });
  it('Welcome’s example is the same card', () => {
    expect(src('app/views/onboarding/welcome.tsx')).toContain('<DayCard');
    expect(src('app/views/onboarding/welcome.tsx')).not.toContain('className="exday"');
  });
});

describe('small items', () => {
  it('Don’t plan says the area can be added later in Settings (mockup 1), on an area’s first page only', () => {
    expect(src('app/views/setup/Flow.tsx')).toContain('Don’t plan {NAME[area]}. You can add it later in Settings.');
  });
});

describe('fixes from the screenshots (20 Dec)', () => {
  const css = (): string => src('app/styles.css');
  it('Your week (Cardio) names the workouts whole, as mockup 14 does ("Full body A", not "Full")', async () => {
    docs();
    F._resetFlowForTest();
    const d0 = {
      ...F.exDraft(),
      gym: true,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'some' as const,
      aim: 'general' as const,
      lifts: 3,
      cardio: 'yes' as const,
      cardioWay: 'own' as const,
      cardioList: [{ id: 'c1', day: 2, act: 'run' as const, type: 'easy' as const, mins: 20 }],
    };
    const d = { ...d0, split: F.suggested(d0) };
    const items = F.weekPreview(d).flatMap((x) => x.items);
    expect(items.filter((x) => /^Full body [AB]$/.test(x)).length).toBe(3);
    expect(items).not.toContain('Full');
    // The gym days' words under the letters stay short.
    expect(F.gymWords(d)).toEqual(['Full', 'Full', 'Full']);
  });
  it('Your week’s rows: no bullets, the day beside its sessions, a hairline between days', () => {
    expect(css()).toContain('.wkrows{list-style:none;margin:0}');
    expect(css()).toContain('.wkrows li + li > .row::before{content:""}');
  });
  it('a picker row’s answer never breaks a letter a line ("Not set" at 320px)', () => {
    expect(css()).toContain('.fgroup div.f > .pickbtn{min-width:min-content}');
  });
  it('weigh-ins in set-up are chips, nothing picked (an empty grey segmented row reads as off)', () => {
    expect(src('app/views/setup/DietStep.tsx')).toMatch(/title="How often do you want to weigh in\?"\s+chips/);
    expect(src('app/components/WeighIn.tsx')).toContain("className={chips ? 'chips tap' : 'seg tap'}");
  });
  it('set-up keeps no room under the page for a tab bar it hasn’t got', () => {
    expect(css()).toContain('#app.onboard:has(> .flowstep){padding-bottom:calc(32px + env(safe-area-inset-bottom))}');
  });
  it('the username and photo moved to Friends’ profile sheet (23 Dec); its row’s style stays for older screens', () => {
    expect(src('app/components/sheets/social.tsx')).toContain('<SheetPage title="Your profile"');
    expect(css()).toContain('.friendsrow .what{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}');
  });
});
