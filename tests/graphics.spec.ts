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
