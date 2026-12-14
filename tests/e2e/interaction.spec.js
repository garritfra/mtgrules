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

  test('card × card: both texts, the ruling that speaks to both first', { tag: '@desktop' }, async ({ page }) => {
    await page.goto('/x/card:questing-beast/card:fog');
    const v = view(page);
    await expect(v.locator('.xcards .xcard')).toHaveCount(2);
    await expect(v.locator('.xcards .ctext').last()).toContainText('Prevent all combat damage');
    await expect(v.getByRole('heading', { name: en['x.rulings'] })).toBeVisible();
    const first = v.locator('.rulings .ruling').first();                // Wizards' ruling about exactly this
    await expect(first).toContainText('only stops combat damage from being prevented');
    await expect(first.locator('mark', { hasText: /^prevent/i }).first()).toBeVisible();
    await expect(v.locator('#xgroups .crow').first()).toBeVisible();     // ranked rules still there
    await expect(v.locator('.spin')).toHaveCount(0);                    // nothing left loading
  });

  test('card × card without rulings that match: loads completely (Sol Ring × Manalith)', async ({ page }) => {
    await page.goto('/x/card:sol-ring/card:manalith');
    const v = view(page);
    await expect(v.locator('.xcards .xcard')).toHaveCount(2);
    await expect(v.getByText(en['x.rulingsNone'])).toBeVisible();
    await expect(v.locator('.spin')).toHaveCount(0);
    await expect(v.locator('.pair .cside img.cardimg')).toHaveCount(2);              // the cards themselves, side by side
    for (const col of await v.locator('.xcards.texts .ctext').all()) await expect(col.locator('mark')).toHaveText([/Add/]);   // "{T}: Add" shared, the rest is the difference
  });

  test('card × keyword: the keyword marked in the card text, the card\'s rulings ranked by it', async ({ page }) => {
    await page.goto('/x/card:darksteel-colossus/kw:indestructible');
    const v = view(page);
    await expect(v.locator('.xcards.texts .ctext').first().locator('mark', { hasText: /indestructible/i }).first()).toBeVisible();
    await expect(v.locator('.xcards.texts .ctext').last()).toContainText('can’t be destroyed');
    await expect(v.locator('.rulings .ruling').first()).toContainText('deathtouch');
    await expect(v.getByText(en['x.weak'])).toHaveCount(0);
    await expect(v.locator('.spin')).toHaveCount(0);
  });

  test('two keywords that interact: the connecting rules side by side (deathtouch × trample)', async ({ page }) => {
    await page.goto('/x/kw:deathtouch/kw:trample');
    const v = view(page);
    await expect(v.getByRole('heading', { name: en['x.connect'] })).toBeVisible();
    const pair = v.locator('.xcards').first();
    await expect(pair.locator('.ctext').first()).toContainText('lethal damage');   // wording, not rule numbers: survives renumbering
    await expect(pair.locator('.ctext').last()).toContainText('excess damage');
    await expect(pair.locator('mark', { hasText: 'excess damage' }).first()).toBeVisible();
    await expect(v.locator('#xgroups .crow').first()).toContainText(/lethal damage|excess damage/);
  });

  test('two keywords that don\'t interact say so (haste × first strike)', async ({ page }) => {
    await page.goto('/x/kw:haste/kw:first-strike');
    const v = view(page);
    await expect(v.getByText(en['x.noConnect'])).toBeVisible();
    await expect(v.locator('.xcards mark')).toHaveCount(0);
  });

  test('similar keywords: the shared wording is marked (shroud × hexproof)', async ({ page }) => {
    await page.goto('/x/kw:shroud/kw:hexproof');
    const v = view(page);
    await expect(v.locator('.xcards mark', { hasText: 'target of spells' }).first()).toBeVisible();
  });

  test('card × keyword', async ({ page }) => {
    await page.goto('/x/card:questing-beast/kw:indestructible');
    await expect(view(page).locator('.pair .cside img.cardimg')).toHaveAttribute('alt', 'Questing Beast');
    await expect(view(page).locator('.crow').first()).toBeVisible();
  });
});
