import { test, expect, en, view, tr } from './fixtures.js';

const LIST = `1 Muldrotha, the Gravetide [Commander]
1 Sol Ring
1 Questing Beast
2 Llanowar Elves
1 Swords to Plowshares [Sideboard]`;

async function importDeck(page, name = 'Test deck', list = LIST) {
  await page.goto('/import');
  await page.getByPlaceholder(en['i.name']).fill(name);
  await page.locator('#dtext').fill(list);
  await page.getByRole('button', { name: en['i.btn'], exact: true }).click();
  await expect(page).toHaveURL(/\/deck\/[a-z0-9]+$/);
}

test.describe('decks', () => {
  test('import a pasted list: rules tab and cards tab', { tag: '@desktop' }, async ({ page }) => {
    await importDeck(page);
    const v = view(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Test deck');
    await expect(v.locator('p.sub')).toContainText(tr(en['d.cards'], { n: 6 }));
    await expect(v.locator('p.sub')).toContainText('Muldrotha, the Gravetide');
    await expect(v.getByRole('heading', { name: en['d.kwOwn'] })).toBeVisible();
    await expect(v.locator('.chips a[href="/kw/deathtouch"]')).toBeVisible();
    await v.getByRole('link', { name: en['d.tabCards'], exact: true }).click();
    await expect(page).toHaveURL(/\/deck\/[a-z0-9]+\/cards$/);
    await expect(v.locator('a.item[href="/card/llanowar-elves"]')).toContainText('2×');
  });

  test('rename, copy, survive a reload, delete', async ({ page, context }) => {
    test.slow();
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await importDeck(page);
    const v = view(page);
    await v.getByRole('button', { name: new RegExp(en['d.rename']) }).click();
    await page.locator('#dren').fill('Renamed');
    await page.locator('#dren').press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Renamed');
    await v.getByRole('button', { name: new RegExp(en['d.copy']) }).click();
    await expect(page.locator('#toast')).toHaveText(en['d.copied']);
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text.split('\n')).toEqual(['1 Muldrotha, the Gravetide [Commander]', '1 Sol Ring', '1 Questing Beast', '2 Llanowar Elves', '1 Swords to Plowshares [Sideboard]']);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Renamed');
    await page.goto('/decks');
    await expect(view(page).locator('a.item[href^="/deck/"]')).toHaveCount(1);
    await view(page).locator('a.item[href^="/deck/"]').click();
    const del = view(page).getByRole('button', { name: en['d.delete'] });
    await del.click();
    await expect(view(page).getByRole('button', { name: en['d.deleteSure'] })).toBeVisible();
    await view(page).getByRole('button', { name: en['d.deleteSure'] }).click();
    await expect(page).toHaveURL('/decks');
    await expect(view(page)).toContainText(en['d.none']);
  });

  test('cards in a deck show the deck on their page', async ({ page }) => {
    await importDeck(page, 'Elves');
    await page.goto('/card/llanowar-elves');
    await expect(view(page).locator('.chips a.chip', { hasText: 'Elves' })).toBeVisible();
  });

  test('unknown lines are reported', async ({ page }) => {
    await importDeck(page, 'Typos', '1 Sol Ring\n1 Definitely Not A Card');
    await expect(page.locator('#toast')).toContainText('Definitely Not A Card');
  });
});
