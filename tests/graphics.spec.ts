import { expect, test } from '@playwright/test';

interface GraphicsWindow {
  __THREE_GAME_DIAGNOSTICS__?: {
    quality: string;
    reducedMotion: boolean;
    post: { enabled: boolean; bloom: boolean; antialias: string };
    renderer: { calls: number; triangles: number };
  };
}

async function graphicsDiagnostics(page: import('@playwright/test').Page) {
  return page.evaluate(() => (window as unknown as GraphicsWindow).__THREE_GAME_DIAGNOSTICS__);
}

test('quality presets and reduced motion persist across reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');

  const initial = await graphicsDiagnostics(page);
  expect(initial?.quality).toBeTruthy();
  expect(initial?.post.enabled).toBe(true);
  expect(initial?.renderer.calls).toBeGreaterThan(0);

  await page.locator('#settings-toggle').click();
  await expect(page.locator('#settings-dialog')).toBeVisible();

  await page.locator('[data-quality="eco"]').click();
  await expect.poll(async () => (await graphicsDiagnostics(page))?.quality).toBe('eco');
  await expect.poll(async () => (await graphicsDiagnostics(page))?.post.enabled).toBe(false);

  await page.locator('#settings-motion').click();
  await expect.poll(async () => (await graphicsDiagnostics(page))?.reducedMotion).toBe(true);
  const savedPreferences = await page.evaluate(() => localStorage.getItem('fishwatch2-preferences-v1'));
  expect(savedPreferences).toContain('"quality":"eco"');
  expect(savedPreferences).toContain('"reducedMotion":true');

  await page.reload();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await expect.poll(async () => (await graphicsDiagnostics(page))?.quality).toBe('eco');
  await expect.poll(async () => (await graphicsDiagnostics(page))?.reducedMotion).toBe(true);

  expect(errors).toEqual([]);
});

test('scene ambience and brightness persist across reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#settings-dialog')).toBeVisible();

  const lighting = () =>
    page.evaluate(() => (window as unknown as {
      __THREE_GAME_DIAGNOSTICS__?: {
        lighting: { exposure: number; sceneBrightness: number; ambience: string };
      };
    }).__THREE_GAME_DIAGNOSTICS__?.lighting);

  const before = await lighting();
  expect(before?.ambience).toBe('cozy');

  await page.locator('[data-ambience="fresh"]').click();
  await expect.poll(async () => (await lighting())?.ambience).toBe('fresh');
  const freshExposure = (await lighting())?.exposure ?? 0;
  expect(freshExposure).toBeGreaterThan(before?.exposure ?? 0);

  await page.locator('#scene-brightness').evaluate((element) => {
    const input = element as HTMLInputElement;
    input.value = '125';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect.poll(async () => (await lighting())?.sceneBrightness).toBeCloseTo(1.25, 2);
  expect((await lighting())?.exposure ?? 0).toBeGreaterThan(freshExposure);

  const savedPreferences = await page.evaluate(() => localStorage.getItem('fishwatch2-preferences-v1'));
  expect(savedPreferences).toContain('"ambience":"fresh"');
  expect(savedPreferences).toContain('"brightness":1.25');

  await page.reload();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await expect.poll(async () => (await lighting())?.ambience).toBe('fresh');
  await expect.poll(async () => (await lighting())?.sceneBrightness).toBeCloseTo(1.25, 2);
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#scene-brightness')).toHaveValue('125');
  await expect(page.locator('[data-ambience="fresh"]')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});
