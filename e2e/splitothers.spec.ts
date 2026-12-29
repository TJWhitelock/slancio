// "Your workouts", See others (owner, 25 Dec: "Others looks a bit squashed beneath the gym split"; a sheet from Your
// training week's Workouts row since Your week, 27 Dec, without I'll build my own): Others is spaced as
// set-up's other headings over a list (the subjects' "What are you studying?"): the page's gap above it, the section's
// gap under it, its words over the rows' words, and nothing on top of the list. On a phone at 390 px, and at 320 px
// with the app's largest type and the phone's text at 200%.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { who } from './fixture.ts';
import { firstRun as shellFirstRun, DEFAULTS, toPage } from './shell.ts';

async function toOthers(browser: Browser, baseURL: string, user: string, width: number, big: boolean): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await shellFirstRun(page, { areas: ['Exercise'], flow: 'stay' });
  await toPage(page, 'ex-lift-week', { 'ex-aim': 'Build muscle' });
  await DEFAULTS['ex-lift-week']?.(page, {});
  await page.getByRole('button', { name: /^Change workouts/ }).click();
  const sheet = page.locator('#sheet');
  await sheet.getByRole('button', { name: 'See others' }).click();
  // Batch G: each split a row that picks it and its own "See the workouts".
  await expect(sheet.getByRole('group', { name: 'Others' }).locator('.spitem > .rowb')).toHaveCount(2);
  await expect(
    sheet.getByRole('group', { name: 'Others' }).getByRole('button', { name: /^See the workouts/ }),
  ).toHaveCount(2);
  if (big)
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--fs', '1.35');
      document.documentElement.style.fontSize = '200%';
    });
  return page;
}

/** The card, the heading, the list and its rows, measured, with the app's own gaps (--s2, --s4) in pixels. */
async function measure(page: Page) {
  return page.evaluate(() => {
    const px = (v: string): number => {
      const d = document.createElement('div');
      d.style.height = v;
      document.body.append(d);
      const h = d.getBoundingClientRect().height;
      d.remove();
      return h;
    };
    const list = document.querySelector('#sheet [role=group][aria-labelledby]:has(> .spitem)') as HTMLElement,
      h = document.getElementById(list.getAttribute('aria-labelledby') ?? '') as HTMLElement,
      card = document.querySelector('#sheet .spsugg') as HTMLElement,
      r = (e: Element) => e.getBoundingClientRect(),
      // The heading's words, not its box (its inset is padding).
      words = document.createRange();
    words.selectNodeContents(h);
    return {
      s2: px('var(--s2)'),
      s4: px('var(--s4)'),
      card: r(card).toJSON() as DOMRect,
      head: r(h).toJSON() as DOMRect,
      headWords: words.getBoundingClientRect().toJSON() as DOMRect,
      pageWidth: document.documentElement.scrollWidth,
      list: r(list).toJSON() as DOMRect,
      rows: [...list.querySelectorAll(':scope > .spitem > .rowb')].map((b) => {
        const what = b.querySelector('.what') as Element,
          meta = b.querySelector('small:last-child');
        return {
          name: what.textContent ?? '',
          box: r(b).toJSON() as DOMRect,
          what: r(what).toJSON() as DOMRect,
          last: r(meta ?? what).toJSON() as DOMRect,
          meta: !!meta,
        };
      }),
    };
  });
}

function check(m: Awaited<ReturnType<typeof measure>>, g: string): void {
  // The page's gap between the suggested card and Others, as between the page's question and a section under it.
  expect(m.head.top - m.card.bottom, `${g} card to Others`).toBeGreaterThanOrEqual(m.s4 - 0.5);
  // The section's gap between Others and its list, and the list never over the heading.
  expect(m.list.top - m.head.bottom, `${g} Others to the list`).toBeGreaterThanOrEqual(m.s2 - 0.5);
  const first = m.rows[0];
  if (!first) throw new Error(`${g}: no rows`);
  // Its words start where the rows' words start (inside the list's inset), as set-up's other section headings.
  expect(Math.abs(m.headWords.left - first.what.left), `${g} Others over the rows' words`).toBeLessThanOrEqual(1);
  // The first row's words clear of the list's top edge, and every row's words clear of its own edges, 48px or more.
  expect(first.what.top - m.list.top, `${g} first row's words`).toBeGreaterThanOrEqual(m.s2 - 0.5);
  for (const row of m.rows) {
    expect(row.box.height, `${g} ${row.name} height`).toBeGreaterThanOrEqual(48);
    expect(row.what.top - row.box.top, `${g} ${row.name} top`).toBeGreaterThanOrEqual(m.s2 - 0.5);
    expect(row.box.bottom - row.last.bottom, `${g} ${row.name} bottom`).toBeGreaterThanOrEqual(m.s2 - 0.5);
  }
  expect(m.rows.filter((r) => r.meta)).toHaveLength(2);
}

test('Others under the suggested split has the set-up section spacing at 390 px', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await toOthers(browser, baseURL, 'splitgap@example.com', 390, false);
  check(await measure(page), '390');
  await page.context().close();
});

test('Others keeps its spacing at 320 px with 200% text, and stays on the screen', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await toOthers(browser, baseURL, 'splitgapbig@example.com', 320, true);
  const m = await measure(page);
  check(m, '320 big');
  // Others, its list and the whole page stay on the phone's 320px (the set-up title wraps, 25 Dec).
  expect(m.head.right).toBeLessThanOrEqual(320);
  expect(m.list.right).toBeLessThanOrEqual(320);
  expect(m.pageWidth).toBeLessThanOrEqual(320);
  await page.context().close();
});
