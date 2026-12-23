import { test, expect, en, view, tr } from './fixtures.js';

test.describe('card page', () => {
  test('shows the card, its keywords, rules topics and rulings', { tag: '@desktop' }, async ({ page }) => {
    await page.goto('/card/questing-beast');
    const v = view(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Questing Beast');
    await expect(v.locator('.sub').first()).toContainText('Legendary Creature');
    await expect(v.locator('.ctext')).toContainText('deathtouch');
    for (const k of ['vigilance', 'deathtouch', 'haste']) await expect(v.locator(`.list a.item[href="/kw/${k}"]`)).toBeVisible();
    await expect(v.getByRole('heading', { name: en['c.rules'] })).toBeVisible();
    await expect(v.getByRole('heading', { name: en.rulings })).toBeVisible();
    await expect(v.locator('.rulings .ruling').first()).toBeVisible();
    await expect(v.locator('a.ext[href*="scryfall.com"]').first()).toBeVisible();
    await expect(page).toHaveTitle(/Questing Beast/);
  });

  test('explains keywords without reminder text and links the Planechase rules', async ({ page }) => {
    await page.goto('/card/path-of-the-ghosthunter');
    const v = view(page);
    await expect(v.locator('.ctext')).toContainText('chaos ensues');
    await expect(v.locator('.list a.item[href="/kw/vote"] .s')).toContainText('instruct players to vote');
    await expect(v.locator('.list a.item[href="/kw/planeswalk"] .s')).toContainText('only during a Planechase game');
    expect(await v.locator('.list a.item[href^="/kw/"] .s').evaluateAll(es => es.filter(e => e.scrollWidth > e.clientWidth).length)).toBe(0);   // not cut off
    await expect(v.locator('.list a.item[href="/topic/planechase"]')).toContainText('311.7');
    await expect(v.locator('.spin')).toHaveCount(0);
  });

  test('links to the card on EDHREC (front face for two-faced cards)', async ({ page }) => {
    test.slow();                                                       // four card pages
    const open = async path => { await page.goto(path); await expect(view(page).locator('.spin')).toHaveCount(0); };   // text + rulings loaded
    await open('/card/questing-beast');
    await expect(view(page).locator('a.ext[href="https://edhrec.com/cards/questing-beast"]')).toBeVisible();
    await open('/card/delver-of-secrets-insectile-aberration');
    await expect(view(page).locator('a.ext[href="https://edhrec.com/cards/delver-of-secrets"]')).toBeVisible();
    await open('/card/fire-ice');
    await expect(view(page).locator('a.ext[href="https://edhrec.com/cards/fire"]')).toBeVisible();
    await open('/card/indris-the-hydrostatic-surge');           // Alchemy, digital only: not on EDHREC
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Indris');
    await expect(view(page).locator('a.ext[href*="edhrec.com"]')).toHaveCount(0);
  });

  test('similar cards from EDHREC load when scrolled to, with thumbnails, and open instantly', async ({ page }) => {
    let edhrec = 0;
    page.on('request', r => { if (r.url().startsWith('https://json.edhrec.com/')) edhrec++; });
    await page.goto('/card/ravenous-chupacabra');
    const v = view(page);
    await expect(v.locator('.ctext')).toContainText('destroy target creature');
    await expect(v.locator('#similar .skel .item')).toHaveCount(6);    // placeholders, nothing fetched yet
    expect(edhrec).toBe(0);
    await expect(v.locator('.spin')).toHaveCount(0);                  // rulings in: the page stops re-rendering
    await expect(async () => { await v.locator('#similar').scrollIntoViewIfNeeded({ timeout: 1000 }); }).toPass();
    const list = v.locator('.list.similar:not(.skel)');
    await expect(list.locator('a.item')).toHaveCount(6);
    await expect(list.locator('a.item img.thumb')).toHaveCount(6);       // the six cards came from Scryfall in one request
    await expect(v.locator('.note a[href="https://edhrec.com/cards/ravenous-chupacabra"]')).toBeVisible();
    await list.locator('a.item[href="/card/shriekmaw"]').click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Shriekmaw');
    await expect(v.locator('.ctext')).toContainText('Evoke');            // already cached: no loading state
    await page.goBack();                                               // kept with the card: no new request
    await expect(v.locator('.list.similar a.item')).toHaveCount(6);
    expect(edhrec).toBe(1);
    await v.locator('.list.similar a.simx').first().click();             // ⇄ compare with this card
    await expect(page).toHaveURL(/\/x\/card:ravenous-chupacabra\/card:/);
    await expect(v.locator('.ximgs img.cardimg')).toHaveCount(2);
  });

  test('the enlarged card image stays open while the page finishes loading', async ({ page }) => {
    await page.route('**/rulings', async r => { await new Promise(x => setTimeout(x, 1500)); await r.fallback(); });   // slow network
    await page.goto('/card/questing-beast');
    await view(page).locator('.cimgbtn').click();                      // before the rulings are in
    await expect(view(page).locator('.spin')).toHaveCount(0);          // background re-renders happened
    await expect(view(page).locator('.cimgbtn.big')).toBeVisible();
    await view(page).locator('.cimgbtn.big').click();
    await expect(view(page).locator('.cimgbtn.big')).toHaveCount(0);
  });

  test('in another card language the image never switches print, and similar-card thumbnails match', async ({ page }) => {
    await page.addInitScript(() => {                                   // every image URL the page ever shows
      window.__img = new Set(); window.__thumb = new Set();
      new MutationObserver(() => {
        document.querySelectorAll('img.cardimg').forEach(i => window.__img.add(i.src));
        document.querySelectorAll('.similar img.thumb').forEach(i => window.__thumb.add(i.src));
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto('/card/sol-ring/de');
    const v = view(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sonnenring');
    await expect(v.locator('.spin')).toHaveCount(0);
    await expect(async () => { await v.locator('#similar').scrollIntoViewIfNeeded({ timeout: 1000 }); }).toPass();
    await expect(v.locator('.list.similar:not(.skel) a.item img.thumb')).toHaveCount(6);
    const final = await v.locator('img.cardimg').first().getAttribute('src');
    const thumbs = await v.locator('.list.similar img.thumb').evaluateAll(is => is.map(i => i.src));
    expect(await page.evaluate(() => [...window.__img])).toEqual([final]);
    expect((await page.evaluate(() => [...window.__thumb])).sort()).toEqual(thumbs.sort());
  });

  test('no similar cards section for cards that are not on EDHREC', async ({ page }) => {
    await page.goto('/card/indris-the-hydrostatic-surge');           // Alchemy, digital only
    await expect(view(page).locator('.spin')).toHaveCount(0);
    await expect(view(page).getByRole('heading', { name: en['c.similar'] })).toHaveCount(0);
  });

  test('keyword links in the card text open a quick look', async ({ page }) => {
    await page.goto('/card/questing-beast');
    await view(page).locator('.ctext a.lk', { hasText: /^deathtouch$/i }).first().click();
    const pop = page.locator('#pop');
    await expect(pop).toBeVisible();
    await expect(pop.locator('h3')).toContainText('Deathtouch');
    await pop.getByRole('link', { name: en.open }).click();
    await expect(page).toHaveURL('/kw/deathtouch');
    await expect(pop).toBeHidden();
  });

  test('the card in another language: printed text and Oracle', async ({ page }) => {
    await page.goto('/card/sol-ring/de');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sonnenring');
    const seg = view(page).locator('.seg');
    await expect(seg.getByRole('button', { name: tr(en['c.printed'], { lang: 'Deutsch' }) })).toHaveClass(/on/);
    await seg.getByRole('button', { name: en['c.oracle'] }).click();
    await expect(view(page).locator('.ctext').first()).toHaveAttribute('lang', 'en');
    await expect(view(page).locator('.ctext').first()).toContainText('Add');
    await expect(view(page).locator('.langs a.chip.on')).toHaveText('DE');
  });

  test('German card text only links German keywords (issue #8)', async ({ page }) => {
    await page.goto('/card/the-mimeoplasm/de');
    await expect(view(page).locator('.ctext')).toContainText('Falls du dies tust');
    await expect(view(page).locator('.ctext a.lk', { hasText: 'dies' })).toHaveCount(0);
  });

  test('compare starts an interaction with this card', async ({ page }) => {
    await page.goto('/card/questing-beast');
    await view(page).getByRole('link', { name: new RegExp(en.compare) }).click();
    await expect(page).toHaveURL('/x/card:questing-beast');
    await expect(page.locator('#pickq')).toBeVisible();
  });

  test('an unknown card says so and offers alternatives', async ({ page }) => {
    await page.goto('/card/questing-beastt');
    await expect(view(page).locator('.empty')).toContainText('questing beastt');
    await expect(view(page).locator('a.item[href="/card/questing-beast"]')).toBeVisible();
  });
});
