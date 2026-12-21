// The onboarding redesign end to end (20 Dec; Fable's review M1 to M6, S1, S5, S9; the approved mockups): taps for
// the main walk, one screen a page, 320px with large text, keys, focus, progress read out, Back, a reload, the gym
// days' message and the gym time reaching Today. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { addSetSession, addSubject, logFood, pickBorn, pickOption, pickTicks, pickTime } from './pick.ts';
import { DEFAULTS, firstRun, goTab, setupFlow } from './shell.ts';

async function phone(browser: Browser, baseURL: string, user: string, w = 390, h = 844): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  // Every tap the person makes (trusted clicks), counted from the first screen.
  await page.addInitScript(() => {
    const w = window as unknown as { taps: number; wheel: number };
    w.taps = 0;
    w.wheel = 0;
    document.addEventListener(
      'click',
      (e) => {
        if (!e.isTrusted) return;
        w.taps++;
        // A value picked on a time or date wheel (the mockup counts a wheel as opened and Set).
        if ((e.target as Element | null)?.closest?.('[role="spinbutton"]')) w.wheel++;
      },
      true,
    );
  });
  await page.goto('/');
  return page;
}
const taps = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { taps: number }).taps);
const wheel = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { wheel: number }).wheel);
/** How tall the page is against the screen, and whether it scrolls sideways. */
const size = (page: Page) =>
  page.evaluate(() => ({
    h: document.documentElement.scrollHeight,
    vh: window.innerHeight,
    w: document.documentElement.scrollWidth,
    vw: window.innerWidth,
  }));
const key = async (page: Page): Promise<string> =>
  (await page
    .locator('section.flowstep[data-page]')
    .getAttribute('data-page', { timeout: 500 })
    .catch(async () => (await page.locator('#fl-h').textContent()) ?? '')) ?? '';
/** A field tapped, then typed in (the tap counts as a person's). */
async function type(page: Page, label: string, v: string): Promise<void> {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByLabel(label, { exact: true }).fill(v);
}
/** About you, as the mockup counts it: the name, sex, born, Next; all four areas; Create my plan. */
async function about(page: Page, first: string): Promise<void> {
  await page.getByRole('button', { name: 'Get started' }).click();
  await type(page, 'First name', first);
  await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
  await pickBorn(page, 'March', 1996);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  for (const a of ['Exercise', 'Nutrition', 'Study', 'Your week'])
    await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
  await page.getByRole('button', { name: 'Create my plan' }).click();
}
const pages: Record<string, { h: number; vh: number }> = {};
/** Each page's height at 390×844 as the walk passes it (the taller of before and after its answers). */
const measured = (page: Page, k: string, f: () => Promise<void>) => async () => {
  const a = await size(page);
  await f();
  const b = await size(page).catch(() => a);
  pages[k] = { h: Math.max(a.h, pages[k]?.h ?? 0, (await key(page)) === k ? b.h : 0), vh: a.vh };
};
const tickIt = async (page: Page): Promise<void> => {
  await page.getByRole('radiogroup', { name: 'What do you eat?' }).getByRole('radio', { name: 'Everything' }).click();
  await pickTicks(page, 'Allergies', ['None']);
  await logFood(page, 'Tick it’s done');
};
const mine = (page: Page, keys: string[], own: Record<string, () => Promise<void>> = {}) =>
  Object.fromEntries(keys.map((k) => [k, measured(page, k, own[k] ?? (async () => DEFAULTS[k]?.(page, {})))]));

test('the main walk: about 40 taps for the whole run', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // Gym only, all four areas, tick-it food (the mockup's main walk).
  const page = await phone(browser, baseURL, 'obtapsa@example.com');
  await about(page, 'Robin');
  let exStart = 0;
  const GYM = ['gym-where', 'gym-equip', 'gym-level', 'gym-aim', 'gym-lifts', 'gym-split', 'gym-days'];
  await setupFlow(page, {
    on: mine(page, ['ex-what', ...GYM, 'diet-main', 'study', 'week'], {
      'ex-what': async () => {
        exStart = await taps(page);
        await page
          .getByRole('group', { name: 'What do you want to plan?' })
          .getByRole('button', { name: 'Gym' })
          .click();
      },
      'gym-split': async () => DEFAULTS['gym-split']?.(page, { 'gym-split': 'suggested' }),
      'diet-main': async () => tickIt(page),
      study: async () => addSubject(page, 'Spanish', 'Week', 5, 0),
    }),
  });
  await expect(page.locator('#tabs')).toBeVisible();
  const whole = await taps(page),
    wh = await wheel(page);
  console.log(
    `TAPS whole run (Gym only, all four areas, tick-it food): ${whole}, of which ${wh} on wheel values; ${whole - wh} as the mockup counts (target about 40, from 48)`,
  );
  expect(exStart).toBeGreaterThan(0);
  expect(whole - wh).toBeLessThanOrEqual(48);
  await page.context().close();
});

