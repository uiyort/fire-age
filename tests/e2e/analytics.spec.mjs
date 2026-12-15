import { test, expect } from '@playwright/test';
const openFolds = page => page.evaluate(() => document.querySelectorAll('details.fold').forEach(d => { d.open = true; }));

const collect = async page => {
  const events = [];
  await page.route('**/api/e', route => {
    events.push(JSON.parse(route.request().postData()));
    return route.fulfill({ status: 204 });
  });
  return events;
};

test('a visit is counted with its channel and carries no input values', async ({ page }) => {
  const events = await collect(page);
  await page.goto('/?ch=db1');
  await expect.poll(() => events.map(e => e.e)).toContain('visit');
  expect(events[0].c).toBe('db1');
  expect(Object.keys(events[0]).sort()).toEqual(['c', 'd', 'e', 'v']);
});

test('each event says phone or computer, by the same 900 px width the layout uses', async ({ page }) => {
  const events = await collect(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect.poll(() => events.length).toBeGreaterThan(0);
  expect(events.every(e => e.d === 'computer')).toBe(true);
  events.length = 0;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect.poll(() => events.length).toBeGreaterThan(0);
  expect(events.every(e => e.d === 'phone')).toBe(true);
});

test('calc_done fires once, only after the person changes something', async ({ page }) => {
  const events = await collect(page);
  await page.goto('/');
  await page.waitForTimeout(400);
  expect(events.filter(e => e.e === 'calc_done')).toHaveLength(0);
  await page.fill('#s-age', '35');
  await page.fill('#s-age', '36');
  await expect.poll(() => events.filter(e => e.e === 'calc_done').length).toBe(1);
  await page.waitForTimeout(300);
  expect(events.filter(e => e.e === 'calc_done')).toHaveLength(1);
});

test('the main interactions are each recorded', async ({ page }) => {
  const events = await collect(page);
  await page.goto('/');
  await page.click('#to-bwd');
  await page.click('#help-age');
  await page.click('#share-btn');
  await page.click('#to-pro');
  await page.click('#export-json');
  for (const name of ['mode_switch', 'card_open', 'card_generate', 'export_data']) {
    await expect.poll(() => events.map(e => e.e)).toContain(name);
  }
});

test('an open learning card is counted once and stays open while typing', async ({ page }) => {
  const events = await collect(page);
  await page.goto('/'); await openFolds(page);
  await page.locator('#cards summary').first().click();
  await expect.poll(() => events.filter(e => e.e === 'card_open').length).toBe(1);
  await page.fill('#s-age', '35');
  await page.waitForTimeout(300);
  expect(events.filter(e => e.e === 'card_open')).toHaveLength(1);
  await expect(page.locator('#cards details').first()).toHaveAttribute('open', '');
});

test('a failing analytics endpoint leaves the page working', async ({ page }) => {
  await page.route('**/api/e', route => route.abort());
  await page.goto('/');
  await expect(page.locator('#headline')).toContainText('岁');
});

test('analytics sets no cookies', async ({ page, context }) => {
  await collect(page);
  await page.goto('/');
  expect(await context.cookies()).toEqual([]);
});

// ---- The funnel after calc_done: each step is counted at most once a page view and carries no input value.
const count = (events, name) => events.filter(e => e.e === name).length;
const fresh = { cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'fire-age-pro-v1', value: '1' }] }] };

const typeOwn = async page => {
  await page.fill('#s-assets', '250000');
  await page.fill('#s-income', '13000');
  await page.fill('#s-expense', '7000');
};

test('fill_core counts once, when savings, income and spending have been typed; the age may really be 30', async ({ page }) => {
  const events = await collect(page);
  await page.goto('/');
  await page.fill('#s-age', '31');
  await page.fill('#s-assets', '250000');
  await page.fill('#s-income', '13000');
  await page.waitForTimeout(300);
  expect(count(events, 'fill_core')).toBe(0);
  await page.fill('#s-expense', '7000');
  await expect.poll(() => count(events, 'fill_core')).toBe(1);
  await page.fill('#s-assets', '260000');
  await page.waitForTimeout(300);
  expect(count(events, 'fill_core')).toBe(1);
});

