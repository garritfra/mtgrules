import { test, expect } from './fixtures.js';

test.describe('offline', () => {
  test.use({ serviceWorkers: 'allow' });
  test('after one visit, pages work without a network', async ({ page, context }) => {
    await page.goto('/');
    await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
    await page.waitForFunction(async () => (await caches.keys()).some(k => k.startsWith('rb-')) && !!(await (await caches.open((await caches.keys()).find(k => k.startsWith('rb-') && k !== 'rb-img'))).match('data/cards.json')), null, { timeout: 30_000 });
    await context.setOffline(true);
    await page.goto('/kw/ward');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ward');
    await page.goto('/rule/702.19b');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('702.19b · Trample');
  });
});
