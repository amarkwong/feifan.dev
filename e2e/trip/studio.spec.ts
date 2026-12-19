import { test, expect, open, cards, synced, addActivity, OWNER } from './helpers';

test('the studio loads under the real CSP with the suggested route and no errors', async ({ join }) => {
  const a = await join(OWNER);
  await synced(a.page);
  await expect(a.page.locator('#trip-summary')).toContainText('18 days');
  await expect(a.page.locator('[data-id="china"]')).toBeVisible();
  expect(await cards(a.page).count()).toBeGreaterThan(8);
  expect(a.errors).toEqual([]);
});

test('add, undo, edit notes and delete with confirmation', async ({ join }) => {
  const a = await join(OWNER);
  const page = a.page;
  await synced(page);
  const start = await cards(page).count();

  await addActivity(page);
  await expect(cards(page)).toHaveCount(start + 1);
  await page.click('#undo');
  await expect(cards(page)).toHaveCount(start);

  await page.dblclick('[data-id="xian"]', { position: { x: 20, y: 20 } });
  await page.fill('textarea[name=notes]', 'hello notes');
  await page.click('#edit-form button[type=submit]');
  await expect(page.locator('[data-id="xian"] .card-note')).toHaveText('hello notes');

  await page.click('[data-id="china"]', { position: { x: 20, y: 20 } });
  await page.keyboard.press('Delete');
  await expect(page.locator('#confirm-dialog')).toBeVisible();
  await page.click('#confirm-yes');
  await expect(page.locator('[data-id="china"]')).toHaveCount(0);
  await page.click('#undo');
  await expect(page.locator('[data-id="china"]')).toHaveCount(1);
  expect(a.errors).toEqual([]);
});

test('zoom views and keyboard moves still work', async ({ join }) => {
  const a = await join(OWNER);
  const page = a.page;
  await page.click('#detail');
  await expect(page.locator('#scale-label')).toContainText('px / day');
  await page.click('#fit');
  await expect(page.locator('#scale-label')).toHaveText('Whole trip');
  // The final Shanghai stay cannot move later, so move a card that has room.
  await addActivity(page);
  const activity = page.locator('#cards .card.activity').first();
  const before = await activity.evaluate(el => (el as HTMLElement).style.top);
  await activity.focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => page.locator('#cards .card.activity').first().evaluate(el => (el as HTMLElement).style.top)).not.toBe(before);
  // The final stay can move beyond its original parent edge; the country grows with it.
  const lastStay = page.locator('[data-id="shanghai-return"]');
  const lastStayTop = await lastStay.evaluate(el => (el as HTMLElement).style.top);
  await lastStay.focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => lastStay.evaluate(el => (el as HTMLElement).style.top)).not.toBe(lastStayTop);
  expect(a.errors).toEqual([]);
});

test('a city can be renamed in English or local script and receives its matched image', async ({ join }) => {
  const a = await join(OWNER);
  const page = a.page;
  await page.route('https://en.wikipedia.org/w/api.php?**', route => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({query:{pages:{1:{title:'Harbin',thumbnail:{source:'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a8/Harbin_skyline.jpg/800px-Harbin_skyline.jpg'}}}}}),
  }));
  await page.dblclick('[data-id="xian"]', { position: { x: 20, y: 20 } });
  await expect(page.locator('input[name=title]')).toBeVisible();
  await page.fill('input[name=title]', '哈尔滨');
  await page.click('#edit-form button[type=submit]');
  await expect(page.locator('[data-id="xian"] strong')).toContainText('Harbin · 哈尔滨');
  const image=page.locator('[data-id="xian"] img[data-city-photo]');
  await expect(image).toHaveAttribute('src', /upload\.wikimedia\.org/);
  await expect(image).not.toHaveAttribute('hidden', '');
  expect(a.errors).toEqual([]);
});

test('the city picker has one English-keyed suggestion per city', async ({ join }) => {
  const { page } = await join(OWNER);
  await page.click('#add-card');
  await page.selectOption('#add-type', 'city');
  const options = page.locator('#add-cities option');
  const values = await options.evaluateAll(nodes => nodes.map(node => (node as HTMLOptionElement).value));
  expect(new Set(values).size).toBe(values.length);
  await expect(page.locator('#add-cities option[value="Chengdu"]')).toHaveCount(1);
  await expect(page.locator('#add-cities option[value="Chengdu"]')).toHaveAttribute('label', '成都');
});

