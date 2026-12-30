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
  planBy: 'days',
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
    // Optional from 20 Dec (onboarding redesign; Fable's review S1).
    expect(firstRunProblem(ok({ last: '' }), true)).toBeNull();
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
  it('no username when it is chosen later (offline)', () => {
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
    d.saveProfile.mockResolvedValue('That username is taken');
    expect(await finishFirstRun(ok(), true, d)).toEqual({ field: 'handle', why: 'That username is taken' });
    expect(hasPlan()).toBe(false);
  });
  it('a name refused stops it too', async () => {
    const d = deps();
    d.saveProfile.mockResolvedValue('Enter a name without @');
    expect(await finishFirstRun(ok(), true, d)).toEqual({ field: 'first', why: 'Enter a name without @' });
  });
  it('no connection or a busy server: the plan is made anyway, the handle chosen later', async () => {
    for (const r of [
      'Can’t reach your account. Check your connection and try again.',
      'Too many tries. Wait a minute, then try again.',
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
  it('Welcome: what it does, the four areas, Get started, and no profile file (21 Dec; batch D: no example day)', async () => {
    const h = await draw('welcome.tsx', 'Welcome', { onStart: () => {} });
    expect(h).toMatch(/<h1[^>]*>Your whole day, on one plan<\/h1>/);
    // Tom's review, 28 Dec (item 2): the four areas, planned round the week; no "hour by hour" (Just the days plans no
    // times), and no made-up example day.
    expect(text(h)).toContain('Training, meals, study and habits, planned round your week.');
    expect(text(h)).not.toMatch(/hour by hour|Example|Tuesday/);
    expect(h).not.toContain('aria-label="Example');
    for (const x of ['Get started', 'How your data is handled']) expect(text(h)).toContain(x);
    expect(text(h)).not.toMatch(/profile|import/i);
    // Nothing untrue about Friends, and none of the old page.
    for (const x of ['Welcome to Slancio', 'Off until', 'Private to you', 'One ring', 'Signed in as'])
      expect(h, x).not.toContain(x);
  });
  it('Welcome lists the same areas as "What should Slancio plan?", in its order: Habits fourth (23 Dec rule)', async () => {
    const h = await draw('welcome.tsx', 'Welcome', { onStart: () => {} }),
      file = 'about.tsx',
      about = (await import(`../../src/app/views/onboarding/${file}`)) as unknown as {
        PLAN_AREAS: { name: string; cls: string; line: string }[];
      };
    const rows = [...(h.match(/<ul class="wareas"[\s\S]*?<\/ul>/)?.[0] ?? '').matchAll(/<li class="([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(rows).toEqual(about.PLAN_AREAS.map((a) => a.cls));
    expect(text(h)).toContain('Small things you want to do regularly');
  });
  it('About you (page 1 of 2, 20 Dec; slimmed 23 Dec): names, sex and born, no username or progress bar, Next never dimmed', async () => {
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
    for (const x of ['About you', 'First name', 'Last name (optional)']) expect(text(h), x).toContain(x);
    // The username and photo moved to Friends, and no progress bar (owner, 23 Dec).
    expect(h).not.toContain('And a photo, for Friends');
    expect(h).not.toContain('role="progressbar"');
    // Never dimmed (Fable's review M5, 20 Dec): tapped, it says what is missing.
    expect(h).toMatch(/<button type="button" class="btn">Next</);
    expect(h).toContain('autoComplete="given-name"');
    expect(h).toContain('autoComplete="family-name"');
    expect(text(h)).not.toMatch(/Anyone on Slancio|Only you see|Nothing else is shared/);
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
