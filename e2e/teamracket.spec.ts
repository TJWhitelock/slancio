// Team sport and Racket sport exercises in the browser, on a touch phone (22 Dec; the team-racket plan, the owner's
// Recommended answers and mockups). Set-up's "Which sport?" lines name each sport's own work; the split sheet shows
// the side lunge and hip adduction for Team, and one day a week's line for Racket at 320px in dark with large text;
// a Racket plan's Upper A ends with the cable outward turn (start and end pictures only) and Lower A has the Pallof press
// in the plank's place and the side lunge (a moving figure); a Team plan at home with nothing has the bodyweight side
// lunge and the side plank. Review (22 Dec): at home with dumbbells the side-lying outward turn shows start and end
// pictures; at 65 and over the side lunge holding a support has its own demo. Each test signs in as its own made-up
// person; the clock is pinned.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { iso, wkStart } from '../src/shared/model/dates.ts';
import { chooseSplit } from '../src/shared/model/exerciseplan.ts';
import type { HomeKit } from '../src/shared/model/library.ts';
import { type AimSport, SPLITS, type SplitKey } from '../src/shared/model/splits.ts';
import { fixturePlan, seed } from './fixture.ts';
import { aboutYou, DEFAULTS, setupFlow, toWorkout } from './shell.ts';

/** A name as a literal in a RegExp (every special character escaped, backslash included). */
const esc = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SHOTS = 'test-results/teamracket';
const TEAM =
  'General fitness reps, heavier sets on one or two leg lifts, plus hamstring, inner-thigh and side-to-side work';
const RACKET = 'General fitness reps, heavier sets on one or two leg lifts, plus shoulder, trunk and side-to-side work';
const ONE_DAY = 'One day a week has room for the shared leg work only.';
// Monday 21 and Tuesday 22 December 2026, mid-morning.
const MON = new Date(2026, 11, 21, 10, 0);
const TUE = new Date(2026, 11, 22, 10, 0);