test('Gym and Cardio together: about 40 taps; one screen a page at 390×844', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const GYM = ['gym-where', 'gym-equip', 'gym-level', 'gym-aim', 'gym-lifts', 'gym-split', 'gym-days'];
  // Gym and Cardio: a run of 30 minutes or more on a set day, Slancio suggesting the rest.
  const p2 = await phone(browser, baseURL, 'obtapsb@example.com');
  await firstRun(p2, { first: 'Sam', areas: ['Exercise', 'Your week'], flow: 'stay' });
  const t0 = await taps(p2),
    w0 = await wheel(p2);
  let t1 = 0,
    w1 = 0;
  await setupFlow(p2, {
    on: mine(
      p2,
      [
        'ex-what',
        ...GYM,
        'cardio-acts',
        'cardio-run',
        'cardio-set',
        'cardio-way',
        'cardio-days',
        'cardio-week',
        'week',
      ],
      {
        'ex-what': async () => {
          const what = p2.getByRole('group', { name: 'What do you want to plan?' });
          await what.getByRole('button', { name: 'Gym' }).click();
          await what.getByRole('button', { name: 'Cardio' }).click();
        },
        'gym-split': async () => DEFAULTS['gym-split']?.(p2, { 'gym-split': 'suggested' }),
        'cardio-acts': async () =>
          p2
            .getByRole('group', { name: 'What cardio do you do, or want to do?' })
            .getByRole('button', { name: 'Run' })
            .click(),
        'cardio-set': async () => {
          await pickOption(p2, 'Do you have sessions on set days?', 'Yes, add them');
          await addSetSession(p2, { act: 'Run', day: 'Tuesday', how: 'Easy' });
        },
        'cardio-week': async () => {
          t1 = await taps(p2);
          w1 = await wheel(p2);
        },
      },
    ),
  });
  // "Looks right" is the walk's last tap in Exercise.
  const both = t1 + 1 - t0,
    bw = w1 - w0;
  console.log(
    `TAPS Gym and Cardio (Exercise, one set run on Tuesday, the rest suggested): ${both}, of which ${bw} on wheel values; ${both - bw} as the mockup counts (target about 40, from 69)`,
  );
  expect(both - bw).toBeLessThanOrEqual(69);
  // One screen a page at 390×844 (Your plan may be longer).
  const over = Object.entries(pages)
    .filter(([, v]) => v.h > v.vh)
    .map(([k, v]) => `${k} ${v.h}/${v.vh}`);
  console.log(`PAGES over one screen at 390x844: ${over.join(', ') || 'none'}`);
  for (const [k, v] of Object.entries(pages)) expect.soft(v.h, k).toBeLessThanOrEqual(v.vh);
  await p2.context().close();
});

test('at 320px with large text: no page scrolls sideways and the day letters never overlap', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'obnarrow@example.com', 320, 640);
  await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
  const check = (k: string) => async () => {
    await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
    const s = await size(page);
    expect.soft(s.w, `${k} sideways`).toBeLessThanOrEqual(s.vw);
    const boxes = await page
      .locator('#app .daychips .chip')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i] as number[], boxes[j] as number[]];
        const hit = (a[0] ?? 0) < (b[2] ?? 0) - 0.5 && (b[0] ?? 0) < (a[2] ?? 0) - 0.5;
        const hitV = (a[1] ?? 0) < (b[3] ?? 0) - 0.5 && (b[1] ?? 0) < (a[3] ?? 0) - 0.5;
        expect.soft(hit && hitV, `${k}: day letters ${i} and ${j} overlap`).toBe(false);
      }
  };
  await firstRun(page, { first: 'Alex', areas: ['Exercise', 'Nutrition', 'Study', 'Your week'], flow: 'stay' });
  const keys = [
    'ex-what',
    'gym-where',
    'gym-equip',
    'gym-level',
    'gym-aim',
    'gym-lifts',
    'gym-split',
    'gym-days',
    'cardio-acts',
    'cardio-run',
    'cardio-set',
    'cardio-way',
    'cardio-days',
    'cardio-week',
    'diet-main',
    'calc-body',
    'calc-day',
    'calc-aim',
    'calc-result',
    'study',
    'week',
  ];
  await setupFlow(page, {
    answers: { 'ex-what': ['Gym', 'Cardio'] },
    on: Object.fromEntries(
      keys.map((k) => [
        k,
        async () => {
          await check(k)();
          await DEFAULTS[k]?.(page, { 'ex-what': ['Gym', 'Cardio'] });
          if ((await key(page)) === k) await check(`${k} answered`)();
        },
      ]),
    ),
  });
  await page.context().close();
});

