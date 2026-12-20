// The first run (14 Dec): About you (first name, last name and @handle, all needed; a photo if wanted) and what to
// plan (none ticked to start), on one screen. Creating the plan never waits on Friends: a taken handle stops it, so
// another can be chosen, but no connection, a refusal or a slow answer still creates the plan, and the handle is
// chosen later on Friends. Made-up people only.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { firstRunProblem, finishFirstRun, suggestHandle, type FirstRun } from '../../src/app/lib/firstrun.ts';
import { _setDocsForTest, cfg, hasPlan } from '../../src/app/lib/docs.ts';

const NONE = { exercise: false, diet: false, study: false, planner: false };
const ok = (o: Partial<FirstRun> = {}): FirstRun => ({
  first: 'Robin',
  last: 'Kerr',
  handle: 'robin_kerr',
  sex: 'female',
  born: '1996-03',
  areas: { ...NONE, exercise: true },
  pic: null,
  ...o,
});

// A first run: no plan yet.
const fresh = (): void => _setDocsForTest({});
beforeEach(fresh);

describe('the suggested username', () => {
  it('is the names joined by _, lower case, accents dropped, within the rules', () => {
    expect(suggestHandle('Robin', 'Kerr')).toBe('robin_kerr');
    expect(suggestHandle('Zoë', 'Brontë-Smith')).toBe('zoe_bronte_smith');
    expect(suggestHandle(' Mary Ann ', "O'Neil")).toBe('mary_ann_o_neil');
    expect(suggestHandle('2Pac', 'Shakur')).toBe('pac_shakur');
    expect(suggestHandle('Christopher', 'Montgomery-Wellington')).toHaveLength(20);
    expect(suggestHandle('Christopher', 'Montgomery-Wellington')).not.toMatch(/_$/);
  });
  it('is nothing when too little is left, or it would be reserved', () => {
    expect(suggestHandle('李', '伟')).toBe('');
    expect(suggestHandle('Мария', 'Иванова')).toBe('');
    expect(suggestHandle('Al', '')).toBe('');
    expect(suggestHandle('Admin', 'Smith')).toBe('');
  });
});

describe('what is missing', () => {
  it('says the first thing missing, in order', () => {
    expect(firstRunProblem(ok({ first: '  ' }), true)).toEqual({ field: 'first', why: 'Add your first name' });
    expect(firstRunProblem(ok({ last: '' }), true)).toEqual({ field: 'last', why: 'Add your last name' });
    expect(firstRunProblem(ok({ handle: '' }), true)).toEqual({ field: 'handle', why: 'Choose a username' });
    expect(firstRunProblem(ok({ handle: 'ab' }), true)).toEqual({
      field: 'handle',
      why: 'Use at least three characters',
    });
    expect(firstRunProblem(ok({ areas: NONE }), true)).toEqual({ field: 'areas', why: 'Choose at least one' });
    expect(firstRunProblem(ok(), true)).toBeNull();
  });
  it('a name with an @ is refused; any other name is the person’s own business, even one letter', () => {
    expect(firstRunProblem(ok({ first: 'robin@x' }), true)?.field).toBe('first');
    expect(firstRunProblem(ok({ last: 'K' }), true)).toBeNull();
  });
  it('no username when it is chosen later (offline, or Friends paused)', () => {
    expect(firstRunProblem(ok({ handle: '' }), false)).toBeNull();
  });
});

describe('creating the plan', () => {
  const deps = () => ({
    saveProfile: vi.fn(async () => true as true | string),
    savePic: vi.fn(async () => true as true | string),
    makePic: vi.fn(async () => 'AAAA' as string | null),
  });
  it('saves the Friends profile as "First Last", the photo, then the plan with the first name', async () => {
    const d = deps(),
      blob = new Blob(['x']);
    expect(await finishFirstRun(ok({ pic: blob }), true, d)).toBe(true);
    expect(d.saveProfile).toHaveBeenCalledWith('robin_kerr', 'Robin Kerr');
    expect(d.makePic).toHaveBeenCalledWith(blob);
    expect(d.savePic).toHaveBeenCalledWith('AAAA');
    expect(hasPlan()).toBe(true);
    expect(cfg().settings.name).toBe('Robin');
  });
  it('plans only the areas ticked, with no made-up weigh-in', async () => {
    expect(await finishFirstRun(ok({ areas: { ...NONE, diet: true } }), true, deps())).toBe(true);
    const s = cfg().settings;
    expect([s.track.train, s.track.study, s.track.food]).toEqual([false, false, 'meals']);
    expect(s.weighDays).toEqual([]);
    expect(s.show.weigh).toBe(false);
    expect(s.setup?.todo).toEqual(['diet']);
  });
  it('a handle taken meanwhile stops it, nothing made, so another can be chosen', async () => {
    const d = deps();
    d.saveProfile.mockResolvedValue('That handle is taken');
    expect(await finishFirstRun(ok(), true, d)).toEqual({ field: 'handle', why: 'That handle is taken' });
    expect(hasPlan()).toBe(false);
  });
  it('a name refused stops it too', async () => {
    const d = deps();
    d.saveProfile.mockResolvedValue('Enter a name without @');
    expect(await finishFirstRun(ok(), true, d)).toEqual({ field: 'first', why: 'Enter a name without @' });
  });
  it('no connection, a busy server or a paused Friends: the plan is made anyway, the handle chosen later', async () => {
    for (const r of [
      'Can’t reach your account. Check your connection and try again.',
      'Too many tries. Wait a minute, then try again.',
      'Friends is paused while your deleted data is kept',
    ]) {
      fresh();
      const d = deps();
      d.saveProfile.mockResolvedValue(r);
      expect(await finishFirstRun(ok({ pic: new Blob(['x']) }), true, d), r).toBe(true);
      expect(d.savePic, r).not.toHaveBeenCalled();
      expect(hasPlan(), r).toBe(true);
    }
  });
  it('an answer that never comes: the plan is made after 10 seconds', async () => {
    vi.useFakeTimers();
    const d = deps();
    d.saveProfile.mockReturnValue(new Promise(() => {}));
    const r = finishFirstRun(ok(), true, d);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await r).toBe(true);
    expect(hasPlan()).toBe(true);
    vi.useRealTimers();
  });
  it('a photo that can’t be used or saved never stops the plan', async () => {
    const d = deps();
    d.makePic.mockResolvedValue(null);
    expect(await finishFirstRun(ok({ pic: new Blob(['x']) }), true, d)).toBe(true);
    expect(d.savePic).not.toHaveBeenCalled();
    const e = deps();
    e.savePic.mockResolvedValue('That photo can’t be used. Try another.');
    fresh();
    expect(await finishFirstRun(ok({ pic: new Blob(['x']) }), true, e)).toBe(true);
  });
  it('choosing later: no profile is asked for, and the plan is made', async () => {
    const d = deps();
    expect(await finishFirstRun(ok({ handle: '' }), false, d)).toBe(true);
    expect(d.saveProfile).not.toHaveBeenCalled();
    expect(hasPlan()).toBe(true);
  });
});