const sheet = (p: Page): Locator => p.locator('#sheet');
const settle = (p: Page) => p.waitForTimeout(400);
/** Every control on show is at least 44px tall and wide. */
async function big(where: Locator): Promise<void> {
  for (const b of await where.locator('button:visible, [role="radio"]:visible').all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    // The hit area the button's ::after adds above and below, as drawn (L1 review: read, not assumed from the class).
    const pad = await b.evaluate((e) => {
      const a = getComputedStyle(e, '::after');
      return a.content !== 'none' && a.display !== 'none' && a.position === 'absolute'
        ? Math.max(0, -(Number.parseFloat(a.top) || 0) - (Number.parseFloat(a.bottom) || 0))
        : 0;
    });
    const name = (await b.getAttribute('aria-label')) ?? (await b.innerText());
    expect.soft(Math.round(r.height + pad), `${name} height`).toBeGreaterThanOrEqual(44);
    expect.soft(Math.round(r.width), `${name} width`).toBeGreaterThanOrEqual(44);
  }
}
async function phone(
  browser: Browser,
  baseURL: string,
  user: string,
  o: { w?: number; h?: number; dark?: boolean; at?: Date; text?: string } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: o.w ?? 390, height: o.h ?? 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'no-preference',
    ...(o.dark ? { colorScheme: 'dark' as const } : {}),
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(o.at ?? MON);
  if (o.text) await seed(page, o.text);
  await page.goto('/');
  return page;
}
/** The plan's account with the workout named `name` done on `d`. */
function withDone(text: string, d: string, name: string): string {
  const j = JSON.parse(text) as {
      docs: Record<string, { t: number; data: Record<string, unknown> }>;
    },
    ws = (j.docs.cfg?.data.workouts ?? {}) as Record<string, { name: string }>,
    k = Object.keys(ws).find((x) => ws[x]?.name === name);
  (j.docs[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = { gym: { choice: k, done: true } };
  return JSON.stringify(j);
}
/** A plan on a ready-made split for a sport, built as set-up builds it (gym blocks only on the split's days). */
function plan(id: SplitKey, sport: AimSport, at: Date, home?: HomeKit[], born?: string): string {
  return fixturePlan(at, (c) => {
    if (born) c.settings.born = born;
    const days = [...SPLITS[id].weekdays],
      gym = Object.values(c.schedule)
        .flat()
        .find((b) => b.kind === 'gym');
    for (const d of [0, 1, 2, 3, 4, 5, 6])
      if (!days.includes(d)) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
      // Each of the split's days has its gym block, as a saved plan does (Health offers Start only on a day with a
      // workout planned, set-up audit C5).
      else if (gym && !(c.schedule[d] ?? []).some((b) => b.kind === 'gym'))
        c.schedule[d] = [...(c.schedule[d] ?? []), { ...gym, id: `${gym.id}${d}` }];
    const r = chooseSplit(
      c,
      {
        id,
        aim: 'run',
        sport,
        level: 'some',
        place: home ? 'home' : 'gym',
        ...(home ? { kit: home } : {}),
        weekdays: days,
      },
      wkStart(iso(at)),
    );
    if (!r.ok) throw new Error(r.problem);
    Object.assign(c, r.cfg);
  });
}
const upNext = (p: Page): Locator => p.locator('#app .upnext');

test('set-up: Which sport? names Team and Racket sport’s own work; Team’s workouts have the side lunge and adduction', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'teamsetupaim@example.com');
  await aboutYou(page, { areas: ['Exercise'] });
  await setupFlow(page, {
    on: {
      'ex-training': async (p) => {
        await p.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
        await p.getByRole('group', { name: 'Lifting so far' }).getByRole('button', { name: 'Some' }).click();
        await p
          .getByRole('group', { name: 'Main aim' })
          .getByRole('button', { name: 'Help with a sport', exact: true })
          .click();
        const sports = p.getByRole('group', { name: 'Which sport?' });
        await expect(sports.getByRole('button', { name: /^Team sport/ })).toHaveText(
          new RegExp(`^Team sport\\s*${TEAM}$`),
        );
        await expect(sports.getByRole('button', { name: /^Racket sport/ })).toHaveText(
          new RegExp(`^Racket sport\\s*${RACKET}$`),
        );
        await sports.getByRole('button', { name: /^Team sport/ }).click();
        await big(sports);
        await settle(p);
        await p.screenshot({ path: `${SHOTS}/01-aim-team.png`, fullPage: true });
      },
      // Three workouts of about 75 minutes (nothing cut to fit), the split's workouts from its row.
      'ex-lift-week': async (p) => {
        await DEFAULTS['ex-lift-week']?.(p, { 'ex-mins': '75 min' });
        await p.getByRole('button', { name: /^Change workouts/ }).click();
        await sheet(p).getByRole('button', { name: 'See the workouts' }).click();
        const s = sheet(p);
        await expect(s.locator('.spwork li', { hasText: /^Full body A:/ })).toContainText('side plank (per side)');
        await expect(s.locator('.spwork li', { hasText: /^Full body A:/ })).not.toContainText(/\bplank,/);
        await expect(s.locator('.spwork li', { hasText: /^Full body B:/ })).toContainText(
          'goblet side lunge (per leg), seated hip adduction',
        );
        // Nothing else added: no "Added for" line, no one-day line on three days.
        await expect(s).not.toContainText(/Added for|One day a week has room/);
        await big(s);
        await s.locator('.spwork li', { hasText: /^Full body B:/ }).scrollIntoViewIfNeeded();
        await settle(p);
        await s.screenshot({ path: `${SHOTS}/02-team-split-sheet.png` });
        await s.getByRole('button', { name: 'Done', exact: true }).click();
        await expect(s).toHaveCount(0);
      },
    },
  });
  await expect(page.locator('#tabs')).toBeVisible();
  await page.context().close();
});

