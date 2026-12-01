import { test, expect, en, view } from './fixtures.js';

test.describe('links and navigation', () => {
  test('old links keep working', async ({ page }) => {
    await page.goto('/#/kw/Ward');
    await expect(page).toHaveURL('/kw/ward');
    await page.goto('/card/Sol%20Ring');
    await expect(page).toHaveURL('/card/sol-ring');
    await page.goto('/suche/trample');
    await expect(page).toHaveURL('/search/trample');
  });

  test('bottom navigation and back button', async ({ page }) => {
    await page.goto('/');
    await page.locator('#nav').getByRole('link', { name: en['nav.rules'] }).click();
    await expect(page).toHaveURL('/rules');
    await expect(page.locator('#nav a.on')).toHaveText(en['nav.rules']);
    await page.locator('#nav').getByRole('link', { name: en['nav.kws'] }).click();
    await expect(page).toHaveURL('/keywords');
    await page.locator('#back').click();
    await expect(page).toHaveURL('/rules');
  });

  test('page titles follow the page', async ({ page }) => {
    await page.goto('/kw/ward');
    await page.locator('#nav').getByRole('link', { name: en['nav.topics'] }).click();
    await expect(page).toHaveTitle(new RegExp(en['nav.topics']));
  });

  test('recently opened pages appear on home', async ({ page }) => {
    await page.goto('/kw/ward');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ward');
    await page.goto('/');
    await expect(page.locator('.hrecent a[href="/kw/ward"]')).toBeVisible();
  });

  test('desktop: navigation sits in the header @desktop', async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop');
    await page.goto('/kw/ward');
    await expect(page.locator('#bar #nav')).toBeVisible();
  });
});
