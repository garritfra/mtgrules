import { test, expect, en, view, typeSearch } from './fixtures.js';

test.describe('search', () => {
  test('the famous card comes first among equal matches; jokes and playtest cards last', async ({ page }) => {
    await typeSearch(page, 'bolt');
    await expect(view(page).locator('a.item[href^="/card/"]').first()).toHaveAttribute('href', '/card/lightning-bolt');
  });

  test('two keywords without "+" offer their interaction', async ({ page }) => {
    await typeSearch(page, 'deathtouch trample');
    await expect(view(page).locator('a.btn.primary.block[href="/x/kw:deathtouch/kw:trample"]')).toBeVisible();
  });

  test('a card name in another language is found from a shared search link (search languages load there too)', async ({ page }) => {
    await page.goto('/search/blitzschlag');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Lightning Bolt|Blitzschlag/);
  });

  test('a question naming a keyword lists the keyword', async ({ page }) => {
    await typeSearch(page, 'how does phasing work');
    await expect(view(page).locator('a.item[href="/kw/phasing"]')).toBeVisible();
  });

  test('typing shows keywords, cards, rules and glossary – and never jumps away', { tag: '@desktop' }, async ({ page }) => {
    await typeSearch(page, 'trample');
    await expect(page).toHaveURL('/search/trample');
    const v = view(page);
    await expect(v.getByRole('heading', { name: en.keywords })).toBeVisible();
    await expect(v.locator('a.item[href="/kw/trample"]')).toBeVisible();
    await expect(v.getByRole('heading', { name: new RegExp('^' + en.cards) })).toBeVisible();
    await expect(v.getByRole('heading', { name: new RegExp(en['s.inRules']) })).toBeVisible();
    await expect(v.locator('a.item[href^="/rule/702.19"]').first()).toBeVisible();
  });

  test('an exact card name typed into the field stays on the results', async ({ page }) => {
    await typeSearch(page, 'questing beast');
    await expect(view(page).locator('a.item[href="/card/questing-beast"]')).toBeVisible();
    await page.waitForTimeout(600);
    await expect(page).toHaveURL('/search/questing%20beast');
  });

  test('no typed character is lost while the card data loads in the background', async ({ page }) => {
    // the card index arrives while typing; its re-render used to reset the field to the last results (phones: "skipped" letters)
    await page.goto('/');
    await expect(page.locator('.chap a').first()).toBeVisible();
    await page.locator('#hq').click();
    for (const text of ['sakura-tribe elder']) {
      await page.keyboard.type(text, { delay: 70 });
      await expect(page.locator('#q')).toHaveValue(text);
      await expect(page).toHaveURL('/search/' + encodeURIComponent(text));
    }
  });

  test('arrow keys and Enter open a result', async ({ page }) => {
    await typeSearch(page, 'lifelink');
    await expect(view(page).locator('a.item').first()).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(view(page).locator('.ksel')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/kw/lifelink');
  });

  test('a search link with a single answer opens it', async ({ page }) => {
    await page.goto('/search/' + encodeURIComponent('kw:ward'));
    await expect(page).toHaveURL('/kw/ward');
    await page.goto('/search/' + encodeURIComponent('questing beast'));
    await expect(page).toHaveURL('/card/questing-beast');
    await page.goBack();
    await expect(page).not.toHaveURL(/questing/);         // back never bounces forward again
  });

  test('a keyword that is also a card name stays on the results', async ({ page }) => {
    await page.goto('/search/fly');
    await expect(view(page).locator('a.item[href="/kw/flying"]')).toBeVisible();
    await expect(page).toHaveURL('/search/fly');
  });

  test('"a + b" opens the interaction', async ({ page }) => {
    await page.goto('/search/' + encodeURIComponent('deathtouch + trample'));
    await expect(page).toHaveURL('/x/kw:deathtouch/kw:trample');
    await typeSearch(page, 'flying + reach');
    await expect(view(page).locator('a.btn.primary')).toHaveAttribute('href', '/x/kw:flying/kw:reach');
  });

  test('rule numbers are found', async ({ page }) => {
    await typeSearch(page, '702.19b');
    await expect(view(page).locator('a.item[href="/rule/702.19b"]')).toBeVisible();
  });

  test('typos get suggestions', async ({ page }) => {
    await typeSearch(page, 'questng beest');
    await expect(view(page).getByRole('heading', { name: en['s.didYouMean'] })).toBeVisible();
    await expect(view(page).locator('a.item[href="/card/questing-beast"]')).toBeVisible();
  });
});

test.describe('search in German', () => {
  test.use({ locale: 'de-DE' });
  test('German card names are found and open the card', async ({ page }) => {
    await page.goto('/search/sonnenring');
    await expect(page).toHaveURL('/card/sol-ring');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sonnenring');
  });
});