test('result_seen waits until no amount is still the example', async ({ page }) => {
  const events = await collect(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.fill('#s-assets', '250000');
  await page.fill('#s-income', '13000');
  await page.waitForTimeout(400);
  expect(count(events, 'result_seen')).toBe(0);
  await page.fill('#s-expense', '7000');
  await expect.poll(() => count(events, 'result_seen')).toBe(1);
  await page.fill('#s-assets', '260000');
  await page.waitForTimeout(300);
  expect(count(events, 'result_seen')).toBe(1);
});

test('an example amount typed again on purpose is one\'s own', async ({ page }) => {
  const events = await collect(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.fill('#s-assets', '200001');
  await page.fill('#s-assets', '200000');
  await page.fill('#s-income', '13000');
  await page.fill('#s-expense', '7000');
  await expect.poll(() => count(events, 'result_seen')).toBe(1);
});

test('the two parts are counted apart for one\'s own numbers and for numbers still part example', async ({ page }) => {
  const events = await collect(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.waitForTimeout(400);
  expect(count(events, 'zone_example')).toBe(0);
  await page.fill('#s-assets', '250000');
  await page.locator('#zone-risk').scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 600);
  await expect.poll(() => count(events, 'zone_example')).toBe(1);
  expect(count(events, 'zone_faster') + count(events, 'zone_risk')).toBe(0);
  await typeOwn(page);
  for (const [id, name] of [['zone-faster', 'zone_faster'], ['zone-risk', 'zone_risk'], ['zone-faster', 'zone_faster']]) {
    await page.evaluate(i => document.getElementById(i).scrollIntoView({ block: 'start' }), id);
    await expect.poll(() => count(events, name)).toBe(1);
  }
  await page.waitForTimeout(300);
  expect(count(events, 'zone_faster')).toBe(1);
  expect(count(events, 'zone_example')).toBe(1);
});

test('the share card counts once a page view, tells an example card apart, and counts a saved picture', async ({ page }) => {
  const events = await collect(page);
  await page.goto('/');
  const openCard = () => page.evaluate(() => document.getElementById('share-btn').click());
  await openCard();
  await openCard();
  await expect.poll(() => count(events, 'card_example')).toBe(1);
  expect(count(events, 'card_generate')).toBe(1);
  expect(count(events, 'card_save')).toBe(0);
  const download = page.waitForEvent('download');
  await page.click('#share-save');
  await download;
  await expect.poll(() => count(events, 'card_save')).toBe(1);
});

test('a card made from one\'s own numbers is not an example card', async ({ page }) => {
  const events = await collect(page);
  await page.goto('/');
  await typeOwn(page);
  await page.click('#share-btn');
  await expect.poll(() => count(events, 'card_generate')).toBe(1);
  await page.waitForTimeout(300);
  expect(count(events, 'card_example')).toBe(0);
});

test('return_visit counts coming back on another day, not a reload, and not a link', async ({ page }) => {
  const events = await collect(page);
  const setDay = day => page.evaluate(d => localStorage.setItem('fire-age-last-day-v1', d), day);
  await page.goto('/');
  await page.reload();
  await expect.poll(() => count(events, 'visit')).toBe(2);
  await page.waitForTimeout(300);
  expect(count(events, 'return_visit')).toBe(0);
  await setDay('2026-01-02');
  await page.reload();
  await expect.poll(() => count(events, 'return_visit')).toBe(1);
  await page.reload();
  await expect.poll(() => count(events, 'visit')).toBe(4);
  await setDay('2026-01-02');
  await page.goto('/?ch=lk#age=40');
  await expect.poll(() => count(events, 'visit')).toBe(5);
  await page.waitForTimeout(300);
  expect(count(events, 'return_visit')).toBe(1);
  expect(JSON.stringify(events)).not.toContain('2026-01-02');
});

test.describe('the phone start screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, storageState: fresh });

  test('calc_example counts asking for the result with the example numbers untouched', async ({ page }) => {
    const events = await collect(page);
    await page.goto('/');
    await page.click('#start-calc');
    await expect.poll(() => count(events, 'calc_example')).toBe(1);
    await page.waitForTimeout(300);
    expect(count(events, 'result_seen')).toBe(0);
  });

  test('calc_example stays at zero once a number is changed', async ({ page }) => {
    const events = await collect(page);
    await page.goto('/');
    await typeOwn(page);
    await page.click('#start-calc');
    await expect.poll(() => count(events, 'result_seen')).toBe(1);
    expect(count(events, 'calc_example')).toBe(0);
  });
});