describe('the screens', () => {
  type Screen = import('react').FunctionComponent<Record<string, unknown>>;
  const draw = async (file: string, name: string, props: Record<string, unknown> = {}): Promise<string> => {
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const m = (await import(`../../src/app/views/onboarding/${file}`)) as Record<string, Screen>;
    return renderToStaticMarkup(createElement(m[name] as Screen, props));
  };
  const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  it('Welcome: what it does, an example day read out as one line, Get started and the profile file', async () => {
    const h = await draw('welcome.tsx', 'Welcome', { onStart: () => {} });
    expect(h).toMatch(/<h1[^>]*>Your whole day, on one plan<\/h1>/);
    expect(h).toMatch(/role="img" aria-label="Example: Tuesday/);
    for (const x of ['Get started', 'I was sent a profile file', 'How your data is handled'])
      expect(text(h)).toContain(x);
    // Nothing untrue about Friends, and none of the old page.
    for (const x of ['Welcome to Slancio', 'Off until', 'Private to you', 'One ring', 'Signed in as'])
      expect(h, x).not.toContain(x);
  });
  it('About you: photo, names and username, areas none ticked, Create my plan not ready, no note under the username', async () => {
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
    const h = await draw('about.tsx', 'AboutYou', { onBack: () => {} });
    for (const x of ['About you', 'Add a photo', 'First name', 'Last name', 'Username', 'What should Slancio plan?'])
      expect(text(h), x).toContain(x);
    expect(h.match(/role="checkbox" [^>]*aria-checked="false"/g)).toHaveLength(4);
    // Progress (Fable's review M4, 20 Dec): nothing ticked yet, so all four areas and Your health are counted.
    expect(h).toContain(
      'role="progressbar" aria-label="Set-up" aria-valuemin="0" aria-valuemax="8" aria-valuenow="1" aria-valuetext="About you. Part 1 of 8."',
    );
    for (const x of ['Exercise', 'Nutrition', 'Study', 'Your week']) expect(text(h), x).toContain(x);
    // Never dimmed (Fable's review M5, 20 Dec): tapped, it says what is missing.
    expect(h).toMatch(/<button type="button" class="btn" aria-busy="false">Create my plan</);
    expect(h).toContain('autoComplete="given-name"');
    expect(h).toContain('autoComplete="family-name"');
    expect(text(h)).not.toMatch(/Anyone on Slancio|Only you see|Nothing else is shared/);
    // Friends paused after a delete: no username, said in one line.
    social._setSocialForTest({
      loaded: true,
      me: null,
      paused: { until: Date.now() + 86_400_000 },
      requests: [],
      following: [],
      followers: [],
      blocked: [],
      counts: { requests: 0, following: 0, followers: 0 },
    });
    const p = await draw('about.tsx', 'AboutYou', { onBack: () => {} });
    expect(p).not.toContain('id="fr-handle"');
    expect(text(p)).toContain('Friends is paused while your deleted data is kept.');
  });
});

describe('review fixes (14 Dec)', () => {
  it('letters that don’t come apart still make a username; a name of invisible characters is missing, not "@"', () => {
    expect(suggestHandle('Søren', 'Æbelø')).toBe('soren_aebelo');
    expect(suggestHandle('Łukasz', 'Weiß')).toBe('lukasz_weiss');
    expect(firstRunProblem(ok({ first: '​' }), true)).toEqual({ field: 'first', why: 'Add your first name' });
  });
  it('an existing Friends profile, unchanged, is not saved again; changed, it is', async () => {
    const save = vi.fn(async () => true as true | string),
      d = { saveProfile: save, savePic: vi.fn(), makePic: vi.fn(), me: { handle: 'robin_kerr', name: 'Robin Kerr' } };
    expect(await finishFirstRun(ok(), true, d as never)).toBe(true);
    expect(save).not.toHaveBeenCalled();
    fresh();
    expect(await finishFirstRun(ok({ last: 'Kerr-Lee' }), true, d as never)).toBe(true);
    expect(save).toHaveBeenCalledWith('robin_kerr', 'Robin Kerr-Lee');
  });
});