test('at 320px in dark with large text: Racket sport on one day a week says it has room for the shared leg work only', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'racketoneday@example.com', { w: 320, h: 640, dark: true });
  await aboutYou(page, { areas: ['Exercise'] });
  await setupFlow(page, {
    until: 'ex-lift-week',
    on: {
      'ex-training': async (p) => {
        await p.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
        await p.getByRole('group', { name: 'Lifting so far' }).getByRole('button', { name: 'Some' }).click();
        await p
          .getByRole('group', { name: 'Main aim' })
          .getByRole('button', { name: 'Help with a sport', exact: true })
          .click();
        await p
          .getByRole('group', { name: 'Which sport?' })
          .getByRole('button', { name: /^Racket sport/ })
          .click();
      },
    },
  });
  // One workout a week of about 75 minutes, the split's workouts from its row.
  await DEFAULTS['ex-lift-week']?.(page, { 'ex-mins': '75 min' });
  const fewer = page.getByRole('button', { name: 'Fewer, weight training sessions a week' });
  while (
    (await page.getByRole('group', { name: 'Weight training sessions a week' }).locator('output').textContent()) !== '1'
  )
    await fewer.click();
  await page.getByRole('button', { name: /^Change workouts/ }).click();
  await sheet(page).getByRole('button', { name: 'See the workouts' }).click();
  const s = sheet(page);
  await expect(s.getByText(ONE_DAY, { exact: true })).toBeVisible();
  // After Room for cardio, before the workouts.
  const order = await s.locator('.spfacts > *').allInnerTexts();
  const at = order.indexOf(ONE_DAY);
  expect(order[at - 1]).toMatch(/^Room for cardio:/);
  expect(order[at + 1]).toMatch(/^Full body:/);
  await expect(s.locator('.spwork li', { hasText: /^Full body:/ })).toContainText('cable Pallof press (per side)');
  await expect(s.locator('.spwork li', { hasText: /^Full body:/ })).not.toContainText(/side lunge|external rotation/);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const wide = await page.evaluate(() => {
    const e = document.querySelector('#sheet .spage');
    return e ? e.scrollWidth - e.clientWidth : 0;
  });
  expect.soft(wide, 'sheet sideways').toBeLessThanOrEqual(0);
  await big(s);
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/03-racket-oneday-dark-320-200.png` });
  await s.getByText(ONE_DAY, { exact: true }).scrollIntoViewIfNeeded();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/04-racket-oneday-line-dark-320-200.png` });
  await page.context().close();
});

test('Racket sport, Upper A: the cable outward turn last, 2 × 10–15, and its demo as start and end pictures only', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'racketupper@example.com', { at: MON, text: plan('ul4', 'racket', MON) });
  await toWorkout(page);
  await expect(page.locator('.wbar .mid b')).toHaveText('Upper A');
  const rows = upNext(page).getByRole('button');
  await expect(rows.last()).toHaveAccessibleName(/^\d+\. Cable external rotation \(per arm\)$/);
  await expect(rows.last()).toContainText('2 × 10–15');
  await big(upNext(page));
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/05-racket-upper-a.png` });
  await rows.last().click();
  await expect(page.locator('#wex-h')).toHaveText('Cable external rotation (per arm)');
  await page.getByRole('button', { name: 'How to do it: Cable external rotation (per arm)' }).click();
  const s = sheet(page);
  await expect(
    s.getByRole('group', { name: 'Cable external rotation (per arm): start and end positions' }),
  ).toBeVisible();
  await expect(s.locator('figcaption')).toHaveText(['Start', 'End']);
  // Never played, even with motion allowed.
  await expect(s.getByRole('button', { name: /^(Play|Pause)$/ })).toHaveCount(0);
  await expect(s.getByText('Elbow at your side, light weight. Turn out, come back slowly.')).toBeVisible();
  await big(s);
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/06-demo-cable-er.png` });
  await page.context().close();
});

