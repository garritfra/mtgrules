// WebMCP tools (app/src/agent.js), called the way a browser agent calls them. The test browser may not support
// WebMCP yet, so a stand-in document.modelContext records what the app registers; the tools themselves run for real.
import { test, expect } from './fixtures.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (document.modelContext) return;
    const tools = new Map();
    Object.defineProperty(document, 'modelContext', { value: { registerTool: t => { tools.set(t.name, t); return Promise.resolve(); } } });
    window.__tool = (name, input) => tools.get(name).execute(input);
    window.__tools = () => [...tools.values()].map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations }));
  });
});
const call = (page, name, input) => page.evaluate(([n, i]) => window.__tool(n, i), [name, input]);

test.describe('agent tools (WebMCP)', () => {
  test('are registered at start with descriptions, schemas and read-only hints', async ({ page }) => {
    await page.goto('/');
    const tools = await page.evaluate(() => window.__tools());
    expect(tools.map(t => t.name).sort()).toEqual(['find_interaction', 'get_card', 'get_keyword', 'get_rule', 'open_page', 'search_rulebook']);
    for (const t of tools) {
      expect(t.description.length).toBeGreaterThan(40);
      expect(t.inputSchema.type).toBe('object');
      expect(t.annotations.readOnlyHint).toBe(t.name !== 'open_page');
    }
  });

  test('search, rule and keyword lookups return official text with links', async ({ page }) => {
    await page.goto('/');
    const s = await call(page, 'search_rulebook', { query: 'ward' });
    expect(s.keywords[0]).toMatchObject({ name: 'Ward', section: '702.21' });
    expect(s.keywords[0].url).toMatch(/\/kw\/ward$/);
    const r = await call(page, 'get_rule', { number: '702.21a' });
    expect(r.text).toMatch(/^Ward is a triggered ability/);
    expect(r.parent.number).toBe('702.21');
    expect((await call(page, 'get_rule', { number: '999.9' })).error).toBeTruthy();
    const k = await call(page, 'get_keyword', { name: 'Fliegend' });            // German name
    expect(k).toMatchObject({ name: 'Flying', section: '702.9' });
    expect(k.reminder_text).toMatch(/can.t be blocked except by creatures with flying or reach/);
    expect(k.rules.length).toBeGreaterThan(2);
  });

  test('a card in any language: Oracle text, keywords, rulings', async ({ page }) => {
    test.slow();
    await page.goto('/');
    const c = await call(page, 'get_card', { name: 'Questentier' });           // Questing Beast in German is "Das Questentier"
    expect(c.name).toBe('Questing Beast');
    expect(c.faces[0].oracle_text).toMatch(/Combat damage that would be dealt by creatures you control can.t be prevented/);
    expect(c.keywords.map(k => k.name)).toEqual(expect.arrayContaining(['Vigilance', 'Deathtouch', 'Haste']));
    expect(c.rulings.length).toBeGreaterThan(0);
    expect(c.url).toMatch(/\/card\/questing-beast$/);
  });

  test('interaction of two keywords: ranked rules', async ({ page }) => {
    await page.goto('/');
    const x = await call(page, 'find_interaction', { a: 'deathtouch', b: 'trample' });
    expect(x.a).toEqual({ id: 'kw:Deathtouch', label: 'Deathtouch' });
    expect(x.rules.map(r => r.number).slice(0, 5)).toContain('702.19c');
    expect(x.rules[0].why.length).toBeGreaterThan(0);
    expect(x.url).toMatch(/\/x\/kw:deathtouch\/kw:trample$/);
  });

  test('open_page shows the page to the user', async ({ page }) => {
    await page.goto('/');
    await call(page, 'open_page', { keyword: 'ward' });
    await expect(page).toHaveURL(/\/kw\/ward$/);
    await call(page, 'open_page', { keyword: 'deathtouch', with: 'trample' });
    await expect(page).toHaveURL(/\/x\/kw:deathtouch\/kw:trample$/);
  });
});
