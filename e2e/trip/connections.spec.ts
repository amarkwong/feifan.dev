import { test, expect, OWNER, synced } from './helpers';

test('neighbouring cities get dotted connections; picking a train turns one solid and resizes it', async ({ join }) => {
  const { page, errors } = await join(OWNER);
  await synced(page);
  await expect(page.locator('#cards .card.travel.unset')).toHaveCount(6);

  const card = page.locator('[data-id="conn-shanghai-suzhou"]');
  await expect(card).toHaveClass(/unset/);
  const unsetBorder = await card.evaluate(el => getComputedStyle(el).borderTopStyle);
  expect(unsetBorder).toBe('dashed');
  const titleBefore = await card.getAttribute('title');
  const suzhouTopBefore = await page.locator('[data-id="suzhou"]').evaluate(el => (el as HTMLElement).style.top);

  await card.dblclick({ force: true });
  await expect(page.locator('#connection-picker')).toBeVisible();
  await page.click('#connection-picker [data-mode=rail]');
  await page.click('#picker-find');
  await expect(page.locator('.picker-option')).toHaveCount(2); // the malformed third suggestion is dropped
  await expect(page.locator('.picker-option').first()).toContainText('G7001');
  await page.locator('[data-pick="0"]').click();

  await expect(page.locator('#detail-dialog')).toBeHidden();
  await expect(card).toHaveClass(/confirmed/);
  await expect(card).toContainText('G7001');
  expect(await card.evaluate(el => getComputedStyle(el).borderTopStyle)).toBe('solid');
  expect(await card.getAttribute('title')).not.toBe(titleBefore); // real times replace the estimate
  expect(await page.locator('[data-id="suzhou"]').evaluate(el => (el as HTMLElement).style.top)).not.toBe(suzhouTopBefore);
  await expect(page.locator('#cards .card.travel.unset')).toHaveCount(5);

  // Reset puts the dotted placeholder back.
  await card.dblclick({ force: true });
  await page.click('#picker-reset');
  await expect(card).toHaveClass(/unset/);
  expect(errors).toEqual([]);
});

test('flight suggestions are re-checked: an invented flight number never reaches the list', async ({ join }) => {
  const { page, errors } = await join(OWNER);
  await page.locator('[data-id="conn-shanghai-suzhou"]').dblclick({ force: true });
  await page.click('#connection-picker [data-mode=flight]');
  await page.click('#picker-find');
  const options = page.locator('.picker-option');
  await expect(options).toHaveCount(2);
  await expect(options.first()).toContainText('MU5301');
  await expect(options.first()).toContainText('verified');
  await expect(page.locator('#picker-results')).not.toContainText('HU0000');
  await page.locator('[data-pick="0"]').click();
  await expect(page.locator('[data-id="conn-shanghai-suzhou"] .flight-line')).toContainText('MU5301');
  expect(errors).toEqual([]);
});

test('a connection can be entered by hand, and a removed placeholder stays removed', async ({ join }) => {
  const { page, errors } = await join(OWNER);
  const card = page.locator('[data-id="conn-suzhou-xiapu"]');
  await card.dblclick({ force: true });
  await page.click('#connection-picker [data-mode=rail]');
  await page.click('#picker-manual-toggle');
  await page.fill('#manual-number', 'g1234');
  await page.click('#manual-confirm');
  await expect(card).toHaveClass(/confirmed/);
  await expect(card).toContainText('G1234');

  const other = page.locator('[data-id="conn-xiapu-chongqing"]');
  await other.dblclick({ force: true });
  await page.click('#delete');
  await expect(page.locator('[data-id="conn-xiapu-chongqing"]')).toHaveCount(0);
  await page.click('#close-detail');
  await page.fill('#end', '2027-01-16'); await page.click('#dates button[type=submit]'); // a later edit must not bring it back
  await expect(page.locator('#trip-summary')).toContainText('20 days');
  await expect(page.locator('[data-id="conn-xiapu-chongqing"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});
