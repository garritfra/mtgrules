// Popovers with a mouse: anchored to their trigger (Scryfall-style) instead of a bottom sheet; quick look on hover.
// (Touch keeps the bottom sheet – covered by card.spec.js, prints.spec.js, copy.spec.js on the phone project.)
import { test, expect } from './fixtures.js';

const view = page => page.locator('#view');
const float = page => page.locator('#float');
test.beforeEach(async ({}, info) => { test.skip(info.project.name !== 'desktop', 'mouse only'); });

test.describe('popovers with a mouse @desktop', () => {
  test('hovering a keyword in card text shows its quick look next to it; leaving closes it', async ({ page }) => {
    await page.goto('/card/questing-beast');
    const link = view(page).locator('.ctext a.lk', { hasText: /^deathtouch$/i }).first();
    await expect(link).toHaveAttribute('href', '/kw/deathtouch');
    await link.hover();
    await expect(float(page)).toBeVisible();
    await expect(float(page).locator('h3')).toContainText('Deathtouch');
    await expect(page.locator('#pop')).toBeHidden();
    const lr = await link.boundingBox(), fr = await float(page).boundingBox();
    expect(Math.abs(fr.y - (lr.y + lr.height)) < 20 || Math.abs(fr.y + fr.height - lr.y) < 20).toBe(true);   // right below or above the link
    await float(page).hover();                                       // moving into it keeps it open
    await page.waitForTimeout(500);
    await expect(float(page)).toBeVisible();
    await page.mouse.move(5, 5);
    await expect(float(page)).toBeHidden();
  });

  test('a click pins the quick look; Escape closes it and focus returns', async ({ page }) => {
    await page.goto('/card/questing-beast');
    const link = view(page).locator('.ctext a.lk', { hasText: /^deathtouch$/i }).first();
    await link.click();
    await expect(float(page)).toBeVisible();
    await page.mouse.move(5, 5); await page.waitForTimeout(500);
    await expect(float(page)).toBeVisible();                         // pinned: stays when the mouse leaves
    await page.keyboard.press('Escape');
    await expect(float(page)).toBeHidden();
    await expect(link).toBeFocused();
    await link.click();
    await float(page).getByRole('link', { name: 'Open' }).click();
    await expect(page).toHaveURL('/kw/deathtouch');
    await expect(float(page)).toBeHidden();
  });

  test('prints open as a dropdown under the chip; a click outside closes it', async ({ page }) => {
    await page.goto('/card/questing-beast');
    await expect(view(page).locator('.cbody .spin')).toHaveCount(0);
    const chip = view(page).locator('.pchip');
    await chip.click();
    await expect(float(page).locator('[data-sheet="prints"] .item').first()).toBeVisible();
    await expect(chip).toHaveAttribute('aria-expanded', 'true');
    const cr = await chip.boundingBox(), fr = await float(page).boundingBox();
    expect(fr.y).toBeGreaterThan(cr.y + cr.height - 1);
    expect(fr.y - (cr.y + cr.height)).toBeLessThan(20);
    await page.keyboard.press('ArrowDown');
    await expect(float(page).locator(':focus')).toHaveCount(1);
    await page.mouse.click(5, 300);
    await expect(float(page)).toBeHidden();
    await chip.click();
    await float(page).locator('[href="/card/questing-beast/en/eld-171"]').click();
    await expect(page).toHaveURL(/\/en\/eld-171$/);
    await expect(float(page)).toBeHidden();
  });

  test('the language button opens a dropdown', async ({ page }) => {
    await page.goto('/kw/ward');
    await page.locator('#langBtn').click();
    await expect(float(page)).toBeVisible();
    await expect(float(page).getByRole('button', { name: 'Deutsch' }).first()).toBeVisible();
    await expect(page.locator('#pop')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(float(page)).toBeHidden();
  });
});
