// Editions: the print chip on card pages, the sheet with every print, print URLs (/card/<slug>/<lang>/<set>-<number>).
import { test, expect } from './fixtures.js';

const view = page => page.locator('#view');
const chip = page => view(page).locator('.pchip');
const sheet = page => page.locator('#pop [data-sheet="prints"]');
const loaded = async page => { await expect(view(page).getByRole('heading', { level: 1 })).toBeVisible(); await expect(view(page).locator('.cbody .spin')).toHaveCount(0); };

test.describe('editions', () => {
  test('the chip opens every print; choosing one shows it and puts it in the URL', async ({ page }) => {
    test.slow();
    await page.goto('/card/questing-beast');
    await loaded(page);
    await expect(chip(page)).toHaveText(/^[A-Z0-9]+ · #\S+ · \d{4}/);
    await chip(page).click();
    const items = sheet(page).locator('.list.prints .item');
    await expect(items.first()).toBeVisible();
    expect(await items.count()).toBeGreaterThan(3);
    await expect(sheet(page).locator('[href="/card/questing-beast/en/eld-171"]')).toContainText('Throne of Eldraine');
    const before = await view(page).locator('.cardimg').first().getAttribute('src');
    const sld = sheet(page).locator('[href="/card/questing-beast/en/sld-1263"]');      // a Secret Lair print: other art
    await expect(sld).toContainText('Secret Lair Drop');
    await sld.click();
    await expect(page).toHaveURL(/\/card\/questing-beast\/en\/sld-1263$/);
    await expect(page.locator('#pop')).toBeHidden();
    await expect(chip(page)).toHaveText(/^SLD · #1263 · \d{4}/);
    await expect.poll(() => view(page).locator('.cardimg').first().getAttribute('src')).not.toBe(before);
    await expect(view(page).locator('a.ext').first()).toHaveAttribute('href', /scryfall\.com\/card\/sld\/1263\//);
    await chip(page).click();
    await expect(sheet(page).locator('.item.on')).toContainText('#1263');
  });

  test('a shared link to a German print opens that print with its printed text', async ({ page }) => {
    await page.goto('/card/questing-beast/de/eld-171');
    await loaded(page);
    await expect(view(page).getByRole('heading', { level: 1 })).toContainText('Questentier');
    await expect(chip(page)).toHaveText(/^ELD · #171 · 2019/);
    await expect(view(page).locator('.ctext').first()).toContainText('Wachsamkeit');
  });

  test('an unknown print falls back to the default print with a hint', async ({ page }) => {
    await page.goto('/card/questing-beast/en/zzz-999');
    await loaded(page);
    await expect(view(page).locator('.hint').filter({ hasText: 'zzz-999' })).toBeVisible();
    await expect(view(page).locator('.cardimg').first()).toBeVisible();
  });
});
