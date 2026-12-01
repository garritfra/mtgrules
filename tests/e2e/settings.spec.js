import { test, expect, en, de, view } from './fixtures.js';

test.describe('settings and languages', () => {
  test('switch the interface to German and back', async ({ page }) => {
    await page.goto('/settings');
    await view(page).getByRole('radio', { name: 'Deutsch' }).check();
    await expect(page.locator('#nav')).toContainText(de['nav.rules']);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(de.settings);
    await page.reload();
    await expect(page.locator('#nav')).toContainText(de['nav.rules']);
    await view(page).getByRole('radio', { name: 'English', exact: true }).check();
    await expect(page.locator('#nav')).toContainText(en['nav.rules']);
  });

  test('card language from the header button', async ({ page }) => {
    await page.goto('/card/sol-ring');
    await page.locator('#langBtn').click();
    await page.locator('#pop [data-setlang="de"]').click();
    await expect(page.locator('#langBtn')).toContainText('DE');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sonnenring');
  });

  test('theme and statistics opt-out are remembered', async ({ page }) => {
    await page.goto('/settings');
    await view(page).getByRole('button', { name: en['set.theme.dark'] }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await view(page).getByLabel(en['set.statsOn']).uncheck();
    expect(await page.evaluate(() => localStorage.getItem('plausible_ignore'))).toBe('true');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(view(page).getByLabel(en['set.statsOn'])).not.toBeChecked();
  });
});

test.describe('German browser', () => {
  test.use({ locale: 'de-DE' });
  test('interface and cards follow the browser language', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(de.app);
    await expect(page.locator('.tries a').first()).toHaveText('questentier');
    await expect(page.locator('#langBtn')).toContainText('DE');
  });
});
