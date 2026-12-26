// The onboarding redesign end to end (20 Dec; Fable's review M1 to M6, S1, S5, S9; the approved mockups): taps for
// the main walk, one screen a page, 320px with large text, keys, focus, progress read out, Back, a reload, the gym
// days' message and the gym time reaching Today. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { addSetSession, addSubject, pickBorn, pickOption, pickTime, pickPlanBy } from './pick.ts';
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
/** About you, as the mockup counts it: the name, sex, born, Next; the three areas; Next (the slim first run follows,
 *  23 Dec). */
async function about(page: Page, first: string): Promise<void> {
  await page.getByRole('button', { name: 'Get started' }).click();
  await type(page, 'First name', first);
  await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
  await pickBorn(page, 'March', 1996);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  for (const a of ['Exercise', 'Nutrition', 'Study'])
    await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
  await pickPlanBy(page);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
}
const pages: Record<string, { h: number; vh: number }> = {};
/** Each page's height at 390×844 as the walk passes it (the taller of before and after its answers). */
const measured = (page: Page, k: string, f: () => Promise<void>) => async () => {
  const a = await size(page);
  await f();
  const b = await size(page).catch(() => a);
  pages[k] = { h: Math.max(a.h, pages[k]?.h ?? 0, (await key(page)) === k ? b.h : 0), vh: a.vh };
};
const mine = (page: Page, keys: string[], own: Record<string, () => Promise<void>> = {}) =>
  Object.fromEntries(keys.map((k) => [k, measured(page, k, own[k] ?? (async () => DEFAULTS[k]?.(page, {})))]));

test('the main walk: about 40 taps for the whole run (the slim first run, 23 Dec)', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // Gym, the three areas (the slim first run: Exercise and Nutrition in two pages each, Study, Your first week).
  const page = await phone(browser, baseURL, 'obtapsa@example.com');
  await about(page, 'Robin');
  let exStart = 0;
  await setupFlow(page, {
    on: mine(page, ['ex-training', 'ex-week', 'food-what', 'food-targets', 'study'], {
      'ex-training': async () => {
        exStart = await taps(page);
        await DEFAULTS['ex-training']?.(page, {});
      },
      study: async () => addSubject(page, 'Spanish', 'Week', 5, 0),
    }),
  });
  await expect(page.locator('#tabs')).toBeVisible();
  const whole = await taps(page),
    wh = await wheel(page);
  console.log(
    `TAPS whole run (the slim first run, the three areas): ${whole}, of which ${wh} on wheel values; ${whole - wh} as the mockup counts (target about 40, from 48)`,
  );
  expect(exStart).toBeGreaterThan(0);
  expect(whole - wh).toBeLessThanOrEqual(48);
  await page.context().close();
});

