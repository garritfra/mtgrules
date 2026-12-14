import { test, expect, en, view } from './fixtures.js';

test.describe('rules, keywords, glossary, topics', () => {
  test('keyword page: reminder text, the rules and cards with it', async ({ page }) => {
    await page.goto('/kw/ward');
    const v = view(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ward');
    await expect(v.locator('.rem').first()).toContainText('Whenever this');
    await expect(v.locator('[id="r-702.21a"]')).toBeVisible();
    const withIt = v.getByRole('heading', { name: new RegExp(en['k.withIt'].replace('{k}', 'Ward')) });
    await withIt.scrollIntoViewIfNeeded();            // the card list loads when it scrolls into view
    await page.mouse.wheel(0, 300);
    await expect(v.locator('a.item[href^="/card/"]').first()).toBeVisible();
    await expect(v.locator('.kw-names')).toContainText('DE Abwehr');
  });

  test('rule page shows the rule in context and links into the book', async ({ page }) => {
    await page.goto('/rule/702.19b');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('702.19b · Trample');
    await expect(view(page).locator('.rule.focus')).toContainText('trample');
    await view(page).getByRole('link', { name: en['r.inBook'] }).click();
    await expect(page).toHaveURL('/rules/702/702.19b');
  });

  test('rulebook: chapters, chapter pages, pager', async ({ page }) => {
    await page.goto('/rules');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(en['b.title']);
    await page.goto('/rules/702');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('702. Keyword Abilities');
    await expect(view(page).locator('.pager a')).toHaveCount(2);
  });

  test('glossary: term page and A–Z in order', async ({ page }) => {
    await page.goto('/gl/dies');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dies');
    await page.goto('/rules/glossary');
    const letters = await view(page).locator('.toc a').allTextContents();
    expect(letters).toEqual([...letters].sort());
  });

  test('keywords A–Z with its three groups', async ({ page }) => {
    await page.goto('/keywords');
    const v = view(page);
    await expect(v.locator('a.item[href="/kw/flying"]')).toBeVisible();
    await v.getByRole('button', { name: en['kw.actions'] }).click();
    await expect(v.locator('a.item[href="/kw/scry"]')).toBeVisible();
    await v.getByRole('button', { name: en['kw.aw'] }).click();
    await expect(v.locator('a.item[href="/kw/landfall"]')).toBeVisible();
  });

  test('topics list and a topic page', async ({ page }) => {
    await page.goto('/topics');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(en['topics.title']);
    const first = view(page).locator('a.item[href^="/topic/"]').first();
    await first.click();
    await expect(page).toHaveURL(/\/topic\//);
    await expect(view(page).locator('.rule, details.box').first()).toBeVisible();
  });
});