test('Racket sport, Lower A: the Pallof press in the plank’s place (no drawing) and the side lunge, moving', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Monday's Upper A done, so Tuesday's is Lower A (first-week fix, 31 Dec: a new split starts on its first workout).
  const page = await phone(browser, baseURL, 'racketlower@example.com', {
    at: TUE,
    text: withDone(plan('ul4', 'racket', TUE), '2026-12-21', 'Upper A'),
  });
  await toWorkout(page);
  await expect(page.locator('.wbar .mid b')).toHaveText('Lower A');
  const names = (
    await upNext(page)
      .getByRole('button')
      .evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))
  )
    .map((n) => (n ?? '').replace(/^\d+\. /, ''))
    .join(' | ');
  expect(names).toContain('Cable Pallof press (per side)');
  expect(names).toContain('Goblet side lunge (per leg)');
  expect(names).not.toMatch(/(^|\| )Plank( \||$)/);
  await big(upNext(page));
  await upNext(page).scrollIntoViewIfNeeded();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/07-racket-lower-a.png`, fullPage: true });
  // The side lunge: one rep, moving, with Pause.
  await upNext(page)
    .getByRole('button', { name: /Goblet side lunge \(per leg\)$/ })
    .click();
  await page.getByRole('button', { name: 'How to do it: Goblet side lunge (per leg)' }).click();
  const s = sheet(page);
  const fig = s.getByRole('img', { name: 'Goblet side lunge (per leg): one rep, start to finish' });
  await expect(fig).toBeVisible();
  const first = await fig.innerHTML();
  await expect.poll(() => fig.innerHTML(), { timeout: 3000 }).not.toBe(first);
  await expect(s.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(s.getByText('The thigh and glute of the bent leg, and the inside of the straight one.')).toBeVisible();
  await big(s);
  await s.getByRole('button', { name: 'Pause' }).click();
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/08-demo-side-lunge.png` });
  await s.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(s).toHaveCount(0);
  // The Pallof press: no drawing, the cue and the video link.
  await upNext(page)
    .getByRole('button', { name: /Cable Pallof press \(per side\)$/ })
    .click();
  await page.getByRole('button', { name: 'How to do it: Cable Pallof press (per side)' }).click();
  await expect(s.getByText('There’s no drawing for this exercise yet.')).toBeVisible();
  await expect(
    s.getByText('Stand side-on to the cable, handle at your chest. Press out and back without turning.'),
  ).toBeVisible();
  await expect(s.getByRole('link', { name: 'Watch a video' })).toBeVisible();
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/09-demo-pallof.png` });
  await page.context().close();
});

test('Team sport at home with nothing: Full body A has the bodyweight side lunge and the side plank in the plank’s place', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'teamhomenone@example.com', {
    at: MON,
    text: plan('fb3', 'team', MON, []),
  });
  await toWorkout(page);
  await expect(page.locator('.wbar .mid b')).toHaveText('Full body A');
  const names = (
    await upNext(page)
      .getByRole('button')
      .evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))
  ).join(' | ');
  expect(names).toContain('Side lunge (per leg)');
  expect(names).toContain('Side plank (per side)');
  expect(names).not.toMatch(/Goblet|Seated hip adduction|Cable|\. Plank( \||$)/);
  await big(upNext(page));
  await upNext(page).scrollIntoViewIfNeeded();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/10-team-home-nothing-a.png`, fullPage: true });
  // The bodyweight side lunge's demo moves too.
  await upNext(page)
    .getByRole('button', { name: /\. Side lunge \(per leg\)$/ })
    .click();
  await page.getByRole('button', { name: 'How to do it: Side lunge (per leg)' }).click();
  await expect(sheet(page).getByRole('img', { name: 'Side lunge (per leg): one rep, start to finish' })).toBeVisible();
  await expect(sheet(page).getByText('Feet wide, toes forward, hands together at your chest.')).toBeVisible();
  await page.context().close();
});

test('Racket sport at home with dumbbells, Upper A: the side-lying outward turn, as start and end pictures only', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'racketdber@example.com', {
    at: MON,
    text: plan('ul4', 'racket', MON, ['dumbbells']),
  });
  await toWorkout(page);
  await expect(page.locator('.wbar .mid b')).toHaveText('Upper A');
  const name = 'Side-lying dumbbell external rotation (per arm)';
  const rows = upNext(page).getByRole('button');
  await expect(rows.last()).toHaveAccessibleName(new RegExp(`^\\d+\\. ${esc(name)}$`));
  await rows.last().click();
  await page.getByRole('button', { name: `How to do it: ${name}` }).click();
  const s = sheet(page);
  await expect(s.getByRole('group', { name: `${name}: start and end positions` })).toBeVisible();
  await expect(s.locator('figcaption')).toHaveText(['Start', 'End']);
  await expect(s.getByRole('button', { name: /^(Play|Pause)$/ })).toHaveCount(0);
  await expect(s.getByText('There’s no drawing for this exercise yet.')).toHaveCount(0);
  await expect(
    s.getByText('Lie on your side, top elbow bent to a right angle and resting on your side.'),
  ).toBeVisible();
  await big(s);
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/11-demo-side-lying-er.png` });
  await page.context().close();
});

test('65 and over at home with nothing, Team sport: the side lunge holding a support has its own demo', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'teamsidesup@example.com', {
    at: MON,
    text: plan('fb3', 'team', MON, [], '1955-03'),
  });
  await toWorkout(page);
  await expect(page.locator('.wbar .mid b')).toHaveText('Full body A');
  const name = 'Side lunge, holding a support (per leg)';
  await upNext(page)
    .getByRole('button', { name: new RegExp(`\\. ${esc(name)}$`) })
    .click();
  await page.getByRole('button', { name: `How to do it: ${name}` }).click();
  const s = sheet(page);
  await expect(s.getByRole('img', { name: `${name}: one rep, start to finish` })).toBeVisible();
  await expect(s.getByText('Feet wide, toes forward. Hold a sturdy chair or a wall in front of you.')).toBeVisible();
  await expect(s).not.toContainText('hands together at your chest');
  await big(s);
  await s.getByRole('button', { name: 'Pause' }).click();
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/12-demo-side-lunge-support.png` });
  await page.context().close();
});