test('travel cities are free-form while timeline stay linking is optional', async ({ join }) => {
  const { page, errors } = await join(OWNER);
  await page.dblclick('[data-id="mu716"]', { force: true });
  await page.fill('input[name=departure]', 'Gold Coast');
  await page.fill('input[name=arrival]', 'Shanghai Hongqiao');
  await expect(page.locator('#connection-fields')).toBeHidden();
  await page.check('input[name=connect]');
  await expect(page.locator('#connection-fields')).toBeVisible();
  await page.uncheck('input[name=connect]');
  await page.click('#edit-form button[type=submit]');
  await page.dblclick('[data-id="mu716"]', { force: true });
  await expect(page.locator('input[name=departure]')).toHaveValue('Gold Coast');
  await expect(page.locator('input[name=arrival]')).toHaveValue('Shanghai Hongqiao');
  expect(errors).toEqual([]);
});

test('city duration switches between days and hours and pushes later stays', async ({ join }) => {
  const { page, errors } = await join(OWNER);
  const later = page.locator('[data-id="xian"]');
  const before = await later.evaluate(el => (el as HTMLElement).style.top);
  await page.dblclick('[data-id="chongqing"]', { position: { x: 20, y: 20 } });
  await expect(page.locator('input[name=durationUnit]')).toHaveValue('day');
  await expect(page.locator('input[name=duration]')).toHaveValue('2.5');
  await page.click('.unit-toggle button[data-unit="hour"]');
  await expect(page.locator('input[name=duration]')).toHaveValue('60');
  await page.fill('input[name=duration]', '72');
  await page.click('#edit-form button[type=submit]');
  await expect.poll(() => later.evaluate(el => (el as HTMLElement).style.top)).not.toBe(before);
  expect(errors).toEqual([]);
});

test('a city beyond the return boundary stays visible with a dashed warning', async ({ join }) => {
  const { page, errors } = await join(OWNER);
  // The booked flight home (MU715) now overlaps the end of this stay, so click near its top edge.
  await page.dblclick('[data-id="shanghai-return"]', { position: { x: 20, y: 2 } });
  await page.fill('input[name=duration]', '3');
  await page.click('#edit-form button[type=submit]');
  await expect(page.locator('[data-id="shanghai-return"]')).toHaveClass(/overflow/);
  await expect(page.locator('[data-id="shanghai-return"]')).toHaveAttribute('title', /exceeds return boundary/);
  expect(errors).toEqual([]);
});

test('shorter city stay magnetically expands the next city', async ({ join }) => {
  const { page, errors } = await join(OWNER);
  await page.dblclick('[data-id="chongqing"]', { position: { x: 20, y: 20 } });
  await page.fill('input[name=duration]', '2');
  await page.click('#edit-form button[type=submit]');
  await page.dblclick('[data-id="xian"]', { position: { x: 20, y: 20 } });
  await expect(page.locator('input[name=duration]')).toHaveValue('3');
  expect(errors).toEqual([]);
});

test('Rail is an add-card type and connects the selected city to the next stay', async ({ join }) => {
  const { page, errors } = await join(OWNER);
  await page.click('[data-id="shanghai"]', { position: { x: 20, y: 20 } });
  await page.click('#add-card');
  await page.selectOption('#add-type', 'rail');
  await expect(page.locator('#add-fields')).toContainText('connects the selected city');
  await page.click('#add-submit');
  await expect(page.locator('#detail-dialog')).toBeVisible();
  await expect(page.locator('select[name=lane]')).toHaveValue('city');
  await expect(page.locator('input[name=departure]')).toHaveValue('Shanghai');
  await expect(page.locator('input[name=arrival]')).toHaveValue('Suzhou');
  await expect(page.locator('input[name=connect]')).toBeChecked();
  expect(errors).toEqual([]);
});

test('a 30-minute rail card has an interactive hover summary', async ({ join }) => {
  const { page, errors } = await join(OWNER);
  await page.click('[data-id="shanghai"]', { position: { x: 20, y: 20 } });
  await page.click('#add-card');
  await page.selectOption('#add-type', 'rail');
  await page.click('#add-submit');
  await page.fill('input[name=hours]', '0.5');
  await page.click('#edit-form button[type=submit]');
  await page.click('#detail');
  const rail=page.locator('.card.travel').filter({hasText:'Shanghai → Suzhou'});
  // Connection placeholders move this card below the fold; scroll first, because scrolling hides the tooltip.
  await rail.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await rail.hover();
  const tip=page.locator('#card-tooltip');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('Shanghai → Suzhou');
  await expect(tip).toContainText('30m');
  await tip.dblclick();
  await expect(page.locator('#detail-dialog')).toBeVisible();
  await expect(page.locator('input[name=hours]')).toHaveValue('0.5');
  expect(errors).toEqual([]);
});