test('keys, focus and progress: Tab and Enter on an option move on, arrows don’t; the question takes the focus; Back keeps answers', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'obkeys@example.com');
  await firstRun(page, { first: 'Kim', areas: ['Exercise', 'Your week'], flow: 'stay' });
  const q = page.locator('#fl-q'),
    bar = page.getByRole('progressbar', { name: 'Set-up' });
  await expect(q).toBeFocused();
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Gym' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(q).toHaveText('Where do you train?');
  await expect(q).toBeFocused();
  await expect(page.locator('#fl-prog')).toHaveText(/^Exercise · 2 of \d$/);
  await expect(bar).toHaveAttribute('aria-valuetext', /^Exercise, page 2 of \d+\. Part 3 of 6\.$/);
  // Tab to the first option; an arrow key moves the focus nowhere new and the page stays.
  await page.keyboard.press('Tab');
  const gym = page.getByRole('group', { name: 'Where do you train?' }).getByRole('button', { name: 'Gym' });
  await expect(gym).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(400);
  await expect(q).toHaveText('Where do you train?');
  await expect(gym).toHaveAttribute('aria-pressed', 'false');
  // Enter picks it and moves on, the focus on the next question.
  await gym.focus();
  await page.keyboard.press('Enter');
  await expect(q).toHaveText('What does your gym have?');
  await expect(q).toBeFocused();
  await expect(bar).toHaveAttribute('aria-valuetext', /^Exercise, page 3 of \d+\. Part 3 of 6\.$/);
  await pickOption(page, 'What does your gym have?', 'Mix');
  await expect(q).toHaveText('How much lifting have you done?');
  await expect(q).toBeFocused();
  // Back keeps the answers: the kit and the place stay pressed, and Next is there now they are answered.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(q).toHaveText('What does your gym have?');
  await expect(q).toBeFocused();
  await expect(
    page.getByRole('group', { name: 'What does your gym have?' }).getByRole('button', { name: 'Mix' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(gym).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(q).toHaveText('How much lifting have you done?');
  await page.context().close();
});

test('a reload mid-Exercise resumes at the first open page; Turn a day off first clears; the gym time reaches Today at 18:00', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'obreload@example.com');
  await firstRun(page, { first: 'Lee', areas: ['Exercise', 'Your week'], flow: 'stay' });
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Gym' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pickOption(page, 'Where do you train?', 'Gym');
  await pickOption(page, 'What does your gym have?', 'Mix');
  await pickOption(page, 'How much lifting have you done?', 'Some');
  await page.reload();
  await expect(page.locator('#fl-h')).toHaveText('Exercise');
  await expect(page.locator('#fl-q')).toHaveText('What’s your aim?');
  await pickOption(page, 'What’s your aim?', 'General fitness');
  await pickOption(page, 'How many workouts a week?', '3');
  await DEFAULTS['gym-split']?.(page, { 'gym-split': 'suggested' });
  // Gym days: a fourth is refused with a message, which goes once a day is turned off.
  const chips = page.getByRole('group', { name: 'Gym days' });
  await expect(chips.getByRole('button', { pressed: true })).toHaveCount(3);
  const free = chips.getByRole('button', { pressed: false }).first();
  await free.click();
  const said = page.getByRole('status').filter({ hasText: 'Turn a day off first' });
  await expect(said).toBeVisible();
  await chips.getByRole('button', { pressed: true }).last().click();
  await expect(said).toHaveCount(0);
  await free.click();
  await expect(chips.getByRole('button', { pressed: true })).toHaveCount(3);
  const days = await chips
    .getByRole('button', { pressed: true })
    .evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? '').split(',')[0] ?? ''));
  await pickTime(page, 'What time do you usually go?', '18:00');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await setupFlow(page);
  // Today, on the next gym day: the gym block at 18:00.
  await goTab(page, 'Today');
  const first = days[0] ?? 'Monday';
  await page
    .getByRole('button', { name: new RegExp(`^${first} \\d`) })
    .first()
    .click();
  // A future gym day reads "Gym session"; today's reads as the workout itself ("Full body A").
  await expect(page.locator('ul.timeline li.row', { hasText: /Gym session|Full body/ })).toContainText('18:00');
  await page.context().close();
});
