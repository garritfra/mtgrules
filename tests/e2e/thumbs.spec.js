// Every card list shows thumbnails (one row component: cardRow in ui/html.js + app/src/thumbs.js): placeholders first,
// then the images of the rows that scrolled into view, fetched in batches and swapped in without a re-render.
import { test, expect, view, typeSearch } from './fixtures.js';

test.describe('card list thumbnails', () => {
  test('keyword page: rows get their images as they scroll into view, in batches', async ({ page }) => {
    const batches = [];
    await page.route('https://api.scryfall.com/cards/collection', async r => {
      const ids = JSON.parse(r.request().postData()).identifiers;
      batches.push(ids.length);
      await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ object: 'list', not_found: [], data: ids.map((x, n) => ({ name: x.name, oracle_id: 'o' + n, image_uris: { small: `https://cards.scryfall.io/small/front/x/${n}.jpg` } })) }) });
    });
    await page.goto('/kw/affinity');
    const rows = view(page).locator('.list a.item[href^="/card/"]');
    await expect(rows.first()).toBeVisible();
    await expect(rows.first().locator('img.thumb')).toBeVisible();             // the visible rows got images …
    await expect(rows.nth(1).locator('img.thumb')).toHaveAttribute('src', /cards\.scryfall\.io/);
    expect(batches.length).toBeGreaterThan(0);
    expect(Math.max(...batches)).toBeLessThanOrEqual(24);                       // … in small batches, not one request per card
    expect(await view(page).locator('a.item[href^="/card/"]:not(:has(.thumb))').count()).toBe(0);   // every card row has a thumbnail slot
  });

  test('rows added by "show more" get their images too', async ({ page }) => {
    await page.route('https://api.scryfall.com/cards/collection', async r => {
      const ids = JSON.parse(r.request().postData()).identifiers;
      await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ object: 'list', not_found: [], data: ids.map((x, n) => ({ name: x.name, oracle_id: 'o' + x.name, image_uris: { small: `https://cards.scryfall.io/small/front/x/${n}.jpg` } })) }) });
    });
    await page.goto('/kw/affinity');
    const rows = view(page).locator('.list a.item[href^="/card/"]');
    await expect(rows.first().locator('img.thumb')).toBeVisible();
    const before = await rows.count();
    await view(page).locator('button.more').click();
    await expect.poll(() => rows.count()).toBeGreaterThan(before);
    const added = rows.nth(before);
    await added.scrollIntoViewIfNeeded();
    await expect(added.locator('img.thumb')).toBeVisible();
  });

  test('every card row in search results uses the shared row (with a thumbnail slot)', async ({ page }) => {
    await typeSearch(page, 'goblin');
    await expect(view(page).locator('a.item[href^="/card/"]').first()).toBeVisible();
    expect(await view(page).locator('a.item[href^="/card/"]:not(:has(.thumb))').count(), 'search').toBe(0);
  });
});
