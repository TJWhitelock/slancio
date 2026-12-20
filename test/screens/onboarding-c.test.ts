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
import { useDocs } from '../fixtures.ts';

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
    expect(aboutProgress(NONE).text).toBe('About you, page 1 of 2. Part 1 of 8.');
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
    expect(t).toContain('About you · 1 of 2');
    expect(h).toContain('aria-valuetext="About you, page 1 of 2. Part 1 of 8."');
    for (const x of ['First name', 'Last name (optional)', 'Sex', 'Female', 'Male', 'Born']) expect(t, x).toContain(x);
    expect(t).toContain('Used for calorie floors and age rules. Other people never see them.');
    // Read with the sex question.
    expect(h).toMatch(/role="radiogroup" aria-label="Sex" aria-describedby="fr-why"/);
    expect(t).toContain('Username and photo, for Friends');
    expect(h).toMatch(/aria-haspopup="dialog"[^>]*>[\s\S]*Change<\/span><\/button>/);
    // The username and the photo picker are in the sheet, not on the page; the areas are page 2.
    expect(h).not.toContain('id="fr-handle"');
    expect(h).not.toContain('type="file"');
    expect(t).not.toContain('What should Slancio plan?');
    expect(h).toContain('aria-label="Back to Welcome"');
    expect(h).toMatch(/<button type="button" class="btn">Next<\/button>/);
    // The old Back under the button has gone.
    expect(h).not.toContain('btn text sm self-center');
  });
  it('page 2: what to plan, the line from the mockup, Create my plan; Create with a taken handle opens the sheet', () => {
    const s = src('app/views/onboarding/about.tsx');
    expect(s).toContain('Pick any. You can add or remove one later in Settings.');
    expect(s).toContain("{page === 1 ? 'About you' : 'What should Slancio plan?'}");
    expect(s).toContain("{busy ? 'Creating…' : 'Create my plan'}");
    // Whatever is wrong with the username (taken at Create too) opens its sheet with the words, focus on the field.
    expect(s).toMatch(/if \(p\.field === 'handle'\) \{\s+setErr\(null\);\s+openFriends\(p\.why\);/);
    expect(s).toContain('if (p.err) requestAnimationFrame(() => input.current?.focus());');
  });
  it('the signed-in line wraps at 320px', () => {
    expect(src('app/styles.css')).toContain('.signedin small{max-width:100%;text-align:center;overflow-wrap:anywhere}');
  });
});

describe('10: Your week', () => {
  const ALL = { exercise: true, study: false, diet: false, planner: true };
  async function fresh(areas = ALL): Promise<void> {
    useDocs();
    F._resetFlowForTest();
    expect(
      await finishFirstRun(run({ handle: '', areas }), false, {
        saveProfile: async () => true as const,
        savePic: async () => true as const,
        makePic: async () => null,
      }),
    ).toBe(true);
    F.skipHealth();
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
