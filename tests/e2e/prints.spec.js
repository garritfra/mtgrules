// Editions: the print selector on card pages and print URLs (/card/<slug>/<lang>/<set>-<number>).
import { test, expect } from './fixtures.js';

const view = page => page.locator('#view');
const sel = page => view(page).locator('.printsel');
const loaded = async page => { await expect(view(page).getByRole('heading', { level: 1 })).toBeVisible(); await expect(view(page).locator('.cbody .spin')).toHaveCount(0); };

test.describe('editions', () => {
  test('the selector lists every print; choosing one shows it and puts it in the URL', async ({ page }) => {
    test.slow();
    await page.goto('/card/questing-beast');
    await loaded(page);
    await expect(sel(page)).toContainText('Print');
    await sel(page).click();
    await expect(sel(page)).toHaveAttribute('aria-expanded', 'true');
    const items = view(page).locator('.list.prints .item');
    await expect(items.first()).toBeVisible();
    expect(await items.count()).toBeGreaterThan(3);
    await expect(items.filter({ hasText: 'Throne of Eldraine' }).filter({ hasText: '#171' }).and(page.locator('[href$="/en/eld-171"]'))).toHaveCount(1);
    const eld = items.and(page.locator('[href="/card/questing-beast/en/sld-1263"]'));      // a Secret Lair print: other art
    await expect(eld).toContainText('Secret Lair Drop');
    const before = await view(page).locator('.cardimg').first().getAttribute('src');
    await eld.click();
    await expect(page).toHaveURL(/\/card\/questing-beast\/en\/sld-1263$/);
    await expect(sel(page)).toContainText('SLD');
    await expect(sel(page)).toContainText('#1263');
    await expect(sel(page)).toHaveAttribute('aria-expanded', 'false');                   // the list closes, the new print is on screen
    await sel(page).click();
    await expect(view(page).locator('.list.prints .item.on')).toContainText('#1263');
    await expect.poll(() => view(page).locator('.cardimg').first().getAttribute('src')).toMatch(/cards\.scryfall\.io/);
    expect(await view(page).locator('.cardimg').first().getAttribute('src')).not.toBe(before);
    await expect(view(page).locator('a.ext').first()).toHaveAttribute('href', /scryfall\.com\/card\/sld\/1263\//);
  });

  test('a shared link to a German print opens that print with its printed text', async ({ page }) => {
    await page.goto('/card/questing-beast/de/eld-171');
    await loaded(page);
    await expect(view(page).getByRole('heading', { level: 1 })).toContainText('Questentier');
    await expect(sel(page)).toContainText('ELD');
    await expect(view(page).locator('.ctext').first()).toContainText('Wachsamkeit');
  });

  test('an unknown print falls back to the default print with a hint', async ({ page }) => {
    await page.goto('/card/questing-beast/en/zzz-999');
    await loaded(page);
    await expect(view(page).locator('.hint').filter({ hasText: 'zzz-999' })).toBeVisible();
    await expect(view(page).locator('.cardimg').first()).toBeVisible();
  });
});
