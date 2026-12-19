import { test, expect, OWNER } from './helpers';

test('a free-form city with no curated asset gets a verified Commons photo and a credit line', async ({ join }) => {
  const { page, errors } = await join(OWNER);
  await page.dblclick('[data-id="xian"]', { position: { x: 20, y: 20 } });
  await page.fill('input[name=title]', 'Yangshuo');
  await page.click('#edit-form button[type=submit]');
  const image = page.locator('[data-id="xian"] img[data-city-photo]');
  await expect(image).toHaveAttribute('src', /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\//);
  await expect(image).not.toHaveAttribute('hidden', '');
  await page.dblclick('[data-id="xian"]', { position: { x: 20, y: 20 } });
  await expect(page.locator('#city-photo-credit')).toContainText('CC BY-SA 4.0');
  await expect(page.locator('#city-photo-credit a')).toHaveAttribute('href', /^https:\/\/commons\.wikimedia\.org\//);
  expect(errors).toEqual([]);
});

test('a city nobody has a photo for simply shows no image', async ({ join }) => {
  const { page, errors } = await join(OWNER);
  await page.dblclick('[data-id="xian"]', { position: { x: 20, y: 20 } });
  await page.fill('input[name=title]', 'Nowhereville');
  await page.click('#edit-form button[type=submit]');
  await expect(page.locator('[data-id="xian"] strong')).toContainText('Nowhereville');
  await expect(page.locator('[data-id="xian"] img[data-city-photo]')).toHaveCount(0);
  expect(errors).toEqual([]);
});
