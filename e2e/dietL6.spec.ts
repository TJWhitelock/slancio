// Phase L6 (screens), on a touch phone: Settings › Nutrition (one page since the food rework, 22 Dec: the diet type
// with Undo, the allergies, the protein suggestion used only on "Use it", the nutrients note; no Meal suggestions
// switch), the Nutrition tab with no idea rows (logging still works), "What you had" with no options to keep, and,
// from Meal ideas (their one way in until food rework PR 4), "What's in it" ticks on an own meal option at 320px and a
// pinned favourite changed in Meal preferences, with the focus where it should be after sheets and Undo. Made-up data
// only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureLogs, seed } from './fixture.ts';
import { lastWeek, openSettings, toTab } from './shell.ts';

/** Last week's Wednesday at noon (lastWeek in shell.ts: the page is never ahead of the server). */
function wednesday(): Date {
  return lastWeek(2, 12, 0);
}
const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  size = { width: 390, height: 844 },
  food: 'meals' | 'mfp' = 'meals',
): Promise<Page> {
  const ctx = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  const at = wednesday();
  await page.clock.install({ time: at });
  await seed(page, fixtureLogs(iso(at), food));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const app = (page: Page) => page.locator('#app');
const sheet = (page: Page) => page.locator('#sheet');
const undo = (page: Page) => page.locator('#toast').getByRole('button', { name: 'Undo' });
const FROM_TODAY = 'Changes apply from today. Days gone by keep what they had.';

async function dietPage(page: Page): Promise<void> {
  await openSettings(page);
  // Settings → Nutrition: every diet setting on one page (food rework, 22 Dec).
  await app(page)
    .getByRole('button', { name: /^Nutrition/ })
    .tap();
  await expect(app(page).locator('.navbar h1', { hasText: 'Nutrition' })).toBeVisible();
}
/** Meal ideas (the Nutrition tab's top bar), then one of its rows: Meal preferences or Meals. */
async function fromIdeas(page: Page, row: 'Meal preferences' | 'Meals'): Promise<void> {
  await toTab(page, 'Nutrition');
  await page.locator('#app .topbar').getByRole('button', { name: 'Meal ideas', exact: true }).tap();
  await expect(app(page).locator('.navbar h1', { hasText: 'Meal ideas' })).toBeVisible();
  await app(page)
    .getByRole('button', { name: new RegExp(`^${row}`) })
    .first()
    .tap();
  await expect(app(page).locator('.navbar h1', { hasText: row })).toBeVisible();
}

test('Settings › Nutrition: the diet with Undo, allergies, protein only on "Use it", and the nutrients', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // Track macros (18 Dec): the protein card is theirs.
  const page = await open(browser, baseURL, 'dietpage@example.com', undefined, 'mfp');
  await dietPage(page);
  const diet = app(page).getByRole('radiogroup', { name: 'Diet' });
  await expect(diet.getByRole('radio')).toHaveText(['Vegetarian', 'Vegan', 'Pescatarian', 'Anything']);
  await expect(diet.getByRole('radio', { name: 'Vegetarian' })).toHaveAttribute('aria-checked', 'true');
  // Said once, on the Settings hub (13 Dec).
  await expect(app(page)).not.toContainText(FROM_TODAY);
  const watch = app(page).getByRole('region', { name: 'Worth watching' });
  await expect(watch).toContainText('B12');
  await expect(watch).not.toContainText('Calcium');

  // Vegan from today, then Undo: the focus comes back to the diet in use.
  await diet.getByRole('radio', { name: 'Vegan' }).tap();
  await expect(page.locator('#toast')).toContainText('Diet: Vegan');
  await expect(diet.getByRole('radio', { name: 'Vegan' })).toHaveAttribute('aria-checked', 'true');
  await expect(watch).toContainText('Calcium');
  await expect(watch).not.toContainText(/GP|pharmacist/);
  await undo(page).tap();
  await expect(diet.getByRole('radio', { name: 'Vegetarian' })).toHaveAttribute('aria-checked', 'true');
  await expect(diet.getByRole('radio', { name: 'Vegetarian' })).toBeFocused();

  // Protein: a suggestion beside the target, used only on "Use it", with Undo.
  const protein = app(page).getByRole('region', { name: 'Protein' });
  await expect(protein).toContainText('Your target: 100 g a day');
  await expect(protein).toContainText(/Suggested: 110 g a day, 1\.6 g for each kg of your [\d.]+ kg average/);
  await expect(protein).toContainText('A suggestion only');
  await protein.getByRole('button', { name: 'Use it' }).tap();
  await expect(page.locator('#toast')).toContainText('Protein target: 110 g a day');
  await expect(protein).toContainText('Your target: 110 g a day');
  await expect(protein.getByRole('button', { name: 'Use it' })).toHaveCount(0);
  await expect(page.locator('#dp-target')).toBeFocused();
  await undo(page).tap();
  await expect(protein).toContainText('Your target: 100 g a day');
  await expect(protein.getByRole('button', { name: 'Use it' })).toBeFocused();

  // Allergies: a tap picks one (a tick as well as the colour), kept after a reload.
  const peanuts = app(page).getByRole('button', { name: 'Peanuts', exact: true });
  await peanuts.tap();
  await expect(peanuts).toHaveAttribute('aria-pressed', 'true');
  await expect(peanuts).toContainText('✓');
  // No Meal suggestions switch, and none of the answers that only steered meal ideas (22 Dec).
  await expect(app(page).getByRole('switch', { name: 'Meal suggestions' })).toHaveCount(0);
  await expect(app(page)).not.toContainText(
    /Meal preferences|Pinned favourites|Budget|Time to cook|Foods to leave out/,
  );
  await page.reload();
  await expect(app(page).getByRole('button', { name: 'Peanuts', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // Everything fits at 320 wide, each control at least 44px tall.
  await page.setViewportSize({ width: 320, height: 640 });
  for (const b of await app(page).locator('[role="radio"], [role="switch"], #dp-use, .chip').all()) {
    const box = await b.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.context().close();
});

test('the Nutrition tab has no idea rows, and logging a meal still works', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'dietquiet@example.com', { width: 320, height: 640 });
  await toTab(page, 'Nutrition');
  // The meal rows show no idea and no shuffle (food rework, 22 Dec), suggestions on or off.
  await expect(app(page).locator('li.row.meal').first()).toBeVisible();
  await expect(app(page).getByRole('button', { name: /^Another idea for/ })).toHaveCount(0);
  // Meal ideas opens from the top bar only (13 Dec: no copy under the meals).
  await expect(page.locator('#app .topbar').getByRole('button', { name: 'Meal ideas' })).toBeVisible();
  await expect(app(page)).not.toContainText('No idea fits');
  // No way to diet settings on the tab (food rework, 22 Dec): they are in Settings only.
  await expect(app(page).getByRole('button', { name: 'Diet and meals' })).toHaveCount(0);
  // Log lunch by typing it.
  await app(page)
    .getByRole('button', { name: /^Lunch · not logged yet/ })
    .tap();
  await expect(sheet(page).getByRole('button', { name: /^I had the idea/ })).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Type what you had' }).tap();
  await sheet(page).getByLabel('What you ate').fill('Bean chilli');
  await sheet(page).getByRole('button', { name: 'Save' }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await expect(app(page).locator('.row.meal.done')).toContainText('Bean chilli');
  // Today's meal rows have no ideas either.
  await toTab(page, 'Today');
  await expect(app(page)).not.toContainText('Idea:');
  await page.context().close();
});

test('"What\'s in it" on an own meal option at 320px (Meals, from Meal ideas); "What you had" offers none to keep', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'dietticks@example.com', { width: 320, height: 640 });
  // Settings › Nutrition has no Meals row (food rework, 22 Dec): Meals opens from Meal ideas until PR 4.
  await dietPage(page);
  await expect(app(page).getByRole('button', { name: 'Meals', exact: true })).toHaveCount(0);
  await fromIdeas(page, 'Meals');
  await app(page).getByRole('button', { name: 'Add an option' }).tap();
  await expect(sheet(page).getByRole('heading', { name: 'Edit meal option' })).toBeVisible();
  await sheet(page).getByLabel('Meal', { exact: true }).fill('Tuna salad');
  const has = sheet(page).getByRole('group', { name: "What's in it", exact: true });
  await expect(has.getByRole('button')).toHaveText([
    'Meat',
    'Poultry',
    'Fish',
    'Shellfish',
    'Eggs',
    'Dairy',
    'Honey',
    'Gelatine',
  ]);
  await expect(has.getByRole('button', { name: 'Fish', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(has.getByRole('button', { name: 'Meat', exact: true })).toHaveAttribute('aria-pressed', 'false');
  // Measured once the sheet has slid in (mid-slide, a 44px tick can measure 43.99997).
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  for (const b of await has.getByRole('button').all()) {
    const box = await b.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
  }
  await has.getByRole('button', { name: 'Eggs', exact: true }).tap();
  await expect(has.getByRole('button', { name: 'Eggs', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await sheet(page).getByRole('button', { name: 'Save' }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('#toast')).toContainText('Saved');
  // Opened again: as ticked.
  await app(page)
    .getByRole('button', { name: /Tuna salad/ })
    .tap();
  await expect(has.getByRole('button', { name: 'Fish', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(has.getByRole('button', { name: 'Eggs', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  // "What you had" no longer offers "Keep it as one of my options" or its ticks (food rework, 22 Dec).
  await toTab(page, 'Nutrition');
  await app(page)
    .getByRole('button', { name: /^Dinner · not logged yet/ })
    .tap();
  await sheet(page).getByRole('button', { name: 'Type what you had' }).tap();
  await sheet(page).getByLabel('What you ate').fill('Chicken curry');
  await expect(sheet(page).getByRole('checkbox', { name: /^Keep it as one of my/ })).toHaveCount(0);
  await expect(sheet(page).getByRole('group', { name: "What's in it", exact: true })).toHaveCount(0);
  await page.context().close();
});

test('a pinned favourite is changed from Meal preferences, and the focus comes back to it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'dietpins@example.com');
  await fromIdeas(page, 'Meal preferences');
  await expect(app(page)).not.toContainText('Built-in ideas are all vegetarian.');
  // The diet and allergies are a row to Settings › Nutrition, not a second set of controls (22 Dec).
  await expect(app(page).getByRole('radiogroup', { name: 'Diet' })).toHaveCount(0);
  await expect(app(page).getByRole('button', { name: /^Diet and allergies/ })).toBeVisible();
  const pin = app(page).getByRole('button', { name: /^Change Eating out/ });
  await expect(pin).toContainText('Dinner · Sun');
  await pin.tap();
  await expect(sheet(page).getByRole('heading', { name: 'Change pin' })).toBeVisible();
  await expect(sheet(page).getByRole('checkbox', { name: 'Sunday' })).toBeChecked();
  await sheet(page).getByRole('checkbox', { name: 'Saturday' }).check();
  await sheet(page).getByRole('button', { name: 'Save' }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('#toast')).toContainText('Pin changed');
  await expect(pin).toContainText('Dinner · Sat and Sun');
  await expect(pin).toBeFocused();
  await undo(page).tap();
  await expect(pin).toContainText('Dinner · Sun');
  await page.context().close();
});

test('removing a pin at 320px: the focus goes to the next pin, else the one before, else "Pin a favourite", and back on Undo', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'dietunpin@example.com', { width: 320, height: 640 });
  await fromIdeas(page, 'Meal preferences');
  await app(page).getByRole('button', { name: 'Pin a favourite' }).tap();
  await sheet(page)
    .getByRole('button', { name: /^Favourite/ })
    .tap();
  await sheet(page)
    .getByRole('radio', { name: /^Eggs on toast/ })
    .first()
    .tap();
  await sheet(page).getByRole('checkbox', { name: 'Monday' }).check();
  await sheet(page).getByRole('button', { name: 'Pin', exact: true }).tap();
  await expect(sheet(page)).toHaveCount(0);
  // Vegan (on Settings › Nutrition, through the Diet and allergies row) flags the egg pin, which then has a "Remove"
  // button; Eating out keeps its ×.
  await app(page)
    .getByRole('button', { name: /^Diet and allergies/ })
    .tap();
  await expect(app(page).locator('.navbar h1', { hasText: 'Nutrition' })).toBeVisible();
  await app(page).getByRole('radiogroup', { name: 'Diet' }).getByRole('radio', { name: 'Vegan' }).tap();
  await expect(page.locator('#toast')).toContainText('Diet: Vegan');
  await page.waitForTimeout(700);
  await app(page).getByRole('button', { name: 'Back to Meal preferences' }).tap();
  const dietRow = app(page).getByRole('button', { name: /^Diet and allergies/ });
  await expect(dietRow).toBeFocused();
  await expect(dietRow).toContainText('Vegan');
  const out = app(page).getByRole('button', { name: /^Change Eating out/ }),
    eggs = app(page).getByRole('button', { name: /^Change Eggs on toast/ });
  await expect(eggs).toContainText("Doesn't fit Vegan");
  // The last pin removed: the focus goes to the one before it; Undo brings the pin back with the focus on it.
  await app(page)
    .getByRole('button', { name: /^Remove Eggs on toast/ })
    .tap();
  await expect(eggs).toHaveCount(0);
  await expect(out).toBeFocused();
  // Still in the Tab order: focusing a button never takes it out (no tabindex="-1").
  await expect(out).not.toHaveAttribute('tabindex');
  await undo(page).tap();
  await expect(eggs).toBeFocused();
  // The first pin removed (its ×): the focus goes to the next one.
  await app(page)
    .getByRole('button', { name: /^Unpin Eating out/ })
    .tap();
  await expect(out).toHaveCount(0);
  await expect(eggs).toBeFocused();
  // No pin left: the focus goes to "Pin a favourite".
  await app(page)
    .getByRole('button', { name: /^Remove Eggs on toast/ })
    .tap();
  await expect(eggs).toHaveCount(0);
  await expect(app(page).getByRole('button', { name: 'Pin a favourite' })).toBeFocused();
  await page.context().close();
});
