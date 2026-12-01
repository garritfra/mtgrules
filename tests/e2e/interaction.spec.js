import { test, expect, en, view } from './fixtures.js';

test.describe('interaction', () => {
  test('two keywords: ranked rules, filters, swap', { tag: '@desktop' }, async ({ page }) => {
    await page.goto('/x/kw:deathtouch/kw:trample');
    const v = view(page);
    await expect(v.getByRole('heading', { name: en['x.ranked'] })).toBeVisible();
    await expect(v.locator('.crow[data-n="702.19c"]')).toHaveCount(1);
    const all = v.locator('.crow:visible');
    const n = await all.count();
    await v.locator('#xf .chip[data-xf="A"]').click();
    await expect.poll(() => all.count()).toBeLessThanOrEqual(n);
    await v.locator('#xq').fill('702.2');
    await expect(v.locator('.crow:visible').first()).toHaveAttribute('data-n', /^702\.2/);
    await v.getByRole('button', { name: en['x.swap'] }).click();
    await expect(page).toHaveURL('/x/kw:trample/kw:deathtouch');
  });

  test('picking the two sides', async ({ page }) => {
    await page.goto('/x');
    await page.locator('#pickq').fill('flying');
    await page.locator('#pickres button.item[data-pickid="kw:Flying"]').click();
    await expect(page).toHaveURL('/x/kw:flying');
    await page.locator('#pickq').fill('reach');
    await page.locator('#pickres button.item[data-pickid="kw:Reach"]').click();
    await expect(page).toHaveURL('/x/kw:flying/kw:reach');
    await expect(view(page).getByRole('heading', { name: en['x.ranked'] })).toBeVisible();
  });

  test('card × keyword', async ({ page }) => {
    await page.goto('/x/card:questing-beast/kw:indestructible');
    await expect(view(page).locator('.side b').first()).toHaveText('Questing Beast');
    await expect(view(page).locator('.crow').first()).toBeVisible();
  });
});
