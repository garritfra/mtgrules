import { test, expect, en, view } from './fixtures.js';

test.describe('home', () => {
  test('shows the search, the examples and everything to browse', { tag: '@desktop' }, async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: en.app })).toBeVisible();
    await expect(page.locator('#hq')).toHaveAttribute('placeholder', en.searchPh);
    const tries = page.locator('.tries a');
    await expect(tries.first()).toHaveText('questing beast');
    await expect(view(page).getByRole('link', { name: new RegExp(en['home.book']) }).first()).toHaveAttribute('href', '/rules');
    await expect(view(page).locator('.chap a').first()).toHaveAttribute('href', '/rules/100');
    await expect(view(page).locator('.bchips a').first()).toHaveAttribute('href', /^\/(kw|topic)\//);
  });

  test('card of the day links to a card page', { tag: '@desktop' }, async ({ page }) => {
    // On a first visit the Worker puts today's card into the page (tested in build/check_worker.mjs). Without it,
    // home shows the card once the card index is there – e.g. coming back from a page that loaded it.
    await page.goto('/search/sol');
    await expect(view(page).locator('a.item').first()).toBeVisible();
    await page.locator('#logo').click();
    const cotd = page.locator('.cotd-card, .hcard').filter({ visible: true }).first();   // big card on desktop, section on phones
    await expect(cotd).toHaveAttribute('href', /^\/card\/[a-z0-9-]+$/);
    await cotd.click();
    await expect(page).toHaveURL(/\/card\//);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('the first example opens Questing Beast directly', async ({ page }) => {
    await page.goto('/');
    await page.locator('.tries a').first().click();
    await expect(page).toHaveURL('/card/questing-beast');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Questing Beast');
  });

  test('every page has report, feedback and coffee links', async ({ page }) => {
    await page.goto('/kw/ward');
    const report = page.locator('#report');
    await expect(report).toHaveAttribute('href', /github\.com\/garritfra\/mtgrules\/issues\/new\?/);
    const body = new URL(await report.getAttribute('href')).searchParams.get('body');
    expect(body).toContain('- Keyword: Ward');
    expect(body).toContain('- Link: ' + new URL('/kw/ward', page.url()).href);
    await expect(page.locator('#feedback')).toHaveAttribute('href', /template=feedback\.yml/);
    await expect(page.locator('.pagefoot #support')).toHaveAttribute('href', 'https://buymeacoffee.com/garrit');
    await expect(page.locator('.pagefoot a[href="https://garrit.xyz"]')).toBeVisible();
  });

  test('"/" focuses the search field', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.chap a').first()).toBeVisible();
    await page.keyboard.press('/');
    await expect(page.locator('#hq')).toBeFocused();
  });
});
