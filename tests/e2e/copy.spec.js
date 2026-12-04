// The "Copy" menu on content pages: copy the page as Markdown, view it as Markdown, open it in ChatGPT / Claude.
import { test, expect } from './fixtures.js';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });
const view = page => page.locator('#view');
const clip = page => page.evaluate(() => navigator.clipboard.readText());

test.describe('copy for AI', () => {
  test('a card page copies as Markdown with its Oracle text, keywords and rulings', async ({ page }) => {
    await page.goto('/card/questing-beast');
    await expect(view(page).locator('.spin')).toHaveCount(0);
    await view(page).getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(page.locator('#toast')).toHaveText('Page copied as Markdown');
    const md = await clip(page);
    expect(md).toMatch(/^# Questing Beast \{2\}\{G\}\{G\}/);
    expect(md).toContain('> Vigilance, deathtouch, haste');
    expect(md).toContain('**702.2b** A creature with toughness greater than 0');
    expect(md).toContain('## Rulings');
    expect(md).toMatch(/Source: \[Rulebook\]\(http:\/\/localhost:\d+\/card\/questing-beast\)/);
  });

  test('the menu (a bottom sheet on touch): copy, view as Markdown, ChatGPT, Claude, llms.txt', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'touch only');
    await page.goto('/kw/ward');
    await view(page).getByRole('button', { name: 'More ways to use this page with AI' }).click();
    const menu = page.locator('#pop').getByRole('menu');
    await expect(menu.getByRole('menuitem')).toHaveCount(5);
    await expect(menu.getByRole('menuitem', { name: /View as Markdown/ })).toHaveAttribute('href', /\/kw\/ward\.md$/);
    const gpt = await menu.getByRole('menuitem', { name: /Open in ChatGPT/ }).getAttribute('href');
    expect(decodeURIComponent(gpt)).toMatch(/^https:\/\/chatgpt\.com\/\?q=Read http:\/\/localhost:\d+\/kw\/ward\.md/);
    await expect(menu.getByRole('menuitem', { name: /Open in Claude/ })).toHaveAttribute('href', /^https:\/\/claude\.ai\/new\?q=/);
    await expect(menu.getByRole('menuitem', { name: /For AI agents/ })).toHaveAttribute('href', '/llms.txt');
    await menu.getByRole('menuitem', { name: /Copy page/ }).click();
    await expect(page.locator('#pop')).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Page copied as Markdown');   // the clipboard write is async
    expect(await clip(page)).toMatch(/^# Ward\n[\s\S]*\*\*702\.21a\*\* Ward is a triggered ability/);
  });

  test('the menu (a dropdown with a mouse) @desktop', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'mouse only');
    await page.goto('/kw/ward');
    const more = view(page).getByRole('button', { name: 'More ways to use this page with AI' });
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    const menu = view(page).getByRole('menu');
    await expect(menu.getByRole('menuitem')).toHaveCount(5);
    await expect(page.locator('#pop')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await more.click();
    await menu.getByRole('menuitem', { name: /Copy page/ }).click();
    await expect(menu).toBeHidden();
    await expect(page.locator('#toast')).toHaveText('Page copied as Markdown');
    expect(await clip(page)).toMatch(/^# Ward\n/);
  });

  test('rules, glossary, topics and interactions have it too', async ({ page }) => {
    for (const [path, head] of [['/rule/702.19b', '# Rule 702.19b'], ['/gl/mana-value', '# Mana Value'], ['/topic/artifact', '# Artifacts'], ['/x/kw:deathtouch/kw:trample', '# Deathtouch × Trample']]) {
      await page.goto(path);
      await view(page).getByRole('button', { name: 'Copy', exact: true }).click();
      await expect(page.locator('#toast')).toHaveText('Page copied as Markdown');
      expect((await clip(page)).startsWith(head + '\n'), path).toBe(true);
    }
  });
});