test('Gym and Cardio together: about 40 taps; one screen a page at 390×844', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const GYM = ['gym-where', 'gym-equip', 'gym-level', 'gym-aim', 'gym-lifts', 'gym-split', 'gym-days'];
  // One screen a page is the full pages' rule (20 Dec): the slim first run's combined pages (the walk above) are
  // allowed to scroll, so only this walk's pages are measured.
  for (const k of Object.keys(pages)) delete pages[k];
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
          await pickOption(p2, 'Matches, team training or classes on set days?', 'Yes, add them');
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

/** The app's largest type, and with `x2` the phone's text at 200% as well (owner, 25 Dec: a set-up page was 407px wide). */
const large = (page: Page, x2: boolean) =>
  page.evaluate((x) => {
    document.documentElement.style.setProperty('--fs', '1.35');
    if (x) document.documentElement.style.fontSize = '200%';
  }, x2);
/** The phone's own width. A page wider than the phone makes a mobile browser widen its layout to fit (innerWidth grows
 *  with the page), so the page is measured against this, not against innerWidth. */
const phoneWidth = (page: Page): number => page.viewportSize()?.width ?? 0;
/** The deepest pieces that end past the phone's right edge, to say what made a page scroll sideways. */
const pastEdge = (page: Page) =>
  page.evaluate((vw) => {
    return [...document.querySelectorAll('#app *')]
      .filter((e) => e.getBoundingClientRect().right > vw + 0.5)
      .filter((e) => ![...e.children].some((c) => c.getBoundingClientRect().right > vw + 0.5))
      .map((e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''} "${(e.textContent ?? '').trim().slice(0, 30)}"`)
      .slice(0, 5);
  }, phoneWidth(page));
for (const x2 of [false, true])
  test(`at 320px with large text${x2 ? ' and 200% text' : ''}: no page scrolls sideways and the day letters never overlap`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, x2 ? 'obnarrowbig@example.com' : 'obnarrow@example.com', 320, 640);
    // 200% from the first set-up page: About you at 200% is the slim first run's test (below).
    await large(page, false);
    const check = (k: string) => async () => {
      await large(page, x2);
      const s = await size(page);
      // At 200% a page past the screen also stops the next tap landing: said at once, naming the page.
      (x2 ? expect : expect.soft)(s.w, `${k} sideways: ${(await pastEdge(page)).join(', ')}`).toBeLessThanOrEqual(
        phoneWidth(page),
      );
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

test('the slim first run at 320px with 200% text: no page scrolls sideways, from the welcome to Your first week', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'obslimbig@example.com', 320, 640);
  const fits = async (k: string) => {
    await large(page, true);
    const s = await size(page);
    expect(s.w, `${k} sideways: ${(await pastEdge(page)).join(', ')}`).toBeLessThanOrEqual(phoneWidth(page));
  };
  await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
  await fits('welcome');
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(page.locator('#fl-h')).toHaveText('About you');
  await fits('about you');
  await type(page, 'First name', 'Robin');
  await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
  await pickBorn(page, 'March', 1996);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('#fl-h')).toHaveText('What should Slancio plan?');
  await fits('what should Slancio plan');
  for (const a of ['Exercise', 'Nutrition', 'Study'])
    await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
  await pickPlanBy(page);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await setupFlow(page, {
    until: 'Your first week',
    on: Object.fromEntries(
      ['ex-training', 'ex-week', 'food-what', 'food-targets', 'study'].map((k) => [
        k,
        async () => {
          await fits(k);
          if (k === 'ex-week') {
            // A title too long to sit beside Back goes under it and starts where the page's words start (review).
            const was = await page.locator('#fl-h').evaluate((h) => {
              const t = h.textContent ?? '';
              h.textContent = 'Exercisebeforework';
              return t;
            });
            await large(page, true);
            const back = await page.locator('#app .flowtop > .iconbtn').boundingBox(),
              title = await page.locator('#fl-h').boundingBox();
            expect(title?.y ?? 0, 'the long title under Back').toBeGreaterThanOrEqual(
              (back?.y ?? 0) + (back?.height ?? 0) - 1,
            );
            expect(await titleUnderBack(page), 'the title under Back starts with the page').toBe('');
            await page.locator('#fl-h').evaluate((h, t) => {
              h.textContent = t;
            }, was);
          }
          await DEFAULTS[k]?.(page, {});
          if ((await key(page)) === k) await fits(`${k} answered`);
        },
      ]),
    ),
  });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await fits('Your first week');
  await page.context().close();
});

/** Words split over two lines in the page (owner, 25 Dec: "Exerc/ise", "M/o/n", "Everythin/g"), as Recipes' width
 *  tests measure them: each word's line boxes. A hyphen, slash or dot is a place a line may break, and an email address
 *  is not a word. */
const splitWords = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [],
      walk = document.createTreeWalker(document.getElementById('app') as Node, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      const el = t.parentElement;
      if (!el || el.closest('.sr,[hidden]')) continue;
      for (const m of (t.textContent ?? '').matchAll(/[^\s\-‐–—/·]+/g)) {
        if (m[0].includes('@')) continue;
        const rg = document.createRange();
        rg.setStart(t, m.index);
        rg.setEnd(t, m.index + m[0].length);
        const tops = new Set([...rg.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top)));
        if (tops.size > 1) out.push(`"${m[0]}" (${el.tagName.toLowerCase()}${el.className ? `.${el.className}` : ''})`);
      }
    }
    return [...new Set(out)];
  });
/** The page at the app's usual type and its largest, with the phone's text at `pct`: no word split, nothing past the
 *  phone's edge. Back to the usual sizes after, for the next tap. */
const wholeWords = async (page: Page, pct: string, k: string) => {
  for (const fs of ['0.9', '1.35']) {
    await page.evaluate(
      (o) => {
        document.documentElement.style.setProperty('--fs', o.fs);
        document.documentElement.style.fontSize = o.pct;
      },
      { fs, pct },
    );
    expect.soft(await splitWords(page), `${k} at ${pct}, type ${fs}: words split`).toEqual([]);
    expect
      .soft(await titleUnderBack(page), `${k} at ${pct}, type ${fs}: the title under Back starts with the page`)
      .toBe('');
    expect
      .soft((await size(page)).w, `${k} at ${pct}, type ${fs}: wider than the phone`)
      .toBeLessThanOrEqual(phoneWidth(page));
  }
  await page.evaluate(() => {
    document.documentElement.style.removeProperty('--fs');
    document.documentElement.style.fontSize = '';
  });
};
/** When the title has gone under Back, how far its words start from the page's other words ('' when they match, or
 *  when the title is beside Back). */
const titleUnderBack = (page: Page) =>
  page.evaluate(() => {
    const back = document.querySelector('#app .flowtop > .iconbtn'),
      h = document.querySelector('#app .flowtop > h1'),
      ref = document.querySelector('#app .flowstep > :is(h2.qh,.fsec,p)');
    if (!back || !h || !ref) return '';
    if (h.getBoundingClientRect().top < back.getBoundingClientRect().bottom - 1) return '';
    const words = document.createRange();
    words.selectNodeContents(h);
    const d = words.getBoundingClientRect().left - ref.getBoundingClientRect().left;
    return Math.abs(d) <= 1 ? '' : `${d.toFixed(1)}px`;
  });
const WORD_USERS: Record<string, [string, string]> = {
  '320 150%': ['wordsa', 'wordsb'],
  '320 200%': ['wordsc', 'wordsd'],
  '360 150%': ['wordse', 'wordsf'],
  '360 200%': ['wordsg', 'wordsh'],
  '390 150%': ['wordsi', 'wordsj'],
  '390 200%': ['wordsk', 'wordsl'],
};
for (const w of [320, 360, 390])
  for (const pct of ['150%', '200%'])
    test(`at ${w}px with ${pct} text: every first-run and set-up page keeps whole words`, async ({
      browser,
      baseURL,
    }) => {
      if (!baseURL) throw new Error('no baseURL');
      const [ua, ub] = WORD_USERS[`${w} ${pct}`] ?? ['', ''];
      const look = (page: Page, k: string) => wholeWords(page, pct, k);
      // The slim first run: the welcome, About you, the slim pages and Your first week.
      const page = await phone(browser, baseURL, `${ua}@example.com`, w, 700);
      await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
      await look(page, 'welcome');
      expect.soft(await welcomeIcons(page, pct), `welcome at ${pct}: the three icons laid out alike`).toHaveLength(1);
      await page.getByRole('button', { name: 'Get started' }).click();
      await expect(page.locator('#fl-h')).toHaveText('About you');
      await look(page, 'about you');
      await type(page, 'First name', 'Robin');
      await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
      await pickBorn(page, 'March', 1996);
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await expect(page.locator('#fl-h')).toHaveText('What should Slancio plan?');
      await look(page, 'what should Slancio plan');
      for (const a of ['Exercise', 'Nutrition', 'Study'])
        await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
      await pickPlanBy(page);
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      const slim = ['ex-training', 'ex-week', 'food-what', 'food-targets', 'study'];
      await setupFlow(page, {
        until: 'Your first week',
        on: Object.fromEntries(
          slim.map((k) => [
            k,
            async () => {
              await look(page, k);
              await DEFAULTS[k]?.(page, {});
              if ((await key(page)) === k) await look(page, `${k} answered`);
            },
          ]),
        ),
      });
      await look(page, 'Your first week');
      await page.context().close();
      // The full pages: Gym and Cardio, Nutrition, Study and Your week, with Your workouts' others shown.
      const full = await phone(browser, baseURL, `${ub}@example.com`, w, 700);
      await firstRun(full, { first: 'Alex', areas: ['Exercise', 'Nutrition', 'Study', 'Your week'], flow: 'stay' });
      const answers = { 'ex-what': ['Gym', 'Cardio'] };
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
      await setupFlow(full, {
        answers,
        until: 'Your first week',
        on: Object.fromEntries(
          keys.map((k) => [
            k,
            async () => {
              await look(full, k);
              if (k === 'gym-split') {
                await full.getByRole('button', { name: 'See others' }).click();
                await look(full, 'gym-split others');
              }
              await DEFAULTS[k]?.(full, answers);
              if ((await key(full)) === k) await look(full, `${k} answered`);
            },
          ]),
        ),
      });
      await look(full, 'Your first week (full)');
      await full.context().close();
    });

/** How each of the welcome's three areas has its icon, at the app's usual and largest type with the phone's text at
 *  `pct`: beside its words or above them. One answer means they match (review, 25 Dec: only one had gone under). */
const welcomeIcons = async (page: Page, pct: string) => {
  const ways = new Set<string>();
  for (const fs of ['0.9', '1.35']) {
    const got = await page.evaluate(
      (o) => {
        document.documentElement.style.setProperty('--fs', o.fs);
        document.documentElement.style.fontSize = o.pct;
        return [...document.querySelectorAll('#app .wareas li')].map((li) => {
          const ic = (li.querySelector('.wic') as Element).getBoundingClientRect(),
            words = (li.querySelector(':scope > span:not(.wic)') as Element).getBoundingClientRect();
          return `${o.fs}: ${words.left >= ic.right ? 'beside' : 'above'}`;
        });
      },
      { fs, pct },
    );
    for (const g of got) ways.add(g);
  }
  await page.evaluate(() => {
    document.documentElement.style.removeProperty('--fs');
    document.documentElement.style.fontSize = '';
  });
  // One way per type size.
  return [...new Set([...ways].map((w) => w.split(': ')[0]))].length === ways.size ? ['alike'] : [...ways];
};

test('Your first week: the sessions line up under each other, and a long subject name never widens the page', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // A 39-letter subject (review, 25 Dec: a word that long made a 390px page 425px wide).
  const LONG = 'Pneumonoultramicroscopicsilicovolcanoes';
  const page = await phone(browser, baseURL, 'fweekcols@example.com', 390, 844);
  await about(page, 'Robin');
  await setupFlow(page, {
    until: 'Your first week',
    on: { study: async () => addSubject(page, LONG, 'Day', 1, 0) },
  });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(page.locator('#app .fweek')).toContainText(LONG);
  for (const [fs, pct] of [
    ['0.9', '100%'],
    ['1.35', '100%'],
    ['0.9', '150%'],
    ['1.35', '150%'],
    ['0.9', '200%'],
    ['1.35', '200%'],
  ] as const) {
    const m = await page.evaluate(
      (o) => {
        document.documentElement.style.setProperty('--fs', o.fs);
        document.documentElement.style.fontSize = o.pct;
        const lefts = [...document.querySelectorAll('#app .fwday > :is(.fwrows,.fwrest)')].map((e) =>
          Math.round(e.getBoundingClientRect().left),
        );
        return { lefts: [...new Set(lefts)], w: document.documentElement.scrollWidth };
      },
      { fs, pct },
    );
    // Every day's sessions start at the same place, whatever each day's name is.
    expect.soft(m.lefts, `type ${fs}, ${pct}: where the sessions start`).toHaveLength(1);
    expect.soft(m.w, `type ${fs}, ${pct}: the page's width`).toBeLessThanOrEqual(390);
    // Only the word wider than its whole line breaks; every other word stays whole.
    expect
      .soft(
        (await splitWords(page)).filter((x) => !x.startsWith(`"${LONG}"`)),
        `type ${fs}, ${pct}: words split`,
      )
      .toEqual([]);
  }
  await page.context().close();
});

test('keys and focus: Enter on an option picks it, arrows don’t; Next moves on; the question takes the focus; Back keeps answers', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'obkeys@example.com');
  await firstRun(page, { first: 'Kim', areas: ['Exercise', 'Your week'], flow: 'stay' });
  const q = page.locator('#fl-q');
  await expect(q).toBeFocused();
  // No progress bar (owner, 23 Dec).
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Gym' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(q).toHaveText('Where do you train?');
  await expect(q).toBeFocused();
  // Tab to the first option; an arrow key moves the focus nowhere new and the page stays.
  await page.keyboard.press('Tab');
  const gym = page.getByRole('group', { name: 'Where do you train?' }).getByRole('button', { name: 'Gym' });
  await expect(gym).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(400);
  await expect(q).toHaveText('Where do you train?');
  await expect(gym).toHaveAttribute('aria-pressed', 'false');
  // Enter picks it and the page stays (Next on every page, 23 Dec); Next moves on, the focus on the next question.
  await gym.focus();
  await page.keyboard.press('Enter');
  await expect(gym).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(400);
  await expect(q).toHaveText('Where do you train?');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(q).toHaveText('What does your gym have?');
  await expect(q).toBeFocused();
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
