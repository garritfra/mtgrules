// Shared test setup:
// - Scryfall and EDHREC API calls are answered from recorded files (tests/e2e/scryfall/<hash>.json). A request that has no
//   recording fails the test; run with RECORD=1 to fetch it once from the real API and save it.
// - card images get a tiny placeholder, analytics is blocked
// - the date is fixed (card of the day), and any uncaught page error fails the test
import { test as base, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const DIR = new URL('./scryfall/', import.meta.url);
const RECORD = !!process.env.RECORD;
const PIXEL = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
export const TODAY = '2026-12-01T10:00:00Z';

const keyOf = req => createHash('sha1').update(req.method() + ' ' + req.url() + ' ' + (req.postData() || '')).digest('hex').slice(0, 16);

export const test = base.extend({
  unrecorded: [async ({}, use) => { const list = []; await use(list); }, { scope: 'test' }],
  page: async ({ page, unrecorded }, use) => {
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.clock.setFixedTime(new Date(TODAY));
    await page.route('https://analytics.slashdev.space/**', r => r.abort());
    await page.route('https://cards.scryfall.io/**', r => r.fulfill({ contentType: 'image/jpeg', body: PIXEL }));
    const recorded = async route => {
      const req = route.request(), file = new URL(keyOf(req) + '.json', DIR);
      if (existsSync(file)) {
        const rec = JSON.parse(readFileSync(file, 'utf8'));
        return route.fulfill({ status: rec.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(rec.body) });
      }
      if (RECORD) {
        const r = await route.fetch();
        let body = await r.json().catch(() => null);
        if (body == null) return route.fulfill({ response: r });
        if (req.url().startsWith('https://json.edhrec.com/')) body = { similar: body.similar, redirect: body.redirect };   // 100 KB page -> the part the app reads
        writeFileSync(file, JSON.stringify({ request: req.method() + ' ' + req.url(), post: req.postData() || undefined, status: r.status(), body }, null, 1));
        return route.fulfill({ response: r });
      }
      // EDHREC loads when the similar-cards section scrolls near the viewport – timing-dependent in other tests.
      // Unrecorded EDHREC pages answer "no list"; the similar-cards test checks its own recording by content.
      if (req.url().startsWith('https://json.edhrec.com/')) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' });
      // List thumbnails (app/src/thumbs.js) batch whatever scrolls into view – timing-dependent too. Unrecorded batches
      // answer "nothing found" (rows keep their placeholder); thumbs.spec.js checks the mechanism with its own answers.
      const u = decodeURIComponent(req.url());
      if ((req.method() === 'POST' && u.endsWith('/cards/collection')) || (u.includes('/cards/search?unique=prints') && u.includes(' or oracleid:')))
        return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"object":"list","data":[],"has_more":false,"not_found":[]}' });
      unrecorded.push(req.method() + ' ' + req.url());
      return route.fulfill({ status: 503, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    };
    await page.route('https://api.scryfall.com/**', recorded);
    await page.route('https://json.edhrec.com/**', recorded);      // similar cards
    await use(page);
    if (RECORD) await page.waitForTimeout(2000);           // let background requests finish so they get recorded too
    await page.unrouteAll({ behavior: 'ignoreErrors' });   // background requests still in flight when the test ends
    expect(errors, 'uncaught errors in the page').toEqual([]);
    expect(unrecorded, 'Scryfall requests without a recording – run the test once with RECORD=1').toEqual([]);
  },
});
export { expect };

/* interface strings, so tests read like the UI without hard-coding translations */
export const en = JSON.parse(readFileSync(new URL('../../app/locales/en.json', import.meta.url), 'utf8'));
export const de = JSON.parse(readFileSync(new URL('../../app/locales/de.json', import.meta.url), 'utf8'));
export const tr = (s, v = {}) => s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);

/* the main content area */
export const view = page => page.locator('#view');
/* open home, wait until the rules have loaded, type into the search field like a person */
export async function typeSearch(page, text) {
  await page.goto('/');
  await expect(page.locator('.chap a').first()).toBeVisible();
  await page.locator('#hq').click();
  await page.keyboard.type(text, { delay: 25 });
}
